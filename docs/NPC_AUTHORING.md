# 虚拟指挥官填写模板

正式文件为 `content/v2-packages/yuris-revenge/commanders.json`。
文件已为当前 10 名固定 BOT 建立真实 actorId 记录，不是独立示例工程。
教程文件位于 `content/v2-packages/tutorial/commanders.json`。

## 如何填写

| 字段 | 内容 |
| --- | --- |
| `actorId` | 必须匹配该剧本 `initial.json` 的 BOT ID，不要改动已有 ID，也不要重复。 |
| `name` | `zh-CN`、`en` 两个显示名称。 |
| `callsign` | 同样的双语代号，可以是任意剧本规定的代号；NPC 不受玩家 A/B 词库限制。 |
| `portrait` | 12 个标准徽标 ID 之一，或者 null；当前是档案的符号头像，不是照片文件路径。 |
| `tags` | 最多 12 组双语特点，例如 `{"zh-CN":"谨慎","en":"Cautious"}`。 |
| `biography` | 双语自我简介，可留空；每种语言最多 2,000 字符。 |
| `attributes` | 自定义最多 20 个资料键；每个键含双语 label/value。生日填写月日，不填年份。 |
| `private` | 作者私有字符串资料，例如 voiceNotes 和 designerNotes；不进入玩家 API。 |

名称与代号必须填写，其他资料允许留空。模板中的中文名称只是现有角色的初始翻译，作者可替换。
肖像目前只支持符号预设；NPC 私有声线、背景、性格等资料暂不驱动 AI、配音或战术行为。
NPC 军衔、身份、归属和天赋/行动规则仍由正式引擎决定，不把简介当作命令。

## 示例：填写现有 NPC

```json
{
  "actorId": "deputy",
  "name": {"zh-CN": "回声", "en": "Echo"},
  "callsign": {"zh-CN": "回声", "en": "Echo"},
  "portrait": "compass",
  "tags": [
    {"zh-CN": "沉着", "en": "Composed"}
  ],
  "biography": {"zh-CN": "在此填写自我简介。", "en": "Write the biography here."},
  "attributes": {
    "gender": {
      "label": {"zh-CN": "性别", "en": "Gender"},
      "value": {"zh-CN": "", "en": ""}
    },
    "birthday": {
      "label": {"zh-CN": "生日（月日）", "en": "Birthday (month/day)"},
      "value": {"zh-CN": "6月18日", "en": "June 18"}
    }
  },
  "private": {"voiceNotes": "", "designerNotes": ""}
}
```

`portrait` 可用：shield、star、wing、eye、orbit、spire、leaf、compass、wave、chevron、sun、crown。

保存文件后执行 `npm run check`，并重启游戏服务。每个已发布剧本版本应保留相应的 NPC 文件；
更改故事或逻辑版本时归档旧包。当前 NPC 文件是只读展示元数据，不改变引擎的内容摘要或游戏规则。

## 唯一锚点与语言切换

- 玩家本地档案以 UUID 为身份锚点；战役角色以 `(campaignId, actorId)` 区分。
- 固定 NPC 的内容锚点是 `(packageId, actorId)`，同名和不同语言不影响引用关系。
- 标准代号使用 `callsignParts: {a: "blue", b: "pine"}`，客户端分别显示“蓝松”与“Blue Pine”。
- 玩家自定义代号不做自动翻译，当前仅用于本地单机档案。A/B 组合是展示标识，不替代角色 ID。
- 战斗签发时记录代号键值快照，事后修改个人代号不会篡改已经结算的战斗。
- NPC 公开档案只投影给已有权限看见的角色；私有字段绝不返回客户端。
