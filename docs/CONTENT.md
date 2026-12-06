# 剧本与人物制作

## 正式内容包

`content/packages/` 是唯一正式剧本目录：

| 包 ID | 用途 |
|---|---|
| `yuris-revenge` | 心灵游戏 |
| `tutorial` | 基础训练 |
| `atlas-lab` | 图集开发验证包 |
| `frontier-lab` | 小型开发验证包 |

每个包有 `manifest.json`、`config.json`、`initial.json`、`rules.json` 等；按需使用 `war.json`、`director.json`、`economy.json`、`facilities.json`、`governance.json`、`strategic.json`、`personages.json`。
本地游戏的 `presentation.json`、`experience.json` 与 `commanders.json` 负责标题、地点、任务呈现、开局体验和人物档案。以现行加载器支持的实际字段为准。

## 人物与势力

- `initial.json`：初始阵营/势力、领土、Actor 和实际归属、XP 等。
- `commanders.json`：按 `actorId` 绑定的双语档案，保留正式容器及 schema 版本。
- `personages.json`：非战斗关键人物及其规则。不要把人物加成塞进普通 BOT 档案。
- `presentation.json`：地点以 `regionId` 对应实际战区；地理锚点不是独立控制权。
- `authoring/commanders/roster.json`、`authoring/personages/roster.json`、`authoring/factions/roster.json` 是作者资料。`authoring/factions/bindings.runtime.json` 映射作者势力 ID 与真实剧本 ID。

作者操作参见 [作者手册](../authoring/docs/CONTENT_AUTHORING.md)。
运行 `npm run check:authoring` 核对固定名册；新增普通指挥官使用独立模板和暂存工具，不直接把已有固定名册交给仅支持新增角色的工具。

修改已发布内容时，将旧版完整内容归档在包内 `revisions/<packageVersion>/`，提高内容版本，再运行 `npm run check` 和 `npm test`。
旧战役继续读取已归档修订，新内容不会自动注入旧存档。
现有角色 ID、剧本 ID、地图 ID、schema 版本不能因为目录或中文显示名修改而重编。

普通陆地歼灭任务可通过可选 `tactical.json` 声明受验证的外部执行路线、军备映射和随队上限；示例见 [战术运行时](TACTICAL_RUNTIME.md)。它是数据而非可执行插件。

## 自主世界扩展字段（0.8.0）

- `governance.intel.alliedVision`：可选布尔值。默认不启用，旧包行为不变。
- `director.routine`：可选对象，`reconBps` 与 `patrolBps` 为万分比，合计不超过 10000；`maxReconPerFaction` 为每势力每周期的实际报告上限（0–16）。其余权重在后勤/训练间分配。
- 战争模板可选 `autonomousOnly: true`，须同时设 `allowBot: true`。只允许独立 BOT 领取；不隐式授权玩家或代理。
- 以上机制不绑定具体 Red Alert 名称或剧本 ID。人物新增与政策更新通过新剧本修订发布；历史包不得静默改变。
