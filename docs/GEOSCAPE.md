
# v0.0.4 — Geoscape and contribution policy

## Map

The only active strategic view is a flat Equal Earth projection, for Earth and
Moon. It projects the existing spherical Voronoi geometry; sector topology,
adjacency and internal IDs are unchanged. Cells crossing the antimeridian
are split and polar rings are capped. Projection, rendering and hit testing
are entirely client-side Canvas 2D. No WebGL or 3D camera is needed.

Default view fits the whole world. Ownership uses scenario faction colors.
Only faction frontiers, contests, selected sectors and important site labels
stand out. The GRID button or close zoom reveals additional cell boundaries.
Selecting a mission at full extent does not zoom away from the world.

Display codes (`E-0001` etc.) are stored in current map packs, separately
from legacy internal IDs. Earth has 22 independent city markers, Moon has
5 landmark markers. A site is linked to its nearest sector and has no country,
sovereignty, independent ownership or gameplay modifier. These are markers
only; authored tactical maps and random map configuration remain future work.
The codes are stable for the current topology. A future geometry rebuild must
preserve mappings or provide an explicit migration. The old Python map builders
predate these metadata additions; do not overwrite the checked-in packs
without restoring their sectorCode and sites fields.

Earth retains the low-resolution dissolved Natural Earth mask. Moon surface
is illustrative. No real administrative boundaries are drawn.

## Campaign contribution

`scenario.campaignMode`: `solo`, `coop`, or `pvp`; legacy content defaults to
`coop`. `scenario.soloContributionMultiplier`: integer 1–100, default 10.
The trusted installed preset can select the mode, not individual result
requests. Non-solo modes always use 1x, even if a solo multiplier is present.

Human battle issuance snapshots the multiplier with the base contribution and
direction. Virtual actor results always use 1x. Result settlement computes:

```
contribution = baseContribution[outcome] * contributionMultiplier
appliedContestDelta = clamped progress change in the original contest
```

Attack advances the contest, defense reduces its attack progress. Excess points
do not spill into other fronts, and an already closed contest gets zero applied
points. The result event records base, multiplier, nominal and applied points.
Retries are idempotent. No client-supplied multiplier is trusted.

Personal funds, battle record, action cycles and actual-win orders are not
multiplied. Demo loss/draw contribution is zero. Real player wins advance an
offline war cycle once; a local co-op test uses manual-window time with no
automatic global tick. Public aggregation scheduling is still unimplemented.

## Demo balance

The two scenario packs have 200-point contests and base victory contribution
1, with solo default 10x. The eastern attack starts at zero and has no passive
attack progress; 20 actual solo victories or 200 normal contributions capture
it if the contest remains open. The other demo fronts have scripted pressure
and actual-win defensive orders. Deadlines close unresolved contests without
changing their current owner. These demonstration values and deadlines are
provisional, not final game balance or an actual tactical force simulation.

## Presets and persistence

- `earth`: Operation Zero, solo.
- `moon`: Lunar Watch, solo.
- `earth-coop`: same Earth scenario content, 1x local cooperation test.

Each preset has a separate `*-v004-campaign.json` save. Existing saves remain
untouched, no automatic migration. The guest account file is reused.
Mode/multiplier mismatch in a save is rejected. Current local commander
selection remains a development tool, not authenticated multiplayer.

## Verification and limits

30 Node tests pass, including 20 solo victories to capture 200 points,
1x coop/PvP, virtual actors, contribution snapshot, cap, duplicate results,
invalid policy, deadline closure, projection round trips, seam splitting,
area preservation, and independent HTTP saves. Content validation passes
for all three presets and 224 translation keys in each of two locales.

A Chromium harness with an HTTP request bridge rendered the actual UI and
tested grid toggle, city lookup, solo/coop settlement, separate balances,
Earth/Moon selection, and Chinese switching. Direct localhost browser
navigation was unavailable in the sandbox; normal device testing is still
needed. The screenshots show actual flat Canvas rendering before the final
deadline-only adjustment.

No public network service, production accounts, real tactical-game adapter,
automatic virtual population, authored maps, or actual multiplayer
aggregation is supplied in this version.
