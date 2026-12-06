# OpenWDT-X — COMMANDS.md
世界指令与数据驱动规则 · Draft 0.1

**状态：设计规范，尚未实现。** 配套 CORE.md。无 LLM、无任意代码执行依赖。

## 1. 原则

Command = 操作请求；Event = 已发生且持久化的事实；Rule = 触发器、条件、命令组合。

```text
Event → Trigger → Condition → Command → Transaction → Event
```

剧本、运营者和未来授权工具共用同一个命令处理器。玩家使用领取任务、提交结果等业务接口，不拥有世界管理指令权限。

## 2. 命令格式

```json
{
  "commandId": "cmd-0001",
  "type": "news.publish",
  "args": {
    "messageKey": "news.central-defense",
    "regionId": "central",
    "priority": "normal"
  }
}
```

服务端从认证会话确定 campaignId、actorId、角色与权限；不信任请求自称的来源。内部规则使用独立受限身份和因果 ID。

执行：解析 → 参数校验 → 权限检查 → 状态前置条件 → 原子执行 → 事件及审计。

- commandId 在战役范围唯一；相同身份、相同内容重试返回已有结果；不同内容或身份复用 ID 必须拒绝。
- 校验相关对象 ID 与状态，必要时可传 expectedRevision；普通操作不强制依赖全局版本。
- 统一错误：INVALID_ARGUMENT、FORBIDDEN、NOT_FOUND、CONFLICT、INVALID_STATE、RATE_LIMITED、INTERNAL_ERROR。
- 审计记录命令、操作者、来源、时间、执行结果与关联事件。拒绝亦留下必要记录，敏感数据脱敏。
- 不提供任意 SQL、Shell、JavaScript、Python、文件写入或网络访问能力。

## 3. 初始指令集

| 指令 | 参数要点 | 约束 |
|---|---|---|
| world.pause | 无 | 冻结世界时钟，不阻止合法战斗结算 |
| world.resume | 无 | 恢复时钟 |
| world.advance | ticks | 仅离线，暂停时手动推进 1–10 tick |
| contest.open | regionId, contestId, attackerFactionId, target, initialProgress | 无活跃争夺，进攻方不是地区控制方，ID 不复用 |
| contest.adjust | regionId, contestId, delta | 整数范围校验；达阈值自动占领 |
| contest.close | regionId, contestId, reasonKey | 关闭争夺，不改变归属；相关任务停止领取 |
| region.set_owner | regionId, factionId, reasonKey | 高权限修正，关闭旧争夺，不能伪造战斗胜利 |
| mission.publish | templateId, regionId, contestId, factionId, expiresAtTick, offerId? | 校验引用与适配能力；缺省 ID 从 commandId 确定生成 |
| mission.expire | offerId | 停止招募，不取消合法既有 BattleAttempt |
| order.publish | orderId, scope, criteria, target, expiresAtTick, priority | 创建共同目标；首版统计 wins |
| order.expire | orderId | 结束目标，停止累计 |
| news.publish | messageKey, regionId?, args?, priority | 验证本地化模板及参数 |
| flag.set | key, value | 仅剧本声明的标记，限制类型和大小 |
| campaign.finish | outcome, winnerFactionId?, reasonKey | 结束战役，不再开启任务或改变世界 |

正常占领由核心产生 region.captured；强制修改产生 region.owner_changed。两者不能混同。战役结束后仅允许必要的新闻、审计读取和合法既有对局个人结算。reward.grant 等高权限运营指令后续再增加，必须留资金流水。

## 4. 权限

| 角色 | 能力 |
|---|---|
| Player | 读取状态、领取任务、提交自己的结果 |
| Observer | 只读公开世界、新闻、战区动态 |
| Scenario Rule | 执行剧本权限白名单内的命令 |
| Operator | 发布任务、目标、新闻、调整局势 |
| Administrator | 高风险修正、暂停全局、战役结束和权限管理 |
| Local Owner | 个人离线战役管理权限 |

内部时钟、结算、规则使用独立服务身份。Operator 默认不能任意改地区归属或暂停全局。world.advance 仅离线可用。剧本的高权限命令必须在加载时获授权。

## 5. 事件目录

| 事件 | 关键数据 |
|---|---|
| campaign.started | campaignId |
| world.ticked | tick |
| world.paused / world.resumed | tick |
| contest.opened / contest.adjusted / contest.closed | regionId, contestId, progress（适用时） |
| region.captured | regionId, contestId, oldOwner, newOwner |
| region.owner_changed | regionId, oldOwner, newOwner, reasonKey |
| mission.published / mission.expired / mission.closed | offerId, templateId, regionId |
| battle.settled | battleId, playerId, factionId, templateId, regionId, outcome, appliedContestDelta, reward, trustClass |
| order.published / order.completed / order.expired | orderId, progress, target |
| news.published | newsId, messageKey, priority, regionId |
| flag.changed | key, value |
| campaign.finished | outcome, winnerFactionId |

每个事件包含唯一 ID、sequence、tick、UTC 时间、因果 ID。内部事件不是公开数据；公开投影删除私人身份、原始证据与日志。

## 6. 规则格式

首版支持 JSON 声明式规则：trigger、when、policy、commands、可选 priority。

- 条件采用 all 组合与白名单字段；运算 eq、neq、gt、gte、lt、lte、in、exists。禁止任意表达式或代码。
- event.* 为不可变事件数据；state.* 为规则处理时的权威状态。缺失字段普通比较返回 false，exists 可显式判断。
- when.all 为空表示无额外条件。
- 命令参数首版使用固定 JSON 值；反复发布任务可省略 offerId，避免 ID 冲突。
- trigger.everyTicks 只用于 world.ticked，tick 是该值整数倍时匹配。
- once 每场战役只成功执行一次；per_event 每个触发事件最多成功执行一次。
- priority 越大越先执行，同级按 ruleId 排序，默认 0。

### 6.1 战役开始：开放中央战线

```json
{
  "id": "start-central-front",
  "trigger": {"event": "campaign.started"},
  "when": {"all": []},
  "policy": "once",
  "commands": [
    {
      "type": "contest.open",
      "args": {
        "regionId": "central",
        "contestId": "central-front-01",
        "attackerFactionId": "soviet",
        "target": 10000,
        "initialProgress": 3000
      }
    },
    {
      "type": "mission.publish",
      "args": {
        "offerId": "central-defense-01",
        "templateId": "defense-basic",
        "regionId": "central",
        "contestId": "central-front-01",
        "factionId": "allied",
        "expiresAtTick": 120
      }
    },
    {
      "type": "order.publish",
      "args": {
        "orderId": "hold-central-01",
        "scope": {"factionId": "allied"},
        "criteria": {
          "metric": "wins",
          "templateIds": ["defense-basic"],
          "regionIds": ["central"]
        },
        "target": 20,
        "expiresAtTick": 120,
        "priority": 10
      }
    },
    {
      "type": "news.publish",
      "args": {
        "messageKey": "news.central-under-attack",
        "regionId": "central",
        "priority": "high"
      }
    }
  ]
}
```

示例假设剧本已声明地图、阵营、模板与新闻键，并从 tick 0 开始。数值为小规模原型测试值，而非公开战争最终平衡。

### 6.2 敌方持续施压

```json
{
  "id": "central-hostile-pressure",
  "trigger": {"event": "world.ticked", "everyTicks": 10},
  "when": {
    "all": [
      {"path": "state.regions.central.contest.id", "op": "eq", "value": "central-front-01"}
    ]
  },
  "policy": "per_event",
  "commands": [
    {
      "type": "contest.adjust",
      "args": {"regionId": "central", "contestId": "central-front-01", "delta": 500}
    }
  ]
}
```

无复杂战略 AI，战线也会随时间恶化。

### 6.3 地区失守的反馈

```json
{
  "id": "central-lost-news",
  "trigger": {"event": "region.captured"},
  "when": {
    "all": [
      {"path": "event.regionId", "op": "eq", "value": "central"},
      {"path": "event.newOwner", "op": "eq", "value": "soviet"}
    ]
  },
  "policy": "once",
  "commands": [
    {
      "type": "news.publish",
      "args": {"messageKey": "news.central-fallen", "regionId": "central", "priority": "high"}
    },
    {
      "type": "flag.set",
      "args": {"key": "central-fallen", "value": true}
    }
  ]
}
```

### 6.4 共同目标完成：结束防御战

```json
{
  "id": "central-held",
  "trigger": {"event": "order.completed"},
  "when": {
    "all": [
      {"path": "event.orderId", "op": "eq", "value": "hold-central-01"},
      {"path": "state.regions.central.contest.id", "op": "eq", "value": "central-front-01"}
    ]
  },
  "policy": "once",
  "commands": [
    {
      "type": "contest.close",
      "args": {"regionId": "central", "contestId": "central-front-01", "reasonKey": "reason.defense-success"}
    },
    {
      "type": "news.publish",
      "args": {"messageKey": "news.central-held", "regionId": "central", "priority": "high"}
    }
  ]
}
```

以上为规则片段而非完整剧本。完整剧本需处理失守、目标到期、反攻与终局。规则再次检查 contestId，避免旧事件关闭新战线。若后续规则异步处理与后来的状态更新冲突，前置条件阻止过时修改。

## 7. 执行可靠性与防循环

- 业务状态及领域事件原子写入。规则在事件提交后从持久化队列处理，不在原事务内递归触发。
- 原型按每个战役的事件 sequence 及规则优先级串行处理；规则产生的新事件进入队尾。共享业务写入仍依赖事务与状态前置条件。
- 一条规则所有命令和成功标记在同一个事务提交。命令 ID 由 ruleId、eventId、序号稳定生成；once/per_event 标记有唯一约束。
- 条件不满足记录跳过，once 仅在真正成功时标记；确定性业务错误记录失败，不无限重试；暂时性错误有限重试。
- 限制每条规则命令数量、级联深度与每个根事件触发的执行量。初始建议 16 条命令、8 层、32 次规则执行；超限阻断并告警，已提交事实不回滚，不静默丢弃。
- 剧本发布前做 schema、权限、引用、模拟运行校验；可追踪 Event → Rule → Command → Event。
- 首版结算与世界规则按明确的提交顺序处理。如果剧本要求共同目标达到阈值时立即结束争夺，需在同一结算事务中执行受限的终局判定，或在规则完成前冻结该争夺的进一步修改；此类强一致规则作为协议实现阶段的重点验收，不依赖队列处理速度。

## 8. HTTP 边界建议

| 接口 | 用途 |
|---|---|
| GET /campaigns/:id/world | 可缓存公开世界投影 |
| GET /campaigns/:id/missions | 地区、阵营任务列表 |
| GET /campaigns/:id/orders | 共同目标 |
| POST /campaigns/:id/battles | 领取任务，创建 BattleAttempt |
| POST /campaigns/:id/battles/:battleId/result | 结果提交与服务端验证 |
| GET /campaigns/:id/activity?after=... | 公开动态游标分页 |
| GET /campaigns/:id/news | 精选新闻 |
| GET /campaigns/:id/me | 个人数据 |
| POST /campaigns/:id/commands | 授权世界指令 |

这不是最终 API 合同；认证、请求体、错误响应及超时由 PROTOCOL.md 确定。

## 9. 验收

权限拒绝；非法参数拒绝；命令重试不重复生效；一次性规则跨重启不重复；命令组失败不留半完成状态；并发只占领一次；旧战线结果不污染新战线；暂停时仍能合法结算；循环规则被限制；完全无 LLM 条件下运行全部核心测试。

所有指令、阈值及权限角色都是初始设计建议，尚未进行实现测试。
