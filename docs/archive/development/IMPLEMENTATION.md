# Implementation baseline — v0.0.2

Original design proposals in `docs/design/` remain historical. Actual behavior is defined by this file and the running code.

## Implemented

- True 3D unit-sphere coordinates, shared spherical cells, WebGL triangle rendering, texture sampling, hemisphere visibility, camera basis and ray-to-sphere region picking. All rendering is client-side; the core receives region IDs only.
- CPU Canvas fallback projects the same spherical polygons, clips hidden hemisphere and draws approximate terrain colors plus dissolved coastline. GPU path uses the raster surface for more detailed land/sea fill; fallback is not pixel-identical.
- Earth and Moon map packs and separate data-driven local campaign saves. No cross-planet travel or simultaneous multi-planet world simulation.
- 87 Earth and 16 Moon named geographic anchors; no country model, political boundaries or national flags.
- Existing local task/settlement/command/rule/history/news functionality retained. Both campaigns have two fictional factions, three initial fronts and a later front. They do not require LLM.
- Local HTTP API, no third-party runtime dependencies, four themes, EN/ZH.
- Map switch is shared by the local development server. UI mutations include campaignId; stale mutations are rejected rather than applied to a different active planet.

## Validation

`npm run check` initializes both content packs. `npm test` runs 16 tests: world rule/settlement, real test subprocess, HTTP shared-task claims and restart, separate planet saves, sphere coverage, adjacency, geographic anchors, polar/antimeridian camera math, ray picking and fallback clipping.

Chromium browser harness inlined the actual app modules and routed fetch calls via a test bridge to a real local HTTP process because direct local navigation is restricted in the sandbox. The CPU fallback was rendered; Earth/Moon selection, Taiwan/Zhejiang lookup, mock mission settlement, independent balances and no page-level errors were checked. The GPU WebGL path could not be executed in this environment. Actual desktop/browser compatibility, performance and direct local navigation should be tested on the user's machine.

## Deferred / limits

Real game adapter, public identities, trusted result source, public anti-abuse, production database and concurrency/load tests, public deployment, true terrain/lunar survey assets, fine-grained provincial boundary packs, cross-planet campaigns, flat-map UI, squads, alliances and chat. No LLM.

JSON saves use single-process cloned-state transactions and atomic file replacement, not a production database. Do not expose public ports. New planet packs have new region IDs, so legacy saves are left untouched rather than migrated.


## v0.0.3 superseding foundation

The original v0.0.2 map/rendering baseline remains. Identity, localization, time and preset selection now follow `FOUNDATION.md`; where this older document conflicts, the new foundation document takes precedence.


## v0.0.4 superseding baseline

See GEOSCAPE.md. Flat Canvas projection replaces the active globe renderer; contribution policy and preset saves supersede previous versions.


## v0.0.5 superseding baseline

See ATLAS.md for rectangular rendering, refined map packs, source licenses, and site control effects.


## v0.0.6 superseding baseline

See LAUNCHER.md. Outer main menu, vector Earth, local settings and geographic refinement supersede the active v005 UI and map notes.


## v0.0.7 superseding baseline

See PHYSICAL_ATLAS.md. Active SVG renderer and geographic-planar Earth replace the v006 display and legacy named sphere sectors. Moon geometry remains spherical but its active renderer is SVG.


## v0.0.8 superseding renderer

See PERFORMANCE.md. The active map uses SVG tile culling and progressive vector detail; v007 authoritative maps and saves remain unchanged.


## v0.0.9 superseding baseline

See ROADMAP.md and VERA20K_ADAPTER.md for anonymous war-zone presentation and experimental real-game execution contract. All v007/v008 map/scenario/save versions remain compatible.


## v0.0.10 superseding content architecture

See SCENARIO_PACKAGES.md and FRONTEND_HANDOFF.md. Package discovery replaces the central runtime catalog; package-owned nodes overlay shared geometry. Web library/briefings and the short two-phase exercise are implemented. VERA20K adapter/core settlement code is unchanged.


## v0.0.11

Shared mod resource descriptors and optional scenario event presentation. No actual mod loading, new battle mechanism, long-form reader, or event-choice effects. See CAMPAIGN_EVENTS.md and BACKLOG.md.


## v0.0.12

Bottom broadcast reader, rule-bound bilingual articles, paged committed news projection, strategic mission preview and authoritative settlement receipts. No new world rules, external adapter changes, or LLM. See NEWS_READER.md and BATTLE_BRIEFING.md.


## v0.0.13

Campaign management screens, package-owned setup choices, immutable saved strategic parameters, multiple named saves, read-only chronicle and bounded relative strength policy. Signal Relay deadlines corrected. See CAMPAIGN_MANAGEMENT.md.


## v0.0.14

Horizontal scenario shelf and development-content filter. Single first-party
fan scenario Yuri's Revenge with three factions, fifteen nodes, two playable
fronts, five notices and five corresponding articles. No new simulation engine
or adapter behavior. See YURIS_REVENGE.md.


## v0.0.15

Optional core forces module, faction relation transitions, shared transactional
battle helpers, bounded deterministic solo virtual scheduling, YR eastern front,
read-only faction intelligence and revision-aware saves. External adapters and
atlas unchanged. See FORCES.md.
