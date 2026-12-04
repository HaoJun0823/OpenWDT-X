# v0.0.25 integration verification

- Original baseline: `366088b`, clean Git worktree.
- Original `npm test`: 335/335 passed.
- Original `npm run check`: passed.
- New `npm test`: 353/353 passed (18 additional tests).
- New `npm run check`: passed, including both local neutral packages.
- Modified JavaScript modules: Node syntax checks passed.
- Actual legacy-save check: a save created by the untouched v0.0.24 source at cycle 1 with an issued Mock battle loaded unchanged. Marking one news record read persisted only envelope metadata; the world state remained identical. Reload also preserved the original battle request.
- Browser interaction: not verified. Chromium reported `net::ERR_BLOCKED_BY_ADMINISTRATOR` for direct navigation and both attempted HTTP forwarding test entries. No browser pass or screenshot is claimed.
- No real VERA20K run, production multiplayer test, or large-scale long campaign performance test.

## New integration tests

- catalog exposes only public configurable options for both neutral packages
- effective definition applies difficulty, director seed and camp weights, without mutating authored package
- nonstandard launch actually changes frozen battle settlement multiplier
- custom launch survives process reload and active battle snapshot
- create retry normalizes defaults and refuses an incompatible selection
- invalid or unknown launch settings cannot create or overwrite a save
- old v0.0.24 envelope loads without changing state or authored launch parameters
- news is generated from real authorized occupation and is persisted as metadata only
- unknown or non-dialog flags cannot alter persisted data
- actual story event is acknowledged once; rescue uses original actor, proxy and invitation
- waiting with no legal offers ends only actor at authoritative deadline, not campaign
- narrative follows current visibility, not raw world state or future cursor
- history reconstruction consumes all pages and includes late-visible earlier records
- package rules reject hidden/nonprojected narrative fields
- definition changes reject an existing metadata envelope rather than silently migrate
- tampered launch metadata cannot change the existing kernel policy on reload
- campaign completion yields real authored outcome dialog, acknowledged after finish
- HTTP authenticates configurable start and read/ack route; launch settings cannot modify live campaign
