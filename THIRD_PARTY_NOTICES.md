# Third-party notices / 第三方授权与来源

EA has not endorsed and does not support this product.
This project is not endorsed by or affiliated with EA or its licensors.

本项目是独立的战略战役框架，不是 EA 或 VERA20K 的官方发行版。以下边界不随
OpenWDT-X 的版本或项目名称改变而变化。许可证只覆盖实际权利人有权许可的作品。

| Component | Ownership and licensing boundary |
|---|---|
| OpenWDT-X original engine and its Corresponding Source | [GPL-3.0-only](LICENSE.md), to the extent the respective copyright holders can license it. |
| Independently licensable original scenario material | [CC BY-NC-SA 4.0](content/LICENSE.md). The CC restriction does not apply to GPL-covered software or its Corresponding Source. |
| VERA20K external engine | Halvor Nikolai Rusten and VERA20K contributors. Its current upstream `LICENSE-GPL` and `LEGAL.md` describe GPLv3, additional terms and a separate naming policy; the terms for the version used control. |
| VERA20K original art (if any) | Current upstream notice: original non-branding art generally CC BY-NC-SA 4.0 unless otherwise stated; standalone branding artwork separately reserved. Integrated desktop branding resources have distinct treatment. Neither grants rights in EA artwork or the VERA20K name. |
| VERA20K's Ares / Phobos / Kratos ports and dependencies | Consult the upstream license files and component notices, including `LICENSES/Ares.txt`, `LICENSES/KratosPP.txt`, `docs/phobos.md` and `docs/kratos.md`. They are not incorporated here as source dependencies. |
| Electronic Arts Command & Conquer games and retail INIs/assets | EA and other applicable rights holders. No retail assets, executable or original INIs are included in the publicly distributable repository; users supply legally obtained files locally. |
| Mind Games fan scenario and other adapted scenarios | Original scenario configuration and writing only, to the extent independently copyrightable; borrowed fictional characters, settings, titles, units and other IP remain subject to their owners' rights. No permission to relicense them is implied. |
| Earth geography — Natural Earth | Public-domain source data, see `scripts/build-earth.py` and https://www.naturalearthdata.com/about/terms-of-use/. Underlying public-domain inputs remain public domain. |
| Physical coastline / basemap-data 2.0.0 and GSHHG/GSHHS | The repository includes original binary inputs and derived physical data. Preserve the applicable LGPL-3.0-or-later and other upstream notices in [third_party/basemap-data](third_party/basemap-data/README.md), including [COPYING](third_party/basemap-data/COPYING), [COPYING.LESSER](third_party/basemap-data/COPYING.LESSER), and [LICENSE.mit](third_party/basemap-data/LICENSE.mit). No new CC noncommercial condition is imposed. |

## VERA20K

- Source: https://github.com/YuriPlanet/vera20k
- Upstream license: https://github.com/YuriPlanet/vera20k/blob/main/LICENSE-GPL
- Legal and name policy: https://github.com/YuriPlanet/vera20k/blob/main/LEGAL.md
- Official releases: https://github.com/YuriPlanet/vera20k/releases
- GPLv3: https://www.gnu.org/licenses/gpl-3.0.en.html

The upstream legal notice (main branch, reviewed 2026-12-06) distinguishes its
noncommercial project request from the GPLv3 rights granted in its code license.
The actual upstream terms accompanying the particular installed or redistributed
version control. GPLv3 allows commercial use and redistribution under its terms.
Upstream naming and permitted GPL section 7 conditions must be respected.
OpenWDT-X does not add a noncommercial restriction to VERA20K's GPL-covered code.
The current upstream notice also distinguishes standalone branding from
other original art and from integrated GPL-covered desktop resources.
Do not assume that every VERA20K asset shares its code license.

OpenWDT-X uses independently implemented process orchestration and the
documented CLI/INI/JSON interface. It does not include VERA20K source or
binaries, link to its libraries, or distribute its retail data. Users install
it separately. If a future distribution combines or incorporates GPL-covered
code or SDK material, review the exact licenses and compatibility before
distribution; a separate-process boundary alone does not settle every legal
question about combined works. If redistributing VERA20K, comply with its
actual corresponding-source, notice and other license obligations separately.

## EA and the fan content boundary

- C&C Franchise Modding Guidelines:
  https://www.ea.com/games/command-and-conquer/news/modding-faq
- EA Content Policy:
  https://help.ea.com/en/articles/security-and-rules/ea-content-policy/
- EA User Agreement: https://www.ea.com/legal/user-agreement

EA's franchise-specific Mod guidelines provide a conditional, revocable
noncommercial permission for qualifying community mods, not a blanket grant
to repackage the original game or create standalone fan games. They require
free distribution, respect for third-party rights, non-endorsement, and
limitations on promotional branding and monetization. The broader EA policy
also restricts standalone fan games and game revivals. This framework and
the independently supplied VERA20K game adapter do not imply that a particular
fan scenario or use is authorized. Before publishing it, review the actual
scope of the applicable rules and seek permission where required.

C&C, Command & Conquer, Red Alert and relevant game/character names are used
here solely for factual compatibility/reference and source attribution. No EA
logos, extracted artwork, music, retail INIs, or other proprietary game files
should be added to the public repository without documented permission.
The local `content/mods/**/payload/` is Git-ignored. Third-party contents are
never automatically relicensed by the project's license.

## Contribution and release checklist

Before public distribution:
1. Verify the actual copyright and project-name holders and their authority
   to adopt the project license, including pre-existing contributions.
2. Review the repository and Git history for any third-party material, verify
   licenses/attribution, and remove material that cannot lawfully be distributed.
3. Keep original engine and original content distinct from third-party content;
   publish only authorized material. Preserve upstream notices and source offers
   if distributing third-party works separately under their own terms.
4. Retain the EA non-endorsement statement prominently on project pages.
5. This notice is not a legal opinion or confirmation of permission. Seek
   intellectual-property counsel before release where rights or license
   compatibility are uncertain.

## Geographic provenance

`third_party/basemap-data/` contains the exact upstream data and license notices
described in its README. The source inputs and generated atlas derivatives
remain subject to their applicable licenses. The project's generation scripts
are separately licensed as software. Refer to `scripts/refine-atlas.py`,
`scripts/vector-atlas.py` and `scripts/build-earth.py` for reproducibility;
do not remove upstream notices or treat the generated maps as universally
noncommercial because they are distributed beside Mind Games.

See [LEGAL.md](LEGAL.md), [GPLv3](LICENSE.md) and
[scenario content scope](content/LICENSE.md).
