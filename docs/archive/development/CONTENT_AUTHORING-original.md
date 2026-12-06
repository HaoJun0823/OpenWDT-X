# OpenWDT-X 内容制作规范
## 指挥官、派系与战略地点 · 作者手册 1.0

> 适用目标：《心灵游戏》及后续 V2 剧本。作者工具不属于游戏运行入口。
> 实测基线：OpenWDT-X v0.0.30，Git 66a0212；《尤里的复仇》内容包 0.4.0。
> 后续已约定的 `commanders.json` 档案单条记录格式来自 v0.0.33 的设计说明。v0.0.37 完整源码未能读取，因此当前版本的档案容器、加载器、头像注册表和战术适配器仍须在正式仓库复核。此手册和工具不会覆盖、回退或发布游戏版本。

## 1. 作者只需填一次

保留原有正式仓库和唯一游戏入口 `start.bat`。本目录 `authoring/` 是仓库内的内容制作工作区，不属于运行时剧本。

直接编辑 `authoring/commanders/roster.json`。参考 `authoring/templates/commanders.authoring.json` 中的三名示例人物，复制需要的记录再改写。示例不是正式设定，真实名单初始为空。建议先做 3—5 名角色，再建立新战役观察。

从仓库根目录打开 PowerShell 或 CMD（Node.js 22+）：

```bat
node authoring/scripts/content-authoring.mjs list content/v2-packages/yuris-revenge
node authoring/scripts/content-authoring.mjs check content/v2-packages/yuris-revenge authoring/commanders/roster.json
node authoring/scripts/content-authoring.mjs stage content/v2-packages/yuris-revenge authoring/commanders/roster.json authoring/output
```

如果当前剧本目录已经改名，以实际目录名替换 `yuris-revenge`。
首次执行 `stage` 时，`authoring/output` 必须不存在，且不能位于正在使用的
剧本目录中。要再次生成，改用 `authoring/output-2` 等新目录。

`list` 读取实际阵营、派系、指挥官容量和军衔门槛。`check` 只校验。
`stage` 只写新目录，不自动修改正式剧本、Git、存档或版本号。

输出：
- `initial.json`：保留现有开局数据，仅向 `actors` 数组追加新 BOT 的候选完整文件。
- `actors.entries.json`：只包含新增 actor，便于手工合并。
- `commanders.entries.json`：只包含新增的双语人物档案。
- `commanders.json`：仅当当前档案文件为数组或带 `commanders` 数组的对象时，生成候选合并版；仍需要审查。无法识别的容器不会被猜测或覆盖。
- `review.json`：记录读取的内容版本、实际 initial 路径、待合并 ID 和警告。

如工具提示不支持最新数据结构，不应为了通过检查去修改引擎或删除旧字段。
保留作者模板，按正式仓库的数据规范迁移。

## 2. 每个指挥官怎么写

作者模板是一层制作便利格式，不是引擎运行时文件。示例：

```json
{
  "id": "jade-swift",
  "factionId": "allied-command",
  "experience": 0,
  "name": {
    "zh-CN": "伊芙琳·沃德",
    "en": "Evelyn Ward"
  },
  "callsign": {
    "zh-CN": "青燕",
    "en": "Jade Swift"
  },
  "portrait": "compass",
  "tags": ["recon"],
  "biography": {
    "zh-CN": "曾担任前线通讯军官，擅长侦察与联络。",
    "en": "A former frontline signals officer specializing in reconnaissance and liaison."
  },
  "attributes": {
    "gender": {
      "label": {"zh-CN": "性别", "en": "Gender"},
      "value": {"zh-CN": "女", "en": "Female"}
    },
    "birthday": {
      "label": {"zh-CN": "生日（月日）", "en": "Birthday"},
      "value": {"zh-CN": "4月12日", "en": "April 12"}
    }
  },
  "private": {
    "voiceNotes": "",
    "designerNotes": ""
  }
}
```

将它作为 `commanders` 数组的一项。JSON 使用 UTF-8，不能加注释，不能保留
末尾多余的逗号；布尔值用 `true` 或 `false`，数值不加引号。

| 字段 | 规范 |
|---|---|
| `id` | 永久英文 ID，小写字母、数字、短横线或下划线，最长 96 字符，首字符为字母或数字。不能与已有 actor 或档案重复。发布后不要随意改名。 |
| `factionId` | 必须是 `initial.factions[].id` 中存在的开局派系；不要填写显示名称、阵营 ID 或军备 ID。 |
| `experience` | 初始经验，非负整数；军衔由 `config.ranks` 计算。普通角色建议从低经验开始。 |
| `name` | 人物真实姓名或角色名称，必须同时提供 `zh-CN`、`en`。 |
| `callsign` | 剧情代号，必须双语；不要把本地化代号当作唯一 ID。重复代号会产生警告，便于人工检查。 |
| `portrait` | 预设徽标 ID。`compass` 是此前约定过的示例；其他徽标需要在正式版本核实。当前工具拒绝图片文件路径。 |
| `tags` | 可选的分类标签内容（数组字段保留）；如 `recon`、`logistics`。标签本身不自动产生游戏加成。 |
| `biography` | 双语简历，可填空字符串；工具采用单段纯文本，每种语言最多 1000 字符。 |
| `attributes` | 自定义档案项目；属性键稳定，`label` 和 `value` 分别双语。可使用空对象。 |
| `private` | 写给内容设计者的配音、背景备注，可为空；不要写入秘密、密码或个人敏感数据。实际发布时必须确认服务端不将它返回给玩家。 |

制作普通 BOT 不需要设置个人金钱、军备库存、小队归属、官员职位或特许权限。
本工具生成 `kind: "bot"`、`funds: 0`、`stock: {}`；不自动授予官职、
指派代理、锁定招募或新增任务脚本。这也是已验证的旧 V2 内核约束。

## 3. 阵营、派系、指挥官的关系

```
Camp / 阵营
  └─ Faction / 派系（势力）
       ├─ Actor / 独立指挥官 BOT
       ├─ Actor / 真人指挥官
       └─ Personage / 非战斗关键人物（可为空）
```

指挥官的开局归属由 `initial.json` 的 `factionId` 决定；上级阵营通过
`initial.factions[].campId` 关联。不要在 actor 档案里重复写一个会发生冲突的阵营字段。
后续游戏中的加入、退出、被招募和派系变动，应该读取战局状态中的实际归属，而不是档案初始归属。

实测基线的 ID 仅供示例，正式版本请执行 `list`：

| 阵营 ID | 派系 ID | 说明 |
|---|---|---|
| `allied` | `allied-command` | 抵抗司令部 |
| `allied` | `allied-reserve` | 大西洋后备队 |
| `soviet` | `soviet-command` | 东方司令部 |
| `yuri` | `yuri-network` | 心灵网络 |
| `yuri` | `puppet-allied` / `puppet-soviet` | 受控行政席位；不要随意当作普通势力填入指挥官 |

基线军衔：`junior` 从 XP 0、`field` 从 XP 3、`senior` 从 XP 8。
实际数值以当前 `config.ranks` 为准。基线总 actor 上限 64，包含玩家。
不为了添加普通 BOT 自动提高上限、模拟预算、官员数量或 AI 战力。
添加很多角色也不意味着每人每周期必然战斗；仍由世界模拟预算调度。

已有派系：只需填写对应 `factionId`。
新建剧本派系：先在 `initial.factions` 注册，并按实际规则配置 `campId`、军备、
资金、领土等，校验成功后再加入指挥官。此工具不会自动创建派系。
玩家在对局中自建势力：不是静态剧本 ID；通过游戏内招募、邀请、流转等机制
取得成员。不能在作者表里把 BOT 强制挂到尚未创建的运行时势力。
爱因斯坦、杜根总统等关键人物属于 Personage 系统，不录入普通 BOT 表，
也不应因此让自建势力必须配置关键人物。

特别角色：预先锁定招募、担任代表/官员、作为玩家开局代理、拥有战略许可、
拥有独特模拟策略均属于进阶配置。旧基线分别在 `initial.json` 的
`locked`/`proxyOf`、`governance.json`、`strategic.json`、
`director.json` 中处理；最新版本字段必须先复核。不要使用高 XP 或名字
暗示权限已经授予。

## 4. i18n：双语姓名不是两个角色

制作时分别保存 `name.zh-CN`、`name.en` 和 `callsign.zh-CN`、`callsign.en`。
不要写成 `"青燕 / Jade Swift"`，否则切换语言后仍显示双语混杂文本。

例如新角色 ID 永远是 `jade-swift`，中文显示「青燕」，英文显示「Jade Swift」。
任务、战报、档案关联应使用 actor ID。角色换派系或玩家切换语言都不能改变 ID。
引擎基础 `name`/`callsign` 为普通字符串，工具使用英文作为兼容基础值；
双语显示层使用单独的档案记录（如下），不能把语言对象直接塞进旧版 actor 的字符串字段。

`initial.json` 中的运行记录（只展示一项，不要替换完整文件）：

```json
{
  "id": "jade-swift",
  "kind": "bot",
  "name": "Evelyn Ward",
  "callsign": "Jade Swift",
  "factionId": "allied-command",
  "experience": 0,
  "funds": 0,
  "stock": {}
}
```

`commanders.json` 中的档案记录使用 `actorId: "jade-swift"`、双语 `name`、
双语 `callsign`、`portrait`、`tags`、`biography`、`attributes`、`private`。
这一单条结构沿用此前约定。文件最外层以正式仓库为准；此工具既支持识别
数组和带 `commanders` 数组的候选结构，也允许只导出记录手动合并。
玩家自选的 AB 组合代号词库和 NPC 自定义双语代号是不同机制。

## 5. 头像、立绘和图片

目前先使用 `portrait: "compass"`。旧可读基线没有新档案加载器；后续版本
曾约定预设徽标和双语人物档案，但不能从本次源码确认自定义 PNG/WebP
头像是否已注册、加载或渲染。因此不承诺图片文件放入目录就能显示。

如果你手头有原创人物素材，可以先独立保存，使用 actor ID 命名（例如
`jade-swift.webp`），不写入运行时字段，不提交无授权人物素材。
可先将这些素材归档在 `authoring/portraits/`。未来图片规范建议采用正方形头像、建议 256×256 或 512×512、统一裁切和颜色风格，
通过包内资源注册表映射安全的相对文件名，不接受外部 URL 或任意本机路径。
这只是后续资源规范建议，本轮没有实现头像图片加载。

## 6. 合并、版本与验收

1. 在当前正式仓库创建 Git 分支并提交/备份现有修改。
2. 阅读 `review.json`；确认剧本 ID、版本和 `initialFile`。
3. 将当前版本完整内容保存在该包的 `revisions/<原版本>/`，按照正式加载器规定归档全部必要资源；不要重复归档已有版本。
4. 对照 Git diff，合并 `actors.entries.json` 或候选 `initial.json`，并合并 `commanders.entries.json` 到真实档案容器。工具生成的完整文件是基于执行时内容，执行后如果有人改了正式文件，应重新生成而非覆盖。
5. 按项目版本策略提高 `manifest.json` 的 `packageVersion`；例如当前确为 0.6.0 时可使用 0.6.1。不要无故提高引擎版本或改变存档结构。
6. 在正式仓库执行 `npm run check`、`npm test`（如果后续版本命令改变，以当前 `package.json` 为准）。
7. 双击原有 `start.bat`，创建新战役，确认角色出现在所属派系名册，切换中文/英文，检查是否允许普通招募或任务邀请，查看地图部署和战报。旧战役不注入新 actor，旧存档使用归档规则。

不要直接编辑 `data/` 的存档、游戏内账户、实时状态或历史记录。
当前作者工具只新增开局 BOT 与档案数据；未做正式 v0.0.37 UI 或真实 VERA20K 验证。

## 7. 战略地点与战术地图规范（待引擎接入）

`authoring/templates/strategic-locations.draft.json` 使用现有地球图集的真实数据引用，
不是可直接启用的剧本配置。包含 22 个城市锚点，并把当前未找到锚点的
华盛顿与虚构北辰空军基地列为 `pending`。不会新增真实军事基地数据。
命令：

```bat
node authoring/scripts/content-authoring.mjs locations content/maps/earth/planet.json authoring/templates/strategic-locations.draft.json
```

文件含 `mapId`、`mapVersion`；每个地点使用稳定 `id`、`kind` (`city` 或
`site`)、`atlasAnchorId`、`regionId` 和双语 `name`。`mapPool` 与
`featureRefs` 当前保持空数组；本工具明确拒绝把未实现的地图池或效果
标为有效。未来再由真实适配器及规则加载器定义可用资源和加成。
城市名与地理锚点不表达主权，控制权仍取决于虚构战役的战区归属。

旧基线：
- 图集 `content/maps/earth/planet.json` 有地理 `sites`。
- 战役 `war.json.sites` 是任务目标引用（`id` + `regionId`）。
- 城市完整度由 `economy.cardRules.cities.sites` 配置，当前引擎仅支持每个陆地战区一个完整度记录。
- `war.profiles[].mapSource` 支持 `generated` / `fixed` 单一资源 ID；`war.templates[].profileId` 引用 profile。可读 VERA20K 适配器只支持特定教程随机地图对局，不能据此声称固定城市地图已经可玩。

注意巴黎的地理锚点 `paris` 所在战区 `geo-g37-030-3l`，旧剧本已有
`allied-command` 任务地点。必须通过明确的地点映射或兼容引用迁移，不能
直接把旧任务地点 ID 改成 `paris`，也不能给同一战区重复添加完整度。
伦敦 `geo-g37-030-0l`，柏林 `geo-g38-030-l`，均来自可读取的图集。
若正式版本地图版本变化，重新校验锚点，而不是根据坐标猜战区。

后续标准：地理图集定义位置，剧本定义哪些城市启用及特色规则，运行状态
定义控制权和完整度，资源包提供战术地图。剧情指定地图优先，其次是城市
或地点的已注册地图池，最后是按战区地貌随机生成。地图选择应当在任务或
战斗签发时由服务端冻结，以 ID 与 seed 记录；随机图可继续作为当前默认。

特色工厂由剧本规则引用城市资格，而不是在通用引擎写死巴黎或柏林。
失去城市控制权如何停止生产、已持有卡是否保留等，仍须按正式规则和
实际战术支援验证。人物、地点和军备使用稳定 ID，翻译仅改变展示。

## 8. 实测边界

作者工具通过 22 项检查，其中包括读取实际开局配置、无损暂存、重复 ID、
翻译缺失、容量、未知派系、头像路径拒绝、已存在档案保留、未知容器保护、
22 个城市锚点及真实 V2 内核初始化。验证使用 v0.0.30 的实际源码和临时
工作目录，新增 3 名独立 BOT 后由原本的 11 名 actor 增至 14 名。
未在 v0.0.37 运行这些变更，未更新正式仓库，未改动旧存档，未完成自定义
头像、华盛顿锚点、城市地图池或特色军备的引擎/适配器接入。
