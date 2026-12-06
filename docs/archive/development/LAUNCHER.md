
# v0.0.6 — Command Entry & Vector Atlas

## Outer menu and identity

Startup presents a separate full-page command-entry screen. Before entering a
campaign it loads only the local session, language/theme packs, installed
preset descriptors and local settings. The chosen campaign's map and dashboard
are loaded when Enter Campaign is pressed. Single Player offers the installed
solo presets; Enter resumes an existing local save or initializes the preset.
Start New Campaign asks for confirmation before resetting that preset's save.
Returning to the main menu preserves the current save. Polling is suppressed
while in the main menu; stale refreshes are discarded across transitions.

Online Campaign is an explicit future service entry, with connection disabled.
The local cooperation test can still be entered from that screen; it uses
the existing 1x contribution and manual-window clock. It is not a deployed
PvE/PvP service, matchmaking, or online account system.

The in-game player card no longer contains a commander selector. The current
local UI uses the selected preset's first human actor, not an arbitrary actor
ID from browser storage. The static card shows the original-style crab emblem,
callsign, faction, campaign cycle, alliance and squad. Unassigned alliance
and squad fields are placeholders, not a new group-management implementation.
Switching campaign presets is a menu operation. The existing local test API
still permits multiple configured commanders for regression tests and remains
a trusted development interface, not production authorization.

## VERA20K settings

Settings accepts a local absolute installation directory or executable path.
An empty string clears it. The runtime stores only `vera20kPath` in
`data/local-settings.json`, separately from campaign saves and the guest
account. The path is checked for file/directory existence on the computer
running the local service; it is not checked for VERA20K version or
compatibility. No uploaded executable, shell command, installation scan,
automatic discovery, or process launch is performed. The real game adapter
still needs an explicitly tested launch/result protocol.

GET /api/settings returns the saved path, pathStatus and
adapterStatus="not-integrated". POST /api/settings accepts
{"vera20kPath":"..."} with the existing local session token and origin checks.
Unknown fields, relative paths, oversized values and control characters are
rejected. The file is written using atomic replacement.

## Vector map

The active Earth map no longer enlarges a pre-rendered land raster. The
existing geographic projection and spherical sector topology remain the
basis for camera/picking. A two-level `vectorLand` pack contains simplified
physical shoreline and lake rings from the bundled GSHHS intermediate
resolution source. Rings are [longitude,latitude,...] arrays. Overview uses
approximately 40,000 vertices; detail uses approximately 210,000 vertices.
At 2x zoom the detail geometry is selected. Each level is compiled into
Path2D and rendered with the current camera transform. Ownership paths are
cached by faction and revision, then clipped to the physical land mask.
Stroke width and labels stay in screen pixels. Maximum zoom is 12x; this is
crisp rendering of simplified source geometry, not street-level mapping or
a claim of precise surveying. The map does not require SVG DOM elements,
WebGL, a map tile service, or external network access.

Earth has 1,209 game sectors after local refinement around the Korean
Peninsula and Taiwan Island. Four peninsula terrain sectors use approximate
geographic seeds (north, west coast, central, south); their boundaries are
gameplay Voronoi boundaries, not national borders. Additional sea seeds
separate adjoining waters. The Taiwan main-island physical outline lies
inside its `taiwan` gameplay sector in the current geometry; labels are
"Taiwan Island" and "台湾岛". The Taipei city marker is retained. Kyushu
Island and some nearby natural sea-basin labels are corrected. The underlying
geographic names remain approximate labels, with no administrative or
sovereignty interpretation. No real-world jurisdiction is asserted.

Moon keeps its existing illustrative raster surface; its strategic polygons
and markers remain vector-drawn. Scientific lunar terrain is not implemented.

Map topology changes are versioned; `planet-v005.json` is the input to
`scripts/vector-atlas.py`. It preserves old IDs and adds nine local seeds,
then recomputes the affected spherical partition. Source geometry and
LGPL notices are bundled under `third_party/basemap-data`. The generator
uses NumPy/SciPy/Shapely at authoring time only. Existing v005 saves are not
migrated or overwritten; v006 has separate campaign saves. The guest ID and
local runtime settings are version-independent.

## Verification and limits

37 Node tests pass and three presets validate with 266 matching translation
keys per locale. The tests cover physical Taiwan outline coverage, peninsula
seed placement and actual land presence, vector bounds, launcher settings
persistence, rejected relative/unknown paths, core simulation and HTTP
integration. A Chromium harness routes requests to the real local server
and exercises startup/menu selection, settings save, disabled public
online connection, fixed commander card, zoom, geographic lookup,
mock settlement, return to menu, language switch and local cooperation.
Direct localhost navigation and real-device performance still need user
verification. No actual VERA20K launch or public network service is included.
