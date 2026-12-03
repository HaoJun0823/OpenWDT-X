# Local runtime HTTP protocol · 0.0.2

This is the implemented development API, not the future public protocol.

Server binds only `127.0.0.1`, default port 4788. GET `/api/session` returns a local session token; POST requires JSON and `X-OWDT-Token`. Cross-origin mutation and unrecognized Host are rejected. The local identity selector is not authentication. All local users share local-owner access; do not expose the service publicly.

| Method | Path | Body / query |
|---|---|---|
| GET | `/api/session` | Local token, mode and warning |
| GET | `/api/map` | Versioned static map; ETag |
| GET | `/api/themes` | Theme packs |
| GET | `/api/dashboard?player=black-crab` | Strategic state and selected test player's data |
| GET | `/api/activity` | `before`, `limit`, `region`, `type`, `player` |
| POST | `/api/commands` | `commandId`, `type`, `args` |
| POST | `/api/battles` | `playerId`, `offerId`, `requestId` |
| POST | `/api/battles/:id/mock-run` | `playerId`, `outcome`: win/loss/draw |
| POST | `/api/battles/:id/abort` | `playerId` |
| POST | `/api/reset` | `{}`; replaces the local campaign |

Mock-run invokes a registered local Node child process with an argument vector, shell disabled, bounded timeout/output, and parses result JSON. The API does not provide arbitrary executable paths or accept a caller-provided reward or world delta.

Available command types: `world.pause`, `world.resume`, `world.advance` (local paused world), `contest.open`, `contest.adjust`, `contest.close`, `region.set_owner`, `mission.publish`, `mission.expire`, `order.publish`, `order.expire`, `news.publish`, `flag.set`, `campaign.finish`.

Example command for the UI console:

```json
{
  "type": "news.publish",
  "args": {
    "text": "HQ // All commanders stand by.",
    "textZh": "总部 // 全体指挥官保持待命。",
    "priority": "high"
  }
}
```

The UI adds a random commandId. Raw callers must supply one. Command IDs and claim request IDs are idempotent, with conflicting reuse rejected. An already settled battle cannot be overwritten with another outcome. Domain errors have `{error,message}` and HTTP 400, 403, 404, 409, 422 or 500. See the engine source for the exact initial command arguments and invariants.

Public protocol later requires genuine identity and role enforcement, authenticated battle tickets, trustworthy result evidence, separate cached public snapshots, individual private data, idempotency retention policy, and operational security review.

## Planetary Command additions

- `GET /api/planets`: active local planet key and available map descriptors.
- `GET /api/map?planet=earth|moon`: immutable versioned planet geometry and surface data; ETag. Unqualified `/api/map` follows active planet and uses no-cache.
- `POST /api/planet`: `{ "planet": "earth" }` or `{ "planet": "moon" }`; local-owner only by the existing trusted development context. Does not delete saved state, cannot switch during an in-flight mock process.
- Dashboard includes `mapId` and `campaignId`. UI includes `campaignId` in mutation bodies; if supplied and stale, server rejects with 409. Other trusted development callers should also include it.
- Earth and Moon each have separate local saves. Only active campaign advances. The service starts on Earth. This is not public multi-planet hosting.


## v0.0.3 additions

- `GET /api/session` also returns the installation-scoped guest `account` and local `role`.
- `GET /api/identity/providers` lists provider capabilities; bridge/native are disabled.
- `GET /api/locales/en` and `/api/locales/zh-CN` return message catalogs.
- `GET /api/planets` lists installed campaign presets (map and scenario names).
  The legacy route name is retained. Dashboard adds `presetId` and `clockMode`.
- The default campaign clock advances on accepted human mock results.
- Internal virtual settlement is not exposed over HTTP.
- The loopback-only demo session remains a trusted local development session,
  not a production authentication system.


## v0.0.4 additions

Dashboard includes `campaignMode`, `contributionMultiplier`, and mission
`baseContribution` plus effective `contribution`. Issued battle snapshots
include `contributionMultiplier`. Settlement includes `baseContribution`,
`contributionMultiplier`, nominal `contribution`, and signed
`appliedContestDelta`. Clients cannot choose the multiplier.
The installed preset `earth-coop` uses 1x and manual-window time. Presets
have distinct v004 save files. `/geoscape.mjs` is the active map renderer.


## v0.0.5 additions

Map metadata includes `projection`, `theaters`, named sectors and refined
spherical geometry. Dashboard includes `siteControl` (derived owner/effects)
and `factionBonuses` per faction. `site.control_changed` records old/new
owner, siteId, regionId and effects, filterable in `/api/activity`.
Optional fixed win rewards are snapshotted as `configSnapshot.siteRewardBonus`;
settlement returns `siteRewardBonus`. Bundled scenarios use capacity only.
No public client can submit a site owner independently.


## v0.0.6 additions

`GET /api/planets` adds defaultPlayerId and hasSave to each preset.
`GET /api/settings` returns local VERA20K path configuration and its
filesystem status. `POST /api/settings` accepts only `vera20kPath`
with the local session token. `adapterStatus` is always not-integrated.
Paths never become executable commands. Map adds optional two-level
`vectorLand`. See LAUNCHER.md. v006 saves are independent.


## v0.0.7 additions

Active Earth map type `geographic-planar` contains physical SVG region paths,
interior label points, domain land/water, approximate areas, coastPath and
shared-edge paths. Opaque geo IDs replace the old sphere IDs; scenario
references and site binding follow the new pack. New map URL includes an
atlas version query and no-store cache policy. Gzip is negotiated through
Accept-Encoding, sharing payloads by map. No arbitrary SVG markup is accepted.
v007 saves are independent. See PHYSICAL_ATLAS.md.


## v0.0.8 display protocol

`GET /api/map?atlas=008&planet=...` returns the compact Earth display atlas
with `renderVersion`, `sourceHash`, tile bounds, overview paths, region
metadata and hash-scoped `tileBase`. Exact geometry remains accessible
through the previous full map API and per-tile detail JSON. Each detail
record contains medium and exact vector paths; no mutable game state is
embedded in these tiles. Tile IDs are allowlisted. Gzip and immutable
versioned tile caching are supported. `/api/planets` adds mapVersion.
The existing v007 save format and filenames do not change.


## v0.0.9 additions

`GET /api/map?atlas=009&planet=...` returns the existing tiled display
geometry with presentationVersion=war-zones-v1, generic zone/site names
and no geographic annotation arrays. Original map/tooling responses and
static detail URLs remain compatible. No campaign geometry migration.

Local settings additionally accept optional ra2Path and battleBackend.
`POST /api/vera/probe` explicitly tests the configured local executable.
`POST /api/battles/:id/vera-run` starts an experimental local runtime job
for a VERA-issued Earth solo land battle; the supplied player must own the
battle. `GET /api/battles/:id/vera-status` reports preparation, running,
settled, aborted or error. The authoritative result is read from the game
directory, never from request-body outcome fields. Dashboard adds
executionBackend and runtimeBattle. Local-only trust; no public auth.


## v0.0.10 additions

Scenario packages are discovered under `content/packages/<id>/manifest.json`.
`GET /api/scenarios` returns the presentation library and rule-derived opening
fronts. `/api/planets` retains legacy preset selection and adds package metadata,
planet and effective execution backend. Package-owned site definitions overlay
shared immutable map geometry. `atlas=009` uses the selected preset's site
definitions while retaining common tile geometry and URLs. Global locale
responses merge strictly namespaced package catalogs. Full-map tooling payloads
are lazy and bounded. Existing preset IDs, map versions and save filenames
remain unchanged. See SCENARIO_PACKAGES.md and FRONTEND_HANDOFF.md.


## v0.0.11 additions

Optional package `modRefs` references registered external-game resource
manifests under `content/mods/<backend-id>/<mod-id>/`. Mod availability
is descriptive; it does not activate or validate external assets.
Scenario descriptors add `mods` and `eventNoticeCount`. Optional
`files.events` defines event presentation keyed to actual news.publish
messages. Dashboard adds `eventNotices`, projected from the committed
event journal with optional presentation faction filtering. Acknowledgement
is browser-local and never applies a world command. No battle protocol
changes. See CAMPAIGN_EVENTS.md and BACKLOG.md.


## v0.0.12 additions

Optional package news.json binds long-form localized articles to existing news.publish message keys. GET /api/news requires the current campaignId and accepts before, limit, category, cycle; returns campaignId/items/next. Ordinary committed broadcasts remain readable. Dashboard missions add a read-only briefing object with objectives, reward, siteRewardBonus and contribution. No battle protocol change. See NEWS_READER.md and BATTLE_BRIEFING.md.


## v0.0.13 additions

Named campaign library: GET /api/campaigns, POST /api/campaigns/create, POST /api/campaigns/load, and GET /api/campaigns/history. Independent UUID envelopes under data/campaigns contain frozen policy-v1 setup and engine state. Legacy files/routes remain. Dashboard adds saveId, saveName, campaignParameters. Optional solo faction strengths scale issued contribution and rule pressure; battle wire contracts remain unchanged. See CAMPAIGN_MANAGEMENT.md.


## v0.0.14

Scenario descriptors include optional manifest edition (official/development/community)
and derived initialControl counts. All old API routes, preset IDs and legacy
save compatibility remain. New yr-solo uses the same campaign creation and
battle settlement protocol. No new relationship, command hierarchy or tactical
execution API.


## v0.0.15

Optional forces module and faction.set_relation command. Existing world
transactions now optionally settle bounded solo virtual actions after the
cycle's rules. Virtual records use simulated trustClass; no public simulated
result submission. Dashboard includes optional forces, scenarioVersion;
scenario descriptors include forceModule and previousPlans. Campaign history
includes simulatedBattles and relation changes. Exact installed scenario
revision selection preserves previous saves with unchanged map/site geometry.
See FORCES.md.
