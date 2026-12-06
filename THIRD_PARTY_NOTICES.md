# Third-party notices / 第三方授权与来源

EA has not endorsed and does not support this product.
This project is not endorsed by or affiliated with EA or its licensors.

本项目是独立的战略战役框架，不是 EA 或 VERA20K 的官方发行版。以下边界不随
OpenWDT-X 的版本或项目名称改变而变化。许可证只覆盖实际权利人有权许可的作品。

| Component | Ownership and licensing boundary |
|---|---|
| OpenWDT-X original engine, UI and original data | The original copyright holders and contributors; `LICENSE.md` applies only to works they can lawfully license. |
| VERA20K external engine | Halvor Nikolai Rusten and VERA20K contributors. Its supplied 0.4.5 source `README.md`, `LICENSE-GPL`, `LEGAL.md` identify GPLv3 plus permitted additional terms and a separate naming policy. |
| VERA20K original art (if any) | The supplied upstream legal notice identifies CC BY-NC-SA 4.0 unless otherwise stated. That does not cover EA artwork. |
| VERA20K's Ares / Phobos / Kratos ports and dependencies | Consult the upstream license files and component notices, including `LICENSES/Ares.txt`, `LICENSES/KratosPP.txt`, `docs/phobos.md` and `docs/kratos.md`. They are not incorporated here as source dependencies. |
| Electronic Arts Command & Conquer games and retail INIs/assets | EA and other applicable rights holders. No retail assets, executable or original INIs are included in the publicly distributable repository; users supply legally obtained files locally. |
| Mind Games fan scenario and other adapted scenarios | Original scenario configuration and writing only, to the extent independently copyrightable; borrowed fictional characters, settings, titles, units and other IP remain subject to their owners' rights. No permission to relicense them is implied. |
| Earth geography | Geometry derived from Natural Earth (public-domain map data); see scripts/build-earth.py and https://www.naturalearthdata.com/about/terms-of-use/. Generated outputs may contain original processing and other contributions; the underlying public-domain data remains public domain. |

## VERA20K

- Source: https://github.com/YuriPlanet/vera20k
- Upstream license: https://github.com/YuriPlanet/vera20k/blob/main/LICENSE-GPL
- Legal and name policy: https://github.com/YuriPlanet/vera20k/blob/main/LEGAL.md
- Official releases: https://github.com/YuriPlanet/vera20k/releases
- GPLv3: https://www.gnu.org/licenses/gpl-3.0.en.html

The upstream legal notice for the supplied 0.4.5 source distinguishes its
request against commercial exploitation from the GPLv3 rights granted in its
code license. GPLv3 allows commercial use and redistribution under its terms.
Upstream naming and permitted GPL section 7 conditions must be respected.
OpenWDT-X does not add a noncommercial restriction to VERA20K's GPL-covered code.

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

License classification reference: https://opensource.org/osd (section 6).
