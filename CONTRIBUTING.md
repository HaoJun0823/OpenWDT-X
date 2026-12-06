# Contributing / 贡献规范

Submit only original contributions or material you have authority to
contribute under a compatible license. Identify provenance and preserve
all applicable third-party notices.

- Original contributions to the engine, generic tools, and their corresponding
  source are offered under [GPL-3.0-only](LICENSE.md), unless a separately
  identified compatible license is agreed.
- Independently licensable original scenario-content contributions are offered
  under [CC BY-NC-SA 4.0](content/LICENSE.md), unless separately agreed.
- Contributions remain owned by their respective authors unless a separate
  agreement says otherwise. This policy does not retroactively relicense
  earlier contributions.

Do not submit proprietary EA retail game data, game binaries, private
configuration, credentials, or other material you cannot lawfully distribute.
Keep locally supplied INIs in the ignored `content/mods/**/payload/`.
Do not import a third-party engine's GPL code, assets, or SDK without preserving
its applicable license and checking compatibility.

Before proposing changes, run `npm test` and `npm run check`; add regression
tests for changed contracts. Keep game-specific launch details out of the core;
data packages must not specify arbitrary executables or shell commands.

See [LEGAL.md](LEGAL.md), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
and [BRANDING.md](BRANDING.md).
