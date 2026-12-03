
# v0.0.9 — VERA20K local adapter (experimental)

## Source and scope

The contract is the user-supplied `launcher-cli.md`, targeting VERA20K
0.4.4. A snapshot is retained in `docs/reference/vera20k-launcher-cli-0.4.4.md`.
Its relative references point to the upstream VERA20K repository, not files
bundled in OpenWDT-X. No real VERA20K executable, retail data, upstream source
checkout or actual game launch was available for verification in this build.

The implemented path is deliberately narrow: local Earth solo campaigns,
one human and one AI, default skirmish mode (GameMode 1), default YR-oriented
game configuration (no `-ra2` switch), no Mod, Ares Off. Generated maps use
two starts, temperate mainland, size 1, fair starts; the tactical spawn
uses GameSpeed 3, Credits 10000, UnitCount 0, TechLevel 10, standard AI,
ShortGame yes. These are provisional test choices, not game design decisions.
The first two usable sides/colors are selected from the probe, preferring
different sides. Fictional strategic factions are not yet mapped to
specific RA2/YR countries. Naval and lunar tactical profiles are not enabled;
the Moon and local co-op presets retain the explicit Mock Adapter.

## Local configuration

`data/local-settings.json` adds `ra2Path` (retail game data directory)
and `battleBackend` (`mock` or `vera20k`). Existing `vera20kPath` remains
compatible; missing new fields default to Mock. The UI permits an
executable or a directory containing `vera20k.exe` (or `vera20k` on POSIX).
Only a trusted local user should set this path. The browser cannot supply
arbitrary per-battle arguments or executables. All process launches use
argument arrays, `shell:false`, and local configured paths.

The Settings / Test compatibility action saves the fields, runs
`--version` first, then `--probe --ra2-dir ... --no-mod --ares Off` in an
isolated temporary directory containing config.toml. It requires the
documented 0.4.4 version and map-generation capability. Success means
the documented probe response was accepted; it is not a successful
tactical-game launch. `POST /api/vera/probe` is session-token protected.

## One battle

1. The server snapshots the selected execution adapter at claim. Existing
   Mock-issued battles stay Mock, and real-adapter battles cannot use the
   mock-run endpoint. No submitted client outcome is used by vera-run.
2. Create a new `data/vera20k-battles/<battle UUID>/` directory. Existing
   directories are never overwritten or reused. Write isolated config.toml.
3. Check `--version` and probe. Write a deterministic `[RandomMap]` SED,
   using the lower 16 bits of the issued 32-bit battle seed for map generation.
4. Call `--generate-map --sed ... --output ... --no-mod`. Verify the actual
   file SHA-256, byte length, returned seed and two participants.
5. Probe the generated map with the identical no-mod/Ares-Off options;
   verify the version, source digest, byte length and at least two starts.
   Use the GameMode 1 digest when the row is reported, or the documented
   default Skirmish digest. Write spawn.ini, including ExpectedVersion,
   ExpectedRulesDigest, ExpectedMapDigest. `IsSinglePlayer=no`: local
   skirmish, not VERA's original campaign mode.
6. Start `vera20k -SPAWN --no-mod` with the isolated directory as cwd.
   Preserve stdout/stderr in the battle directory. The HTTP request returns
   a job receipt; the UI polls job status. No public relay or direct-network
   multiplayer is launched.
7. After exit, read the atomic `spawn_result.json`. Require the process and
   report exit codes to agree and the report to identify a non-spectator,
   local single/direct match. Only won/lost/draw settle. Quit, failed,
   disconnected, invalid/missing result, timeout and abnormal exit abort
   the task without a loss/reward/war contribution/time tick. A lease is
   still the existing two-hour campaign lease, not a new timeout policy.
8. Settle through the existing idempotent campaign engine as
   `vera20k-local`. The server applies the issued contribution/reward
   snapshot; the game never decides strategic war points. The `mock-local`
   settlement path is disallowed for VERA-issued battles.

The game work directory retains `battle.sed`, `spawnmap.ini`, `config.toml`,
`spawn.ini`, `request.json`, logs and the result for diagnosis. Do not share
logs without checking local filesystem paths. Current jobs are kept in
runtime memory; the campaign result is persisted by the engine. There is
no durable process reattachment or automatic receipt recovery after a
server crash. Normal shutdown attempts to cancel preparation and terminate
the tracked game process. If an interrupted battle's work directory already
exists, inspect it, abort the old task, and issue a new battle; do not
automatically rerun or import an old result.

`vera20k-local` means a trusted *local* executable, not independently
verified multiplayer outcomes or cheat resistance. The server remains
loopback-only. Do not expose the service publicly.

## Tests and known limits

All 48 Node tests pass in the Linux authoring environment. The executable
contract double is explicitly test-only and does not implement a game.
It verifies CLI argument order, isolated cwd, SED, map digests, spawn.ini,
exit-code/result handling, HTTP job polling, prevention of mock results
on real-adapter tasks, and the campaign settlement gate. Missing/invalid
results and quit are verified to leave wins/funds/cycle unchanged. The
POSIX subprocess fixture tests are skipped on Windows; actual Windows
VERA20K compatibility remains the next acceptance gate.

Chromium UI via the HTTP test bridge exercised saved paths, compatibility
probe, launch, result and settlement using that double. A real VERA20K
0.4.4 build and user-owned game assets must be tested on the user's machine.
No real match, generated tactical game map, relay, replay verification,
Mod, Ares, RA2-specific mode or authored site map was validated.
