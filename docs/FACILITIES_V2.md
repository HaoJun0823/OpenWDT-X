# Strategic Facilities V2 · 通用设施系统

> v0.0.22：启用可选战略闭环模块时，远距行动、指挥容量、控制/解放、隐秘任务及历史投影见 [STRATEGIC_V2.md](STRATEGIC_V2.md)。本页保留此前机制契约。

> v0.0.21：新增可选外交、治理与情报模块，见 [GOVERNANCE_V2.md](GOVERNANCE_V2.md)。本页保留此前机制契约。

OpenWDT-X v0.0.20
上位设计：`docs/design/v2.3/M04-Economy-Arsenal-and-Facilities.md`
依赖：`KERNEL_V2.md`、`WAR_V2.md`、`DIRECTOR_V2.md`、`ECONOMY_V2.md`。

## 1. 本轮范围

新增 `packages/core/v2/facilities.mjs`，把设施、建设许可、周期维护、
有限生产、军备解锁和充能事件纳入同一权威事务。仍然通用引擎优先，
正式剧本最后制作，不修改旧Web、旧核心、共享地图、任何旧剧本、
Mock适配器或VERA20K桥接器。没有新增运行时依赖。

启用方式：V2 manifest.files 可选增加 `"facilities":"facilities.json"`，
必须有 war 和 economy 模块，director 仍为可选。未启用设施的旧包
保留原资金、库存和战斗语义；新定义的内容摘要不同，不直接迁移旧存档。
测试包：`tests/fixtures/facilities-v2/`。七个模板均为虚构中立测试数据，
不是正式YR剧情或最终平衡参数。

当前是独立战略核心，尚未接入新版Web与正式联网。
已经实现设施操作与经济闭环、许可与使用权、实际战斗签发的抽象能力冻结。
未实现真实特色武器映射、额外行动容量的使用、情报遮蔽、远程路线调度、
实际传送和心灵控制效果。它们可以复用本轮的结构化效果查询和规则事件，
不得把本轮的效果ID当成已验证的外部游戏能力。

## 2. 数据契约

`facilities.json` 包含：

| 字段 | 用途 |
| --- | --- |
| maxActive | 同时占用战区的设施上限，含建设中/停用 |
| maxRecords | 历史设施记录总上限，含摧毁 |
| maxShares | 历史使用授权记录总上限 |
| templates | 设施定义与固定效果 |
| placements | 初始设施ID、区域、模板、状态及是否授予建造许可 |
| permits | 初始派系ID到可建造模板ID列表 |

示例（测试配置）：

```json
{
  "id":"special-factory",
  "domains":["land"],
  "buildArsenalIds":[],
  "requiresPermit":true,
  "buildCost":100,
  "buildTicks":3,
  "maintenance":10,
  "restoreCost":20,
  "acceleration":{"costPerTick":10,"maxTicks":1},
  "capture":"disable",
  "effects":[
    {
      "type":"unlock",
      "capabilityId":"fortress-defense",
      "profileIds":["land-random"],
      "arsenalIds":["blue-kit","red-kit"]
    },
    {
      "type":"stock",
      "poolId":"production-fund",
      "itemId":"red-mcv",
      "amount":1
    }
  ]
}
```

domains 是非空的 land/water 列表。buildArsenalIds 为空表示无军备体系
建造限制，否则要求当前派系基础体系匹配。requiresPermit 指定是否需
独立建厂许可。buildTicks 至少1，acceleration.maxTicks 小于总建设周期，
costPerTick 在允许加速时必须大于0。capture 为 disable 或 destroy。
效果类型、字段、池/物品/profile/军备引用严格验证，不读取脚本、
任意文件路径或外部命令。每模板最多12项效果；同类型重复输出
和同一模板多项充能能力受校验限制。充能能力ID跨模板唯一。

初始 placement 示例：

```json
{
  "id":"original-factory",
  "templateId":"special-factory",
  "regionId":"zone-b",
  "status":"active",
  "grantPermitOnControl":true
}
```

初始所有者从实际Region.ownerFactionId派生，不另存作者定义的矛盾所有权。
初始状态仅 active/disabled；无主区不能有 active 设施。
初始设施可以是剧本预置、无须消耗开局建设费用。
grantPermitOnControl 是原始地点特性，只能由 placement 定义；
正常新建的设施不会自行授予建造许可。
关键地点site和设施是独立概念，同一区可存在关键地点与一座设施。

## 3. 建设、维护与接收

状态：building、active、disabled、destroyed。未摧毁记录占一个战区位置，
摧毁记录保留历史，允许在该战区使用新ID重建。
每一时刻每区最多一座未摧毁设施。必须由实际控制派系出资，不得由
其他派系直接在其区域施工。所有资金经 `spendFunds`/`transferAsset`
进入原经济账本，使用同一派系公共余额。创建、加速、恢复均不额外推进时间。

建设时支付全额建造成本（进入sink），剩余周期随世界周期递减。
加速额外花费 ticks × costPerTick，累计不超过模板上限，
不得把剩余周期直接减至0。投资不可回收，不设第二套建设托管账户。
自然建成发出 facility.completed；如果维护资金不足，建成即停用。
建成这一周期没有生产或充能，下一周期开始参与维护/运行。

运行周期：world.ticked 规则先执行，随后设施维护/生产，再进行
动态战线与BOT调度；如果世界规则已结束战役，则不执行设施阶段。
每一活动设施按稳定设施ID顺序结算维护，余额不足即停用并清空充能，
不透支、不自动重启。所有维护完成后才处理有限产出，同周期收入
不反过来弥补此前不足的维护。停止中的设施不产出、不充能、不提供能力。
受信恢复需真实控制权、disabled状态及足够恢复费和至少下一次维护费；
恢复费即时支付，后续周期正常支付维护，不提前发放产出。
显式停用、恢复、建设等行政操作不推进时间，可在本机暂停期间进行；
暂停的周期不会产出或充能。

region.ownerFactionId 是唯一权威所有权。所有权变化在同一事务中：
- 已完成普通设施换控制者后停用，需新控制者恢复。
- capture=destroy 的特殊设施及易主未完工设施变为destroyed。
- 无主区域的保留设施disabled且ownerFactionId=null。
- 充能清零，旧方立即失去持续能力，旧共享授权失效。
- 新控制者可按原始地点 grantPermitOnControl 取得许可（未被摧毁时）。
- 既有合法建造许可不因失去原厂或阵营变更消失；建造资格仍需满足模板限制。
  许可证仅用于施工，已完成的普通设施恢复只要求实际控制及费用，
  不要求新控制者重新取得建造许可。特殊不可接收设施应配置destroy。
- 派系正式终止时，公共资产按既有继承政策处理，不退还历史建设/维护费。

主动摧毁同样清空剩余工期和充能，不退款。损毁修复目前采用新ID重建，
不存在免费复活旧destroyed记录。

## 4. 产出与公共军备库存

启用设施后，现有Faction对象增加 `stock` 公共库存字段；
初始为空，新建派系同样为空。初始库存可通过剧本受信经济转移配置。
Actor.stock 仍是独立个人库存；BOT仍无钱包/库存。

炼油基地 `income` 从指定有限pool向实际控制派系支付最多amount资金。
工厂 `stock` 从指定有限pool向控制派系库存转移最多amount物品。
来源余额不足时部分生产或零生产，不凭空增发。产出停止不自动关闭工厂的
持续解锁；持续解锁取决于有效运行而非某件消耗品是否还有库存。
所有支出、产出、公共库存分配及继承纳入同一复式流水校验。
无自动个人分配、税率、市场、产业链或无限生产。
受信 `economy.transfer` 可合法分配公共库存给真人，正式玩家交易/
公共预算审批将在治理模块建立。公共库存不能直接作为个人MCV使用。
派系解散且有继承方，公共库存随公共余额转移；无继承方冻结在旧记录，
不会发给个人。保留个人库存、军衔和代理归属的原规则不变。

## 5. 军备能力、使用共享与建设许可

区分四件事：基础军备体系、现有有效工厂、独立使用授权和建造许可。
`unlock` 效果提供抽象capabilityId，仅对其profileIds与arsenalIds兼容的
战斗配置生效。实际控制并运行该设施的派系拥有使用能力，不需每场消耗
库存中的特殊武器。跨体系MCV仍从独立个人库存预留和消费。

`facility.share` 创建显式、限期、绑定单个设施及双方派系/阵营的使用权。
仅有效设施拥有者向合作派系授权（含同阵营），不能给敌对方。
共享提供该设施的兼容unlock，不提供建厂许可、库存、收入、雷达或其他
战略效果。停用时共享暂停提供能力，原授权仍在有效期内则恢复后可继续；
控制者变化、外交资格丢失、阵营变化、设施摧毁、授权到期及终局立即关闭。
重新合作不会自动复活关闭的授权。新控制者需重新建立共享。
grant_permit/revoke_permit 独立授权施工资格；不直接改变已完成工厂运行状态。

签发 mock/simulated BattleRequest 时自动冻结所有当前与所选profile和
最终军备体系兼容的facilityCapabilities。它们只是抽象能力ID，不修改
战斗模拟胜率、战争点、真实战术单位或适配器参数。
若尚未启动的尝试失去其中任一能力，取消该尝试并释放原奖励/MCV预留。
已确认启动的战斗继续使用冻结配置；不因后来失去能力重复消费或改配置，
仍受原有世界目标/外交/参战者失效规则约束。
external路径固定空能力数组，未验证的特色军备不会传给外部后端。
本轮没有修改VERA20K，也不声称特色兵种在真实游戏中已可用。

## 6. 其他战略效果及能力触发

| effect.type | 数据和当前作用 |
| --- | --- |
| income | poolId, amount；有限资金产出 |
| stock | poolId, itemId, amount；有限公共军备产出 |
| unlock | capabilityId, profileIds, arsenalIds；兼容使用能力 |
| radar | radius(0..3), bonus(1..100)；物理邻接范围透明度加成，叠加封顶100 |
| command | capacity；实际有效指挥容量求和 |
| relay | capabilityId；当前有效战略连接标识 |
| ability | abilityId, chargeTicks, radius(0..12), target |

`kernel.facilityEffects(factionId)` 为可信本地纯查询，返回 capabilities、
relays、radar、commandCapacity。只计当前有效设施，军备共享只影响
capabilities。雷达使用现有陆/水物理邻接，不等于已经实现玩家情报遮蔽；
指挥容量尚未乘入代理军衔容量或改变现有调度上限；
中继尚未自动开通跨区攻击或减免费用。

ability 在每一实际付费运行周期累积一次充能，上限chargeTicks。
`facility.activate` 需有效拥有者、充满、有效目标区域、邻接范围及关系条件。
target 为 any/friendly/hostile/unowned；使用后充能清零。
产生结构化 facility.activated 事件，包含设施、能力、控制派系、
发出区域及目标区域ID。规则可匹配事件并执行有限合法指令。
不存在隐式地区占领、远程传送或心灵控制；
本轮触发仅提供通用能力原语，后续治理、外交、战略行动及正式剧本
负责具体效果。未配置对应规则时，激活只消耗充能并记录事件。
不执行任意脚本，不把用户提供的目标直接转换成未验证的战术参数。

## 7. 命令权限与保存

所有设施写命令均为受信operator或内容规则的有限原语，
普通Actor不能自报公共资金权限。后续治理审批调用同一命令层。
公开网络接口尚未实现。

| 命令 | args |
| --- | --- |
| facility.build | facilityId, regionId, templateId, factionId |
| facility.accelerate | facilityId, ticks |
| facility.disable/restore/destroy | facilityId |
| facility.grant_permit/revoke_permit | factionId, templateId |
| facility.share | shareId, facilityId, recipientFactionId, ttl |
| facility.revoke_share | shareId |
| facility.activate | facilityId, targetRegionId |

结构化历史保存建设、完成、停用、恢复、摧毁、权属、许可、授权和触发；
每周期facility.cycle汇总维护、建设完成、停用、实际资金和物品产出。
实际每笔资产移动保存在economy.ledger。history不记录渲染或战术轨迹。
存档保持设施记录、许可、共享期限、充能、周期汇总及公共库存，
重载时验证战区槽位、实际控制、授权、能力冻结、经济回放等不变量。
事务、规则预算及存档失败均整笔回滚；重复命令不重复建设或消费。
沿用既有有界状态/事件/流水/保存容量，未实现长期运营归档优化。

`overview(actorId).facilities` 为可信本地开发全量投影，包含模板、实例、
许可、共享、周期汇总及该Actor所属派系效果。不是未来公网保密视图。

## 8. 验收

```
npm run check
npm run facilities:demo
npm run test:kernel
npm test
```

facilities:demo 使用JSON可信测试命令：共享使用权、周期生产、
转移原厂控制权、恢复原厂、施工第二座工厂、投资加速及后续产出。
世界自动调度仍参与周期。无真实游戏启动，无正式剧情。
新增37项设施测试；V2累计144项，保留73项旧回归，总计217项。
覆盖基础建设及资金失败、维护与有限产出、生产库存分配、捕获及终止、
持久许可异地重建、共享到期及失效、战斗签发/启动冻结、充能与规则、
暂停、存档校验、磁盘回滚、确定性周期，以及真实4,123区域Earth的雷达邻接。
测试环境为Node22 Linux，未实测用户设备、新版Web、正式多人或真实VERA20K。
旧 `npm start` 仍运行原型界面。

下一阶段按M05开发外交、治理和情报：派系职务、提案及加权表决、
受信公共支出审批、协议/合法交易、情报来源与受限投影；
把本轮雷达和共享能力接入。随后补全战略特殊能力与新版UI闭环，
最后制作正式剧本。桥接器仍由本机集成侧处理。
