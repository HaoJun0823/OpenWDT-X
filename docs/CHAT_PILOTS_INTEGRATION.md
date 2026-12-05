# OpenWDT-X 对话开发成果 · Git 集成说明

## 基线与范围

- 基线：v0.0.24，`366088b661f56a0dc5308aa17db65ed526b54aad`
- 分支：`integration/chat-pilots`
- 本分支是四个已恢复的 Pilot 的累积源码，不是 v0.0.30 或正式发行版。
- Economy 已包含恢复的 `packages/core/talents/index.mjs` 与 `legacy-v1.mjs`、试验天赋数据及 RP 奖励；不包含缺失的完整 Vanguard 启动/配置工具。
- 未恢复：v0.0.25–v0.0.30 的完整历史仓库、Vanguard Pilot 0.1–0.3 的独立完整源码。真实 VERA20K 原始参考仓库不是本分支的修改对象。

## 提交顺序

| 阶段 | 主要改动 | 说明 |
|---|---|---|
| Economy | 统一卡片、费用预留、RP 奖励、天赋域 | [规则与限制](economy-integration-0.1.md) |
| Regional | 区域保障、公共工程、筹资 | [规则与限制](regional-integration-0.1.md) |
| Operations | 战术支援采购、关键城市完整度、战略卡 | [规则与限制](operations-integration-0.1.md) |
| Autonomy | 设施充能、公共战略卡、BOT 自主提案 | [规则与限制](autonomy-integration-0.1.md) |
| Integration | 保留原启动方式、增加测试及演示入口 | 本文 |

前四阶段按原始归档的实际文件内容提交；第五阶段仅整合 npm 脚本及文档。原 `start` / `start:v2`、`dev` / `dev:v2`、`check`、地图、正式 UI、HTTP 服务、旧内容包及第三方代码不覆盖。四份 Pilot 的 README 和 package.json 不作为正式仓库替换件，历史补丁、生成日志、旧 zip 不入提交。

## 本机检查

Node.js >=22；无需引入第三方依赖。

```sh
npm run test:pilots
npm run test:kernel
npm test
npm run check
npm run pilot:economy
npm run pilot:regional
npm run pilot:operations
npm run pilot:autonomy
```

真实外部适配器的高级战术采购仍受能力限制；没有修改生产版 UI，也没有迁移已有存档或启用任何正式剧本的新规则。不要直接将旧存档与更改后的内容摘要混用。

## 后续合并注意事项

若目标仓库已升级到 v0.0.30 或更高版本，先在单独分支/工作树使用 Git 三方合并。优先人工核查 `war.mjs`、`economy.mjs`、`kernel.mjs`、`commands.mjs`、`facilities.mjs`、`governance.mjs`、`intelligence.mjs`、`strategic.mjs` 与本地战斗适配器、存档/投影/教程。确保真实进程退出、取消、失败、奖励只结算一次，研究消费与重置审计兼容；不要把旧版整文件覆盖到最新版。

本轮未进行真实 VERA20K 启动、浏览器人工验收、全地图长期平衡、v0.0.30 冲突解决，也未重写缺失的 Vanguard 文件。各试验数值保持原源码，不代表最终游戏平衡。
