import json
import struct
import tempfile
import unittest
import zlib
from pathlib import Path
from zipfile import ZipFile

import recover_grinder_recipes as recovery


# normal/update/delete serialized with Hive CE 2.19.3 BinaryWriterImpl.
# The long-key fixtures use that writer's map bytes and the documented frame envelope.
FIXTURE = (Path(__file__).parent / "fixtures/hive-ce-2.19.3-frames.bin").read_bytes()
NORMAL = FIXTURE[:290]
UPDATE = FIXTURE[290:580]
DELETE = FIXTURE[580:618]
OVERFLOW = FIXTURE[618:1220]
LONG_DELETE = FIXTURE[1220:]
OLD, V2 = recovery.STORES
KEY = "d-74-65-73-74--p-64-65-6d-6f"


def report(data):
    return recovery.read_hive(data, OLD)


def changed_payload(frame, before, after):
    assert len(before) == len(after) and frame[:-4].count(before) == 1
    data = frame[:-4].replace(before, after)
    return data + struct.pack("<I", zlib.crc32(data))


class BinaryTests(unittest.TestCase):
    def test_real_writer_normal_record(self):
        out = report(NORMAL)
        self.assertEqual(out["issues"], [])
        self.assertEqual(out["records"], [{
            "namespace": OLD, "offset": 0, "key": KEY, "schemaVersion": 4,
            "deviceId": "test", "profileId": "demo", "title": "测试曲线 ☕",
            "config": {"grindSize": 370, "motorRpm": 930, "feedRpm": 34, "bootMode": "smart"},
            "updatedAt": "2026-01-15T00:00:00Z",
        }])

    def test_262_byte_key_length_wrap_and_full_identity(self):
        out = report(OVERFLOW)
        self.assertEqual(out["issues"], [])
        self.assertEqual((OVERFLOW[5], OVERFLOW[12]), (6, 99))
        self.assertEqual((out["events"][0]["keyBytes"], out["events"][0]["storedKeyLength"]), (262, 6))
        row, = out["records"]
        self.assertEqual(row["profileId"], "00000000-0000-4000-8000-000000000001")
        self.assertEqual(row["deviceId"], "plugin:fixture-reader-local:".ljust(50, "a"))
        self.assertEqual(row["config"]["grindSize"], 615)

    def test_last_write_wins_and_both_tombstones_remove_records(self):
        out = report(NORMAL + UPDATE + OVERFLOW)
        self.assertEqual(sorted(r["config"]["grindSize"] for r in out["records"]), [560, 615])
        self.assertEqual(out["events"][0]["supersededByOffset"], len(NORMAL))
        out = report(NORMAL + UPDATE + OVERFLOW + DELETE + LONG_DELETE)
        self.assertEqual((out["records"], out["uncertain"], out["issues"]), ([], [], []))
        self.assertEqual([e["action"] for e in out["events"]][-2:], ["deleted", "deleted"])
        self.assertEqual(len(report(NORMAL + DELETE + UPDATE)["records"]), 1)

    def test_bad_crc_and_truncation_do_not_revive_prior_record(self):
        for bad in [DELETE[:-1], DELETE[:-1] + bytes([DELETE[-1] ^ 1]), b"\xff\xff\xff\xff"]:
            out = report(NORMAL + bad)
            self.assertEqual(out["records"], [])
            self.assertEqual(len(out["uncertain"]), 1)
            self.assertEqual(out["issues"][0]["offset"], len(NORMAL))
        out = report(NORMAL + DELETE[:-1] + bytes([DELETE[-1] ^ 1]) + OVERFLOW)
        self.assertEqual(len(out["events"]), 1)
        self.assertEqual(out["issues"][0]["unreadBytes"], len(DELETE) + len(OVERFLOW))

    def test_checked_but_mismatched_identity_and_bad_value_suppress_predecessor(self):
        for bad in [changed_payload(UPDATE, b"demo", b"dema"),
                    changed_payload(UPDATE, b"smart", b"bogus"),
                    changed_payload(UPDATE, b"\x0b\x06\x00\x00\x00", b"\x16\x06\x00\x00\x00")]:
            out = report(NORMAL + bad + OVERFLOW)
            self.assertEqual([r["key"] for r in out["records"]], [out["events"][-1]["key"]])
            self.assertEqual(out["events"][1]["action"], "unreadable")
            self.assertTrue(out["issues"])

    def test_unknown_key_with_valid_crc_is_an_uncertainty_boundary(self):
        unknown = changed_payload(DELETE, b"d-74", b"x-74")
        out = report(NORMAL + unknown + OVERFLOW)
        self.assertEqual([r["key"] for r in out["uncertain"]], [KEY])
        self.assertEqual(len(out["records"]), 1)
        self.assertTrue(out["issues"])

    def test_empty_copy_is_explicitly_empty(self):
        self.assertEqual(report(b"")["records"], [])
        self.assertEqual(report(b"")["issues"], [])


class ExportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.row = dict(report(NORMAL)["records"][0])
        for k in ("namespace", "offset", "key"):
            del self.row[k]

    def file(self, name, data):
        path = self.base / name
        path.write_bytes(data)
        return path

    def test_named_export_and_zip_with_missing_namespace(self):
        data = json.dumps({"namespaces": {OLD: {KEY: self.row}, "other": {"secret": "ignore"}}}).encode()
        path = self.base / "backup.zip"
        with ZipFile(path, "w") as archive:
            archive.writestr("store.json", data)
            archive.writestr("unrelated", "secret")
        out = recovery.recover(path)
        self.assertEqual(len(out["records"]), 1)
        self.assertEqual(out["absentNamespaces"], [V2])
        self.assertNotIn("secret", json.dumps(out))
        self.assertEqual(out["records"][0]["namespace"], OLD)

    def test_snapshot_respects_explicit_origin_and_schema3(self):
        row = {**self.row, "schemaVersion": 3}
        del row["deviceId"]
        key = KEY.split("--")[1]
        path = self.file("snapshot.json", json.dumps({"recipes": {key: row}, "at": "then"}).encode())
        with self.assertRaises(recovery.Invalid):
            recovery.recover(path)
        out = recovery.recover(path, OLD)
        self.assertIsNone(out["records"][0]["deviceId"])
        self.assertEqual(out["snapshotAt"], "then")
        self.assertEqual(out["records"][0]["key"], key)

    def test_duplicate_keys_conflicts_and_unknown_location(self):
        path = self.file("store.json", b'{"namespaces":{},"namespaces":{}}')
        with self.assertRaises(recovery.Invalid):
            recovery.recover(path)
        data = json.dumps({"namespaces": {OLD: {KEY: self.row}, V2: {KEY: {**self.row, "title": "另存"}}}})
        out = recovery.read_export(data.encode(), "JSON")
        self.assertEqual(len(out["records"]), 2)
        self.assertTrue(out["issues"])
        path = self.file("unrelated.hive", NORMAL)
        with self.assertRaises(recovery.Invalid):
            recovery.recover(path)

    def test_input_copy_remains_byte_identical(self):
        path = self.file(OLD + ".hive", NORMAL + OVERFLOW)
        out = recovery.recover(path)
        self.assertEqual(len(out["records"]), 2)
        self.assertEqual(path.read_bytes(), NORMAL + OVERFLOW)
        self.assertEqual(set(self.base.iterdir()), {path})


if __name__ == "__main__":
    unittest.main()
