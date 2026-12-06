# OpenWDT-X — CORE.md
核心设计规范 · Draft 0.1

**状态：设计基线，尚未实现。** 配套 COMMANDS.md、UI.md。具体 HTTP 请求体、数据库迁移和实际游戏调用参数后续在 PROTOCOL.md 确定。

## 1. 项目定位与边界

轻量、数据驱动的持续战役平台。玩家在世界地图上领取任务，通过本地外部游戏完成战斗，结果回流至共同世界，形成历史。

- 核心：地图、剧本、世界状态、任务、战斗实例、全局目标、指令、规则、战报、存档。
- 离线个人战役和在线共享战役复用核心；离线无需联网，实际战斗仍依赖兼容的本地游戏。
- 无 LLM 依赖，不实现 LLM 模块。无复杂战略 AI；敌方压力由剧本规则驱动。
- 不开发战术单位模拟、军队移动、城市建设、科技树、复杂经济外交或内置战术游戏。
- Mock Adapter 仅用于开发测试，不是正式玩法。
- 小队、联盟、聊天、角色养成和公开 PVP 后续实现，不阻塞原型。

## 2. 运行架构

```text
Web UI ── HTTP ── Local Runtime ── Game Adapter ── External Game
                       │
              ┌────────┴────────┐
              │                 │
        Local Campaign     Remote Campaign API
           (offline)           (online)
              │                 │
              └──── Same Core ──┘
```

离线由本地服务运行权威战役；在线由远程服务器掌握唯一权威状态，本地服务负责转发及游戏进程。两种模式共用规则。

建议 TypeScript、Vue、Node.js、HTTP、SQLite 起步。公开大规模服务根据实测选择数据库与部署方式，不假定 SQLite 可以承载所有全球战争负载。核心不依赖浏览器或前端框架。无需 WebSocket。

本地服务绑定回环地址，校验会话及请求来源，仅启动预先注册、用户确认的游戏及合法参数；远程服务器不得任意指定可执行文件、shell 命令或本地路径。

## 3. 内容包

| 类型 | 内容 |
|---|---|
| Map Pack | 地区、名称、显示几何、邻接、标记位置；不包含阵营归属 |
| Scenario Pack | 阵营、初始归属、任务模板、规则、胜负条件 |
| Theme Pack | CSS 令牌、图标、字体和地图样式；不影响世界规则 |
| Adapter | 启动、能力声明和结果解释；代码扩展，非任意远程脚本 |

静态包包含 schemaVersion、id、version，加载时校验结构、引用完整性、数值范围和大小限制。战役固定内容版本；热更新及迁移暂缓。文本优先使用本地化键。

首版地图支持 SVG 路径数据：viewBox、region.path、labelPoint、neighbors。现实或虚构地图共用该模型。后续可支持 GeoJSON、节点地图。禁止执行数据包中的原始 HTML、脚本或任意 SVG 标记；使用校验后的路径生成元素。第三方资产须符合授权。

剧本清单示例（节选）：

```json
{
  "schemaVersion": 1,
  "id": "operation-zero",
  "version": "0.1.0",
  "mapId": "test-continent",
  "themeId": "command-default",
  "adapterId": "mock",
  "factions": ["allied", "soviet"],
  "initialOwners": {"west": "allied", "central": "allied", "east": "soviet"},
  "clock": {"tickSeconds": 60},
  "missionTemplates": "missions.json",
  "rules": "rules.json"
}
```

## 4. 数据模型

| 对象 | 最小字段或职责 |
|---|---|
| Map / RegionDefinition | id, geometry, labelPoint, neighbors, nameKey |
| Scenario | id, version, factions, initialOwners, templates, rules, clock |
| Campaign | id, scenarioVersion, mapVersion, status, tick, revision, flags |
| Faction | id, nameKey, playerJoinable |
| CampaignRegion | regionId, ownerFactionId, contest（可空） |
| Contest | id, attackerFactionId, progress, target；防守方为当前 owner |
| PlayerProfile | id, displayName, callsignId |
| CampaignMembership | campaignId, playerId, factionId, supply, stats |
| MissionTemplate | id, adapterId, objectives, difficulty, rewardPolicy, contributionPolicy |
| MissionOffer | id, templateId, regionId, contestId, factionId, status, expiresAtTick |
| BattleAttempt | id, offerId, playerId, issuedAt, leaseExpiresAt, configSnapshot, status |
| Order | id, scope, criteria, progress, target, status, expiresAtTick, priority |
| Event | id, campaignId, sequence, tick, occurredAt, type, payload, causationId |
| Rule | id, trigger, condition, commands, policy |

UI 使用 Mission / Battle；数据层分别使用 MissionOffer / BattleAttempt，避免混淆可重复领取的任务与一次执行。玩家加入阵营，首版不能随意换阵营。账户身份与公开代号分离；离线无需注册。小队与联盟后续增加成员关系。

## 5. 地区争夺

```json
{
  "regionId": "central",
  "ownerFactionId": "allied",
  "contest": {
    "id": "central-front-01",
    "attackerFactionId": "soviet",
    "progress": 3250,
    "target": 10000
  }
}
```

- 每地区一个控制方，最多同时一条争夺战线；三阵营可以在不同地区同时争夺，同地区三方争夺暂缓。
- 进度为整数，范围 0 至 target，target 大于零。进攻方合格战斗增加进度，防守方减少；失败默认无贡献，允许剧本配置有限失败影响。
- 达到目标时原子修改归属、关闭争夺及相关任务领取、产生 region.captured。归零不自动结束，是否撤退由规则决定。
- 争夺 ID 不复用；旧任务不能影响新战线。新争夺由规则或授权指令创建。
- 敌方压力通过定期 contest.adjust 实现。首版无重复含义的 threat/stability 数值。不自动按邻接扩张。

## 6. 任务与战斗

### 6.1 生命周期

MissionTemplate 描述目标、难度、适配能力及奖励/贡献策略。首版只使用真实后端能可靠判定的目标。

MissionOffer 默认可被全球玩家独立领取，而非全服唯一名额；状态 open / expired / closed。

BattleAttempt 由服务端创建唯一 ID、种子、配置快照、绑定阵营与争夺、内容版本、奖励策略及当前符合条件的 Order ID。每名玩家每场战役最多一个有效未结算对局。

权威状态：issued → settled / aborted / expired / rejected。启动中、运行中、等待结果等属于本地进程状态。崩溃、退出码、取消或无法解析不能直接当作战败。

任务期限使用世界 tick；已领取对局使用独立现实时间租约（例如 2 小时，可配置）。提交与过期按服务器时间及事务顺序判断。暂停世界不延长现实租约。

### 6.2 适配器

最小职责：capabilities、prepare、launch、readResult；具体签名待协议确定。

BattleRequest：battleId、adapterId/version、templateId、seed、参与方、目标、允许的修正项。
BattleResult：battleId、outcome（win/loss/draw/aborted/unknown）、已验证目标、证据引用。客户端不提交任意奖励值或世界进度。

VERA20K / CNC-DTA / Spawner 实际版本的接口、结果格式及能力必须实测，不从本文假定。使用 Mock 打通链路，并尽早验证真实后端。

### 6.3 原子结算

1. 校验身份、battleId、参数快照、期限和证据。
2. 计算个人战绩及资金流水。
3. 仍为原争夺时，计算并应用世界贡献，必要时占领。
4. 更新领取时关联、结算时仍开放且满足条件的共同目标。
5. 同一数据库事务写入结算和领域事件。

同一 battleId 只结算一次；相同结果重试返回已有记录，不同结果不得覆盖。多次并发跨越阈值只占领一次。

原争夺或目标已结束，但结果合法且未超出租约：保留个人奖励、战绩，不倒改世界及旧目标。个人贡献和实际全局进度分开记录。战役结束后仅允许有效的既有对局个人结算。

### 6.4 结果信任

- Local：个人离线自行信任本地。
- Private/Test：明确启用低信任模式；Mock 仅用于开发测试。
- Public：必须符合战役验证策略，例如可信对局服务或授权人工审核。客户端自签名、退出码、JSON 本身不能证明未作弊。

正式公开战争不能让无法验证的结果自动推动世界。公共上线必须通过可信结果、防重复、限流及并发测试。

## 7. 全局命令与资金

Order 独立于 MissionOffer。作用域为整个世界或指定阵营；MVP 只统计符合条件的胜利次数 wins，可按模板和地区过滤。状态 active / completed / expired；完成或到期产生事件。顶部展示可见的最高优先级目标，同优先级按 ID 排序。

个人资金 Supply 为一种资源，首版通过有效战斗获得并保留流水。纵向原型只需要余额与奖励。战前支援和资金消耗需适配器确实支持；不开发复杂交易或商店。

## 8. 世界时钟、规则与胜负

- 逻辑时间采用整数 tick，建议默认 60 秒，剧本可配置。
- 离线可暂停、继续、手动推进；程序关闭期间不推进。是否在外部游戏期间自动暂停后续根据体验决定。
- 在线统一权威时钟，普通玩家不能暂停全局。
- 暂停只冻结 tick 和基于 tick 的期限；有效结果仍可结算，事件规则仍可响应。维护停服是另一种权限操作。
- 初版重启从持久化 tick 继续，不追赶停机时间。
- tick 更新时钟、到期任务和目标，写入 world.ticked 与到期事件。
- 剧本规则通过 campaign.finish 结束战役。重新开始创建新 Campaign。无 LLM 或复杂 AI。

## 9. 事件与反馈

Event 是已发生的事实；Command 是操作请求。权威状态 + 追加领域事件 + 命令审计 + 资金流水即可，不要求完整 Event Sourcing。业务变化与事件原子写入；规则处理可在重启后恢复。

UI 三种投影：
- News：精选总部广播、世界新闻，底部滚动条。
- Activity：真实公开事件，可查询、过滤、定位地图；普通高频战斗可按区域汇总。
- Personal History：自己的所有合法对局、奖励与资金记录。

公开事件只显示允许公开的代号。适配器提供可靠对手数据时才显示具体对手。不得泄露账户、IP 或原始日志；审计记录与公开战况分离。

## 10. 轻量服务器

- 只同步战略世界与任务，不同步战斗单位或帧。
- HTTP 快照、增量活动游标；静态地图、主题按版本缓存。
- 建议快照轮询 30–60 秒，随机抖动，对局期间降频。
- ETag 与版本缓存；公开快照版本可独立于内部 revision。个人数据不进入公共缓存。
- 初版简单数据库事务与明确写入序列。真实负载增加后再采用批量贡献、读模型、数据库扩展等手段，不提前拆微服务。
- 一个逻辑世界不等于一台物理服务器。上述是架构设计，不是并发承载保证。

## 11. Operation Zero 原型验收

三地区、两阵营、一条争夺、一种任务、一个全局目标、一套默认主题。

1. JSON 地图和剧本可加载，离线无需 LLM。
2. Web 可选择地区、查看局势、领取任务；Mock 可测试闭环。
3. 两个客户端连接共享测试战役，领取同一任务但拥有不同 battleId。
4. 结果更新个人、地区、全局目标；重复提交不重复记账。
5. 并发跨阈值只占领一次，旧对局不影响新战线。
6. 剧本自动发布下一阶段任务及新闻；运营者用同一指令体系干预。
7. 暂停、推进、重启恢复正确状态；规则不重复执行。
8. 更换测试地图或主题不修改核心代码。
9. 真实外部适配至少完成一次启动、结果回传和异常处理。

前八项验证核心，第九项验证实际游戏可玩性。公开运营还需可信结果路径与负载测试。

## 12. 未决事项

真实游戏接口、可信结果来源、实际负载边界、任务奖励与世界时钟的体验均待验证。本文的默认数值为原型参数，不是最终游戏平衡；所有具体取舍为可讨论的设计建议。
