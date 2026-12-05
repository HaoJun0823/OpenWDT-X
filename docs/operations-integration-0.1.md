# OpenWDT-X · Operations Pilot 0.1
## 战术支援采购、关键城市与战略卡 · 增量集成说明

### 1. 版本边界
本版基于已恢复的 Regional Pilot 0.1 参考内核（源自 v0.0.24），不覆盖或冒充完整 v0.0.30 游戏。保持资金 C、卡片、RP、XP、WP 的既有语义；不新增物流、人口、物资或逐建筑耐久。
`npm test`：287/287（原 265 + 新 22）；Node.js 22.16.0，零新增第三方依赖。`npm start` 运行真实 WorldKernel 演示。原区域及经济演示仍可通过 `npm run regional`、`npm run economy` 运行。

### 2. 战术支援购买
启用 `economy.json.cardRules.tactical`（完整样例见 `examples/operations-rules.json` 的 tactical 字段）。
- profiles 按已有 war profile ID 定义 startingCredits、techLevel、maxCredits、maxTech、maxUnits。基础科技是否足以完成战斗，由游戏包作者和实际适配器负责验证。
- options：每项含 id、profileIds、arsenalIds、prices（base/normal/remote，null 代表不可购）、hubTemplates（可为空，非空必须覆盖目标且有效）及 effect。
- effect.kind 为 credits/tech/units；对应 amount/level/unitId+count。多个科技项不能同时购买。额外单位按包内 ID 汇总，选项 ID 不可重复，资金卡与购买的开局资金共用上限。
- 设施覆盖使用 Regional Pilot 的邻接距离与所属势力，只有健康且运营中的自有设施提供高级区域保障。样例临时用 refinery/command-post 作为支援提供者；正式包应分别配置对应的经济、科技、军备设施。

`WorldKernel.quoteDeployment(actorId, missionId)` 除原 fee/regional 外，启用时增加 tactical.baseline、options、alternatives。alternatives 展示持有的兼容 MCV 卡军备选项。`playerView(actorId).missions[].tactical` 为受限任务投影；显示价格不等于资格检查，实际签发时重新验证。
`battle.claim.args.optionIds` 接收包内选项 ID 数组（最多8项），与 cardIds 或原 MCV 参数组合。报价不能由客户端传入。签发后：
- `request.tactical` 包含最终 startingCredits、techLevel、units、extraFee 和 purchases（含冻结价格与设施 ID/距离）。
- `request.economy.cards.deploymentFee` 是基础区域费用 + 额外采购费用的总额；并非另一笔费。旧字段 `startingCredits` 仍仅指卡片奖励，战术配置中的 startingCredits 是最终值，未来适配器不得再叠加一次。
- 同一个 deployment escrow 预留总价；开战前取消/过期按已有机制退款；确认开始后一次性消耗。旧报价冻结，不追缴设施变化的差价；原有战斗资格与特色军备失效规则仍然适用。
- mock/simulated 的已配置 profile 可生成战术配置（BOT 仅基础配置，无自主付费购买）。external 模式不生成此配置，拒绝非空 optionIds，保持旧军备/支援卡的外部能力限制。不伪造 VERA20K 执行成功。配置写入 requestDigest，实际游戏加载与能力协议仍待实机整合。

### 3. 城市完整度
启用 `economy.json.cardRules.cities`：
```json
{
  "sites": {"supply-city": 100, "enemy-city": 100},
  "cards": {
    "city-strike": {"delta": -25, "target": "hostile"},
    "emergency-repair": {"delta": 25, "target": "owned"}
  },
  "repairCostPerPoint": 2,
  "maxRepairPerAction": 25
}
```
site ID 来自 war.json.sites；仅陆地区域可作为关键城市，最多一个城市/战区。未选中的普通战区按100健康处理，不产生额外状态。城市状态存于 war.cities，以 regionId 为键；战区控制权变化不会重置完整度。

本轮试验采用固定三档（不是最终平衡承诺）：

| 完整度 | 经济与卡片生产 | 区域基地保障/高级能力 |
|---|---|---|
| 80–100 | 原始产量 | 正常 |
| 50–79 | 50%，向下取整 | 暂停 |
| 0–49 | 0 | 暂停 |

建筑本身的生命周期（building/active/disabled/destroyed）与城市损伤分开。维护仍照原规则收费；设施完好但城市受损时，部分生产及能力受限。城市修复不会自动修好已经摧毁或因欠费停用的建筑。修复至80后，仍有效的设施自动恢复能力。其他健康保障设施可以继续覆盖同一目标。城市伤害不改变 WP、控制权或战斗结果；原有战略路线/控制状态维持各自生命周期，本轮不追溯撤销所有已授权战略行动。

### 4. 战略卡与维修
`city.use_card`：认证正常人类指挥官，参数 `{actorId,siteId,cardId,actionId}`。使用个人持有卡，扣一张到既有 sink。
- 负 delta 仅允许敌对势力控制的城市；不限邻接和区域保障距离。不自动占领。友方、中立或无主目标拒绝。
- 正 delta 仅允许本势力拥有的城市。完整度限制 0–100；无变化时拒绝且不扣卡。
`city.repair`：参数 `{actorId,siteId,points,actionId}`，仅本势力关键城市；按实际修复点数用个人资金支付。超出单次上限或剩余缺口时拒绝。试验决策：个人自愿即时维修不赋予产权或票权，不动用公共金库，不代替公共工程集体建设。
两类命令均不单独推进世界周期；不允许规则脚本直接调用。重复命令 ID 返回旧回执；新命令 ID 复用 actionId 会拒绝。余额/权限失败或持久化失败均回滚资产、城市和事件。每次提交/读档重放城市完整度事件并与账本逐项对照（非密码学反作弊）。`city.integrity_changed` 为结构化历史事件；受限战略日志按事件受众投影。
`playerView().cities` 展示已知地点、完整度和情报是否陈旧。当前未获确认的城市完整度为 null；历史确认情报保留旧快照并标记 stale，不从隐藏的当前状态补值。受信本地 snapshot 仍可查看全局。

### 5. 本轮实际演示
`examples/operations-scenario.mjs` 从区域试验剧本生成数据，不是正式 YR 教程。
- 120 C 钱包：25 C 基地部署 +16 C 额外2000战术资金 +10 C 高级科技 +20 C 三单位支援 =71 C，剩49 C；未开战取消恢复120 C。
- 再次签发并确认开战，模拟战败奖励20 C，剩69 C，推进1周期。
- 敌方关键城市100→75，卡片2→1，领土仍属原势力。示例随后用受信测试命令改变控制权，损伤保留，再由新主人维修5点，花10 C。
- 独立的受损友方保障中心试验：75完整度、常规报价45 C、高级科技不可买、单周期收入25 C；花10 C 修至80，恢复25 C基地报价和高级科技购买资格。
以上输出来自真实内核，见 operations-demo-output.txt。

### 6. 集成步骤与限制
源码包独立运行。`integration/regional-pilot-0.1-to-operations-0.1.patch` 针对未修改的 Regional Pilot 0.1 源码；已在原始副本执行 git apply --check 和实际 apply 后比对修改文件。旧的两段补丁保留，按版本顺序应用；不要盲目套到 v0.0.30。
启用新规则时使用新内容版本；现有 contentDigest 拒绝无声修改旧剧本/存档，不提供自动迁移。未启用的旧包原样运行。正式集成仍需恢复 v0.0.30 与 Vanguard 的完整工作区，接入同一正式 UI、真实适配器能力、RP 研究消费，并做全地图长期性能和平衡测试。
战略卡可以复用已有设施 stock 产出和有限公共卡片池/授权转移。独立的付费领取、专属冷却与持有上限仍待实现；本版不声称这些功能完成。BOT 继续沿用基础报价，不会主动购买高级支援、决定战略卡使用、维修或提出公共工程。下一步优先实现这些决策与战略卡生产授权，再进行综合实机验收。
