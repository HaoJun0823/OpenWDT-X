# 版本与兼容规则

本次是目录、命名、文档及入口整理，不是引擎从 schema 2 迁移到 schema 3。

| 类型 | 处理规则 |
|---|---|
| 应用版本 | `package.json` 是唯一版本源，服务端将版本注入网页 |
| 源码路径 | 正式路径无 v1/v2 后缀；旧实现集中在 `legacy/` |
| 剧本版本 | 独立管理 `manifest.packageVersion`，心灵游戏当前 0.8.0，0.6.0/0.7.0 已归档 |
| JSON schema | 保持所有现有 schemaVersion 数值，含档案 schema 1 与内核包 schema 2 |
| 地图数据 | 保留历史几何文件版本、`render-v008`、哈希与地理 ID |
| 版本化协议 | VERA20K 接受 0.4.5 及以上自洽构建（已验证 0.4.8）；校验版本与签名身份一致，持久化格式与渲染契约不变 |
| 稳定 ID/哈希 | 不修改旧包、战区、人物、种子命名和历史命令 ID |
| Git 和历史文档 | 保留提交历史及旧版设计记录，不伪造或重写历史 |

### 路径映射

| 旧路径 | 正式路径或归档 |
|---|---|
| `apps/server-v2/` | `apps/server/` |
| `apps/web-v2/` | `apps/web/` |
| `packages/core/v2/` | `packages/core/` |
| `packages/local-v2/` | `packages/local/` |
| `packages/adapters/vera20k/v2.mjs` | `packages/adapters/vera20k/index.mjs` |
| `content/v2-packages/` | `content/packages/` |
| 原 `apps/server/`、`apps/web/` | `legacy/apps/`（共用 geoscape 保留正式路径） |
| 原 `packages/core/engine.mjs` 等旧模块 | `legacy/packages/` |
| 原 `content/packages/` 和 `content/scenarios/` | `content/legacy/` |
| `*-v2.test.mjs` | 无版本后缀测试，旧实现测试 `legacy-` 前缀 |
| 历史开发文档 | `docs/archive/` |

### 存档和设置

只存在 `data/v2/` 时继续使用它；否则新建 `data/local/`。
同时存在两目录时拒绝隐式选择，须设置 `OWDT_DATA_DIR`。
Debug 独立遵循同样规则。此兼容处理不修改存档文件内容。
旧环境变量 `OWDT_V2_*` 兼容。语言设置从旧 localStorage 键读取作为后备，新设置写入现行键。
未迁移老一代 `legacy` 引擎的存档格式：不要把它的整个数据根目录当成正式内核存档目录。

旧剧本、旧修订、旧协议测试以及需要稳定性的 v1/v2 内部值是有意保留的。
历史命名不再用于区分两个正式应用。
