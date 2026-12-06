# OpenWDT-X

**EA has not endorsed and does not support this product.**

[English](README.en.md) | 简体中文

**一个以数据包驱动的 GPLv3 开源战略战争游戏引擎。**
OpenWDT-X 将世界地图、战略任务、虚拟指挥官、派系治理、经济与战役历史连接起来；
真实战术游戏由独立适配器调用，而非内核的强制依赖。
当前项目附带的独立非商业同人剧本为《心灵游戏 · 第一章：沉默的世界》。

> 本项目不是 EA 或 VERA20K 的官方产品，不包含游戏本体。游戏、角色及第三方
> 资源权利归其各自权利人所有。请阅读 [法律声明](LEGAL.md) 与 [第三方授权与来源](THIRD_PARTY_NOTICES.md)。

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

## 开源许可与法律声明

本仓库采用按组成部分划分的许可。**引擎开源，独立原创剧本内容非商业授权。**

| 组成 | 许可与声明 |
| --- | --- |
| OpenWDT-X 原创引擎及其完整对应源码 | [GNU GPLv3（GPL-3.0-only）](LICENSE.md) |
| 《心灵游戏》可独立授权的原创内容 | [CC BY-NC-SA 4.0](content/packages/yuris-revenge/LICENSE.md) |
| 其他独立原创剧本及制作资料 | [剧本内容许可](content/LICENSE.md) |
| 项目法律声明与 GPL 违规追责 | [LEGAL.md](LEGAL.md) |
| 名称与品牌 | [BRANDING.md](BRANDING.md) |
| VERA20K | [上游 GPLv3](https://github.com/YuriPlanet/vera20k/blob/main/LICENSE-GPL) · [上游法律声明](https://github.com/YuriPlanet/vera20k/blob/main/LEGAL.md) |
| Electronic Arts / C&C | [C&C 模组指南](https://www.ea.com/games/command-and-conquer/news/modding-faq) · [EA 内容政策](https://help.ea.com/en/articles/security-and-rules/ea-content-policy/) |
| 其他第三方软件与地图数据 | [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |

GPLv3 允许引擎代码的商业使用、修改与分发，分发时须履行 GPL 对应源码等义务。
独立剧本采用 CC 署名—非商业性使用—相同方式共享 4.0 国际许可；
该非商业限制不适用于 GPL 引擎，也不限制任何第三方原有许可授予的权利。
用户可以为引擎制作并独立授权其他剧本。项目名称与品牌并不随代码许可自动授权。

本项目保留依法追究 GPL 违规与著作权侵权的权利，具体见 [LEGAL.md](LEGAL.md)。
该声明不增加 GPLv3 的额外限制，不因身份或其他项目的历史争议剥夺依法取得的 GPL 权利。

[许可证中文说明](LICENSE.zh-CN.md) · [贡献规范](CONTRIBUTING.md) · [作者制作资料许可](authoring/LICENSE.md)

发布内容仅授权相关版权人实际有权授权的部分。外部游戏与原版素材不随本仓库提供；
请遵守其各自条款。本项目不声称已经获得 EA 或 VERA20K 的官方认可。
