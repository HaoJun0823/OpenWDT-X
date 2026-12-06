# 通用战术运行时与第一次真实对局

应用 0.0.42；战略剧本 0.8.0。当前阶段的目标是人类主导一场普通歼灭战，而非完成所有战术能力。

## 玩家操作（Windows）

1. 先确认 VERA20K 的可执行文件为 0.4.5 及以上构建（已用 0.4.8 验证 probe、随机地图生成与 spawn.ini 准备）。旧 0.4.4 仍不兼容，必须重新编译。启动契约假定 0.4.5 起保持稳定；上游若改动 --probe/--generate-map/-SPAWN 需重新审计并更新下限。保留原有正版零售数据；游戏资源不随本仓库分发。
2. 双击 OpenWDT-X 的 `start.bat`。主菜单 → 战术环境 → VERA20K，填写程序及零售资源的绝对路径，选择默认战术速度，保存并检查兼容性。每局使用独立战局目录作为 `settings_dir`，不读取玩家在 `%LOCALAPPDATA%/VERA20k` 的全局 VERA.INI：其中 `OriginalAI` / `BuildingProductionQueue` 等键会改变运行时规则摘要，而 `--probe` 报告的是 stock 摘要，读取会导致 `ExpectedRulesDigest` 不匹配、VERA 在开局前拒绝启动。
3. 新建或继续《心灵游戏》当前战役。默认玩家在欧洲势力（盟军）。确认剧情提示。
4. 打开「守卫司令部」陆地交战任务，选择 VERA20K，点击「邀请指挥官」。可选择一名可用直属 BOT 或同势力独立 BOT，例如富勒（以当前任务的真实名单为准）。
5. 签发真实部署，确认启动。受邀者保留原战略身份，在此局映射为同队独立 AI 席位。原版战斗为 1 真人 + 1 友方 AI 对 1 敌方 AI；三个不同颜色、三个独立起点。未邀请时为 1v1。
6. 在 VERA20K 窗口作战。游戏结束后返回 OpenWDT-X，结果自动核对、入账、刷新战略地图。若启动后退出/被强制终止且无法取得权威结果，按现有离线规则处理为败；明确启动前技术拒绝不产生战果。
7. 正式剧情开局保留原有防御阶段，并提供可选北部通讯走廊有限反击。完成司令部防御目标后，`strike-relay` 反击任务和地区发起进攻功能解锁。选择具备相邻己方陆地、敌对关系及前线容量条件的战区，发起进攻，完成同一组队部署流程。战役胜利按原有 WP 目标和规则计算，而非单局强制夺取战区。

受邀者只占本次行动席位，不自动加入小队，不改变政治归属；不额外发放一份独立战果。
保留同势力、状态、锁定、治理官职、排队、占用、资格校验。人类专属的剧情任务可有真人主导的外部协同，不开放独立 BOT 替代人类完成剧情。
战略时钟在真实部署期间保持不推进；返回后按原有速度继续。默认战术速度使用 VERA 的选项索引（0–6 或 8），与战略倍速无关。每次部署在开局配置中写入该值，不提供进程外强制修改已开始的战术对局。

## 职责与数据流

- `packages/core`：任务资格、真实交战阵营、冻结请求与参战名单、资金军备、幂等权威结算。
- `packages/runtime/policy.mjs`：验证内容包声明的战术路线；不接受脚本、EXE、Shell、任意路径。
- `packages/runtime/index.mjs`：可信适配器注册表、通用设置和部署接口。
- `packages/runtime/jobs.mjs`：隔离工作区、启动生命周期、持久日志、恢复。
- `packages/adapters/vera20k`：识别实际构建与国家/颜色能力、生成地图、写 INI、进程结果校验。`config()` 把 `settings_dir` 保持在每局独立战局目录（`.`），不读取玩家全局 VERA.INI——`OriginalAI` / `BuildingProductionQueue` 等键会改变运行时规则摘要而 `--probe` 报告的仍是 stock 摘要，混用会让 `ExpectedRulesDigest` 校验失败并阻止启动；这同时保证每局隔离与可复现。`random-map.mjs` 按交战地块的人口密度/繁荣度派生 VERA Advanced 滑块（技术建筑、废墟、损毁、平民、动物、中立守卫），让随机地图拥有与该地块相符的城市与人口；水域与无人地块保留原版生成。滑块写入 SED 并随地图摘要锁定，派生值记录在战局 manifest 供审计。`descriptor.mjs` 描述设置字段和能力；通用界面由描述生成。
- `packages/local/session.mjs`：根据实际战役状态和内容声明提供任务路线；浏览器不可指定敌方军备、任意执行参数或结果。
- `apps/server`：注册可信适配器，提供 `/api/tactical/<backendId>/{settings,probe,claim,start,recover}`、`GET /api/tactical/backends`。历史 `/api/vera/` 保留为兼容入口，不是新的平行产品。

可信适配器由应用注册；数据包不能动态执行代码。没有注册外部适配器时，仍能进入战略战役，现有 Mock 测试路径保持可用；正式 Native 自动战斗尚待开发。

## 剧本声明

当前 `content/packages/yuris-revenge/tactical.json`：

```json
{
  "schemaVersion": 1,
  "routes": [
    {
      "backendId": "vera20k",
      "profileIds": ["land-random"],
      "objective": "annihilation",
      "arsenalBindings": {
        "allied-kit": "allied",
        "soviet-kit": "soviet",
        "yuri-kit": "yuri"
      },
      "maxGuests": 1
    }
  ]
}
```

只有普通陆地 contest、声明的生成地图 profile、已知的双方军备映射以及适配器支持的部署才能签发真实对局。敌人取自实际进攻或防御方，而不是固定假定为苏军。相同军备的敌我仍按实际敌对阵营编队。
0.7.0 新剧本提供开局可选反击与 Mod 声明，0.6.0 保留在 revisions/ 供旧存档使用；旧存档不被自动改写。路线摘要和具体军备映射写入新签发请求，已签发对局不重新按新声明路由。历史归档的剧情修订不自动获得新路线。

## VERA20K 首轮契约

使用 Battle、Ares Off、ShortGame Yes；默认 `--no-mod`，也可启用剧本声明的隔离 `--mod mind-games`。基础军备固定开局，不支持额外卡片、天赋效果、特色单位、真实指挥官特性、定制城市图及其他目标。
`PlayerCount=1`；邀请时 `AIPlayers=2`，`NumPlayers=3`；Multi1 真人与 Multi3 友 AI 同队 0，Multi2 敌 AI 队 1。选取实际探测可用且互不相同的颜色、国家，三个起点分别为 0、1、2。
友方 AI 当前由 VERA 默认 AI 驱动（普通难度），OpenWDT-X 的人物档案/天赋尚不改变其微操或显示名。该席位的 actor ID 在部署请求、运行日志及战略战报中保留。
默认速度保存在既有 `vera20k-settings.json`（旧文件无速度则使用 3）。每局保留在既有 `vera20k-battles/<campaignId>/<battleId>` 隔离路径中，包含地图 SED、地图、spawn.ini、请求/任务日志、进程结果。
保留 VERA 自己的 ExpectedRulesDigest / ExpectedMapDigest；额外的 `launchDigest` 审计冻结请求、规则、地图、实际 INI 配置。只有受信进程报告及实际退出码一致才进入原有权威结算。

## 验收边界

Linux 自动化契约替身覆盖三席位、HouseTeams、速度写入、实际敌方军备、真实 HTTP API、拒绝非法邀请和浏览器战果、持久结算及存档恢复；不代表已经运行 VERA20K 图形游戏。
报告中的 0.4.4 与 0.4.5 不匹配曾是历史阻塞；现行适配器已放宽为 0.4.5+，并用本机 0.4.8 构建验证到 probe、随机地图生成与 spawn.ini 准备。这仍不等于完整实机单局验收：首次 Windows 实机需确认三方关系、出生点、AI 盟友不主动攻击玩家、正常胜负判定和战略结算。
不包含 VERA20K 二进制、零售素材或已实现的自定义 WASM，不承诺未开放的军备/卡片/多人能力。

## v0.0.40 validation

- `npm test`: 515 passed, 0 failed, 0 skipped (full regression).
- `npm run check`: passed.
- The VERA20K process tests use a contract double, not the retail game or a Windows graphical session. Actual VERA20K 0.4.5 launch and browser UI playthrough remain to be verified locally.

## 0.0.41 更新

明确 1v1 / 2v1 编队与名单回执，实际启动 INI 独立校验，隔离 Mod 装载，以及实机诊断见 [ALLIED_OPERATIONS.md](ALLIED_OPERATIONS.md)。此前 0.0.40 的 515 项测试是历史记录，而非本版测试结果。
