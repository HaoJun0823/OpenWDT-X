# OpenWDT-X · v0.0.33 心灵游戏

Windows 双击 `start.bat`，浏览器打开 http://127.0.0.1:4790。
需要 Node.js 22 或更新版本。没有新增运行时第三方依赖。

从 v0.0.32 正式仓库 `e7849cf` 继续开发；沿用原 Git 历史、存档边界、世界地图和游戏规则。

## 开始游戏

- 首次游玩：基础训练，在同一张 4,123 战区地球地图上完成六个训练步骤。
- 正式剧本：**心灵游戏 · 第一章：沉默的世界**。
- 世界地图是整个游戏内工作区的背景。01—05 菜单、任务、情报和战报浮在地图上，长内容在各面板独立滚动；可选择“纯地图”隐藏 HUD。
- 点击底部“展开新闻”，打开战地通讯资料夹。分类、周期、未读、搜索、分页、正文和定位全部在资料夹内。
- 派系治理 → 派系徽标与颜色：符合权限的派系代表或军官可从标准色和标准徽标中选择，也可上传 PNG/JPG/WebP，由浏览器转换为小型 PNG。
- 新建本地档案/身份与归属：从 A、B 词库组合双语代号，也可自定义本地代号。NPC 档案由剧本文件提供。

## 编辑虚拟指挥官（剧本作者）

当前故事的正式填表文件：
`content/v2-packages/yuris-revenge/commanders.json`

教程的 NPC 文件：
`content/v2-packages/tutorial/commanders.json`

内部 `yuris-revenge` 包 ID 保留，以兼容历史数据和军备桥接。玩家界面使用新标题。
详见 [NPC 填写与本地化](docs/NPC_AUTHORING.md)。

## 运行及维护

`start.bat` → `npm start` → V2。
Debug 使用同一入口 `start.bat --debug`，默认独立存档目录 `data/v2-debug/`。
普通存档放在 `data/v2/`。关闭旧程序后再迁移或合并，勿覆盖个人存档。
本包不携带个人存档、外部游戏程序、原游戏资源或本机配置。

主菜单设置中配置 VERA20K。现有真实战斗支持范围未扩大；其余战术仍明确标记 Mock。
更名不代表对现有角色、军备和外部游戏素材完成版权授权或原创化。

`npm test`：自动化回归。`npm run check`：内容校验。

- [本轮 UI 及身份回归验收](docs/UI_IDENTITY_REGRESSION.md)
- [历史地块实现与地图生成边界](docs/ATLAS_EXPERIENCE.md)（其中布局章节已由当前悬浮 HUD 方案取代）
- [历史版本说明](CHANGELOG.md)
