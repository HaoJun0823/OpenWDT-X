
# 剧本包规范 / Scenario Package v1

OpenWDT-X v0.0.10

## 1. 职责与目录

每个剧本是 `content/packages/<package-id>/` 下的一个数据包。程序在启动时
自动发现目录，读取 `manifest.json`，组装现有引擎所需的地图与剧本数据。
不再以 `content/campaigns.json` 为运行时中央目录。

```text
content/
  maps/                         共享地理几何
  themes/                       共享主题
  locales/                      通用 UI 翻译
  packages/
    signal-relay/
      manifest.json
      world.json
      actors.json
      missions.json
      rules.json
      nodes.json
      briefing.json
      locales/
        en.json
        zh-CN.json
```

剧本包拥有战役规则、初始控制权、战略节点、阵营、玩家、任务与本地化；
地图仅提供战区几何、连接、坐标和地理属性。主题与地图按引用复用。
安装新剧本包不需要编辑 Web JavaScript、核心引擎或中央列表。
当前只支持已实现的共享 Earth/Moon 地图契约。任意自带虚构地图、
任意自带 UI 代码、图片资产加载器和自定义主题包还不属于 v1 的能力。

## 2. manifest.json

以 `signal-relay/manifest.json` 为可运行的模板：

- `schemaVersion`: 1（加载器契约）。
- `id`: 小写字母、数字、连字符；必须与目录名和 world.id 一致。
- `packageVersion`: 三段数字版本；与存档兼容性版本分开。
- `map`: 当前 `maps/earth/planet.json` 或 `maps/moon/planet.json`。
- `themeId`: 已安装主题 ID，须与 world.themeId 一致。
- `sortOrder`: 菜单排序整数；`icon`: network/orbit/shield。
- `variants`: `{id,mode,default}` 的数组。每种模式最多一个预设，
  id 在所有包中唯一。新包应使用 `<package-id>-solo` 等独立 ID。
  整个安装目录必须恰有一个 default=true。solo、coop、pvp 是
  支持的声明值，但当前 UI 仅启用单机与本地 coop 测试；公开 PvP 未实现。
- `files`: world、actors、missions、rules、nodes、briefing 与 locales
  对应包内 JSON 相对路径。不能跳出包目录；不加载任意脚本。

`packageVersion` 是内容发布版本；`world.version` 是规则/存档版本；
共享地图 `version` 是几何拓扑版本。纯文案更新可只改变 packageVersion。
改变已发行规则、节点绑定或关键状态时，应审查迁移或显式使用新存档，
不可通过只改 packageVersion 假装兼容。既有引擎仍按 scenario.version
与 map.version 校验存档。

## 3. 内容文件

| 文件 | 主要内容 |
| --- | --- |
| world.json | 引擎 schemaVersion、id、version、name/nameZh/nameKey、mapId、themeId、描述、clock、adapterId、leaseSeconds、campaignMode、soloContributionMultiplier、initialOwners、initialFlags、regionAliases |
| actors.json | factions、players；每个角色有独立 id/factionId/actorKind；当前单机默认首个人类指挥官 |
| missions.json | 模板数组：id、adapterId、difficulty、reward、contribution、objectives |
| rules.json | 既有 trigger、policy、when.all、commands 规则契约 |
| nodes.json | sites（id、name/nameZh、type、lat/lon、regionId）及 bonuses |
| briefing.json | tagKey、summaryKey、backgroundKey、completionKey、factionDescriptionKeys |
| locales/*.json | 与本包相关的所有 scenario.<package-id>.* 翻译键 |

所有战区都必须有合法的 initialOwners；所有节点及规则引用应指向
真实存在的战区/阵营/任务。节点可由包增减；地图不会固定城市玩法。
节点的当前控制权仍取自所在战区，效果当前只支持
`strategic.capacity` 和 `battle.rewardFlat`，不能凭空声明新机制。
节点编号按本包列表次序生成，若希望升级后保留编号，应保持既有次序。
为兼容当前地图，Earth 节点须绑定陆地战区。原始坐标不表示现实主权；
地图无地名文本，UI 用匿名战区编号与节点图标。

事件引擎支持原有规则指令与有限条件表达式，不支持任意 JS、shell 或
LLM。请参考三个包的可运行规则与 `docs/PROTOCOL.md`，不要将任意自然
语言写成可执行规则。任务模板的 adapterId 暂沿用既有 mock 契约；
当前本地真实战斗后端由运行设置/服务端选择，而非包直接执行命令。
战斗配置的跨适配器抽象留给本机对接者与后续玩法设计。

包内语言键须严格使用 `scenario.<id>.` 前缀。en 与 zh-CN 键集合
及参数占位符必须一致。全局 `content/locales/` 仅保留通用 UI。
菜单标题、战线与角色、任务、战报、广播均从实际包数据/翻译生成。

## 4. 新建包的最短流程

1. 复制 `content/packages/signal-relay/` 为新的唯一目录。
2. 修改 manifest.id、world.id、world.name/nameKey 等身份字段；
   将所有包内 translation key 前缀改为新 id，保留全局 UI 键不变。
3. 修改 variants 中的存档/预设 ID，确保没有重复且 default=false。
4. 选择已支持地图，填写匹配的 world.mapId、控制权与规则中的战区 ID。
   使用地图的已有 regionId，而不是地图上显示的地理名称。
5. 编辑阵营/任务/规则/战略节点/简报及两种语言文件。
6. 运行 `npm run check` 和 `npm test`，重启本地服务。
   新包应自动出现在相应菜单。默认玩家由 actors 中首个人类角色决定。
7. 用模拟测试跑通全部阶段、成功/失败/平局、超时与战役结束。

校验器检查结构、路径、唯一 ID、语言键、地图/核心规则约束并创建初始
世界。它不能证明任意未来事件分支的平衡性或每条自定义规则都能触发，
仍需要实际战役验收。无效包会在启动时报出包名和原因，不静默跳过。
当前为可信本地开发环境，不是可以直接接受不可信互联网 UGC 的沙箱。
安装目录变更需要重启；不支持热加载、在线包市场或拖放安装。

## 5. 内置剧本

- Operation Zero / 零号行动：Earth、22 节点、3 初始+1 预备战线；
  单机 earth、合作测试 earth-coop。保留 v007/v008/v009 存档。
- Lunar Watch / 月面守望：Moon、5 节点、3 初始+1 预备战线；
  单机 moon。当前模拟战斗，不包含月面战术地图资源。
- Signal Relay / 信标行动：Earth、2 节点、1 初始+1 预备战线；
  单机 signal-relay-solo。三场进攻胜利达到 30 WP，激活第二阶段，
  两场防御胜利完成命令；成功路线五胜、600 资金。超时/其他战线
  结算分支仍可能结束战役。完成战役不是保证取得阵营胜利。
  推荐主题 allied-blue，主菜单可主动应用。

原 `content/scenarios/` 与 `content/campaigns.json` 保留为历史
生成器/回归测试参考，不是 v0.0.10 运行时剧本入口。


## v0.0.11 可选扩展

`manifest.modRefs` 为外部游戏资源版本引用数组；共享资源目录是
`content/mods/<backend-id>/<mod-id>/`，参见 `content/mods/README.md`。
引用缺失、版本不一致或资源缺失会在简报展示，不阻塞模拟演练。
这不是 Mod 启动能力，当前包没有绑定实际 Mod。

`manifest.files.events` 可指向本包事件表现定义数组（JSON）。
事件绑定既有 `news.publish` 的消息键，文本属于本包 locales；
规则和真实效果仍由 rules.json 决定。参见 CAMPAIGN_EVENTS.md。
三个现有包增加 events.json；包发布版本升为 1.1.0，原世界版本不变。


## v0.0.12 可选扩展

`manifest.files.news` 指向可选的 `news.json`，绑定本包实际规则发布的消息键。标题、导语、作者、正文为本包语言键。见 NEWS_READER.md。三个包发布版本为1.2.0，世界规则与地图/存档版本不变。


## v0.0.13 开局配置

可选 `manifest.files.setup` 引用 `setup.json`，定义战略难度及阵营强度选项。三个包发布版本为1.3.0。运行时冻结的参数由命名存档保存，包不会直接执行战术命令。信标行动两条截止规则修正至24/48周期。参见 CAMPAIGN_MANAGEMENT.md。


## v0.0.14 剧本分类

`manifest.edition` 为 official/development/community，缺省 community。
这是项目内容分类而非外部权利方认证。剧本库默认隐藏开发包，可显式
显示；旧存档、地图、预设仍有效。目录描述增加 edition 和从真实
initialOwners 统计的 initialControl。当前唯一 official 为 yuris-revenge。


## v0.0.15 阵营模块与修订

可选 files.forces 定义阵营关系、指挥组织、虚拟行动分配。
可选 manifest.revisions 保留同地图版本的完整旧剧本规则快照。
当前 YR 0.2.0 使用世界版本1.1.0，并保留1.0.0。见 FORCES.md。
