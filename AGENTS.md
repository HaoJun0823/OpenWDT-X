# OpenWDT-X development constraints

- The approved product direction: dynamic shared campaign; external games perform tactical combat. No complex strategic AI and no required LLM.
- Region is a geographic game cell; never introduce a Country object, political parent, national flags or sovereignty assertions. Province/state/island/physical-geography names are permitted as locator anchors without implying their exact official outlines. Factions and owner IDs belong to scenarios, not maps.
- The map package is static geometry, names and links. Campaign control, contests and events are mutable state.
- Keep the HTTP backend light; no realtime unit sync, heavy 3D engine, or premature microservices.
- World changes go through the domain engine. Validate data, preserve unique battle IDs, idempotent results, contest identity, authority and rule bounds.
- Never trust public client reports. Mock outcomes are development-only, explicitly labeled. Never expose the current local demo as a public service.
- Rule execution is declarative: triggers, conditions, validated command types. No arbitrary shell, scripting, SQL, file or network execution via scenario data.
- UI: full world sandtable, top-left player, top-center order/menu, top-right operations, bottom-left command center, bottom-right searchable factual activity, bottom news. Offline has no chat. Theme tokens do not affect gameplay.
- Keep new features small and data driven. Update tests and implementation documentation; run `npm test` and `npm run check` before commits.
- Do not claim a real game integration, browser validation, deployment or scalability that has not been verified.

- Planetary renderer uses actual spherical vectors and client-side WebGL with a CPU projection fallback. Keep map type and geometry separate from campaign rules; preserve independent save/version boundaries. Moon's current surface is illustrative.


## Foundation v0.0.3 constraints
- `docs/FOUNDATION.md` defines the current identity, clock, localization and
  simulation boundaries. Never treat the local guest token as public auth.
- Do not bind campaign progression to a provider name or display name.
  Accounts, sessions, actor membership and virtual actors are distinct.
- Prefer message keys and parameters; preserve stable game IDs independent
  of locale. Validate both shipped locales and content packs.
- Default offline time is action-driven. Virtual results never recursively
  advance the clock. Online aggregation and AI population policies remain
  design decisions, not implemented production systems.
- Preserve agreed future flat Geoscape direction; do not add country entities.
- Discuss concrete gameplay rules before adding them to core.


## v0.0.4 superseding decisions
- The flat global Geoscape is the only active strategic renderer. The old
  spherical geometry remains data; legacy 3D source/tests are not the active UI.
- Scenario/preset selects solo contribution multiplier (default 10); coop
  and PvP always use 1. Virtual results use 1. No client override, no personal
  reward or clock multiplication. Preserve issuance snapshot and applied delta.
- Site labels and sector codes are separate from political geography.
- See docs/GEOSCAPE.md for implementation scope and limitations.


## v0.0.5 superseding decisions

- Flat rectangular atlas, Earth Patterson and Moon equirectangular; full-screen
  canvas and floating HUD, with map-only mode. Preserve spherical truth.
- Natural geography names and separate sites; codes in details only.
  Do not add national/administrative/sovereignty fields.
- Site effects derive from the containing sector's current owner. Capture
  transfers effects; no independent city-control state. Do not invent new
  balance mechanics without discussion.
- See docs/ATLAS.md; retain physical source data attribution/licenses.


## v0.0.6 superseding decisions

- Startup belongs to the outer main menu; no preset or commander selector
  in the in-game player panel. Preserve read-only identity and existing HUD.
- Local path settings are not proof of real-game integration. Online entry
  stays explicitly unavailable until production networking/auth exists.
- Earth uses vector paths at current screen resolution; Moon remains an
  illustrative surface. Preserve source licenses and geography-only labels.
- Use Taiwan Island / 台湾岛; peninsula cells are natural geography gameplay
  seeds, not national subdivisions. Preserve the main-island coverage test.
- See docs/LAUNCHER.md.


## v0.0.7 superseding decisions

- Active renderer is SVG only, including Earth and Moon. No silent
  raster fallback or CSS enlargement of bitmap map. Require v007 Earth
  schema, preserve versioned resources and cache revalidation policy.
- Earth sectors are geographic-grid and coast-derived physical land/water
  objects, not administrative seeds. Geographic feature/site labels do
  not determine real-world jurisdiction. Ordinary IDs remain opaque.
- Preserve the independent main-island geometry, city-core relationships,
  separate land/water hit tests and existing campaign settlement policy.
- See docs/PHYSICAL_ATLAS.md. Historical fixtures are not active packs.


## v0.0.8 superseding decisions
- Keep authoritative v007 map/scenario files and save versions unchanged
  for renderer-only performance updates.
- SVG LOD tile packs are display artifacts; exact full detail is preserved
  and picking uses original geometry. Do not make display simplification
  authoritative for gameplay.
- Cull geometry to the viewport, bound detail requests, reuse stable
  tile paths and region selectors, and never add live HUD backdrop blur.
- Benchmark comparable render paths rather than asserting device FPS.
- See docs/PERFORMANCE.md for measured results and limits.


## v0.0.9 superseding decisions
- UI shows war zones and nameless strategic node symbols, not real city or
  geography names. Preserve original geometry and identifiers for data/save
  compatibility. Land and water draw on separate SVG layers.
- Experimental VERA20K 0.4.4 contract comes from user-supplied CLI reference.
  Do not claim that a contract double proves compatibility with a real build.
- Keep local executable settings separate from scenario content. No arbitrary
  command strings, no client-submitted VERA outcomes, no public networking.
- Preserve issued backend and idempotent settlement; abnormal/missing results
  do not count as lost battles. Never reuse an existing battle directory.
- Next priority is actual game acceptance, then data-driven battle profiles.
  See docs/ROADMAP.md and docs/VERA20K_ADAPTER.md.


## v0.0.10 superseding decisions

- User's local AI owns real VERA20K integration. Front-end work uses the
  current adapter protocol and explicit Mock tests; do not change battle
  execution or world settlement without an agreed contract.
- Runtime authored scenario content lives in `content/packages/<id>/`.
  No hardcoded scenario menu, no mandatory central catalog edits.
- Keep atlas geometry shared; strategic nodes, actors, rules and translations
  are scenario-owned. Cache UI map descriptors by package and map version.
- Preserve old preset IDs/save compatibility. Package release version is
  not the same as the engine's scenario/save compatibility version.
- Do not imply support for arbitrary custom maps/assets or public online
  mode until their contracts are implemented.
- See docs/SCENARIO_PACKAGES.md and docs/FRONTEND_HANDOFF.md.


## v0.0.11 superseding decisions

- Keep shared external-game mods under content/mods, separate from scenario
  packages. Manifest references describe resource/version; no raw command
  strings, no implicit mod activation. Actual tactical integration belongs
  to the local adapter owner. Do not bundle unlicensed payloads.
- Rules issue authoritative events and effects. Optional events.json maps
  committed news events to UI-only notices, localized and replayable.
  Acknowledging a popup is not a gameplay command.
- The long-form bottom news reader is explicitly a backlog item. Preserve
  existing ticker. Do not require LLM or fabricate world state from prose.
- See CAMPAIGN_EVENTS.md and BACKLOG.md.


## v0.0.12 superseding decisions

- Long-form news is optional scenario content bound to committed rule broadcasts. Read-only news API, cursor pages, local read state. Never interpret article prose as world commands. No runtime LLM.
- Strategic briefing and receipts must use actual template/settlement values. Preserve signed attacker progress, contribution multiplier, reward and tick distinctions. Do not invent tactical options.
- Keep core, rules, map renderer and game adapters unchanged for frontend-only revisions. Real VERA20K compatibility remains the local integration owner's acceptance gate.


## v0.0.13 superseding decisions

- Offline new games use independent UUID campaign envelopes; legacy saves remain intact. History is a read-only projection of a saved campaign, not activation or simulation.
- Setup is package-defined, policy-v1 parameters are frozen in each named save. Strategic difficulty scales base solo contribution; relative faction strength scales battle contribution and rule-originated pressure. Keep reward/order/adapter behavior separate. No tactical AI setting without adapter contract.
- Signal Relay deadline closure aligns with existing 24/48 mission/order deadlines; still absolute campaign cycles. Do not claim old stuck saves auto-recover.
- See CAMPAIGN_MANAGEMENT.md for exact formulas, APIs and limitations.


## v0.0.14 superseding decisions

- Focus first-party content on one unofficial YR alternate-timeline scenario.
  "official" means OpenWDT-X-authored content, not external rights-holder approval.
  Keep old packages as development content and preserve saves/preset IDs.
- War-zone ownership is scenario data on anonymous physical geometry. No
  administrative/sovereignty boundaries. Never equate zone counts with area.
- YR prototype chapter is Allied-only, Soviet presence is narrative/static,
  Yuri pressure is scripted. No fake virtual battles, no diplomacy or
  command hierarchy implemented. See YURIS_REVENGE.md for proposed layers.
- Keep core and adapters unchanged; no actual YR assets or Mod payload shipped.


## v0.0.15 superseding decisions

- Optional forces.json: complete symmetric faction relations, static command
  membership and bounded solo virtual actor assignments. No political entities.
- Virtual actions occur inside the same cycle transaction, use assigned offers,
  deterministic outcomes, existing battle settlement and simulated trustClass.
  Never expose virtual result submission or invoke external games for them.
- Non-hostile factions cannot contest each other; explicit front resolution
  required before changing active enemies to non-hostile.
- Preserve exact old YR scenario revision; do not retrofit new rules into old
  saves. New scenarios use the current revision. See FORCES.md.


## v0.0.16 superseding direction

- Approved gameplay design is `docs/design/v2.3/`. Engine first, official YR
  content last. Do not add scenario-specific logic to the new core.
- New engine development targets `packages/core/v2/`. Legacy engine, HTTP/UI,
  maps and legacy packages are still used by the old runnable prototype.
  Do not reinterpret legacy Faction/Command state as V2 Camp/Faction.
- V2 packages are JSON-only; rank/capacity, organization limits, initial
  ownership, actors, deadlines, rules and economics policies come from data.
  Test with neutral fixtures, not new formal YR narrative.
- Only BOTs are personal squad members. Actor IDs remain stable through
  recovery. A player proxy is not a second wallet or additional political vote.
- VERA20K and Mock adapter files unchanged. Do not alter VERA20K integration
  in this engine effort. New task/settlement module will define generic
  BattleRequest/Result semantics and use test results.
- V2 currently has organization/actor/recovery primitives, not actual
  contest/mission execution, proxy scheduler or fully playable campaign.
  `npm run kernel:demo`, `npm run test:kernel`, `npm run check`, `npm test`.
  See `docs/KERNEL_V2.md`. All writes must be transactional and validate
  invariants; no caller-controlled public operator authorization.


## v0.0.17 — war kernel

- Optional `definition.war` / manifest.files.war, JSON-only. See docs/WAR_V2.md.
- Use Contest/Mission/BattleAttempt/Settlement as the single strategic execution model.
  Actor claim/abort versus trusted operator start/settle/simulate.
  Preserve frozen request digest, idempotent receipt, actual source, and one world effect.
- Stale running results may settle personal frozen records but cannot affect replacement
  fronts, expired missions, or recovered faction ownership. Solo time advances once on
  valid human result; simulated actions never recursively advance.
- Personal proxy occupancy and global/per-contest simulation budgets are validated;
  this version does not yet schedule or authorize player proxy orders automatically.
- Recovery win unlocks an existing eligible invitation; acceptance belongs to the
  original actor, with a bounded confirmation grace once per recovery episode.
- Next: generic candidate generation and autonomous/authorized proxy cycle scheduling.
  Keep all old Web, official scenario content, maps, and tactical adapters unchanged.
  No real external verification is implied by the generic source marker.


## v0.0.18 — world director

- Optional `definition.director` / manifest.files.director; requires war module.
  See docs/DIRECTOR_V2.md. Do not hardcode official scenario or faction IDs.
- Generate adjacent hostile fronts under domain, flag, cooldown and capacity policy.
  Use existing Contest/Mission commands and drain rules after opening both offers.
- Personal BOTs act only on explicit proxy.enqueue orders or real teammate deployments;
  autonomous BOTs are separate behavior, not separate entities.
  Reconcile queued authorization after every state change; same BOT cannot act twice
  in a cycle. All simulations use the existing battle settlement path.
- Enabled director exclusively owns simulated outcomes. No user-selected result.
  Stable seed, actor/mission/cycle identity, bounded global/per-contest quotas,
  interleaved reserved shares, immediate rule checks and atomic saves.
- Offline inclination affects legal candidate weights only; faction strength and
  BOT skill affect simulated outcome probability only. Cooperative cycles advance
  via trusted world windows even without human results; no production timer/server.
- Next: generic economy/arsenal ledger, bounded task contracts and reservations;
  later facilities, governance, intelligence, V2 UI and finally official content.
  VERA20K bridge and all legacy runtime/content remain untouched.


## v0.0.19 — economy

- Optional `definition.economy` / manifest.files.economy requires war.
  See docs/ECONOMY_V2.md. No hardcoded scenario or faction IDs.
- Existing Actor/Faction balances are authoritative. All economy-enabled asset
  movements use transferAsset/spendFunds/inheritFunds and audited ledger.
  Finite pools fund base rewards and investment returns; no arbitrary minting.
- Bounty escrows and investment escrows differ. Reserve complete authored
  budgets; one valid win uses at most one slot. Freeze contract link at issue,
  pay before closing captured targets; no self-bounty or retroactive reward.
- Actor-funded plans are rank/experience-gated; public treasury publication
  remains trusted until governance implements approval. No BOT wallet.
- MCV reservation at issue or proxy queue; consume at verified start; release
  before-start cancellation. Mock/simulated only for cross-arsenal choices.
  Do not change VERA20K bridge or imply actual tactical capability is verified.
- Close relevant contracts before faction inheritance. Preserve personal assets
  and actor identity through recovery. Check all ledger balances and escrow
  ownership in the same atomic save transaction.
- Next: generic facility construction, maintenance, finite production, factories
  and capabilities; then governance, intelligence and V2 UI; official content last.


## v0.0.20 — facilities

- Optional `definition.facilities` / manifest.files.facilities requires
  war and economy; see docs/FACILITIES_V2.md. No official scenario IDs.
- Region.ownerFactionId is authoritative. One non-destroyed installation per
  region, controlled construction, bounded acceleration, maintenance-first
  production, capture disables/destroys, no refund for spent construction.
- Facility-enabled factions have audited public stock, not a second wallet;
  income and stock production use finite authored pools and transferAsset.
  Public inheritance is explicit; personal inventory remains independent.
- Build permits, operational capabilities and use-only time-limited sharing
  are separate. Loss of factory does not erase acquired permits. Sharing
  grants no construction rights or output.
- Freeze compatible capability IDs only in mock/simulated battle requests.
  Invalidate issued attempts when capability access is lost; preserve already
  started frozen requests. External capability list stays empty.
- Radar/command/relay expose typed strategic effects. Charged ability activation
  validates range and target, emits a declarative rule event; no implicit
  teleport, capture or mind control. Do not claim real tactical integration.
- Public facility writes remain trusted until governance; no actor self-grant.
  Next: diplomacy, governance, intelligence; then complete strategic effects
  and V2 UI. Official content and VERA20K bridge remain untouched.


## v0.0.21 — diplomacy, governance and intelligence

- Optional `definition.governance` / manifest.files.governance requires war,
  economy and facilities. See docs/GOVERNANCE_V2.md and M05.
- Ordinary players propose only whitelisted scoped actions; derive approval
  chambers from current authoritative action targets. No caller-supplied
  operator privilege or arbitrary rule injection.
- Freeze rank-weighted faction seats and one-vote-per-faction camp seats;
  no personal proxy votes or offices. Appointed BOTs relinquish office
  before recruitment. Daily officer spending is a faction-wide cycle cap.
- Revalidate approved actions and use a transaction savepoint for expected
  domain failures; do not leave partial missions, assets or journal entries.
  Real system and persistence failures roll back the whole outer transaction.
- Explicit bilateral agreements, nonhostile transfer, cooperative joint
  missions, fixed beneficiary and scoped termination. Permit sharing is
  distinct from facility use and must satisfy the authored allowlist.
- Bounded deterministic autonomous ballots and optional safe recruitment.
  Never auto-accept membership or invent a rescue victory.
- Store observer-faction direct observations and point-in-time reports
  separately; shared observations are not relayed. Unknown omits ownership.
  `playerView` is a limited projection, not a complete network privacy API.
  Never expose raw snapshot/overview/history/ledger/full dispatch receipts
  directly to remote clients. Full secret-event/news filtering is pending.
- Next: close remaining strategic capability and permission/visibility
  gaps, then connect V2 UI and saved campaigns, then official narrative.
  All existing legacy runtime/content and VERA20K remain untouched.


## v0.0.22 — strategic closure

- Optional `definition.strategic` / manifest.files.strategic requires
  director and governance with their prerequisites. See docs/STRATEGIC_V2.md.
- Use existing facilities, war and ledger primitives: authored route
  endpoints and range, controlled origin, hostile target, required relay,
  one-time opening cost. Charge-based discounts bind a single source,
  target, faction/camp, policy and expiry. No free capture or repeated refund.
- Faction simulation quota = base + operational command capacity, capped
  by global budget. Preserve rank-based squad membership and ordinary
  human deployment. Invalid source/route closes its outstanding operations.
- Control uses matching authored puppet slots, keeps per-region original
  affiliation and source provenance, never transfers people or victim treasury.
  Reserved slots cannot recruit/move camps or vote; empty slots do not
  keep camps active. Network disruption is not free liberation.
- Restricted mission templates are site-only; explicit clearance, optional
  proxy permission and ordinary mission checks apply at queue/issue/start.
  No secret public contracts or joint fronts.
- Freeze result-history audiences; project only whitelisted metadata.
  `playerView`, `playerHistory`, `playerDispatch` are local facades,
  not authentication. Never expose raw authoritative state or trusted
  receipts to a network player. Explicit disclosure requires a closed
  restricted mission and client history refresh.
- Do not extend grand-strategy scope. Next connect V2 service, local campaign
  lifecycle and playable web UI against neutral fixtures, then official YR
  content. VERA20K and old runtime/content remain unchanged.


## v0.0.23 — local playable V2

- Local package catalog: `content/v2-packages/<id>` with V2 manifest,
  data files, physical map and public presentation metadata. One human
  actor in solo lab; other active commanders are BOTs.
- `packages/local-v2/session.mjs` handles User profiles, isolated named
  campaign envelopes and current actor binding; exact content/map
  digests required. No implicit migration, no reset. Persist before publish.
- `apps/server-v2/server.mjs` binds loopback, verifies Host/Origin/token,
  allows only known local player actions; never expose raw kernel state,
  internal receipts, arbitrary paths or caller-provided principal.
  Mock start/result is a narrow trusted local adapter, not real validation.
- `apps/web-v2` consumes player projection. Use text nodes for dynamic
  values. Keep UI language separate from content and engine.
- `npm run start:v2` / `start-v2.bat` independent of V1. Data directory
  defaults to data/v2. Never modify VERA20K or official package here.
- Next finish full atlas display, public contract/joint/share operations,
  setup/news/recovery and actual UX. Test with neutral content first.
  Official YR content comes after integration. No network service claim.


## v0.0.24 — shared Earth atlas and advanced actions

- `packages/local-v2/atlas.mjs`: registered shared Earth geometry, source
  SHA-256 + topology validation, whitelisted tile IDs; never expose raw
  package files or world state. Presentation layout XOR atlasId.
- `apps/web-v2/atlas.mjs` extends the existing Geoscape renderer with
  observation-only coloring. Preserve LOD, exact polygon hit testing and
  camera state. Unknown is not unowned, stale is not current control.
  Use only authorized mission/public objective markers; no legacy cities.
- New atlas-lab is neutral test data, not an official YR package.
  Do not modify V1 runtime/assets or frontier-lab content.
- Advanced dialogs use existing scoped proposals, daily budget and
  real contracts. Public contract.close requires payer's faction approval;
  closes funding only, not the underlying normal mission.
- Retain local-only Mock boundary, exact save compatibility and no new
  runtime dependencies. Next setup, narrative/news, recovery and complete
  experience; official content last. VERA20K stays untouched.


## Product constraints: shared map and stable UI (0.0.32)

- Treat the player as a player, not the repository maintainer. Implement the normal game before adding developer diagnostics.
- One startup chain: start.bat / npm start → V2. --debug uses the same application and isolated default data directory. No new standalone pilots or parallel launchers.
- Tutorials and new story campaigns share the Earth atlas; differences are content rules, ownership and instruction metadata. Preserve old content revisions.
- Facility locations are authoritative regionId references, not independent UI coordinates or assets. All map markers and construction actions respect fog of war and control permissions.
- Seven continents and four oceans are approximate geographic navigation groups. Do not imply political boundaries. Synthetic map-generation defaults are not real-world facts or current campaign statistics.
- Faction nicknames are persisted via authorized engine commands. Stable region IDs and geometry never change because of a nickname.
- Keep the approved command-terminal art and five main tabs. Fixed viewport layout; scroll long content within its own panel. Controls must remain accessible at desktop and mobile sizes. Do not grow page or map bounds in response to list length or long names.
- Report actual validation results, source baseline and unavailable historical code separately. Never present a CSS fixture or Mock contract as a real playtest.


## 0.0.33 superseding product constraints

- The approved strategy-game UI uses the world map as the full-screen layer underneath floating HUD, not as a central card. Keep the map mounted across the five workspaces. Stable panel sizes and internal scroll are required, not a reason to crop the map.
- Before migrating or replacing UI, audit the old working implementation against the new one. Preserve news dossier categories, cycle/unread filters, article reading, pagination, and map links, plus existing battle, governance and facility controls.
- One application and one startup entry. Default to the player's normal game experience; tests and debug aids must not become separate products.
- Faction appearance uses a validated shared color palette and bounded raster/preset emblem. Keep identity separate from affiliation; do not accept arbitrary player RGB, SVG, paths or URLs.
- Player A/B word IDs and stable actor/user IDs are distinct. NPC localized files are keyed by actual authored actorId; private author metadata must never enter the player projection.
- Story titles may be localized independently of stable pack IDs. Preserve released pack revisions; no claim that renaming removes third-party rights or that a narrative change implements new gameplay.
- UI regression verification should exercise real DOM/modules with actual engine projections where possible; distinguish fixture-based browser tests from real HTTP or external game acceptance.


## 0.0.34 command-surface rules

- L0 map remains full screen; L1 HUD is summary only; L2 management uses dialogs/drawers; L3 complex action uses bounded dedicated dialogs. Do not add form controls to the narrow map sidebar.
- One dialog navigation stack, parent selections and scroll preserved when opening a child. Confirm only explicit operations; cancel must not mutate campaign state.
- Significant actual authorized engine events may produce one aggregated five-second toast, not an invented result. Initial load must not spam old events. Historical records remain available in the drawer/full archive. Keep narrative news separate.
- Teammate and backend controls must match actual legality and tactical support; do not present arbitrary independent-commander invitations as functional until a real protocol exists.
- Validate narrow/short viewports and long-content stability with actual browser DOM. Preserve existing game features; no parallel pilot or new launcher.


## 0.0.35 map-first interface constraints (supersede previous UI layer allocation)

- The map is the primary workspace, not decoration. Put identity/resources/time and 01–05 navigation at the top; selected sector information is directly visible at the map edge, not behind a second dossier click. Keep terrain, intel freshness, development presets, facility status, and authorized activity discoverable in context. Open dialogs for decisions, not routine inspection.
- Keep the task list concise and mission preparation separate. Permanent recruitment is a squad management operation only. Task invitations use a separate roster and do not mutate permanent affiliation. Enforce temporary guest eligibility at the kernel; do not imply cross-faction, secret, multiplayer or real-backend support beyond actual rules.
- Preserve the illustrated event window and narrative archive artwork on UI migrations.
- Map markers must have explicit semantics (objective, available mission, known facility/city, issued/running/queued activity), a genuine region ID, an authorized projection, and a filter; no hidden enemy information or fabricated running BOTs. Remove resolved action markers.
- A drawer must open from the physical edge of its trigger. Bottom-right dispatches open upward; keep the five-second notification and full history.
- Preserve a visible primary cycle button at narrow viewports. Prefer stable bounded contextual panels over piling on nested dialogs. No independent demo applications.


## 0.0.36 continuous command constraints

- Keep the approved map-first layout. 01–05 are independent command shortcuts, not tabs. The title screen is a dedicated entry into the same game; no separate pilot launcher.
- Regional construction, publication/funding, delegation and joint actions enter through one contextual action selector. Reuse existing parameter forms and authoritative permissions; no duplicated rule implementations.
- Normal non-training campaigns use server-owned real time: 0/1/2/4 speeds, separate periodic logistics and randomly spaced eligible BOT execution. Never drive the clock by automatic browser clicks or advance after a human result. No offline catch-up; story gates and title return pause the clock. Preserve authored guided training and old-save migration.
- Facility manufacturing must derive from actual site and factory ownership, finite inventory sources and audited ledger transfers; do not bypass ownership using cash. Do not advertise real specialty cards until the backend supports the actual effects. See docs/SPECIALTY_ARSENALS.md for the proposed next integration.
