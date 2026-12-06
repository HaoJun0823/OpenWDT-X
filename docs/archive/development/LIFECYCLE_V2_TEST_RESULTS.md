# v0.0.26 verification record

Baseline `a147a8a`, clean worktree. Baseline rerun 351/353; two stochastic test assumptions corrected in test fixtures only.

- `npm run check`: PASS.
- `npm test`: 365/365 PASS, no skips.
- New review/lifecycle suite: 12/12 PASS.
- Node syntax checks: PASS.
- Original v0.0.25 save round-trip and non-activating read-only review: PASS.
- Chromium direct navigation: BLOCKED (ERR_BLOCKED_BY_ADMINISTRATOR), no UI acceptance claim.

## New tests

- read-only review of inactive save does not switch or disrupt active issued deployment
- review after restart does not activate campaign or change save bytes
- personal and proxy settlements remain distinct; aborted deployment is not a defeat
- reports distinguish stale observations, unknown ownership, and authoritative outcomes
- newest-first paging traverses 530 sparse authorized events without loss or duplicates
- real hidden enemy history is not searchable in the read-only journal
- review validates query, campaign identity and revision and refuses stale paging
- finished campaign report uses actual authored outcome and is stable after reload
- incompatible save cannot be read through review endpoint
- HTTP review uses local token, rejects extra principal and supports revision pin
- 100-cycle extended neutral fixture preserves deterministic reloads, report and authored deadline
- normal Earth campaign under configured difficulty survives reload and reaches an authored terminal result
