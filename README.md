
# OpenWDT-X

**One World. Countless Battles. One Shared History.**

v0.0.10 · Scenario Packages · 剧本包与战役简报

轻量、数据驱动的持续战争战役平台。通过外部游戏执行实际战斗，
使用共同战役引擎推进世界。无 LLM 依赖。

## 启动

需要 Node.js 22 或更新版本。无第三方运行时依赖、无构建步骤。
关闭旧版本服务，如需保留已有战役、账户及设置，将旧目录 `data`
复制到新版目录，再双击 Windows `start.bat` 或运行：

```sh
npm start
```

浏览器访问 http://127.0.0.1:4788，确认 V 0.0.10。

## 剧本包

`content/packages/` 是新的运行时内容入口，每个剧本一个独立目录，
拥有 manifest/world/actors/missions/rules/nodes/briefing/locales。
新增包在重启后自动发现，无需修改前端代码或中央列表。

- 零号行动：地球、22 节点，单机和本地合作测试。
- 月面守望：月球、5 节点，单机模拟。
- 信标行动：新增短篇，地球、2 节点、两阶段，成功路线五场胜利。
  推荐从模拟测试开始验收玩法，不需要 VERA20K。

主菜单显示包版本、背景、阵营、初始指挥官、初始/预备战线、完成条件、
推荐主题及存档状态。游戏内菜单可再次打开战役简报。
地图继续保持无地名、海陆独立、SVG 分块与三档精度。
同地图的不同剧本具有各自的战略节点与存档，地图几何共享。

详见 [剧本包规范](docs/SCENARIO_PACKAGES.md)。
现有地球/月球/合作预设的旧存档 ID 和版本继续沿用。
`content/scenarios/`、`content/campaigns.json` 为历史和测试参考。

## VERA20K 与协作

本轮只做 Web、剧本包和必要的数据加载 API。核心结算与 VERA20K
适配器保持上一版。默认模拟测试，真实本机对接交给用户侧。
现有 VERA20K 0.4.4 实验设置/探测/启动界面保留。没有实际游戏
二进制/资源验收，不能视为真实战斗兼容性已通过。

参见 [前端/适配交接](docs/FRONTEND_HANDOFF.md)、
[实验适配说明](docs/VERA20K_ADAPTER.md)。

## 检查

```sh
npm run check
npm test
```

本版 3 个独立剧本包、4 个预设、339 个双语对应键，51 项 Node 测试
在 Linux 环境通过。另用 Chromium 测试桥走通剧本选择、完整短篇战役、
存档独立性、主题、本地合作和语言切换。未实测用户设备的直接浏览器
性能或实际 VERA20K。部分 POSIX 测试替身用例在 Windows 跳过。

当前仍为可信本地开发原型，仅监听回环地址。公网服务、独立在线账户、
虚拟指挥官自动演化、可靠联机战果验证尚未实现。当前包加载器仅支持
现有共享 Earth/Moon 地图；任意自带地图和主题资产包为后续扩展。
地图数据许可见 `third_party/basemap-data/`，项目自身开源许可证待定。
