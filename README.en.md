# OpenWDT-X

**EA has not endorsed and does not support this product.**

[简体中文](README.md) | English

OpenWDT-X is a noncommercial, source-available, data-driven strategic campaign
engine. It models a world map, missions, virtual commanders, diplomacy, resources
and persistent war history. External tactical games are optional adapters,
not hardwired strategic-engine dependencies. The included fan scenario is
Mind Games, Chapter I: The Silent World.

## Getting started

- Install Node.js 22 or later. Run `start.bat` on Windows or `npm start` elsewhere.
  Browse to http://127.0.0.1:4790. Use `start.bat --debug` for development.
- Start a campaign. The strategic shell can run without any external adapter;
  battles without an external backend currently use an explicitly marked
  Mock test path, not a finished native combat engine.
- Optional real play: install VERA20K separately and supply legally obtained
  Red Alert 2: Yuri's Revenge retail resources. In Tactical environments,
  configure a 0.4.5-or-newer executable (verified with 0.4.8), retail folder
  and tactical speed.
- In a land contest, choose solo (1v1) or a single eligible allied commander
  (2v1). Confirm the roster before launching. A missing or changed roster
  must not silently downgrade a team match. The prepared seats are displayed
  in battle control; the game may identify the allied seat as Computer2.
- Play the external match; the strategic runtime verifies its result,
  settles it once and saves the campaign.

Mind Games 0.8.0 retains the optional Northern Signal Corridor counterattack and
main defense story. It adds direct allied live vision, bounded routine activity,
independent BOT support missions across all seven factions, and seven noncombat
personages alongside 30 fixed commanders. Earlier 0.6.0 and 0.7.0 revisions
remain available to existing saves. See [scenario status](docs/MIND_GAMES_STATUS.md).

## Scenario mod development

`content/mods/vera20k/mind-games/` contains the tracked mod descriptor and
metadata. Place legally obtained local INIs and optional independently authored
WASM in the Git-ignored `payload/`. Select the scenario Mod mode to stage one
isolated copy for map generation, probing and launching. Stock remains the
default; missing requested mod files cause a preflight rejection. No retail
files or custom WASM are shipped in the public Git repository.

## Architecture and development

- `packages/core`: generic strategy kernel; `packages/local`: saves and sessions.
- `packages/runtime`: tactical registry, routing, lifecycle and recovery.
- `packages/adapters`: optional game-specific implementations.
- `content/packages`: declarative campaign data, archived revisions and routes.
- `content/mods`: local external mod workspaces.
- `apps/server`, `apps/web`: single local service and Web UI.

Run `npm test` and `npm run check`. Back up `data/` before upgrading.
See [tactical runtime](docs/TACTICAL_RUNTIME.md), [diagnostics](docs/ALLIED_OPERATIONS.md),
[architecture](docs/ARCHITECTURE.md), [content](docs/CONTENT.md), and [changelog](CHANGELOG.md).

## Licensing and identity

The proposed [OpenWDT-X Noncommercial Source License 1.0](LICENSE.md) governs
only original material its licensors have rights to license. Noncommercial use,
modification and free redistribution are allowed under its terms; redistribution
requires corresponding source under the same terms. Modified releases and
forks must use different names and branding absent prior written permission
from the project-name holder. See [BRANDING.md](BRANDING.md).

Because commercial use is restricted, this is **source-available**, not an
OSI-approved open-source license. The actual rightsholders should review and
adopt the license before public release and verify rights to earlier contributions.
VERA20K is separately licensed under GPLv3 and its applicable additional terms;
the upstream noncommercial request does not remove GPL rights. Neither VERA20K
nor EA retail resources are distributed here. Fan-scenario characters and
third-party materials remain subject to their respective owners' rights.
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [CONTRIBUTING.md](CONTRIBUTING.md).
