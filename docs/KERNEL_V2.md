# World Kernel V2 / 通用引擎开发规范

> v0.0.22：启用可选战略闭环模块时，远距行动、指挥容量、控制/解放、隐秘任务及历史投影见 [STRATEGIC_V2.md](STRATEGIC_V2.md)。本页保留此前机制契约。

> v0.0.21：新增可选外交、治理与情报模块，见 [GOVERNANCE_V2.md](GOVERNANCE_V2.md)。本页保留此前机制契约。

> v0.0.20：启用可选设施模块后的建设、维护、公共库存、持续军备能力、共享授权及充能原语见 [FACILITIES_V2.md](FACILITIES_V2.md)。本页保留此前阶段的机制契约。


> v0.0.18补充：动态战线及BOT/代理调度见 [DIRECTOR_V2.md](DIRECTOR_V2.md)。本页保留基础阶段的历史记录。

> v0.0.17更新：本文件记录组织基础阶段。战线、任务、结算、周期和救援现状以 [WAR_V2.md](WAR_V2.md) 为准；下文关于战斗尚未实现的表述仅描述0.0.16。旧Web和适配器依然保持不变。

OpenWDT-X v0.0.16 · 第一阶段：组织、身份与权属

## 1. 开发方向

以 docs/design/v2.3/ 为现行游戏设计基线。根据项目所有者的明确决定：
**先完成通用引擎和各功能模块，再制作正式 YR 剧本。VERA20K 桥接器保持原样。**
使用无正式剧情的 JSON 测试包验证机制。禁止把 YR 的阵营 ID、人物、地点、剧情阶段、
军衔表或专属奖励写死在核心里。核心提供有限机制和验证，包数据决定实际游戏内容。

本次新增 packages/core/v2/；原 packages/core/engine.mjs、forces.mjs、
所有现有适配器、Web/HTTP应用、地图、旧剧本及旧存档路径未修改。
新核心目前没有接入主界面或现有任务/结算系统，不是已经能玩的完整 V2 游戏。
此隔离用于保持旧原型可运行，后续新模块直接扩展 V2，逐步完成端到端闭环后再切换主应用。
不要把两个内核的动态状态混在同一战役中。

## 2. 模块职责

| 文件 | 职责 |
| --- | --- |
| model.mjs | JSON定义、拓扑、ID、军衔、权属及存档不变量 |
| package.mjs | schemaVersion=2包的固定清单与受限JSON路径读取 |
| commands.mjs | 统一命令注册、参数验证、权限、组织/角色/恢复状态变化 |
| kernel.mjs | 私有状态、事务、结构化结果历史、规则调度、命令回执、只读投影 |
| save-store.mjs | 可信本机单写者的同步JSON保存工具 |
| index.mjs | 对开发者的模块入口 |

没有新增第三方依赖。Map geometry 与战略状态分离。
内核只接收已验证的地图ID、版本、区域ID、land/water及对称邻接，
不复制整张矢量地图进入存档。现有Earth 4123战区已用于实际内核测试。

## 3. 数据包 V2（测试阶段）

当前测试包在 `tests/fixtures/kernel-v2/`，不进入正式剧本库。

```
manifest.json  # schemaVersion=2, id, packageVersion, mapId, files
config.json    # 规则版本、模式、时钟、军衔、军备ID、创建政策、期限和安全上限
initial.json   # camps/factions/actors/owners/relations/flags
rules.json     # 事件触发、条件、白名单命令
map.json       # 测试专用拓扑；真实应用可传入共享 atlas
demo.json      # 可信开发测试命令序列，不属于正式剧本运行规则
```

manifest.files 当前必须包含 config、initial、rules 的包内JSON相对路径。
禁止脚本、绝对路径、父目录穿越与逃逸符号链接；每份JSON最多16MiB。
读取入口负责清单、路径、基础配置与地图拓扑检查；构造 WorldKernel 时进一步
检查初始状态和完整规则参数。动态引用在命令执行时再次检查。
后续设施、任务、军备定义等按真实模块需要增加文件，暂不预设全部字段。

config 示例：

```json
{
  "id": "kernel-lab",
  "version": "1.0.0",
  "mode": "solo",
  "limits": {
    "camps": 16, "factions": 32, "actors": 64,
    "eventsPerTransaction": 256, "rulesPerTransaction": 128,
    "advanceTicks": 16
  },
  "ranks": [
    {"id":"junior","minExperience":0,"proxySlots":1,"voteWeight":1},
    {"id":"field","minExperience":3,"proxySlots":2,"voteWeight":2}
  ],
  "arsenals":["blue-kit","red-kit"],
  "creation":{"enabled":true,"minExperience":0,"cost":50},
  "recoveryTicks":5,
  "invitationTicks":3,
  "clock":{"mode":"action-driven"}
}
```

军衔表的门槛严格递增、代理容量不减；配置值不是最终平衡。
首档从0经验开始；示例开局1名副手由初始角色关系指定。
可配置超过5人的代理容量；128是当前内核数据安全上限，不是游戏编制。
组织与角色上限暂按持久记录总量（含归档）计数，防止无限生成ID。
mode 支持 solo / coop 的时钟政策，coop 目前只能受信手动推进；
不实现PvP，也还没有合作服务器或常驻BOT调度。

## 4. 状态语义

Camp 仅汇总派系与控制范围；Faction 持有真实区域和公共资金、军备体系ID。
Region.ownerFactionId 唯一实际所有者，可为 null。换阵营不改变Region所有权。
同阵营自然合作，初始未声明的不同阵营关系为neutral，新成立独立阵营默认与其他
阵营中立，不自动宣战。支持 hostile/ceasefire/neutral/cooperative。

Actor.kind 为 human 或 bot。Actor.name 与 callsign 独立保存，身份使用稳定ID。
当前初始角色由包定义，真人可改自己的名称/代号；完整 Account/User、创建角色
及开局编辑界面尚未接入。
代理关系以 BOT.proxyOf 指向唯一真人Actor表达，不另存重复的成员名单。
真人的军衔、容量从战役experience及配置表派生。代理随真人改变派系、失势和恢复；
禁止真人入队、重复招募、招募锁定/外派系BOT；当前招募需同一派系。
代理和其他BOT均无个人资金/库存；这轮仅实现成员关系，不实现实际派遣、战斗占用、
任务收益或投票。经验授予为受信系统原语，未接真实战果。

派系 normal/crisis/terminated。危机不会自动没收成员资产；正式终止后：
- 区域归显式指定的有效继承派系，或设为无主；
- 公共资金转给显式继承方，否则冻结于旧记录；不自动分给成员；
- 真人及其代理进入 awaiting，保留原身份、军衔经验、个人资金、库存；
- 原派系自主BOT解除归属，保留原Actor记录；不删除或复制；
- 合法的既有招募邀请可转为恢复邀请；失效邀请关闭；
- 无活动派系的阵营归档。归档ID不能重用。

Actor normal/awaiting/out。待援角色通过同一套邀请机制恢复原Actor。
安全接收邀请可直接接受；requiresRescue=true 则需要先由受信规则解锁。
当前解锁是为未来任务结算准备的系统原语，不代表已完成真实战斗救援。
普通真人不能自行解锁。接受前再次核验关系、接收方及期限；敌对邀请拒绝/关闭。
接受一份邀请关闭同一Actor的其他开放邀请。
无合法邀请时可等待；达到恢复截止或明确放弃进入out；不自动结束整个世界。
暂未实现自动寻找接收方、可恢复性搜索、重新建立流亡派系、普通任务清理、
设施和协定撤销；后续对应模块应接入同一事务，不新增独立生命周期。
用户或本机测试方可通过规则/受信操作发出接收邀请。

## 5. 命令与规则

所有写操作采用 `{id,type,args}`，调用者提供独立的受信principal。
`{kind:"actor",actorId:"..."}` 只能操作自己的合法玩家命令。
`{kind:"operator"}` 是可信本机/开发权限；规则内部拥有受限rule权限。
此处principal由调用方可信传入，不是网络认证或公开HTTP接口。
未来服务必须从认证会话派生，不能相信客户端自报operator。

| 命令 | 当前权限 |
| --- | --- |
| camp.set_relation | 受信系统/规则 |
| faction.create | 未归属的合法正常真人；受配置创建权限、经验与成本限制 |
| faction.independent / faction.move | 受信系统/规则；未来治理批准后调用 |
| faction.set_status / faction.terminate | 受信系统/规则 |
| region.set_owner | 受信系统/规则；不是普通玩家无条件占领 |
| actor.rename / actor.leave | 自己的合法真人角色 |
| actor.award_experience | 受信系统/规则；后续接实际战斗 |
| squad.recruit / squad.release | 自己的合法代理关系 |
| invitation.issue / invitation.unlock | 受信系统/规则 |
| invitation.accept / invitation.decline | 邀请对象本人 |
| actor.abandon | 待援角色本人 |
| flag.set / campaign.finish | 受信系统/规则 |
| world.advance | 受信本机时钟控制；不能从规则递归调用 |
| world.wait | 自己的非出局真人，仅solo；明确推进一周期 |

命令校验字段、类型与状态，不执行任意内容脚本。重复command ID及相同内容/身份
返回原回执；冲突ID拒绝。规则按priority降序及ID稳定顺序执行。
支持 once/per_event、world.ticked周期过滤和state/event的只读条件，
eq/neq/gt/gte/lt/lte/in/exists，禁止原型访问。
条件读取的是当前事务状态；事件包含已记录的结果payload。
规则命令必须为注册类型、固定JSON参数；不支持任意JS、字符串执行或LLM。
单次事务的事件、规则执行和时间推进有配置预算，超过则整个事务失败。
所有状态变动、派生规则和回执原子保存后才对调用者可见。

示例规则（不是正式剧情）：

```json
{
  "id": "crisis-at-cycle",
  "trigger": {"event": "world.ticked", "everyTicks": 2},
  "policy": "once",
  "priority": 0,
  "when": {"all": [
    {"path":"event.tick","op":"gte","value":4}
  ]},
  "commands":[
    {"type":"faction.set_status",
     "args":{"factionId":"blue-one","status":"crisis"}}
  ]
}
```

## 6. 历史、持久化、访问边界

结构化history字段为sequence/tick/occurredAt/type/payload。
保存实际结果元信息、稳定ID及必要旧值；不保存多语言完整战报或战术操作过程。
例如 faction.camp_changed、actor.recovered；地区批量权属变化记录区域ID集合，
避免解散大型派系产生数千条规则级联。未来客户端按事件类型本地化，
批量权属记录可按区域ID展开。history提供after/limit/type查询；
rename记录前后名称以备历史格式化。当前尚未接入新版历史UI或情报权限投影。
overview是可信本地开发全量视角，绝不能直接作为公网保密数据API。

存档schemaVersion=2，保存地图拓扑摘要、实际定义摘要、规则运行次数、回执、
所有权、角色、邀请、时钟及结果。读取严格匹配地图/规则版本和摘要；
即使相同版本号但内容修改也拒绝旧保存，直到显式兼容或迁移。
保存回调要求同步、原子提交；失败时不替换内存权威状态。
localSaveStore采用同目录临时文件、文件fsync、rename，最大64MiB默认限制；
面向单本机进程/单写者。尚无跨进程锁、多设备同步、数据库或完整断电耐久保证。
状态快照及查询返回副本，不能通过修改返回对象直接改引擎。

## 7. 本地验收

Node.js >=22，无第三方运行时依赖：

```
npm run check
npm run test:kernel
npm run kernel:demo
npm test
```

`kernel:demo` 从JSON步骤读取并演示：改名 → 晋升 → 招募第二名BOT →
派系独立 → 危机 → 条件邀请 → 解散 → 等待 → 受信测试解锁 →
原Actor加入新派系。不会启动VERA20K或写入旧游戏数据。
可用 `node scripts/kernel-lab.mjs <test-package-dir> --check` 验证另一个
含map.json的测试包；去掉--check时读取该目录的demo.json执行可信开发命令。
真实共享地图通过模块API传入，而不是复制到正式剧本。

模块入口示例：

```js
import { WorldKernel, loadKernelPackage, localSaveStore } from './packages/core/v2/index.mjs';
import { readFileSync } from 'node:fs';
const dir = 'tests/fixtures/kernel-v2';
const pkg = loadKernelPackage(dir, JSON.parse(readFileSync(dir+'/map.json','utf8')));
const store = localSaveStore('data/v2-lab.json');
const kernel = new WorldKernel({...pkg, saved:store.read(), persist:store.persist});
console.log(kernel.overview('pilot'));
```

本版 21项V2测试与原73项回归测试通过（共94项），实际Node22 Linux环境。
包括4,123地球区域、非原ID的另一测试包、非法权限、条件解锁、超时、
真实JSON存档重载、重复回执、事务失败、规则级联预算。
旧版Web/适配器没有修改；未实测用户设备、实际VERA20K、完整新UI或在线负载。
旧 `npm start` 仍运行v0.0.15原型界面；不会自动启动V2测试世界。

## 8. 后续开发顺序（引擎优先）

1. 通用战线、任务模板/发布/尝试/结算、有效战争点与战斗结果接口，
   建立个人与代理/自主BOT的共同结算，再把战斗事件接入军衔和恢复条件。
2. 周期调度与代理命令：同一BOT行动占用、预算、常驻自主BOT、合法任务选择、
   失效委派和超时；暂以数据测试包和Mock/模拟结果验证。
3. 资金账本、合同预算、库存预留/消耗/退款、设施建设、生产和维护。
4. 组织治理、提案投票、派系协定、情报投影，接入已存在的组织变化原语。
5. 新核心的Web与存档管理、权限与历史呈现、完整离线规则回归。
6. 所有通用机制成立后，制作正式YR内容包、真实外部战斗验收由本机适配侧处理。

正式剧本不为未完成的引擎机制写特例。VERA20K桥接器保持现有实现，
核心下一步只设计通用 BattleRequest/Result 语义，不修改该桥接器或其CLI配置。
