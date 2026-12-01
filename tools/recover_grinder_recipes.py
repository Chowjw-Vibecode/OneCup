#!/usr/bin/env python3
"""从一份本地旧研磨库副本提取可核验的记录。仅向标准输出写 JSON。"""
import argparse
import hashlib
import json
import math
import re
import struct
import sys
import zlib
from pathlib import Path
from zipfile import BadZipFile, ZipFile


STORES = ("thiscup-crystal-recipes", "thiscup-crystal-recipes-v2")
MAX_BYTES = 128 * 1024 * 1024
PARAM_LIMITS = {"grindSize": 1500, "motorRpm": 1500, "feedRpm": 150}
# An old recipe key contains only canonical lowercase code-point hex, '-' and 'p'.
KEY_PREFIX = re.compile(rb"[a-f0-9p-]+")


class Invalid(ValueError):
    pass


def unique_map(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise Invalid("JSON 存在同名字段，无法判断采用哪个值")
        result[key] = value
    return result


def load_json(data):
    def invalid_number(_):
        raise Invalid("JSON 含非有限数值")
    return json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique_map,
                      parse_constant=invalid_number)


def encode_id(value):
    return "-".join(format(ord(char), "x") for char in value)


def validate_id(value):
    if not isinstance(value, str) or not value.strip():
        raise Invalid("设备或曲线标识缺失")
    # Unpaired UTF-16 surrogates cannot establish a normal text identity.
    value.encode("utf-8")
    return value


def inspect_record(key, record):
    if not isinstance(record, dict):
        raise Invalid("记录不是对象")
    version = record.get("schemaVersion")
    profile = validate_id(record.get("profileId"))
    if type(version) is not int or version not in (3, 4):
        raise Invalid("未知方案格式版本")
    expected = "p-" + encode_id(profile)
    device = None
    if version == 4:
        device = validate_id(record.get("deviceId"))
        expected = f"d-{encode_id(device)}--{expected}"
    elif record.get("deviceId") is not None:
        raise Invalid("版本 3 的键不能核验记录内声明的设备")
    if key != expected:
        raise Invalid("原键与记录内的身份不一致")
    title = record.get("title")
    if not isinstance(title, str) or not title.strip():
        raise Invalid("曲线名缺失")
    config = record.get("config")
    if not isinstance(config, dict):
        raise Invalid("缺少研磨参数对象")
    for field, limit in PARAM_LIMITS.items():
        value = config.get(field)
        if type(value) not in (int, float) or not 1 <= value <= limit or int(value) != value:
            raise Invalid(f"{field} 超出有效整数范围")
    if config.get("bootMode") not in ("manual", "timed", "smart"):
        raise Invalid("未识别研磨模式")
    result = {"schemaVersion": version, "deviceId": device, "profileId": profile, "title": title,
              "config": {field: config[field] for field in (*PARAM_LIMITS, "bootMode")}}
    if "updatedAt" in record:
        if not isinstance(record["updatedAt"], str):
            raise Invalid("更新时间不是文本")
        result["updatedAt"] = record["updatedAt"]
    return result


class HiveValue:
    """Read only the Hive CE 2.19.3 primitive/map types used in recipe records."""
    def __init__(self, data):
        self.data = data
        self.pos = 0

    def take(self, count):
        if count > len(self.data) - self.pos:
            raise Invalid("Hive 值被截断")
        start = self.pos
        self.pos += count
        return self.data[start:self.pos]

    def count(self):
        return int.from_bytes(self.take(4), "little")

    def read(self, depth=0):
        if depth > 16:
            raise Invalid("对象嵌套超过支持范围")
        tag = self.take(1)[0]
        if tag == 0:
            return None
        if tag in (1, 2):
            value = struct.unpack("<d", self.take(8))[0]
            if not math.isfinite(value) or (tag == 1 and not value.is_integer()):
                raise Invalid("不合规的 Hive 数值")
            return int(value) if tag == 1 else value
        if tag == 3:
            value = self.take(1)[0]
            if value > 1:
                raise Invalid("布尔值编码无效")
            return bool(value)
        if tag == 4:
            return self.take(self.count()).tobytes().decode("utf-8")
        if tag == 11:
            count = self.count()
            if count > (len(self.data) - self.pos) // 2:
                raise Invalid("映射长度无效")
            result = {}
            for _ in range(count):
                key = self.read(depth + 1)
                if not isinstance(key, str) or key in result:
                    raise Invalid("映射内的字段名无效或重复")
                result[key] = self.read(depth + 1)
            return result
        raise Invalid(f"不支持的 Hive 值类型 {tag}")


def canonical_key(raw):
    """Validate just the encoded key, including keys in value-less tombstones."""
    key = raw.tobytes().decode("ascii")
    if key.startswith("d-"):
        parts = key[2:].split("--p-")
        if len(parts) != 2:
            raise Invalid("设备关联键格式无效")
    elif key.startswith("p-"):
        parts = [key[2:]]
    else:
        raise Invalid("不属于已知的旧研磨键格式")
    for part in parts:
        # 0x10ffff is the largest Unicode code point.
        chars = part.split("-")
        if any(not char or len(char) > 6 for char in chars):
            raise Invalid("原键字符编码错误")
        try:
            value = "".join(chr(int(char, 16)) for char in chars)
        except ValueError:
            raise Invalid("原键字符超出范围") from None
        if encode_id(validate_id(value)) != part:
            raise Invalid("原键含非规范编码")
    return key


def split_frame(body):
    if len(body) < 2 or body[0] != 1:
        raise Invalid("帧内未找到研磨方案的 UTF-8 字符串键")
    # Real old keys contain only ASCII text. Map type 11 falls outside this
    # alphabet. The writer's length byte is the full byte length modulo 256.
    prefix = KEY_PREFIX.match(body, 2)
    if not prefix or (prefix.end() - 2) % 256 != body[1]:
        raise Invalid("不能同时验证完整键边界和单字节键长")
    key = canonical_key(body[2:prefix.end()])
    return key, body[prefix.end():]


def report(data, kind):
    return {"sourceType": kind, "payloadSha256": hashlib.sha256(data).hexdigest(),
            "records": [], "uncertain": [], "events": [], "issues": []}


def read_hive(data, store):
    out = report(data, "hive")
    out["namespace"] = store
    latest = {}
    barrier = -1
    offset = 0
    view = memoryview(data)
    while offset < len(data):
        size = int.from_bytes(view[offset:offset + 4], "little")
        if size < 8 or offset + size > len(data):
            reason = "帧长度无效或文件截断"
        else:
            frame = view[offset:offset + size]
            reason = "" if zlib.crc32(frame[:-4]) == int.from_bytes(frame[-4:], "little") else "CRC32 不符"
        if reason:
            # Header length is covered by the same CRC. Do not trust it to
            # resynchronize, or assume unread bytes could not delete older keys.
            out["issues"].append({"offset": offset, "unreadBytes": len(data) - offset, "reason": reason})
            barrier = offset
            break
        event = {"offset": offset, "frameBytes": size}
        try:
            key, payload = split_frame(frame[4:-4])
        except (Invalid, UnicodeError) as err:
            out["issues"].append({**event, "reason": str(err)})
            barrier = offset
        else:
            event.update({"key": key, "keyBytes": len(key), "storedKeyLength": frame[5]})
            if key in latest:
                previous, _ = latest[key]
                previous["supersededByOffset"] = offset
            record = None
            if not payload:
                event["action"] = "deleted"
            else:
                try:
                    reader = HiveValue(payload)
                    value = reader.read()
                    if reader.pos != len(payload):
                        raise Invalid("研磨记录后仍有未解释的字节")
                    record = inspect_record(key, value)
                    event["action"] = "put"
                except (Invalid, UnicodeError) as err:
                    event["action"] = "unreadable"
                    out["issues"].append({"offset": offset, "key": key, "reason": str(err)})
            latest[key] = (event, record)
            out["events"].append(event)
        offset += size
    for event, record in latest.values():
        if record is not None:
            target = "uncertain" if event["offset"] < barrier else "records"
            out[target].append({"namespace": store, "key": event["key"], "offset": event["offset"], **record})
    return out


def read_export(data, kind, namespace=None):
    root = load_json(data)
    if not isinstance(root, dict):
        raise Invalid("应为 Decaid 键值导出对象")
    out = report(data, kind)
    if "namespaces" in root:
        if namespace is not None or not isinstance(root["namespaces"], dict):
            raise Invalid("具名导出应直接使用自身的 namespaces")
        sources = root["namespaces"]
    elif namespace in STORES:
        if "recipes" not in root and any(not k.startswith(("d-", "p-")) for k in root):
            raise Invalid("无名称的输入必须是 recipes 快照或单库完整旧键表")
        sources = {namespace: root.get("recipes", root)}
        out["namespaceSpecifiedByUser"] = namespace
        if "recipes" in root and isinstance(root.get("at"), str):
            out["snapshotAt"] = root["at"]
    else:
        raise Invalid("无名称的历史 recipes 快照或完整键表必须明确提供 --namespace")
    out["absentNamespaces"] = [store for store in STORES if store not in sources]
    if len(out["absentNamespaces"]) == len(STORES):
        out["issues"].append({"reason": "导出中未找到两个目标旧库，无法据此判断库内方案数量"})
    for store in STORES:
        if store not in sources:
            continue
        entries = sources[store]
        if not isinstance(entries, dict):
            out["issues"].append({"namespace": store, "reason": "旧库不是键值对象"})
            continue
        for key, value in entries.items():
            try:
                record = inspect_record(key, value)
            except (Invalid, UnicodeError) as err:
                out["issues"].append({"namespace": store, "key": key, "reason": str(err)})
            else:
                out["records"].append({"namespace": store, "key": key, **record})
    # Export each source separately. Surface disagreements for review.
    seen = {}
    for row in out["records"]:
        other = seen.get(row["key"])
        if other and any(row.get(k) != other.get(k) for k in ("config", "title", "updatedAt")):
            out["issues"].append({"key": row["key"], "reason": "两个旧库中同一身份的内容或时间不同，保留各自读值"})
        seen[row["key"]] = row
    return out


def read_limited(stream):
    data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise Invalid("单份键值数据超过本工具的 128 MiB 读取上限")
    return data


def recover(path, namespace=None):
    if not path.is_file():
        raise Invalid("需要一个本地文件")
    if path.suffix.lower() == ".zip":
        if namespace:
            raise Invalid("Decaid 导出 ZIP 应使用内部的具名库")
        with ZipFile(path) as archive:
            entries = [e for e in archive.infolist() if e.filename == "store.json"]
            if len(entries) != 1:
                raise Invalid("导出包需要恰好一份根目录 store.json")
            with archive.open(entries[0]) as stream:
                data = read_limited(stream)
        out = read_export(data, "Decaid ZIP / store.json")
    else:
        with path.open("rb") as stream:
            data = read_limited(stream)
        if path.name in (store + ".hive" for store in STORES) and namespace is None:
            out = read_hive(data, path.stem)
        elif path.suffix.lower() == ".json":
            out = read_export(data, "JSON", namespace)
        else:
            raise Invalid("输入应为 Decaid 导出、带来源的 JSON 快照或保留原文件名的旧 .hive 副本")
    out["sourceFile"] = path.name
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path, help="官方导出 ZIP、store.json、历史快照或原名 .hive 副本")
    parser.add_argument("--namespace", choices=STORES, help="仅对已知来源的单库 JSON 使用")
    args = parser.parse_args()
    try:
        result = recover(args.file, args.namespace)
    except (ValueError, OSError, BadZipFile, RuntimeError, RecursionError) as err:
        print(f"无法读取：{err}", file=sys.stderr)
        return 2
    rendered = json.dumps(result, ensure_ascii=False, indent=2).encode("utf-8", "backslashreplace")
    sys.stdout.buffer.write(rendered + b"\n")
    return 1 if result["issues"] else 0


if __name__ == "__main__":
    sys.exit(main())
