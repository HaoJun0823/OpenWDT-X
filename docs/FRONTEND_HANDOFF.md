
# OpenWDT-X v0.0.10 — 前端 / 本机适配分工

## 当前分工

本轮实现 Web 剧本库、战役简报、剧本数据包与最小本地内容加载 API。
核心世界结算引擎和 `packages/adapters/vera20k/` 保持 v0.0.9 原样。
用户电脑里的另一个 AI 可以独立完成 VERA20K 实际验证、参数映射和
真实结果恢复。不要要求浏览器直接执行本地游戏，也不要把外部程序
命令混入剧本数据。无 LLM 运行依赖。

## 前端依赖的 API

| 路径 | 用途 |
| --- | --- |
| GET /api/scenarios | `{schemaVersion:1,packages:[...]}`，包名/版本、主题、阵营、简报翻译键、默认指挥官、真实规则导出的初始/预备战线 |
| GET /api/planets | `{active,items}`；保留兼容路由名。每项是可进入的剧本预设，增加 packageId/packageVersion/scenarioVersion/themeId/executionBackend/planet |
| POST /api/planet | 选择 preset ID（body.planet），返回 campaignId |
| GET /api/map?atlas=009&planet=<preset> | 匿名战区的矢量显示包，带当前剧本自己的节点；共享地球 LOD 细节 URL |
| GET /api/locales/en, /api/locales/zh-CN | 通用 UI + 所有已安装包的翻译 |
| GET /api/dashboard?player=<id> | 当前世界状态、角色、任务、命令、战报、执行方式 |
| POST /api/battles | 领取任务，服务端决定并快照执行适配器 |
| POST /api/battles/:id/mock-run | 仅模拟测试任务 |
| POST /api/battles/:id/vera-run | 已有实验真实任务启动接口 |
| GET /api/battles/:id/vera-status | 已有实验运行状态轮询 |
| GET/POST /api/settings | 本地运行设置 |
| POST /api/vera/probe | 已有 VERA20K 兼容性探测 |

现有 POST 接口使用本地会话令牌、同源检查和 campaignId 一致性检查
（具体适用范围见 server 实现）。仍是仅监听 loopback 的可信本地原型，
不具备公网授权、安全的多人结果验证或通用模组执行沙箱。

## 交接给适配侧的建议

- 用户提供的 VERA20K 0.4.4 CLI 参考在
  `docs/reference/vera20k-launcher-cli-0.4.4.md`。
- 当前实现及真实游戏未验收的限制见 `docs/VERA20K_ADAPTER.md`。
- 本地适配侧自行验证实际二进制的 version/probe/random-map/spawn
  契约，保持服务端发放任务与战果结算边界；不要让 Web 前端信任
  直接提交的胜利字段。
- 建议共同定义 BattleProfile/MapSource/FactionBinding 的数据结构
  后，再让前端展示和编辑资金、科技、敌我编成、地图和难度。
  本轮没有将未获双方确认的参数伪装成可执行功能。
- 任何未来联机、Mod、RA2/YR 模式和战果验证都需能力协商。
  目前实验 VERA 适配仍受 v009 的范围限制，未增加真实对局测试。
- 如果更改接口字段，更新此文档与前端测试；保留已发行预设 ID、
  地图版本和存档兼容性，避免另一侧协作时不必要的破坏。


## v0.0.11

共享 Mod 资源存放在 `content/mods/<backend-id>/<mod-id>/payload/`；
同目录 manifest.json 注册名称与版本，剧本以 modRefs 引用。
包加载器仅报告资源存在性/版本状态，不验证内容或运行 Mod。
实际 -mod 参数与安全启动方式仍由本机适配侧实现。
`GET /api/scenarios` 增加 mods 与 eventNoticeCount；
`GET /api/dashboard` 增加 eventNotices（只读）。
不改变 /api/battles、VERA20K 调用、模拟结果或核心规则引擎。


## v0.0.12

`GET /api/news` 提供只读新闻分页。dashboard 的任务增加 briefing 字段（真实模板与当前节点加成）。Web 根据既有 settlement 展示回执，实际启动、结果协议、核心结算不变。后续战术配置仍待双方约定。


## v0.0.13

主菜单新增命名战役创建、载入、历史只读 API。dashboard 增加 saveId/saveName/campaignParameters；每场任务的贡献倍率可能因双方战略强度而不同。已有 battle configSnapshot 和 settlement 字段不改。外部 VERA20K 适配器及地图渲染均保持 v0.0.12。战略难度不等于战术 AIDifficulty。请勿把战略强度直接传成任意游戏参数。详见 CAMPAIGN_MANAGEMENT.md。


## v0.0.14

新增 YR 内容原型（yr-solo，三战略阵营 allied/soviet/yuri）。
`/api/scenarios` 的包描述增加 edition、initialControl。现有
BattleRequest/settlement、VERA20K 调用和规则引擎未修改。
实际 YR 侧别映射、Mod 与战术参数仍由本机适配侧确认。


## v0.0.15

Faction relations, command roster and bounded virtual actions are core-side
strategic features. Existing external battle request/result and VERA20K
adapter files unchanged. Virtual actors never invoke the external backend.
Only trusted internal simulation uses trustClass=simulated; keep existing
HTTP and human result checks. Actual tactical faction mapping remains pending.
