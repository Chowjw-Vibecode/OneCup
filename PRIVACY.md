# OneCup 制作记录与使用统计

制作数据分享**默认关闭**。只有在「设置 → 分享制作数据」中主动开启后，OneCup 才会登记安装或发送数据；不开启不影响任何功能。旧版默认开启，0.2.50 的界面也没有开关。升级到 0.2.51 后，旧的开启状态不视为同意，需要重新选择。

可以随时在同一处关闭。关闭后不再登记安装、不记录新的待发数据，本机尚未发出的数据会删除；关闭瞬间已在传输中的一次请求可能仍会送达。Decaid 自己的制作历史、品鉴评价和豆仓不受影响。已经送达服务器的数据不会因关闭而立即删除，会保存到 12 个月期满。

开启后，OneCup 在真实 Decaid 本机环境中，为每杯已完成咖啡记录制作数据。保存品鉴评价后，另追加一条评价记录，与同一杯次关联。预览和模拟环境不参加；不会因打开历史列表批量上传旧杯次；但如果开启后为一杯旧咖啡保存评价，会发送那一杯的制作数据。另外每周登记一次安装编号和皮肤版本。

记录内容包括该杯保存的曲线名称、曲线与配方参数、逐点温压流量和称重数据、已有实际粉量／液重／时长及停止原因；设备时区（可读取的时区名称及与 UTC 的分钟差）；该杯使用的豆子名称、烘焙度、处理法、烘焙日期及已有来源信息；已保存的酸甜苦、喜好、风味与笔记。未记录的数据保留缺失，不用当前方案或后来编辑的豆子资料冒充本杯原值。

设备信息包括 Decent 型号、固件版本、Decaid 版本、OneCup 版本，以及能够可靠读取的操作系统版本。机器序列号仅在本机生成固定散列机器编号，明文序列号不上传。机器编号用于将同一台机器的多杯归在一起，不建立姓名、账户或机主对应关系；硬件身份不可读取时明确标记未知。

服务器位于 `https://stats.zhouchenxing.com/usage-stats/api`。请求通过 HTTPS 发送，不附带 Cookie、登录凭据或页面来源。不上传设备列表、网络地址配置、访问密钥、整座豆仓、图片或音视频。网络服务会接收到连接源公网 IP，并用本机 ip2region 城市库估算国家、省市；不把客户端 IP 发送给第三方定位接口。

每杯完成和每次已保存评价均作为独立、不可变的事件追加。重复发送相同事件只确认一次；同一编号出现不同内容则拒绝并保留本地待处理记录。修改评价追加新记录，不覆盖原记录。服务器无损压缩保存完整分析字段及当次 IP、地区、接收时间，自接收之日起保存 12 个月（365 天），到期由每日清理任务自动删除，此前收集的数据同样适用。安装登记在最后一次上报 12 个月后删除。目前没有提前删除单条记录的接口。机器编号和安装编号摘要仅在私库使用，不公开逐杯记录。

本地先持久保存待上报事件，再尝试网络发送。开启期间，断网、超时或服务暂不可用时保留队列，稍后补传；服务器明确确认相应事件编号后，才清理本地已送达的大体积队列内容，并保留小型确认记录用于去重。网络失败不阻塞咖啡机控制或评价保存。清除 Decaid 数据仍可能丢失尚未送达的本地队列，服务器只能保存已确认收到的记录。

已有安装统计继续保留。随机安装编号用于区分安装环境，服务器保存其摘要；换平板、清除浏览器数据或重装可能新增安装编号。固定机器编号与安装编号分开，不把安装数当作机器数或人数。公开统计页面只提供数量汇总，不提供 IP、机器编号、安装标识或逐杯详情。

地理位置数据由本机 [ip2region](https://github.com/lionsoul2014/ip2region) v3.19.0 数据库解析。地区反映网络出口，代理、VPN、移动网络和定位库误差可能改变结果。没有来源的信息不会凭空补齐。

## Privacy summary (English)

Sharing brewing data is **off by default**. Nothing is sent unless you turn on "Share brewing data" in Settings, and you can turn it off there at any time. Earlier versions had it on by default, and 0.2.50 had no switch for it. After updating to 0.2.51 it is off until you choose otherwise.

- **What is sent:** for each finished cup, and each review you save: recipe and shot curves, dose and yield, bean details, taste scores and notes, machine model, software and firmware versions, time zone, a fixed machine ID (a hash of the serial number; the serial number itself is not sent) and a random installation ID. If you save a review for an older cup while sharing is on, that cup is sent too. The installation ID and skin version are also checked in weekly.
- **To whom:** `stats.zhouchenxing.com`, a server run by the author of OneCup. It also records the IP address and an approximate location derived from it on the server itself.
- **How long it is kept:** each cup or review is kept for 12 months (365 days) after the server receives it, then deleted automatically by a daily job. This also applies to data collected by earlier versions. The installation record, including its latest IP address, is deleted 12 months after the last check-in or upload.
- **When you turn it off:** sending stops and unsent data on the device is deleted. A request already in transit may still arrive. Data already sent stays on the server until its 12 months are up.
- **Public statistics** show aggregate counts only, never IP addresses, IDs or individual cups.
