# Campaign Experience V2 · v0.0.25

基线：v0.0.24，Git 366088b。恢复原仓库开发历史。独立 rc.2 中的思路
已按真实 V2 接口改造；没有把另一个存档系统或未经接入的候选代码整包复制进来。

## 启动与测试

Node.js 22+，`npm run start:v2`，浏览器 http://127.0.0.1:4790。
Windows 可运行 `start-v2.bat`。旧 `npm start` 仍是 V1。
`npm run check` 校验包；`npm run test:local` 覆盖本机、地图及体验；
`npm run test:kernel` 覆盖 V2 核心；`npm test` 完整回归。
无第三方运行时依赖；全部外部战斗仍为 Mock，不是 VERA20K 实机验收。

## 数据包可选体验定义

本地 V2 包内可选 `experience.json`。两份中立演习包已提供，原有
manifest、config、initial、rules、地图与其他内核数据文件不变。
无此文件的原生包保持原行为。

- `schema: 1`
- `launch.difficulties`：ID 到双语标题、真人贡献倍率的映射。
  `defaultDifficulty` 的倍率须等于原包的 `war.soloMultiplier`。
- `launch.defaultSeed`：0–4294967295 的整数。
- `launch.strength`：最小、最大、默认100、步长，必须兼容导演的
  1–1000强度取值。当前中立包为50–200、步长10。
- `narrative`：schema、规则、双语纯文本模板。规则包含 id、eventType、
  channel(news/dialog)、titleKey、bodyKey、fields。只允许真实
  `playerHistory` 投影中经过白名单复核的事件和字段。
  不运行任意脚本，不修改世界，不接受浏览器提交的虚构事件。
  `battle.settled` 等可见事件字段已列入模板允许范围，当前中立包
  主要配置开局、领土、晋升、待援、恢复、角色出局、战役终局报道。

## 开局与有效定义

`GET /api/library` 只额外提供可公开的 `launchOptions`。
`POST /api/campaigns` 可选 `launch`:
```json
{"difficultyId":"challenging","seed":123,"strengthByCamp":{"blue":130,"red":80}}
```
未知字段、阵营、难度、非整数、越界或不符合步长的值均拒绝。
省略 launch 时保留原包默认有效定义；缺省单个阵营强度为100。
明确配置时克隆定义，设定 `war.soloMultiplier`、`director.seed`，
并将初始派系各自的原始模拟强度乘以对应初始阵营百分比。
该参数只影响既有 BOT 模拟权重；不直接修改领土、库存、金库、
军衔、任务奖励、真实战斗胜率或后续新建派系。派系后来换阵营时，
保留其已经确定的初始权重。真人贡献倍率仍由真实战斗请求冻结，
BOT 贡献、个人收益和周期不随之乘倍。

现有导演随机函数包含 campaignId 和 tick。因此相同种子仅能在相同
战役身份及同一状态下参与确定性重放；不是承诺不同新战役随机序列相同。
保存实际选项及有效 contentDigest，读档重建相同定义。已开始的战役
不能通过普通客户端命令修改开局设置。相同新建请求重试须匹配规范化配置。

## 新闻与剧情

`LocalSession.view` 返回由授权历史投影生成的 `experience`。
按页读取所有已授权历史（每页最多500条），使用真实全局 sequence
加规则ID形成稳定记录ID；过滤后序号可能稀疏。重建而非仅推进游标，
因此此前不可见、后来依法公开的历史不会因为旧游标被漏过。
模板以 textContent/文本节点呈现；不解释HTML。

底部战地通讯、展开新闻档案、已读状态及剧情弹窗使用现有本机令牌。
`/api/action` 新增 `local.news_read` / `local.event_ack`，只接收
recordId，并检查该记录当前在本角色授权的档案内。确认事件同时标记
已读，普通新闻不能确认。重复同一标记为无副作用；元信息操作不推进
时钟，不创建引擎结算，不写入引擎命令收据。
故事内容由实际事件触发；当前事件确认不提供剧情选项或规则命令。
正式剧本可后续编写更长的新闻文本和更多合法规则。

## 旧档与原子持久化

沿用 schemaVersion 1 的本机 envelope，新增可选 `experience`:
`schema, definitionDigest, launch, readIds, acknowledgedIds`。
保存仍由原 localSaveStore 同目录临时文件及原子 rename 完成；
不创建独立新闻状态文件，不同步修改多个文件。标记只保留稳定ID，
新闻内容来自真实授权历史。世界状态继续由 WorldKernel 持有，
所有角色、任务、领土、军备与战斗请求均不由体验模块重新初始化。

无元信息的 v0.0.24 旧档保留原 contentDigest；加载不写盘。
第一次阅读操作可创建元信息，仍保留原世界状态。元信息定义摘要
不匹配时保守拒绝加载，而非自动迁移。这是候选阶段采用的技术选择，
未来可设计显式版本迁移。摘要是兼容性检查，并非签名或反作弊。
备份和回溯整个原子 envelope 可同时回溯世界及阅读标记。
没有额外时间线ID：当前本机保存的是完整封套，而不是异步跨服务流。
不宣称多人账号认证、跨文件事务或恶意本机文件的完整防护。

## 恢复流程

真实 commander.status（normal/awaiting/out）、当前派系 crisis、
recoveryUntil、邀请 ready/expiresAt、当前合法 recovery missions
决定面板显示。危机不自动退出；待援时可检查邀请、执行救援或等待，
没有邀请不自动出局。接受必须走引擎 invitation.accept；未解锁邀请
不可提前接受，救援通过既有 battle.claim/start/settle。恢复复用
Actor、原个人资产与代理关系。超时出局由内核判定，战役状态单独显示。
旧 `strategic` 历史受众格式没有变化，未回填未授权危机历史；
当前危机状态只在本派系投影中增加 status 字段。
恢复测试使用临时中立规则包，不把强制灾难写入发行演习。

## 验收边界

修改前原335项测试和内容检查通过。新增18项真实本机/内核集成
测试；其中历史分页测试使用合成投影以覆盖530条与晚公开情况，
实际救援测试使用临时数据包及真实战斗命令。另以原v0.0.24代码
生成带有已签发战斗的旧档，新版加载保持字节不变，阅读标记写入
后世界状态仍完全相同。浏览器脚本进行语法检查；当前环境管理策略
阻止 Chromium 导航，包括转发测试入口，未完成真实浏览器交互验收。
没有实际用户电脑、VERA20K实机、生产联网或大型长期战役性能验收。
新闻全量重建适用于当前有界本机演习，长期性能待单独验证。
正式 YR 剧本暂不迁移或扩写，旧地图与旧战术适配器保持不变。
