# OpenWDT-X · Autonomy Pilot 0.1
## 战略卡授权与自主势力治理 · 集成规范

### 1. 版本与验收
本版基于已恢复的 Operations Pilot 0.1 参考内核（源自 v0.0.24），保留原经济、区域保障、战术支援、城市完整度和治理规则，不是完整 v0.0.30 正式游戏。
Node.js >=22；无新增第三方依赖。Node v22.16.0 实测 `npm test` 317/317（旧287项、新30项）。`npm start` 为真实 WorldKernel 多周期演示；`npm run operations`、`npm run regional`、`npm run economy` 保留之前演示。

### 2. 设施付费授权
在 facilities.json 的设施模板 effects 增加：
```json
{
  "type": "authorization",
  "itemId": "city-strike",
  "poolId": "production-fund",
  "cost": 40,
  "chargeTicks": 2,
  "holdLimit": 1
}
```
itemId 必须为 economy.items 中定义的战略卡，poolId 为已定义的有限资产池；cost 正整数。该效果复用设施原 charge 字段，同一模板只允许一个 authorization，且不能与既有 ability 效果同时存在。可以与 income、stock、radar、command 等其他合法效果组合。
充能依赖实际世界周期、设施正常运营、控制权有效、完成维护且城市完整度至少80；不使用真实时钟。暂停/受损时不增加充能；已储存的部分充能在城市受损时保留，设施停用、被毁或易手依原规则清零。建成/恢复或领取的当周期不进行授权充能，从下一周期开始。
满充后，支付费用并从指定有限池转入一张卡；同一个设施的个人和公共领取共享充能，领取后清零。余额不足、池空、持有达到上限、目标设施不受控等情况拒绝，无部分扣款或消耗。卡片领取后仍是正常账户资产，不因生产设施损失而删除。
holdLimit 是该授权渠道对目标账户当前持卡量的采购限制，不是全局卡片上限；任务奖励、其他授权模板及合法资产转移沿用原有规则。若需要全局硬上限，应在后续版本统一约束所有入账路径，而不是偷偷销毁资产。

### 3. 命令、账户、界面
个人授权：`facility.authorize_card`，参数 `{actorId,facilityId,actionId}`；认证正常人类，限己方设施，从个人钱包支付，卡归个人。
公共授权：`facility.authorize_public_card`，参数 `{factionId,facilityId,actionId}`；受信 operator 或通过既有 proposal.create/vote/execute 审议的公共行动，卡和资金来自对应势力账户。普通 actor 无直接公共支出权限，规则脚本不能直接执行该命令。
公共城市维修：`city.public_repair`，参数 `{factionId,siteId,points,actionId}`。
公共城市卡：`city.public_use_card`，参数 `{factionId,siteId,cardId,actionId}`。
二者复用 Operations Pilot 的完整度修改逻辑、目标权限和账本结算，公共维修仅允许本势力城市，打击仅允许敌对控制的城市。不改变控制权/WP，不推进独立世界周期。公共操作需治理或受信 operator，个人 city.repair/use_card 保持旧语义。
playerView(actorId).cardAuthorizations 为当前所属势力的授权设施列表，personal/public 子对象显示 facilityId、itemId、cost、charge、chargeTicks、holdLimit、held、ready、available。available 是当前即时可领条件，不代表公共审批已经通过。所有条件在实际签发时重检。
新事件 facility.card_authorized、原 city.integrity_changed 写入原历史及存档；启用 restricted strategic journal 时，个人采购仅本人可见，公共采购仅所属势力可见，公共城市效果对行动方及受影响方可见。无战略日志的旧包依然使用原本受信本地接口。
actionId 防止跨命令 ID 重复消耗，原命令回执保证同一命令 ID 幂等。资金和卡片移动、charge、事件、存档同事务提交；失败回滚。读档核查授权事件和两笔精确账本记录、历史取得时的持有量限制和冷却间隔，以及当前充能的时间上界。这是内核一致性验证，不是密码学防篡改或完整重演全部历史权限。

### 4. BOT 自主治理
在 governance.json 选择启用：
```json
{
  "autonomy": {
    "maxProposalsPerTick": 2,
    "cooldownTicks": 2,
    "reserveFunds": 25,
    "repairBelow": 80,
    "buildTemplates": {"command-post": 80},
    "allowCardAuthorization": true,
    "allowCardUse": true
  }
}
```
buildTemplates 指定候选设施模板及1–100优先级，最多32种，且启用建设时必须有 publicProjects；为空则不自主建造。repairBelow 为修复目标阈值1–100，仍受城市每次维修上限及实际成本约束。其他参数为每周期最多新提案数、同势力新提案间隔、付费行动后最低金库余额及卡片授权/使用开关。
仅正常势力的有效 BOT 代表可自主发起提案：须仍为代表、具备官员经验、非玩家副手、非傀儡占位势力。真人代表不会被接管；普通 BOT 战斗模拟配置与战略代表权限独立。规划后只进入既有提案队列，不直接建设、不直接付费、不绕过票权和投票。下一世界周期由既有治理模块投票、批准和执行；真人席位只由真人操作，若 BOT 票权本身达到严格过半则可依原治理规则通过。正常人类也可提出公共授权、公共维修、公共战略卡使用提案。
当前五类候选行动：
- facility.build：受控、空闲、健康且兼容的战区；已存在未摧毁的同类设施时不重复建造；偏好临近已知敌对区域的候选战区。
- facility.restore：恢复健康战区中的己方停用设施，检查恢复和维护费用。
- city.public_repair：优先修复有有效或停用设施的受损己方城市至设定阈值。
- facility.authorize_public_card：设施满充、金库可支付且持有量/池余额满足。
- city.public_use_card：有卡时修复己方设施所在城市，或打击已通过本势力直接情报确认的敌对城市。敌方完整度采用最近一周期的直接观察，不使用隐藏实时完整度；对跨80/50阈值的游戏效果给予优先分。暂不使用盟友情报转发或独立侦察报告来选择打击目标。
规划使用确定性评分、稳定排序及确定性ID，不调用 LLM。优先城市修复、停用设施恢复、战略卡使用、授权、建设；分数可能因阈值和模板优先级而调整。每个势力存在尚未结束的提案时不新增自动提案，按历史提案间隔限流；全球仍遵守既有投票、执行、项目及记录容量。BOT 出资使用公共账本，不创造私人钱包。执行时重新检查代表权限和最低预算，不能支付则关闭，已托管的个人工程捐款按原机制返还。reserveFunds 只保证该自动付费行动执行时的剩余余额，不是为后续维护和战斗建立独立锁定预算。
规则默认关闭，不改变未启用自治政策的旧剧本。可在单机和合作使用；未实现PVP。

### 5. 实际演示及测试
例子从 Operations Pilot 测试场景派生。为展示授权暂时在 refinery 附加紧急维修授权、把 mind-array 的原能力替换成战略卡授权；此处仅是测试配置，不要求正式尤里剧本照搬。示例为虚构战区，没有现实国家边界含义。
个人示例：120 C、卡0、池3；两个周期后满充，支付20 C，钱包100 C、卡1、池2，充能清零。
独立 BOT 示例：初始公共金库400 C；第1周期提出80 C指挥设施工程；第2周期投票通过开工；第3周期提出40 C战略卡授权；第4周期设施运营且领卡；第5周期提出公共战略卡使用；第6周期目标完整度100→75、消耗1张卡，归属不变；第7/8周期再提出/完成授权。第8周期金库180 C（包括维护支出）。另一场景中，己方城市75→80，投票通过后实际扣除公共金库10 C。
测试包括原有287项以及新增30项：充能/同周期重复充能、余额/库存/上限、个人公共账户隔离、重复命令和动作、设施损失、实际审批和拒绝、真人投票保留、代表变更、预算变化、敌方隐藏情报、存档审计、确定性多周期、落盘失败回滚、受限日志等。
运行记录：autonomy-demo-output.txt、test-results-autonomy.txt。

### 6. 合并与限制
源码包为可独立运行的累积参考内核。新增 integration/operations-pilot-0.1-to-autonomy-0.1.patch 针对原 Operations Pilot 0.1，经 git apply --check、实际应用与文件比对验证；依序保留旧补丁，不应直接套用到未知 v0.0.30 工作树。
本轮新增内容规则需要新的内容版本，contentDigest 继续拒绝无声修改历史剧本；未提供旧存档跨包迁移。
本版不是正式 UI/VERA20K 联调验收。还未接入 BOT 自主购买付费战术选项对模拟胜率的兑现、战略卡更多通用效果、包内受控 Scripts、正式 RP 消费与重置 UI，以及完整教程。策略评分、冷却、预算、维护和有限池需长期平衡测试，历史提案/事件/账本均有原内核容量限制，不保证无限运行。完整 v0.0.30 与部分 Vanguard 历史附件仍不可用，正式集成前需要从旧下载恢复对应仓库。下一阶段应优先做正式主循环和适配器的端到端验收，而不是继续无限增加平行系统。
