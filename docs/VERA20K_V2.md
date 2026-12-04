# v0.0.30 · VERA20K 实战桥接与离线自动保存

基线：OpenWDT-X v0.0.29 / Git 69d6fe7。
本轮不扩写正式剧本或增加战略玩法。第一阶段仅用于双阵营教程的真实
1 对 1 遭遇战验收。

## 源码契约

对照用户提供的 `VERA20K-AutoPlay-R5f-Shallow-20261204-bf27f83b3.zip`，
源码包版本 0.4.5，提交 bf27f83b39d82c92076d04da758f1a6a201d76a0。
重点核对：

- Cargo.toml、build.rs：版本与网络构建摘要。
- docs/spawn.md、src/app/spawn_probe.rs：探测、模式、国家/颜色、
  随机地图、文件摘要。
- src/app/frontend/cncnet_spawn.rs 及其 tests：实际启动文件读取、
  SpecialHouseIsAlly=No、带符号 i32 Seed、单人遭遇战与 AI 席位。
- src/app/cncnet.rs、src/app/external_launch.rs：原子 spawn_result.json、
  首个战果、退出码与中断语义。
- config.toml.example、src/util/config.rs：隔离 settings_dir。

不修改 VERA20K 本体。旧 `packages/adapters/vera20k/index.mjs`
（V1/0.4.4）保持不变；新增 `packages/adapters/vera20k/v2.mjs`
与 `packages/local-v2/vera-jobs.mjs`。首版限定 0.4.5 的接口和
默认 Battle 模式1；不会猜测未知构建的兼容性。

## 实机开始

1. 自行准备与上述源码兼容的 Windows `vera20k.exe`（已经编译的程序）
   和合法的 RA2/YR 游戏资源目录。仅有源码 ZIP 无法启动游戏。
2. 解压 OpenWDT-X 到独立目录，保留旧 `data/v2` 备份。
   需要 Node.js 22+。双击 `start.bat`，浏览器访问
   http://127.0.0.1:4790。
3. 进入主菜单“设置”，填写 VERA20K 可执行程序和游戏资源目录的
   绝对路径。例如（仅示意）：
   - `D:\\Games\\VERA20K\\vera20k.exe`
   - `D:\\Games\\Red Alert 2`
   点击“保存并检查兼容性”。通过只表示 CLI/Probe 兼容，
   不等于实际战斗成功。
4. 新建“基础训练 · 双阵营教程”，确认开场剧情，选择 C 区进攻。
   点击“签发真实对局（VERA20K）”，确认，再点“启动真实对局”。
   该按钮明确使用基础军备，不使用 Mock 表单中的MCV或随队BOT。
5. 等 VERA20K 游戏窗口出现；进行对局。结束并退出游戏后返回浏览器，
   界面轮询实际状态。正常胜利推进第一课；战败或放弃留在第一课，
   但按剧本结算失败奖励、经验及一个世界周期。
6. 验证“退出游戏 = 失败”：另开一场新训练或未胜利的训练，启动
   真实战斗后主动退出。检查战争点、周期、资金、战报。然后重新载入
   存档，确认结算没有消失或重复。未启动的部署可以取消。
7. 继续六关完整教学时，固定地图任务（含救援）、跨军备MCV、
   随队BOT和设施战术加成仍需Mock验收。第一版不是全教程真实战斗版。

## 初版真实战术绑定

仅允许 tutorial 包中 `land-random` / `land-generator` /
`standard-rules` 的 contest 任务，基础蓝方/红方军备映射到 Probe
返回的可用盟军/苏军国家。该映射和以下参数是本轮教学暂定值，
不是全球剧本的通用国家映射。对其他剧本不自动启用真实后端。
一名真人、一名AI；从Probe选择不同普通颜色；默认 Battle 1；
原版 YR、无Mod、Ares Off；大陆温带、尺寸1、公平出生点；
10000初始资金、0额外单位、正常AI、速度3、科技10、短游戏、
禁超级武器、禁箱子。真实游戏内参数仍以实际源代码及资源为准。

地图由 VERA20K 生成，使用请求种子低16位作为SED种子；对局完整
32位种子用有符号十进制表示。先后探测规则摘要一致，地图字节长度、
SHA-256、种子、席位数及至少两个出生点均校验。启动配置显式写入
SpecialHouseIsAlly=No 和三个 Expected*。仅支持生成器的默认模式
为已报告的Battle 1，其他模式不静默回退。使用独立 cwd、
config.toml 中 settings_dir="."，无 shell 命令拼接，过滤
VERA20K_* 环境变量（避免继承测试自动离开/隐藏窗口）。
不使用浏览器脚本启动任意程序，不让浏览器提交外部胜负。

## 离线中止与持久化

| 事件 | 处理 |
|---|---|
| 签发、尚未启动而取消 | 释放部署，不结算战果 |
| 版本/地图/资源准备失败、进程无法创建 | 技术中止，不结算 |
| 合法 won/10 | win |
| 合法 lost/11 | loss |
| 合法 draw/12 | draw（源码目前保留平局类型） |
| 合法 quit/0 或 disconnected/13 | loss |
| 合法 failed/1 且 frames=0、duration_seconds=0 | 可识别的未进入战斗故障，不结算 |
| 游戏进程已创建，异常关闭、缺失/损坏/矛盾结果或超时 | loss |
| 已持久化 running 但服务中断且没有已验证回执 | 确认旧进程结束后按 loss 恢复 |

失败仍使用已有战略结算政策，不新增额外惩罚。故障/故意关闭不能
总被可靠区分，因此启动后的无法验证中断采用保守失败策略。
首版进程最长等待2小时（沿用旧适配器默认值），并非新增游戏机制。
本地Mock的已启动战斗主动中止也改为失败；底层内核及旧V1的
通用技术中止和联机语义保持不变。

战略存档原本就是同步自动保存：每次事务通过既有 localSaveStore
同目录临时文件、fsync、原子rename提交，再更新内存状态。
真实对局按以下顺序进行：

1. 签发及储备保存。
2. 写独立 job.json；准备实际资源。
3. 持久化 running 战斗，才启动 VERA20K。
4. 校验本次子进程退出状态与 spawn_result.json，写 durable decision。
5. 通过带原 requestDigest 的可信 external 结算命令应用结果。
6. 保存真实战略结果，然后将 job 标为 done。

job 与战斗按 campaignId/battleId/requestDigest 绑定；同一工作目录
不会被重用。结算前的回执可在重启后重放，固定命令ID确保幂等。
不是跨两个文件的单次原子事务；用先写回执再提交战略状态的顺序恢复。
没有战术进度存档续玩，也不自动重启旧游戏。退出浏览器不停止本机
服务或真实对局；服务正常停止会终止其持有的游戏进程并保存处理结果。
进程崩溃后重新载入原战役，若仍显示进行中，先确认之前的 VERA20K
已经退出，再点“恢复中断的结算”。可识别仍存活的旧 PID 会阻止恢复
及新游戏；PID 可能重用，此时需人工核实，不会据记录强杀未知进程。
不要仅因为浏览器未更新而删除 `.writer-lock`，须先确认原服务退出。
没有原进程核验的退出码时不会直接导入松散结果文件。

自动保存降低误关程序和中途退出绕过失败的风险；不承诺抵御本机
存档编辑、手工恢复旧备份、篡改可执行程序等离线作弊。

## 文件位置与接口

- `data/v2/vera20k-settings.json`：本机程序与资源路径。
- `data/v2/campaigns/<campaignId>.json`：原战略自动存档。
- `data/v2/vera20k-battles/<campaignId>/<battleId>/`：
  job.json、config.toml、battle.sed、spawnmap.ini、spawn.ini、
  request.json、spawn.stdout.log、spawn.stderr.log、spawn_result.json。
  VERA 自身也可能产生设置与日志。工作目录不随本次源码包分发。

新增本机 token 保护的 `/api/vera/settings`、`/probe`、`/claim`、
`/start`、`/recover`；后四项完整前缀为 `/api/vera`。
读取战役视图时只附加支持的任务 ID、当前 job 与最近结果。
外部战斗锁定普通战略操作及Mock结算；恢复仅接受确认旧进程已关闭，
不接受 outcome 或任意执行参数。原本机回环地址安全边界保持不变。

## 验收记录

Linux Node 22.16.0：12/12新增测试，完整400/400自动化测试通过，
`npm run check`通过。包含真实进程级CLI测试替身的版本/地图/启动
契约，保存时序、胜利、主动退出失败、明确启动失败、缺失或冲突结果、
结算中断回执恢复、服务停止、Mock放弃、HTTP权限与重复结算。
测试替身是专门的可执行脚本，不是实际游戏，不生成真实战术地图。
未编译或启动用户提供的 VERA20K 源码，未验证真实Windows环境、
游戏资产、画面/输入/实际战术胜负及完整真实教程；新浏览器操作入口
仅完成脚本语法与HTTP契约检查。无新增第三方运行时依赖。
