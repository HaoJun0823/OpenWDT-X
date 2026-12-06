
# 行动简报与作战结算报告

v0.0.12 仅扩展 Web 表现与只读数据。核心引擎、外部适配器和实际
战争规则未修改。

## 行动简报

dashboard.missions[].briefing 新增当前剧本任务模板的 objectives、
reward（含当前胜利节点加成）、siteRewardBonus、contribution。
前端显示敌我关系、进攻方当前战争点、任务难度、截止周期、
胜利/失败/平局奖励和预计进度变化。

预计进度变化 = 模板对应贡献 × 当前贡献倍率 × 进攻/防御方向。
正值推进进攻方，负值削弱进攻方。这不是保证的实际生效值：
任务领取时引擎快照配置，结算时受到当前战线和剩余进度限制。
后续规则也可能继续改变战区状态。贡献倍率不翻倍资金或个人战绩。
只展示已有战略规则；地图、兵力、AI、Mod等实际 VERA20K 战斗
参数尚未约定，不生成不可执行的战前配置。

## 结算报告

模拟结算或真实适配状态返回已结算结果后，显示已存在的
settlement 中的 reward、siteRewardBonus、baseContribution、
contributionMultiplier、contribution、appliedContestDelta、
actionCycle、tick、trustClass。当前世界周期为刷新后的实际读数，
与结算发生周期分开显示。历史战报可以打开同一已保存回执，
不会用现在的模板重新计算过去的奖励。

结算报告关闭后，队列中待显示的重大事件再弹出。取消、退出、
异常及未结算的对局不伪造胜败报告。真实 VERA20K 运行尚未验收，
当前浏览器验收使用模拟适配器。

## 协作边界

保持现有 /api/battles、mock-run、vera-run、vera-status 接口。
真实参数与结果协议交给本机 AI；战前战术配置需要双方先确定
BattleProfile/MapSource/FactionBinding。无新增游戏运行依赖。
