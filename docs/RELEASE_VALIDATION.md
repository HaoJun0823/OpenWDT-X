# Release validation — v0.0.42

- `npm run check`: exit 0 (all active and archived catalog checks, authoring counts).
- Final allied-world and realtime regression: 10/10, including immediate alliance grant/revocation,
  non-transitive vision, private reconnaissance separation, autonomous missions across multiple
  factions, ally report projection, saved-state replay, NPCs and map marker distinctions.
- Strategic regression run before the final scheduler fairness adjustment: 49/49.
- All eight official story regressions passed in the intermediate priority-fix run; final
  scheduler check with the original loss-branch seed confirmed headquarters collapse at cycle 18
  (40/40 WP, player awaiting recovery). The intermediate test asserting too many faction
  settlements in a single cycle was replaced by a multi-cycle fairness assertion, which passed
  in the final 10-case run. The earlier hard-coded Blue Falcon assertion was replaced with
  a real eligible allied BOT result assertion; story/frontline capacity was protected
  before allowing lower-priority support work.
- All 15 files in the 0.7.0 revision are byte-identical to the v0.0.41 parent commit.
- v0.0.41's historical full test run later completed 520/520. That is not a v0.0.42 full regression.
- No full final-version suite or Windows graphical playthrough is claimed. The maintainer
  reported real v0.0.40 launch/result reception; the real 2v1 and optional mod acceptance
  remain separate. No VERA20K adapter contract, game data payload, or license is changed here.

Final director/bridge/layout/sector regression:

```text
# tests 40
# suites 0
# pass 40
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 13747.411353
```
