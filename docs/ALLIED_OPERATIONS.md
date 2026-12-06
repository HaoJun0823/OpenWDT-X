# v0.0.41：组队实战、剧本与模组验收

## 已有实机反馈

维护者报告 v0.0.40 已成功启动 VERA20K 并回收战果，但邀请的友军未出现。
未获得该局的原始 request.json、spawn.ini 与实际进程日志，尚不能断定根因
是 UI 名单丢失还是 VERA20K 实际构建/显示/模拟行为。因此本版加强逐层回执，
不声称已经在真实 VERA20K 中复现并消除故障。

## 重新测试（建议先原版模式）

1. 选择战术后端和「邀请一名指挥官 · 2v1」。确认列表中出现姓名；
   最后的签发确认必须显示 2v1 和受邀者。组队名单空、不可用或改变则拒绝签发。
2. 战斗指挥室签发回执必须保留相同 Actor ID；启动请求带冻结的名单。
3. 准备完成后回执应显示 1 真人 + 2 AI、三个地图起点、Team 0 的 Multi1 和
   Multi3、Team 1 的 Multi2，以及各自国家/颜色。读写两次核对实际 INI。
4. VERA20K 中识别 Multi3 的颜色与独立基地；默认可能显示 Computer2，
   而不是 OpenWDT-X 的人物名称。确认其确实为友方。
5. 正常结束战斗。检查战略战报与结算，验证 WP 与目标变化。
6. 再开启剧本 Mod，重复同样测试。缺少本地文件/不匹配版本时应该拒绝，不应
   降级为原版。0.6.0 历史剧本没有新 Mod 路线，仍使用原版。

## 如果仍只有两方

从该局的 `data/local/vera20k-battles/<campaignId>/<battleId>/`（或者配置的数据
目录）取得下列文件，优先核对：

- `request.json`：request.teammates、slots.allyActorId、summary.roster；
- `battle.sed`：NumPlayers=3；
- `spawn.ini`：PlayerCount=1、AIPlayers=2、HouseHandicaps 两个 AI 行；
  HouseTeams 的 Multi1=0、Multi2=1、Multi3=0；三个不同 SpawnLocations；
- `job.json`：launch.summary、launchDigest、phase、decision；
- `spawn.stdout.log`、`spawn.stderr.log`、`spawn_result.json`：实际进程证据。

如果请求为空，是策略层签发问题；如果请求有队友但配置席位不足，本版会拒绝
启动。如果写入内容正确而实机仍只有两方，需要结合实际 VERA 构建和局内记录
进一步定位。日志可能包含本机路径和玩家标识，分享前请核对；不需要 config.toml
中的个人路径、账户凭证或其他私人信息。旧局没有新 summary 字段属于正常。

## 工作区

原版 INI 存放 `content/mods/vera20k/mind-games/payload/`，由用户本地合法
取得，不纳入 Git。`source/` 用于未来原创代码，`mod.ini` 和 `manifest.json`
是可分发的项目文件。当前适配器只允许直接 INI 文件以及 rules.wasm/ui.wasm，
拒绝符号链接、未知文件类型、缺失的基本根文件及冲突的文件名。
