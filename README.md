
# OpenWDT-X

**One World. Countless Battles. One Shared History.**

v0.0.5 · Strategic Atlas · 战略地图集

轻量、数据驱动的持续战争战役平台。通过外部游戏执行实际战斗，使用共同战役引擎推进世界。无 LLM 依赖。

## 启动

需要 Node.js 22 或更新版本。无第三方运行时依赖、无构建步骤。
Windows 双击 `start.bat`，或执行：

```sh
npm start
```

浏览器访问 http://127.0.0.1:4788。

```sh
npm run check
npm test
```

## 本版体验

- 地球使用 Patterson 矩形投影（1,200 地块、22 城市），月球使用等距圆柱投影（500 地块、5 地点）。
- 物理海岸线栅格从 720×360 提升至 2160×1080 采样；无现实行政线、国家对象或主权字段。
- 桌面地图位于全屏底层，指挥面板悬浮；MAP ONLY/纯地图隐藏面板，FIT/全图恢复，GRID/地块展示细分。滚轮缩放、拖动平移，放大时可向东西循环平移。
- 地块默认自然地理名称，城市独立标记。编码与坐标在情报详情保留；自然地名为近似游戏定位，不是行政边界。
- 城市所在地块即战略核心，控制方获得剧本指定加成。示例每个城市增加 1 点战略核心容量；该指标的实际战斗力公式待讨论。可配置的胜利资金固定加成已有接口与测试，默认不启用。
- 选择地球单机 `Assault Shanghai Core` / 进攻上海核心任务。每次模拟胜利产生 10/200 战争点、120 资金和一次真实胜场；20 场胜利攻下示例核心，原方失去加成，新方获得。合作本地测试为 ×1。
- 两种语言、四套主题、本地游客身份、剧本目录、世界指令、新闻与战报继续保留。

## 数据与边界

新版使用 `data/*-v005-campaign.json`，不覆盖旧存档；无自动迁移。
`data/local-account.json` 继续使用。`content/maps/` 包含新旧地图包，
`content/scenarios/` 为剧本，`content/locales/` 为语言包。
具体规则及数据来源见 [ATLAS.md](docs/ATLAS.md)。
地图生成器可在具备 numpy/scipy 的创作环境运行
`python scripts/refine-atlas.py`；运行游戏无需 Python。
地表源数据许可证见 [third_party/basemap-data](third_party/basemap-data/)。

当前是本地可信开发原型。仅监听回环地址，不要公开端口。
Mock Adapter 并非真实红警战斗；未实现真实游戏适配、正式在线账户、
自动 AI 人口、公开服务器与可信联网结果。合作模式只是本地测试。
项目自身开源许可证待所有者选择；第三方地理数据保留其独立许可。
