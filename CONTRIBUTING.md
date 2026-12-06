# Contributing

Contributions should be original or submitted with an explicit compatible
license and provenance. Do not submit EA retail game data, game binaries,
private configuration, credentials or any other files you are not authorized
to distribute. Use `content/mods/**/payload/` only for local development.

By intentionally submitting an original contribution for inclusion in a release
that uses LICENSE.md, you offer that contribution under the same license,
unless agreed otherwise in writing. You retain your own copyright. Existing
contributions are not retroactively relicensed by this policy. Explicitly
identify separately licensed material and preserve its notices.

Before proposing changes, run `npm test` and `npm run check`; add regression
tests for any changed contract and disclose which tests use substitutes.
Keep game-specific launch details out of the core; content packages are
declarative and must not specify arbitrary executables or shell commands.
