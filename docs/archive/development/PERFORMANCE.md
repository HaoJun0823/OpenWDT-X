
# v0.0.8 — Tiled SVG / Performance

## Diagnosis

v007 used real SVG but combined the entire world's full-detail geometry into
large path elements, with duplicate coast/grid/ownership strokes and wrapped
world instances. At local zoom the full-world paths were still attached to
the scene. Earth has 4,123 regions, 10,786 shared edges, 445,863 region-path
vertices and 18.69 MiB of authoritative JSON. UI selection rebuilt the
complete region dropdown. Live backdrop blur made camera movement expensive.

## Display pipeline

The authoritative Earth and Moon map packs and both scenario files are
byte-for-byte identical to v007. No sector topology, IDs, site bindings,
factions, contribution rates or campaign rules change.

`scripts/build-render-atlas.py` generates a static, renderer-only Earth pack:
170 spatial buckets with geographic bounds, a coarse overview (51,156
region-path vertices), and per-bucket medium/full paths. The source hash
is verified at server startup. The overview contains region metadata,
simplified vector paths and simplified shared edges, without the duplicate
full coastline or exact full-world paths. At high zoom the full region path
is byte-identical to the authoritative source path. The source's shared
edge segments are joined before simplifying the display lines.

The global view requests `/api/map?atlas=008&planet=...`; the legacy full
map endpoint remains for compatibility and verification. The compressed
overview is roughly 0.68 MiB (3.38 MiB raw), compared with the old 18.69 MiB
raw map. Medium/full detail is loaded only when a tile becomes relevant.
Tile URLs include a release and source-map hash; the server allowlists tile
IDs. Static tiles can be cached; overview and application resources are
revalidated through the current no-store policy.

Zoom <2.25: coarse vector preview.
2.25–<6: medium vectors for visible tiles.
6–12: exact region vectors for visible tiles.

The browser attaches only viewport-intersecting buckets, with small
overscan, and instantiates only visible wrapped copies. Tile paths are
grouped by faction/domain and rebuilt only when detail level, grid mode,
or relevant ownership changes. Four concurrent detail requests are
allowed. Outdated queued requests are discarded; switching maps cancels
in-flight detail loads. Recently used detail data is cached (target 48
tiles, never evict currently required tiles). Static geometry is independent
of the simulation and is not recalculated by the server.

All map drawing remains SVG, with no bitmap or Canvas map fallback. The
overview is deliberately simplified and may omit subpixel physical pieces
or show minor generalization seams; exact geometry is restored in the
full-detail view. Picking uses exact region polygons fetched for candidate
tiles, even in overview. A missing detail response leaves a clearly labeled
vector preview rather than reporting a successful exact selection.
Moon uses the same viewport-culling renderer with its existing small
local spherical geometry, no additional detail requests.

The existing floating HUD layout is preserved. Live backdrop filters are
removed. Region/archives dropdown options are reused until the map or
language changes; unchanged dashboard revisions no longer trigger full UI
redraws. The same static Earth overview is reused across solo/co-op presets.

## Controlled benchmark

Chromium headless, 1600x900, DPR 1, identical state and geometry, renderer-only
A/B comparison. First draw is measured after map JSON is already available;
network and JSON parsing are excluded. Pan test: 12x zoom around Taiwan
Island, 16 identical camera moves, measuring elapsed time through two
requestAnimationFrame callbacks. These are controlled environment timings,
not a real-device FPS claim or hardware guarantee.

| Metric | v007 | v008 |
|---|---:|---:|
| Initial draw (ms) | 922.6 | 80.2 |
| Median pan two-RAF elapsed (ms) | 265.5 | 33.3 |
| Max pan two-RAF elapsed (ms) | 449.8 | 34.1 |
| Attached SVG path characters at local view | 24,436,885 | 905,198 |

A separate actual-UI browser bridge test at 1600x900 observed 170 overview
tiles and 4 full-detail local tiles, checked original-polygon picking,
retention of dropdown elements, mock battle settlement, menu navigation
and the Moon SVG renderer. Direct localhost navigation is blocked in this
sandbox; the bridge sends requests to the actual local HTTP runtime.

44 automated Node tests pass. All three presets and 271 translation keys
per locale validate. Additional tests verify all full-detail region paths
match the authoritative map exactly, every region/edge is represented,
LOD/culling/seam behavior and tile HTTP delivery.

## Upgrade

Keep v007 save file names (`*-v007-campaign.json`) and versions.
An actual save created by the v007 server after a mock victory was reopened
by v008, preserving its campaign ID, account ID, region state, cycle and
funds. No migration or reset is necessary. Copy/reuse the old `data`
directory, close the old process, and start the v008 repository.

This is a local performance revision, not a production server or a new
battle adapter. Real-device responsiveness and performance in other
browsers still need user validation. All previous unimplemented game
systems remain out of scope.
