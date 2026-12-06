# OpenWDT-X

**EA has not endorsed and does not support this product.**

[English](README.en.md) | 简体中文

**一个以数据包驱动的非商业、源码可获取的战略战争游戏引擎。**
OpenWDT-X 将世界地图、战略任务、虚拟指挥官、派系治理、经济与战役历史连接起来；
真实战术游戏由独立适配器调用，而非内核的强制依赖。
当前项目附带的同人战役为《心灵游戏 · 第一章：沉默的世界》。

> 本项目不是 EA 或 VERA20K 的官方产品，不包含游戏本体。游戏、角色及第三方
> 资源权利归其各自权利人所有。请阅读 [第三方授权与来源](THIRD_PARTY_NOTICES.md)。

## 快速开始

需要 Node.js 22 或以上，无需额外运行时第三方依赖。

- Windows：双击 `start.bat`；其他系统运行 `npm start`。
- 浏览器访问 http://127.0.0.1:4790；开发调试使用 `start.bat --debug`。
- 主菜单新建战役。推荐先体验基础训练或《心灵游戏》。
- 不配置外部战术后端也能进入战略世界；现阶段无外部后端的战斗仍为明确标记的
  Mock 测试路径，正式内置战斗正在开发。

## VERA20K 战术环境（可选）

1. 独立取得 [VERA20K](https://github.com/YuriPlanet/vera20k) 0.4.5 及以上构建
   （已用 0.4.8 验证）与合法的《红色警戒2：尤里的复仇》零售游戏数据。
2. 主菜单 → 战术环境 → VERA20K：填写可执行程序与零售资源绝对路径；
   选择默认战术速度并保存、检查兼容性。原版模式作为可靠 A/B 基线。
3. 选择战区与普通陆地交战任务。选择「单独作战 · 1v1」或「邀请一名指挥官 ·
   2v1」，确认队友名单。签发、启动并在战术窗口游玩。
4. 战斗结束，OpenWDT-X 验证进程报告和退出码，自动保存并结算战争点、资金
   与经验。邀请模式不会因名单丢失而自动降为 1v1。
5. 组队时 VERA20K 使用一个人类席位与两个 AI 席位，三处独立出生点。受邀者暂由
   普通 AI 驱动，在 VERA20K 中可能显示为 Computer2，而不是战略人物名字。
   战斗指挥室显示实际写入配置的角色、颜色、出生点、团队及 Mod。

## 心灵游戏 v0.8.0

架空时间 2001-08-30。三阵营、七初始势力，30 名固定指挥官和七名非战斗关键人物。
新战役开局除原有司令部防御外，还可参加「北部通讯走廊 · 有限反击」，
在同一战略规则下选择真实歼灭战。局部占领不替代主线三次防御目标；
主线仍按战争点与剧本目标推动。同阵营及已合作阵营自动共享实时视野；独立 BOT 每周期进行非战斗勤务及符合资格的模拟任务。旧版 0.6.0、0.7.0 内容保留供旧存档加载。详见 [剧本完成度与演示指南](docs/MIND_GAMES_STATUS.md)。

### 剧本 Mod 工作区

路径：`content/mods/vera20k/mind-games/`。在 `payload/` 放置自行合法取得的
完整 INI 文件，后续可添加原创 rules.wasm / ui.wasm。`payload/` 不进 Git，
公开仓库不会附带原版文件。模组元数据与原创新增源码在可追踪目录。

将模组模式改为「使用剧本 Mod」后，正式剧本路线指定 `mind-games@0.1.0`，
每局独立复制并以同一 Mod 生成地图、探测、启动；缺少文件时拒绝启动。
教程仍使用原版。当前 Mod 仅是基线工作区，未提供自定义 WASM。

## 仓库结构

| Path | Responsibility |
|---|---|
| `apps/server/`, `apps/web/` | 唯一正式服务、Web 战略界面 |
| `packages/core/` | 通用战略内核（与具体战术游戏分离） |
| `packages/local/` | 本地存档、时钟、战役会话与情报 |
| `packages/runtime/` | 通用战术注册、路由、启动日志、恢复 |
| `packages/adapters/` | 外部游戏适配器 |
| `content/packages/` | 正式数据包、历史内容修订、战术路由 |
| `content/maps/`, `content/mods/` | 地理图集及隔离的外部游戏模组工作区 |
| `authoring/` | 指挥官、关键人物、势力与地点制作资料 |
| `tests/`, `scripts/`, `examples/` | 测试、校验和开发辅助 |
| `legacy/`, `content/legacy/` | 退役实现与历史数据 |
| `docs/` | 现行开发规范与归档 |

## 开发与更新

`npm test`：自动化回归；`npm run check`：内容校验；`npm run test:local`：
本地应用回归。运行前关闭旧服务，备份 `data/`。普通存档默认在 `data/local/`，
调试在 `data/local-debug/`；旧目录沿用规则见 [兼容策略](docs/COMPATIBILITY.md)。
应用、剧本、模组及外部协议版本独立管理。

- [架构](docs/ARCHITECTURE.md) · [玩法](docs/GAMEPLAY.md) · [剧本制作](docs/CONTENT.md)
- [战术运行时](docs/TACTICAL_RUNTIME.md) · [更新及诊断](docs/ALLIED_OPERATIONS.md)
- [开发](docs/DEVELOPMENT.md) · [版本历史](CHANGELOG.md) · [贡献规范](CONTRIBUTING.md)

## 授权与项目名称

OpenWDT-X 原创部分拟采用 [OpenWDT-X Noncommercial Source License 1.0](LICENSE.md)
（[中文说明](LICENSE.zh-CN.md)），允许非商业使用、研究、修改及免费分发；
二次分发必须提供完整对应源码并沿用相同许可。商业使用须另行获得权利人事先书面许可。
未经项目名称权利人许可，修改版、Fork 或二次打包不得继续以 OpenWDT-X 名义发布，
详见 [项目品牌政策](BRANDING.md)。由于禁止商用，该许可属于 source-available，
不是 OSI 定义的开源许可。实际权利人应在公开发布前确认采用及已有贡献的授权范围。

VERA20K 使用独立的 GPLv3 及其附加条款；其项目非商业请求不改变 GPLv3 授予的
商业使用权。OpenWDT-X 不重新授权或限制其原有许可。所有 EA 原版数据和其他第三方
材料均遵循各自适用条款。详细来源与限制见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
