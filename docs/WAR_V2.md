# War Kernel V2 — 战线、任务、执行与结算

> v0.0.22：启用可选战略闭环模块时，远距行动、指挥容量、控制/解放、隐秘任务及历史投影见 [STRATEGIC_V2.md](STRATEGIC_V2.md)。本页保留此前机制契约。

> v0.0.21：新增可选外交、治理与情报模块，见 [GOVERNANCE_V2.md](GOVERNANCE_V2.md)。本页保留此前机制契约。

> v0.0.20：启用可选设施模块后的建设、维护、公共库存、持续军备能力、共享授权及充能原语见 [FACILITIES_V2.md](FACILITIES_V2.md)。本页保留此前阶段的机制契约。


> v0.0.19补充：启用可选 economy 模块后，任务奖励、代理收益、MCV预留与消耗、资产流水见 [ECONOMY_V2.md](ECONOMY_V2.md)。本页保留上一阶段机制契约。

> v0.0.18补充：启用可选director模块后，自动生成/调度及代理授权已实现，受信手动模拟仅供未启用director的实验包。新现状见 [DIRECTOR_V2.md](DIRECTOR_V2.md)。本页保留0.0.17战斗契约。

OpenWDT-X v0.0.17
上位设计：docs/design/v2.3/M03-War-Missions-and-Time.md
依赖：docs/KERNEL_V2.md（组织、身份、事务基础）

## 1. 本次范围

通用战斗结算进入 `packages/core/v2/war.mjs`，并接入原V2事务、
规则、组织状态与周期处理。正式剧本、旧Web/HTTP应用、旧核心、地图、
Mock与VERA20K适配器不修改。只使用中立JSON测试包。

目前是可通过模块API和命令行试验的战略内核，不是已完成的新Web战役。
动态战线自动生成、自主BOT决策、玩家代理命令队列、完整经济账本、
设施、治理和情报仍待实现。`battle.simulate` 是受信测试/内部调度原语，
由调用方提供模拟结果；没有自动调度器，不能由普通真人调用。
`external` 是为后续外部结果接入预留的来源标记，不证明真实外部战果
已验证。实际游戏启动、能力探测、资源存在性及结果认证由后续适配层负责。
本版不启动VERA20K、不改变其契约和配置。

## 2. 数据驱动包

V2 manifest.files 可选增加 `"war": "war.json"`。
未声明时，保留v0.0.16的定义、存档和组织核心行为；不自动启用战斗。
声明后，构造WorldKernel时校验战斗定义，并在存档中建立独立war状态。
定义和地图拓扑摘要仍须与保存时完全一致；不能把旧存档直接套上新规则。

中立数据包：`tests/fixtures/war-v2/`。
其中 config/initial/map/rules 复用现有V2语义，war.json 增加：

| 字段 | 用途 |
| --- | --- |
| soloMultiplier | 标准离线真人贡献倍率，测试10 |
| limits.activeContests / activeMissions | 同时开放的战线和任务上限 |
| limits.records | 各战线、任务、战斗的持久记录上限 |
| limits.simulationsPerTick / simulationsPerContest | 内部模拟调用预算 |
| occupationCost | 无主陆地占领的个人资金消耗 |
| profiles | backendId、rulesId、domains、mapSource |
| templates | profileId、胜负平的reward/contribution/experience、allowBot |
| sites | 独立地点ID与所属战区ID |

例：
```json
{
  "id": "standard",
  "profileId": "land-random",
  "reward": {"win":120,"loss":20,"draw":40},
  "contribution": {"win":1,"loss":0,"draw":0},
  "experience": {"win":1,"loss":1,"draw":1},
  "allowBot": true
}
```
数值皆为测试配置，奖励和经验不乘战争点倍率。
profile.mapSource 为 `{kind:"generated"|"fixed",resourceId:"..."}`；
resourceId是数据引用，不是任意文件路径或shell。当前只校验引用语法及
战区land/water与profile.domains匹配，不探测真实后端能力、地图文件。
可设置关键地点模板allowBot=false要求真人执行。
规则通过已有事件/条件/命令发布任务，不写入某个真实剧本ID。
所有固定地图、军备和规则资源目前都只是测试契约引用。

## 3. 战线与任务

Contest 指定唯一regionId、攻守派系及开启时的Camp、target/progress、
openedAt/expiresAt及状态。每区至多一条开放战线。
`contest.open` 为受信规则或系统命令：须有有效敌对双方、有效领地、
合法进度、未超容量。当前允许剧本显式开启远距离战线；
自动候选生成器之后实现邻接、冷却及远距能力/费用校验。
`contest.close` 显式结束。
进度达目标时，归预定进攻派系；不因支持者是最后执行者而改变受益方。
到期尚未攻占，战线关闭为defended，不生成虚假战斗。

Mission 具有templateId、target、允许参与factionIds、实际关联区域、
relative ttl、maxCompletions（有效胜利次数）、completed及状态。
`mission.publish` 支持三个目标类型：

```json
{"kind":"contest","contestId":"front-c","side":"attack"}
{"kind":"site","siteId":"relay-site"}
{"kind":"recovery","invitationId":"rescue","regionId":"zone-a"}
```

普通攻防的受益方来自战线。受信发布者明确授权同阵营/合作派系参与；
须对该战线敌方保持敌对。协定细化以后接入。
地点任务与控制权争夺分离，成功只产生任务完成及结算事件，
不会自动占领所在战区。剧情效果用规则表达。
恢复任务关联待援Actor尚未解锁的有效邀请，接收方和获授权的合作派系
可执行，待援Actor及其合法代理也可执行；使用接收方基础军备作为
待援角色的临时出战配置，不赠送永久军备。胜利解锁邀请。
实际接受仍由原Actor本人决定。无论普通任务还是恢复任务，都可因
关联权属、外交、角色归属或目标变化而失效。
超时产生mission.expired，由规则执行一次明确惩罚。普通任务过期不自动算战败。
任务的期限不超过所属战线或救援邀请期限。达到有效完成数即关闭，
并行的旧尝试不能突破目标上限。

## 4. BattleAttempt 与结果契约

统一入口为 WorldKernel.dispatch(command, principal)。
每次命令包括唯一id、type、args；principal由受信调用方提供，绝不是客户端自报权限。
普通actor可claim/abort自己的战斗；start/settle/simulate必须由operator调用，
不允许在内容规则中伪造战果。operator为本机可信集成边界，不是公网认证。

```js
const issued = kernel.dispatch({
  id:"claim-1", type:"battle.claim",
  args:{actorId:"pilot",battleId:"battle-1",missionId:"attack-c",
        teammates:["deputy"],source:"mock"}
}, {kind:"actor",actorId:"pilot"});
const {request,requestDigest}=issued.value;
kernel.dispatch({
  id:"start-1",type:"battle.start",
  args:{battleId:request.battleId,requestDigest}
}, {kind:"operator"});
const receipt=kernel.dispatch({
  id:"settle-1",type:"battle.settle",
  args:{battleId:request.battleId,requestDigest,source:"mock",outcome:"win"}
}, {kind:"operator"}).value;
```

request 包含campaignId、scenarioId/version、contentDigest、battleId、
mission/template/region/target、实际执行者和历史名称快照、proxyOf、
归属、teammates、arsenalId、profile、固定seed及settlementPolicy。
requestDigest是规范化JSON的SHA256，核对一致性，不是反作弊证据。
`kernel.battle(battleId)` 可读取状态、原请求和settlement副本；
领取事件规则可能取消该尝试，真实调用方应以当前状态再次确认可启动。
本版没有实际进程句柄、地图哈希、配置摘要验证或公网结果认证。
受信start表明集成方已经确认合法启动；result仅接受win/loss/draw。
取消/error调用battle.abort，不产生败绩、奖励或时间推进。
一个参与者同一时刻最多一场活跃尝试；solo同时最多一个真人尝试。

状态：issued → running → settled；另有canceled/expired/error。
未启动且失去授权的尝试取消或过期。已启动的旧尝试标记worldEligible=false，
可以按冻结条件结算个人统计、奖励（非出局真人可获得经验），但不能改变
新战线、任务或新派系目标。战役终止后仅允许已有运行尝试的归档结算或取消，
不再推进世界或执行新的剧情效果。

相同command ID和身份/参数返回完全相同回执；冲突拒绝。
同一个battleId使用另一command ID提交相同结果也返回相同settlement，
不会重复计算WP、资金、经验或时间；可能产生一个新的空事件命令回执。
冲突结果拒绝。状态、规则效果、结果记录和资金/经验一次原子保存，
失败不提交部分成果。

## 5. 战争点、成长与统计

baseWP来自冻结模板的对应战果；真人solo使用soloMultiplier，
合作真人和独立BOT一律1。普通攻防贡献乘模式倍率，防守取负，
clamp到0至目标WP，receipt分别保存baseWP、multiplier、appliedWP、
worldApplied、captured。关键地点/救援不产生战争点。
worldApplied表示当前世界目标结算资格，不代表一定发生控制变化。
本次不再让阵营强度重复乘入WP；BOT胜率模型待下一调度模块完成。
测试标准下，无其他行动的200WP需要20次真人胜利。

真人资金和经验根据对应冻结模板发放，经验提升可触发actor.promoted。
BOT不设钱包、无个人经验奖励；自主/代理任务报酬合同待经济模块。
stats按实际执行者保存胜负平及生效贡献绝对量；proxyStats按委派者汇总
独立代理模拟的战绩。真人随队BOT不增加额外战斗/胜场。
battle.settled保存必要事件元信息、冻结名称与归属、实际来源、结果与收益；
客户端以后按词条本地化，不保存战术行动轨迹。

## 6. 周期、暂停与恢复

solo有效真人胜负平在完成即时规则后推进一周期（若战役仍活动）。
等待、非战斗占领也推进；已有真人尝试时禁止solo时间推进及背景模拟。
coop只由受信统一时钟推进，个人提交结果不加速世界。
world.pause/resume为受信本机指令；暂停阻止新部署和推进，
已合法启动结果可以结算，solo保存pendingAdvance并在恢复后补足一次。
不实现后台定时器、自动合作调度或实际网络。
周期开始处理邀请/角色截止及战线、任务过期，随后发出world.ticked。
每次组织和权属变动后立即清理不再合法的任务/尝试。

恢复任务若在最后合法周期完成，不能因自动推进下一周期立即被判出局。
本版建议一次待援事件最多获得一次确认宽限：达到任务结果的当前周期
+ invitationTicks + 1（保留原有更长期限）。有效接收邀请受Actor恢复期限约束，
代理同步恢复期限；恢复或出局清除宽限标记。同一失势过程中新的成功
邀请不能不断延长总期限。此为推荐兜底规则，具体平衡值待测。

独立 `battle.simulate` 受信调用在同一事务签发、开始及结算，
需BOT合法资格，受全局及单战线预算约束，同一BOT每周期一次。
solo真人带BOT的有效战果占用即将推进的周期；下一场真人战斗仍可
带同一BOT，不允许在已经消耗的周期再执行独立模拟。技术取消释放
solo分配。coop开始和完成时更新占用。尚未实现玩家委派授权、
常驻自动决策或预算份额分配，模拟原语暂用于测试，不能当成已完成代理玩法。

`region.occupy` 为solo真人非战斗行动：有正常有效派系、有足够资金、
目标为邻接己方控制的无主陆地，扣配置费用并推进一周期。
不增加胜场，不为无主地区制造敌军；跨区、无初始领地路线、海域占领待后续设计。
当前只有简单直接资金扣减/奖励，尚未引入公共合同账本及军备消耗。

## 7. 测试及继续开发

```
npm run check
npm run test:kernel
npm run kernel:demo
npm run war:demo
npm test
```

war:demo从中立JSON执行两次测试胜利攻占20WP，随后模拟派系解散，
完成真正走通结算规则的测试救援任务并加入接收派系。所有战果均为
明确mock来源的受信测试结果，不启动游戏。也可传入另一个相同契约的
测试目录：`node scripts/war-lab.mjs <directory>`。
已有 `npm start` 仍运行旧原型，没有接入V2界面。

本版新增26项战斗核心测试，21项组织核心测试及73项旧版回归测试保留。
覆盖权属、攻守、支援、重复结算、失效、晚到、并行目标、真实JSON存档重载、
暂停、救援截止、军衔、模拟预算、队友行动占用、固定地点和自定义数据。
未验收实际外部游戏、真实Mod/地图、用户机器、完整新UI及公网合作。

下一步：通用动态战线/任务候选生成与BOT周期调度。
自动调度通过共同结算原语执行，增加个人代理授权队列及自主BOT策略，
在周期内统一有界执行；禁止独立循环推进时间。之后实现资金/军备、
设施、治理、情报；通用机制完善后才正式制作YR内容。
