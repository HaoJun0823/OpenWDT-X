# OpenWDT-X

轻量、面向数据驱动的战略战役引擎。当前正式剧本：**心灵游戏 · 第一章：沉默的世界**。

## 开始游戏

Windows 双击 `start.bat`，浏览器访问 http://127.0.0.1:4790。
需要 Node.js 22 或更新版本，无额外运行时第三方依赖。
其他系统在仓库根目录运行 `npm start`。
调试模式使用同一入口：`start.bat --debug`（或 `npm start -- --debug`）。

首次游玩推荐“基础训练”。正式战役采用同一张 4,123 战区地图。
在主菜单「战术环境」配置 VERA20K 0.4.5 程序、零售游戏资源目录和默认战术速度。
《心灵游戏》及基础训练的普通陆地交战任务可选择真实战术后端：单人 1v1，或邀请一名符合资格的同势力指挥官组成 2v1。当前仅支持基础军备、随机地图和原版歼灭战（ShortGame=Yes），其他任务仍明确标记 Mock。
VERA20K 0.4.5 实机验收须在玩家的 Windows 环境完成；0.4.4 二进制不能通过现行契约。详见 [首次实战操作](docs/TACTICAL_RUNTIME.md)。

## 仓库结构

| 路径 | 职责 |
|---|---|
| `apps/server/` | 唯一正式本地 HTTP 服务 |
| `apps/web/` | 唯一正式网页客户端、地图、交互和美术 |
| `packages/core/` | 通用战略内核与天赋系统 |
| `packages/local/` | 战役库、存档、实时钟、情报投影及战术任务协调 |
| `packages/runtime/` | 通用战术注册、路由、部署日志与恢复 |
| `packages/adapters/` | 外部战术游戏适配器 |
| `content/packages/` | 正式数据驱动剧本及可读取的内容修订 |
| `content/maps/`、`content/mods/` | 地理图集与外部军备资源 |
| `authoring/` | 指挥官、关键人物、势力、地点的作者资料与工具 |
| `tests/`、`scripts/`、`examples/` | 自动化测试与开发辅助工具 |
| `legacy/`、`content/legacy/` | 已退役实现与旧数据，仅供历史回归 |
| `docs/` | 现行规范；`docs/archive/` 保留历史开发记录 |

## 保存与更新

普通新存档默认放在 `data/local/`，调试存档在 `data/local-debug/`。
如果只存在原来的 `data/v2/`（或 `data/v2-debug/`），程序直接沿用该目录，
不复制、不自动升级存档格式。如两种目录同时存在，程序要求通过 `OWDT_DATA_DIR`
指定要使用的存档目录，避免读取错误的战役。旧环境变量继续兼容。
更新前关闭程序并备份整个 `data/`；不建议把新 ZIP 直接覆盖旧目录，因为会留下已迁移的旧源码。

应用版本以 `package.json` 为准；内容包版本、存档 schema、地图版本及外部协议版本独立管理。

## 开发与内容制作

- `npm test`：全部自动化回归（含历史兼容测试）
- `npm run check`：内容、内核、正式剧本、作者名册与旧包验证
- `npm run test:kernel` / `npm run test:local`：按模块运行
- `npm run test:legacy`：历史实现回归，不是另一套游戏入口
- `npm run check:authoring`：核对固定指挥官与关键人物制作名册

编辑《心灵游戏》：`content/packages/yuris-revenge/`。
编辑作者资料：`authoring/`，先检查、暂存，再审阅合并正式剧本；不要直接修改个人存档。
内部 `yuris-revenge` 是稳定包 ID，不是玩家显示标题。

## 当前文档

- [架构与目录职责](docs/ARCHITECTURE.md)
- [战术运行时与首次实战](docs/TACTICAL_RUNTIME.md)
- [游戏规则与交互概览](docs/GAMEPLAY.md)
- [剧本和人物制作](docs/CONTENT.md)
- [运行、开发与更新](docs/DEVELOPMENT.md)
- [版本及兼容策略](docs/COMPATIBILITY.md)
- [历史版本记录](CHANGELOG.md)

本仓库不包含个人存档、原游戏资源、外部游戏程序或本机配置。
当前为本地离线引擎，尚非生产级在线服务。更名不等同于取得第三方素材或角色授权。
