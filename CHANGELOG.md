# Licensing update — v0.0.42

- Separate original engine software (GPL-3.0-only) from independently
  licensable original scenario content (CC BY-NC-SA 4.0).
- Add LEGAL.md, GPL compliance and rights-reservation notice, updated
  branding and contribution policies, and explicit third-party provenance.
- Update both README pages and content/authoring license notices.
- No runtime, scenario revision, map-generator, or executable version change.

# 未发布 — VERA20K 0.4.5+ 启动契约 / 地块驱动的随机地图

- 桥接对局的 `settings_dir` 保持每局独立战局目录，不读取玩家全局 VERA.INI。全局 INI 的 `OriginalAI` / `BuildingProductionQueue` 会改变运行时规则摘要，而 `--probe` 报告 stock 摘要；实测读取全局 INI 会让 `ExpectedRulesDigest` 与本地摘要不匹配（0.4.8 实机启动被拒），故回退该尝试。开局资金由 `spawn.ini` 固定为 10000。
- VERA20K 版本校验放宽到 0.4.5 及以上：要求版本与签名身份自洽，不再绑定具体补丁版本；旧 0.4.4 与非自洽报告仍被拒绝。本机 0.4.8 已验证 probe、随机地图生成与 spawn.ini 准备，完整实机单局仍待验收。
- 随机地图按交战地块的公开人口指数与繁荣度生成 VERA Advanced 滑块：人口带来平民/守卫，繁荣带来科技建筑，贫困带来废墟与战损，稀疏带来动物；水域与无人地块保持原版。滑块纳入 SED 与地图摘要，派生值记入战局 manifest。
- 现行文档同步为 0.4.5+ 与地块生成规则（archive 历史记录保留原文）。

# v0.0.42 — Living allied world / Mind Games 0.8.0

- Optional, non-transitive allied live vision and limited non-secret allied battle report audiences; no borrowed raw observations stored.
- Independent BOT routine assignments each cycle, real capped reconnaissance reports, seeded fair task selection, and per-faction autonomous-only logistics missions.
- Commander roster, sector activity, map marker and intelligence source presentation; simulated results remain distinct from live deployments.
- Add Ackerman, Romanov and Cherdenko as noncombat personages, retain Dugan, Einstein, Zelinsky and Yoshiro. Archive the exact 0.7.0 revision.
- Bilingual README and actual scenario status/demo guide. VERA20K bridge protocol and optional Mod workspace unchanged.

# v0.0.41 — Allied operations verification / Mind Games mod

- Explicit solo/team deployment intent, frozen invitation IDs checked at claim and start,
  independent checks of the serialized VERA spawn roster, and seat receipts in battle control.
- Preserve the successful stock launch/result contract. Scenario Mod mode stages one isolated
  copy for both probes, map generation and execution, with file hashes and no silent fallback.
- Mind Games 0.7.0 adds the optional Northern Signal Corridor offensive and localized
  campaign messages; existing 0.6.0 saves retain their archived package.
- Add Mind Games mod metadata and local payload workspace. Original retail INIs are kept
  out of Git; no custom WASM is supplied.
- Bilingual README, proposed noncommercial reciprocal source license, independent
  project-name policy, third-party notices and contribution guidance.
- Real 0.0.40 launch and result reception reported by the maintainer; missing allied AI
  not yet reproduced in a real VERA match. Contract regression is not Windows acceptance.

# v0.0.40 — 可选战术环境与协同歼灭战

- 抽离通用 `packages/runtime/`（适配器注册、内容路线、部署日志和恢复）；新增战术环境设置页，按适配器描述显示字段。保留历史 API、设置及日志路径。
- 《心灵游戏》与教程声明可选 VERA20K 普通陆地歼灭路线；根据实际敌我军备选择国家，支持 1v1 或邀请一名合法 BOT 的 2v1。人类主导协同不赋予独立 BOT 剧情权限。
- 三个独立随机地图起点、固定初始同队关系、独立战术速度；战术部署期间战略钟停止。参战 Actor ID 与后端记录进战略战报。
- 旧内容版本、初始人物、任务目标、地图、结算规则与存档格式保留；正式 Native 战斗及 Mod、天赋与额外卡片等暂未接入。
- 契约替身测试通过不等于 Windows 实机对局完成。实际 VERA20K 需 0.4.5 源码兼容构建，0.4.4 不兼容。

# v0.0.39 — 统一正式仓库结构

- 唯一启动链使用 `apps/server/`、`apps/web/`；正式内核、本地服务、战术适配器和内容包去除开发代号后缀。
- 原旧实现集中到 `legacy/` 和 `content/legacy/`；保留旧测试和 Git 历史，开发文档集中归档。
- 应用版本统一从 `package.json` 注入网页；不改剧本 0.6.0、schema、地理图集版本、存档哈希或稳定 ID。
- 新存档默认 `data/local/`；兼容既有 `data/v2/`，遇到双目录时要求明确选择。保留旧环境变量、语言设置和地图库静态路由兼容。
- 不改变游戏平衡、人物、地图或战术桥接能力。

## v0.0.38 — 统一正式剧本与人物名册

- 从上传的 v0.0.36 Git 基线继续开发；心灵游戏内容升级至 0.6.0，0.5.0 完整归档。
- 七势力、30名固定指挥官、四名关键人物正式接入；旧角色ID和任务/傀儡势力引用保留。
- 可持久化的2001年战役时钟、六小时经济周期、城市与特殊地点标记、双语可搜索人物名册。
- 关键人物俘获/失联、转移、营救任务、事件及归属效果；公共建设捐助、直接攻击/侦察入口。
- 主菜单与HUD整理；制作目录统一归档。真实战术地图和军备适配范围未扩大。
- 新势力的初始领地、资金和高级NPC加成为当前试验平衡；既有存档保持原剧本版本。

## 0.0.36 — Continuous command

- Immersive local title screen and independent icon command shortcuts, with retained map-first layout.
- Unified regional action chooser reuses existing construction, funding, delegation, joint and facility controls.
- Server-owned realtime clock for non-training campaigns: pause, 1×/2×/4×; atomic logistics ticks and independent randomly spaced eligible BOT result pulses.
- Real-time human results no longer cause extra world advances; optional persisted mode retains legacy/tutorial compatibility.
- Research/design note for geographic specialty arsenal production, expedited procurement and multiple compatible tactical cards. Not enabled in this release.

## 0.0.35 — Map-first command interface

- Restore original illustrated narrative event window and dossier event artwork.
- Consolidate resources/time/navigation in the upper strip; direct selected-sector inspector, compact operation outliner, upward-opening dispatch drawer.
- Separate mission invitations from permanent squad recruitment; limited same-faction independent BOT temporary participation in eligible solo Mock missions.
- Add authorized map overlays for mission counts, known sites, active deployments and queued proxy assignments, with layer controls.
- Preserve single launcher, data package IDs, existing palettes and news/archive functions; verify desktop and mobile interactions with actual local service.

## 0.0.34 — Command layers & dispatch drawer

- Keep the world backdrop; replace long persistent action panels with bounded mission, sector and management dialogs.
- Dedicated operation preparation and active-battle control; existing legal proxy selection, recruit, delegate and contract actions.
- Single modal navigation stack retains parent selections and scroll, compact confirmations, inline errors.
- Read-only authorized dispatch feed, recent-report drawer, five-second aggregated notification and session unread state.
- Desktop/mobile layouts and actual browser/engine Mock interaction checks. No new tactical bridge or game-rule changes.

## 0.0.33 — Mind Games, map-overlay HUD and correspondence dossier

- Restore full-screen Earth backdrop beneath bounded floating HUD in all five workspaces; no central cropped map.
- Recover V1 news archive categories, cycle and unread filtering, search, paging, article reading, read state and map navigation in the V2 game.
- Rename story presentation to Mind Games, archive the original published revision; preserve underlying rules and IDs.
- Standard faction palette, preset and bounded raster emblem uploads, authority and persistence.
- Bilingual A/B callsign keys, optional local custom callsigns, fixed NPC authoring records and private/public split.
- Keep one startup path; no new runtime dependency. Actual-browser offline fixture verification and engine regression tests.

## 0.0.32 — Shared Earth atlas and bounded workspaces

- Training now uses the full shared atlas; archive original training revision.
- Map-first facility inspection and construction, eleven geographic navigation groups, deterministic generator presets, faction-authorized sector nicknames.
- Fixed desktop/mobile workspaces with bounded diplomacy, mission, and intel panels; keep existing command-terminal visual identity.
- Single V2 startup chain, explicit Debug data directory. No expansion of external battle support.
- Baseline is the supplied `66a0212` repository, not the unavailable full v0.0.31 release.

# Changelog

## 0.0.30 — VERA20K V2 local bridge

- Add source-audited VERA20K 0.4.5 desktop 1v1 launch path for tutorial generated land contests, with explicit local setup and real battle controls.
- Preserve autosaved issued/running state; persist validated process result before idempotent external settlement. Voluntary quit and unverified post-launch interruption count as defeat; confirmed pre-match technical errors do not settle.
- Add local recovery and process shutdown handling; started Mock aborts also settle as loss. Legacy adapter, kernel rules and authored scenarios unchanged.
- 12 new process-contract/HTTP/recovery tests, 400/400 total; content validation passed. Real VERA20K and Windows/browser acceptance remain pending.

## 0.0.29 — Basic Training

- Add an independent two-camp, nine-sector guided tutorial, six real engine milestones and fixed training settings.
- Public lesson metadata, server-projected progress, default tutorial selection, read-only training report and independent restart.
- Add eight tutorial acceptance tests. Preserve official YR content, neutral scenarios, strategic kernel, Earth atlas, legacy runtime and VERA20K bridge.
- Real browser acceptance remains blocked in the test environment; Mock tactical results only.

## 0.0.28 — Strategic Command playtest revision

- Restore original-style map-first command HUD, identity emblem, angular panels, and front-screen navigation on the real V2 service.
- Explicit rehearsal clock uses revision-guarded `world.wait`, no simulated client state or background catch-up. Visible snapshot comparisons show changing fronts, offers and personal funds.
- Add logistics, survey and follow-up supply missions in YR package 0.4.0, with actual rewards and narrative events. Archive 0.3.0 for existing saves.
- `start.bat` now launches V2; `start-legacy.bat` preserves the original V1. No VERA20K changes or new runtime dependencies.
- Direct Chromium navigation remains blocked in the test environment. Real device UI acceptance remains pending.

## 0.0.27 — Yuri’s Revenge V2: Resistance

- Add the first project-official category V2 fan scenario, reusing all 4,123 Earth cells and the original V1 camp-level ownership.
- Four active factions, two empty matched-arsenal puppet slots, eleven actors, eighteen facilities and three arsenals. Real defense, counterattack and eastern recovery routes using existing domain rules.
- Optional authorized-event equality filters and bilingual public mission titles. Prefer the official-category scenario in the library with development packs opt-in.
- Eight additional tests: 373/373 final regression, content validation, real previous-save compatibility. Mock only; browser acceptance, full balance and external tactical integration remain pending.

## 0.0.26 — Campaign Lifecycle V2

- Read-only campaign review without activating saves; scoped searchable reverse history with revision-aware paging.
- Actual personal/proxy battle reports, distinct actor and campaign outcomes, and observation-only objective summaries.
- Fix latest dispatches beyond 500 records; share authorized history scan with narrative generation.
- Stabilize stochastic test fixtures, add 12 review/lifecycle tests. 365/365 full regression and content validation pass; 100-cycle isolated extension and configured Earth victory verified. Actual v0.0.25 save reload and review preserve bytes.
- No production world-rule, map, official scenario, legacy runtime or VERA20K change. Browser navigation blocked; real interaction not verified.

## 0.0.25 — Campaign Experience V2

- Optional per-package launch options mapped to real solo contribution and initial faction simulation strength; validated seed and effective-definition compatibility.
- Authorized bilingual narrative journal, persistent read/acknowledge metadata in the existing atomic save envelope, and an in-game dispatch strip and story dialog.
- Recovery UI follows real invitation readiness, eligible missions and separate actor/campaign outcomes. No new world mutation shortcuts.
- 18 new integration tests and actual v0.0.24 save compatibility check. No new runtime dependency, Earth asset, legacy runtime or VERA20K changes. Browser navigation blocked in test environment; real browser interaction remains unverified.

## 0.0.24 — Global Command V2

- Shared verified Earth atlas registry and campaign-scoped overview/detail endpoints; 4,123 regions, 170 existing tiles, no duplicate geometry or hidden control data.
- V2 observation-only atlas rendering reuses original camera, LOD and exact picking; sector lookup, mission focus and neutral atlas lab. Previous schematic package unchanged.
- Advanced bilateral arsenal/permit and joint-operation forms, public investment/bounty publication, officer budget, agreement revocation and payer-scoped contract closure.
- 15 new tests; 229 core V2, 33 local/atlas, 73 legacy, 335 total. No new dependencies or changes to legacy assets, official scenario or tactical adapters. Setup/narrative/recovery UX remains pending.

## 0.0.23 — Command Terminal V2

- Independent loopback V2 service, local User profiles and named atomic campaign saves with exact content/map compatibility and actor binding.
- JSON-discovered neutral Frontier Operations lab, nine regions, one human, autonomous BOTs, actual victory/deadline. Mock-only tactical lifecycle and scoped player command transport.
- Native responsive web terminal: library, topology, mission deployment, proxy queue, facilities, governance, personal contracts, identity/recovery entry and result journal.
- 18 new local-service tests; 229 core V2, 73 legacy, 320 total. No new dependencies. Legacy UI, official scenario, maps and VERA20K unchanged. Full atlas and advanced UI workflows remain pending.

## 0.0.22 — Strategic Operations V2

- Optional data-driven long-range operations, single-use charged discounts, actual front creation, audited organization cost and authorization invalidation.
- Command facility effects constrain combined autonomous/proxy simulation quotas. Reserved matching-arsenal puppet slots, per-region provenance, network disruption and ordinary liberation battles.
- Site-only restricted missions, affiliation-bound clearances and proxy constraints; occurrence-time history audiences, explicit disclosure and limited local player read/write projections.
- 39 new tests, 229 V2 and 302 total. Neutral eight-region demo; no new runtime dependencies, legacy content/WEB changes or VERA20K changes. V2 playable service/UI and official narrative remain pending.

## 0.0.21 — Diplomacy & Governance V2

- Optional JSON-driven political offices, rank-weighted frozen electorates, one-seat-per-faction camp decisions, scoped bilateral approvals, bounded daily authorization and savepoint execution.
- Explicit camp relations/ceasefire expiry, faction relations, joint operations, resource and construction-permit approval, limited autonomous ballots and safe-reception invitations.
- Observer-specific intelligence, radar coverage, expiring reconnaissance snapshots, nonrecursive sharing and a restricted local player projection. Full remote authentication and secret-event/receipt filtering remain pending.
- 46 new tests, 190 V2 and 263 total. No new runtime dependency or changes to official scenario, old Web or tactical adapters.

## 0.0.20 — Strategic Facilities V2

- Optional JSON-driven facilities, unique zone occupancy, construction/acceleration, maintenance, finite production, capture/disable/destroy and paid restoration.
- Audited public stock, durable construction permits, explicit bounded use-only sharing, mock/simulated frozen capability IDs and invalidation. Typed radar/command/relay queries and charged target-event primitives.
- 37 new tests, 144 V2 and 217 total. Neutral lab. Full strategic special effects, public governance, intelligence visibility and V2 Web pending; no official content or tactical bridge changes.

## 0.0.19 — Economy V2

- Optional finite economic pools, audited money/stock transfers, authored bounty and investment contracts, explicit executor payouts and unused-budget refunds.
- MCV reservation/consumption for mock battles and authorized proxy orders, atomic cancellation and faction inheritance, save ledger replay.
- 32 new economy tests, 107 V2 and 180 total. No new runtime dependencies, official narrative changes or tactical bridge changes. Facility production and public governance remain pending.

## 0.0.18 — World Director V2

- Optional JSON-driven adjacent front generation, automatic attack/defense offers, autonomous BOT scheduling, one-shot authorized proxy queue and deterministic outcomes.
- Offline strategic inclination, skill/strength probability model, occupancy and bounded alternating allocation; atomic cycle persistence and immediate invalidation.
- 28 new director tests, 75 V2 and 148 total. Neutral data lab; no official content changes or real external game execution. Legacy Web and tactical bridges unchanged.

## 0.0.17 — War Kernel V2

- Optional data-driven V2 war definitions, contest ownership, mission targets, frozen battle requests, idempotent settlement, rank experience, recovery missions, pause and explicit time.
- Authorized low-level simulation and participant occupancy budgets; automatic scheduler and player proxy queue remain pending. No real game execution or verification.
- 26 new war tests; 47 V2 tests, 120 total. Neutral lab data and demo. Legacy UI, scenarios, maps and tactical bridges unchanged.

## 0.0.16 — World Kernel V2

- Versioned, data-driven V2 core for dynamic camps/factions, exclusive zone ownership, actor identity, configurable ranks, BOT-only proxy rosters and recovery lifecycle.
- Confined JSON test package loading, declarative event rules, atomic state/receipt transactions, structured history and local save store.
- Neutral headless laboratory and 21 new tests; 94 total tests. Approved GDD 2.3 in repository.
- Engine-first development; formal scenario production deferred. Legacy runtime, scenarios, map and tactical adapters unchanged. V2 not yet connected to Web or battle execution.

## 0.0.15 — Resistance Network

- Optional data-driven faction relations, static command rosters and bounded deterministic virtual operations in solo world transactions.
- YR eastern front, four virtual commanders, actual Allied–Soviet relation transition, faction intelligence UI and simulated battle archive.
- Exact previous YR revision preserved for existing saves. 73 tests, 607 localized keys; browser acceptance. Tactical adapters and atlas unchanged.

## 0.0.14 — Psychic Dominion

- Horizontal scenario shelf with edition filter and scroll controls; retain development packages and legacy saves.
- Add sole first-party unofficial YR scenario, three factions, 15 nodes, two resistance fronts, five event notices and articles.
- Real initial control counts, reserved inactive Soviet strength label and active-front HUD fallback.
- 66 tests, 572 localized keys; eight-battle chapter and failure routes. Core, atlas and adapters unchanged.

## 0.0.13 — Campaign Command

- Start/mode selection, offline configuration, independent save library and read-only chronicle.
- Optional package setup.json, frozen strategic difficulty and relative faction strengths; actual mission contribution and rule pressure scaling.
- UUID named save envelopes, legacy save compatibility; align Signal Relay closure deadlines with 24/48 task expiration.
- 62 tests, 506 localized keys; browser acceptance. Tactical adapters and atlas unchanged.

## 0.0.12 — War Correspondence

- Bottom news drawer, nine bilingual rule-published articles, paginated journal projection and local reading state.
- Strategic mission outcome preview, authoritative signed settlement receipts and history replay.
- Preserve core engine, gameplay rules, map geometry/renderer and tactical adapters. 58 tests, 459 localized keys; Chromium UI acceptance.

## 0.0.11 — Strategic Dispatch

- Shared external-game mod resource registry and scenario reference status; no activation.
- Optional package-owned event notices linked to committed rule news, localized modal queue and event archive.
- Signal Relay opening/phase/crisis/conclusion demonstrations; narrative-only threshold warning.
- Add long-form news reader and choice-event backlog; maintain no LLM runtime dependency.
- Core engine and adapters unchanged. 55 tests, 384 localized keys; browser scenario/event acceptance.

## 0.0.10 — Scenario Packages

- Auto-discovered independent JSON scenario packages, namespaced locales, package-owned nodes and shared geometry.
- Package-driven Web campaign library, briefing, recommended theme and mode selection.
- Add Signal Relay short exercise with two fronts and two nodes; five-win route verified.
- Keep v009 VERA20K adapter and engine unchanged; preserve old saves and map topology.
- 51 tests, 339 localized keys; authoring and adapter handoff documentation.

## 0.0.9 — War Zones & Tactical Bridge

- Anonymous strategic map symbols, generic war-zone/node labels and independent land/water layers.
- Experimental VERA20K 0.4.4 local adapter, compatibility probe, generated map, isolated spawn, result validation and server job status.
- Preserve Mock test mode, campaign save and map geometry; no LLM dependency.
- 48 tests passed with explicit executable contract double; real-game acceptance pending.
- Add implementation roadmap and user-supplied CLI contract snapshot.

## 0.0.8 — Tiled SVG

- Viewport-culling, three-level vector atlas, lazy detail tiles and bounded requests.
- Compact static overview and hash-scoped tile delivery; no runtime GIS dependencies.
- Remove live HUD blur and repeated region selector construction; skip unchanged UI revisions.
- Preserve all v007 map/scenario data and saves; compatibility verified.
- 44 tests, 271 translation keys, controlled renderer A/B benchmark.

## 0.0.7 — Physical Atlas

- Real SVG viewBox camera for Earth and Moon; no active bitmap fallback.
- Rebuild Earth as 4,123 geography-only land, water and natural island sectors.
- Coast-accurate selection, shared-edge adjacency and independent city core bindings.
- Generic geographic labels, physical Taiwan Island and Korean Peninsula features.
- Versioned no-store assets, gzip shared map payloads, independent v007 saves.
- 42 passing tests; existing menu, contribution policy and localization preserved.

## 0.0.6 — Command Entry & Vector Atlas

- Separate main menu for solo scenarios, online entry/local test, and settings.
- Persistent VERA20K path configuration, no real adapter execution.
- Fixed commander badge and identity HUD; return to main menu.
- Two-level Earth vector coastline, 12x zoom and cached ownership paths.
- Nine local East Asia seeds, Korean Peninsula detail, Taiwan Island labels and physical outline coverage.
- 37 tests, 266 localized keys, separate v006 saves.

## 0.0.5 — Strategic Atlas

- Patterson Earth and equirectangular Moon, full-screen floating-HUD map.
- Refine Earth to 1,200 sectors, Moon to 500; improve physical coast raster.
- Natural geography names and separate strategic site markers.
- Derived site-control effects, core transfer event, Shanghai demo capture.
- Preserve 10x solo/1x coop war points, separate saves, localization.
- 33 tests, 231 localized keys, browser harness verified.

## 0.0.4 — Geoscape

- Flat Equal Earth overview for both planets, no active 3D renderer.
- Hidden sector grid, coded sectors, independent city/landmark markers.
- Server-defined solo 10x and cooperation/PvP 1x contribution snapshots.
- 200-point demo fronts; separate local cooperation preset and saves.
- 30 passing tests, 224 localization keys per locale.

## 0.0.3 — Foundation

- Persistent local guest identity and disabled bridge/native provider contracts.
- External English/Chinese localization catalogs and scenario message keys.
- Action-driven clock and personal cycles; internal virtual-result settlement boundary.
- Installed campaign catalog and new versioned saves.
- 22 passing automated tests; two content packs validated.
- No production auth, automatic virtual population scheduler, real game integration, or flat Geoscape yet.

## 0.0.2 — Planetary Command

- Replace default latitude/longitude grid with spherical Voronoi globe.
- Add 653-region Earth and 365-region Moon packs, named geographic anchors, ocean sectors and separate local campaigns.
- Native client-side WebGL globe plus CPU 3D projection fallback.
- Region dropdown, globe rotation, zoom, map and mission focus.
- Separate versioned saves; reject stale campaign mutations.
- Preserve lightweight server, mock adapter, data-driven rules, four themes and EN/ZH.
- 16 automated tests passed; CPU browser harness checked. WebGL runtime testing remains outstanding.

## 0.0.1 — Operation Zero

- Initial Git commit: world engine, flat map, local HTTP service, UI, mock adapter, data-driven scenario and tests.
