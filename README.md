# OpenWDT-X

**One World. Countless Battles. One Shared History.**

v0.0.2 · Planetary Command · 行星指挥

轻量、数据驱动的持续战役平台。玩家在星球沙盘领取任务，由本地外部游戏执行战斗，结算结果推动共同世界。无 LLM 依赖，不模拟战术单位。

## 快速启动

需要 Node.js 22 或更高版本。本版没有第三方运行时依赖、构建步骤或 CDN 资源。

```sh
npm start
```

Windows 可双击 `start.bat`，Linux/macOS 可执行 `sh start.sh`。浏览器打开 http://127.0.0.1:4788。

```sh
npm run check
npm test
```

## v0.0.2 新功能

- 地球：653 个球面 Voronoi 地区，87 个具名地理区，包含两极和海洋。
- 月球：365 个球面地区，16 个具名地理区；月表是示意性美术，不是科学测绘。
- 三维球面、可旋转视角、滚轮缩放、点击地区、下拉定位地区、任务和事件定位。采用原生 WebGL；不可用时以 Canvas 计算同一三维坐标系的投影。
- 地球与月球共用地图模型、核心和 Web UI。左侧/顶部/右侧面板、四套配色主题和中英文继续沿用。
- 星球切换加载另一场本地战役，分别保存。不是同一战役中的跨星球移动或地月联动。
- 新地图 ID 与旧版不同；不覆盖旧版 `data/campaign.json`，但也不迁移旧战役。

## 体验路径

1. 中央沙盘上方切换 Earth / Moon；按住鼠标拖动旋转，滚轮或 +/- 缩放，FIT 恢复初始视角。
2. 通过下拉列表定位浙江、台湾、加利福尼亚、内华达等具名游戏区。它们不是现实行政区边界。点击球面地区可筛选当地任务，ALL 清除筛选。
3. 选择右上行动任务，查看简报后接受任务。选择 SIMULATE WIN / LOSS / DRAW，测试子进程返回模拟结果。三次符合条件的防御胜利完成主线目标，剧本开启下一战线。
4. 左下记录个人资金、战绩；右下战区动态与档案支持定位和过滤；底部总部广播提供剧情反馈。
5. 菜单可以切换配色、语言、暂停/继续、推进 tick、查看指令控制台和重开当前战役。
6. 不同测试指挥官可以在同一个本地世界领取同一任务并共同贡献。星球切换属于本地管理操作，会改变所有连接该本地服务的标签页所看到的当前世界。

## 地理设计

**地理名称不等于政治属性。** Map 只包含地区、中心坐标、球面多边形、邻接和地表数据，不存在 Country 对象、真实行政归属、现实国家国旗或主权声明。具名位置是参考地理坐标，球面地块是虚构游戏区；所有控制权来自剧本。

地球轮廓使用 Natural Earth 简化几何，合并后去除内部行政线；球面地区由二十面体采样点与具名锚点生成。可通过 `content/maps/earth/anchors.json` 和离线生成器调整未来的地理区布局，但改动区域 ID 或网格需要建立新版本。旧平面网格保留为历史示例，默认不加载。详见 [MAP_DATA.md](docs/MAP_DATA.md)。

## 存档

默认 `data/earth-v002-campaign.json` 与 `data/moon-v002-campaign.json`，旧版 `campaign.json` 不受影响。`OWDT_DATA_DIR` 可指定不同目录；`OWDT_PORT` 可指定端口。重启默认进入地球，另一星球存档可在切换时恢复。只有当前加载的战役推进时钟。不要将本地 JSON 存储直接用作大型公网服务。

## 仓库

```text
apps/
  web/                 原生 Web UI + globe.mjs
  server/              本地 HTTP 服务
packages/
  core/                权威世界、任务、结算、事件、规则
  adapters/mock/       测试子进程
content/
  maps/
    earth/             planet.json / anchors.json
    moon/              planet.json / anchors.json
    earth.json         v0.0.1 历史平面地图
  scenarios/           地球与月球剧本
  themes/              原创色彩令牌
scripts/               地图生成与内容校验
tests/                 核心、球面数学、HTTP 集成测试
docs/                  设计基线与当前实现说明
```

## 当前边界

这是本地开发原型，不是公共全球多人服务器。Mock Adapter 确实启动测试子进程，但模拟胜负由玩家选择，尚未接入 VERA20K / RA2 / YR。不存在真实公开账号、可信公网结果、防作弊和生产数据库；禁止公网暴露。小队、联盟与聊天暂缓。无 LLM 模块。

原生 WebGL 路径已编写并通过 JavaScript 语法检查，但当前沙箱不提供可用 WebGL 上下文；Canvas 三维投影回退已在 Chromium 测试桥中实际渲染和验证交互。真实机器仍需验证 GPU 路径、直接 localhost 页面及设备性能。截图展示的是 CPU 回退实况。

正式开源许可证待项目所有者选择。地图数据来源另记于 `docs/MAP_DATA.md`。本仓库未设置远程地址。
