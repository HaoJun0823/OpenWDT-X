# OpenWDT-X

**EA has not endorsed and does not support this product.**

[简体中文](README.md) | English

OpenWDT-X is a GPLv3-licensed, open-source, data-driven strategic campaign
engine. It models a world map, missions, virtual commanders, diplomacy, resources
and persistent war history. External tactical games are optional adapters,
not hardwired strategic-engine dependencies. The included fan scenario is
Mind Games, Chapter I: The Silent World, a separately licensed noncommercial fan scenario.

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

## Licensing and legal notice

The repository contains separately licensed components. **The engine is
open source; independently licensable original scenario content is noncommercial.**

| Component | License / policy |
| --- | --- |
| Original engine and its Corresponding Source | [GNU GPLv3 (GPL-3.0-only)](LICENSE.md) |
| Mind Games original scenario material | [CC BY-NC-SA 4.0](content/packages/yuris-revenge/LICENSE.md) |
| Other independently licensable scenario material | [Content license](content/LICENSE.md) |
| GPL compliance, scope and legal notice | [LEGAL.md](LEGAL.md) |
| Project name and branding | [BRANDING.md](BRANDING.md) |
| VERA20K | [Upstream GPLv3](https://github.com/YuriPlanet/vera20k/blob/main/LICENSE-GPL) · [Upstream legal notice](https://github.com/YuriPlanet/vera20k/blob/main/LEGAL.md) |
| Electronic Arts / C&C | [C&C Modding Guidelines](https://www.ea.com/games/command-and-conquer/news/modding-faq) · [EA Content Policy](https://help.ea.com/en/articles/security-and-rules/ea-content-policy/) |
| Third-party material and geographic sources | [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |

GPLv3 permits commercial use of the engine under its terms. CC BY-NC-SA's
noncommercial condition applies only to the independent content licensed
under it, not to GPL-covered software or rights granted by another license.
Independent scenario creators may select their own lawful licenses.
No trademark or official branding rights are granted by the code license.

The respective copyright holders reserve applicable enforcement remedies
under GPLv3 and law, as explained in [LEGAL.md](LEGAL.md), without imposing
additional GPL restrictions. Historical licenses and third-party rights
remain unaffected.

[Chinese explanation](LICENSE.zh-CN.md) · [Contributing](CONTRIBUTING.md)
· [Authoring license](authoring/LICENSE.md)
