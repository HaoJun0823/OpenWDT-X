# 正式架构

## 一条启动链

`start.bat` → `npm start` → `apps/server/server.mjs` → `apps/web/index.html`

- 浏览器使用本地 HTTP API，只接收经过授权的玩家投影。正常与 Debug 共用应用。
- `packages/local/session.mjs` 管理本地用户、剧本库、战役实例、保存/加载与权限边界；`realtime.mjs` 管理服务端时钟；`packages/runtime/jobs.mjs` 管理外部对局生命周期；`packages/local/vera-jobs.mjs` 仅保留旧导入兼容。
- `packages/core/index.mjs` 为正式内核入口，导出 `WorldKernel`、`loadKernelPackage`、`KernelError`、命令类型及本地存档工具。状态只能经合法命令、规则及可信战果变更。
- `packages/core/` 下的经济、战争、治理、情报、设施、战略、人物和天赋是领域模块，不能依赖具体网页布局或具体游戏剧情。
- `packages/adapters/vera20k/index.mjs` 实现当前 VERA20K 0.4.5+ 源兼容契约（版本自洽且不低于 0.4.5，已验证 0.4.8）；`random-map.mjs` 提供共用随机地图配置。
- `apps/web/` 的地图为全屏主工作区，悬浮 HUD、对话框、新闻资料夹和战报抽屉均使用授权投影。`geoscape.mjs` 为共享地图渲染模块。

## 数据边界

正式包在 `content/packages/<稳定包ID>/`。地理资源在 `content/maps/`，作者工作区在 `authoring/`。
引擎保持数据驱动；剧本只能声明受验证的命令、条件、触发器和参数，不执行任意脚本、Shell、SQL 或网络请求。
剧本的阵营、势力、军备、人物、地点必须通过稳定 ID 关联；双语文本只负责展示。

`legacy/` 是退役的旧服务、旧网页和旧领域实现；它不属于正式启动链。历史内容位于 `content/legacy/`。旧实现回归测试共享经明确引用的地图和随机地图生成工具。
历史文档在 `docs/archive/`，不能作为覆盖现行实现的指令。

## 安全及真实战术边界

本地服务只监听 loopback；API 令牌、同源检查、CSP 和单写者锁不能因重构而移除。
不要相信客户端直接报告的战果，不把 Mock、开发用合同替身或本地访客机制描述成生产认证、真实联网或真实对局验证。
外部军备、固定地图和特色战术效果只有在适配器实际支持并通过验收时才启用。

## 通用战术执行层

适配器注册、任务路由、运行日志和恢复由 `packages/runtime/` 负责。内容包的 `tactical.json` 声明能力需求与军备映射；设置表单由适配器描述生成。实际结算仍由核心内核完成。见 [战术运行时](TACTICAL_RUNTIME.md)。
