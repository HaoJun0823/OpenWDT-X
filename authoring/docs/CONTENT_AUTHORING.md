# 指挥官、势力与地点制作手册

本手册适用于当前正式剧本目录 `content/packages/`。作者数据与引擎运行数据分离。

## 1. 维护已发布固定人物

固定人物使用 `authoring/commanders/roster.json`，关键人物使用 `authoring/personages/roster.json`，势力使用 `authoring/factions/roster.json`。
`authoring/factions/bindings.runtime.json` 将作者势力 ID 映射为正式剧本 ID。
执行：

```sh
npm run check:authoring
node authoring/scripts/fixed-roster.mjs check content/packages/yuris-revenge authoring/factions/bindings.runtime.json
```

固定名册目前已经集成，不需要再次导入。脚本复用已存在 Actor；不能把固定名册直接交给仅新增普通角色的 `content-authoring.mjs`。
卡维利和维拉迪摩保留既有锁定状态，修改前审查治理和招募语义。

## 2. 新增普通指挥官

复制 `authoring/templates/commanders.authoring.json` 到新文件，例如 `authoring/commanders/new-roster.json`，填写尚未存在的角色。
`id` 为稳定唯一英文标识；`factionId` 使用实际剧本 `initial.factions` 中的 ID；
`experience` 为非负整数；`name`、`callsign` 及传记、属性按 `zh-CN`、`en` 填写。
头像先使用真实支持的预设徽标；私有备注仅供作者，不能作为玩家可见信息。
普通新增 BOT 默认零资金、空库存、不自动授予治理官职。

```sh
node authoring/scripts/content-authoring.mjs list content/packages/yuris-revenge
node authoring/scripts/content-authoring.mjs check content/packages/yuris-revenge authoring/commanders/new-roster.json
node authoring/scripts/content-authoring.mjs stage content/packages/yuris-revenge authoring/commanders/new-roster.json authoring/output
```

`stage` 只能写不存在的新目录，不修改游戏文件；结果包括候选 `initial.json`、新增 `actors.entries.json`、`commanders.entries.json`、可识别的档案合并候选及 `review.json`。
如果工具对最新字段报错，不要删除正式字段来强行通过；人工核对现行验证器 `packages/local/commanders.mjs` 和实际档案结构。

## 3. 正式剧本

`initial.json` 决定 Actor 的身份、初始归属与军衔经验。`commanders.json` 通过 `actorId` 绑定双语档案；
姓名、代号或翻译变化不能改变 ID。固定档案的 `tags` 等字段以现行运行时验证器为准。
关键人物的驻地、效果、控制和转移由 `personages.json` 与通用内核管理，不作为普通 BOT。
新势力先注册实际势力 ID 和开局规则，再为其分配人物。

## 4. 头像和地点

自定义头像素材可以按 actor ID 暂存 `authoring/portraits/`，但尚不保证运行时加载；正式档案先用预设徽标。
战略地点已可通过 `presentation.json` 的 `locations` 使用真实战区 `regionId` 标记。
地点制作草案：

```sh
node authoring/scripts/content-authoring.mjs locations content/maps/earth/planet.json authoring/templates/strategic-locations.draft.json
```

草案仍保留尚未接入的专属地图池、特色军备引用；不能因为已显示城市标记，就声称这些战术功能已经完成。
原作者手册及历史验证记录保存在 `docs/archive/development/`。

## 5. 发布

备份并提交 Git 修改；审阅 `review.json` 和候选 diff。保存旧版到 `revisions/<旧版本>/`；
仅在实际内容修改后提升 `manifest.packageVersion`。执行 `npm run check` 与 `npm test`。
通过 `start.bat` 新建战役、检查双语档案及实际招募/邀请权限。旧战役不自动注入新人物。
