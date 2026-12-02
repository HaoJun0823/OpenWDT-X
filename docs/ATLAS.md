
# Strategic Atlas — v0.0.5

## Geography

Earth uses Patterson cylindrical projection (world aspect about 1.754:1);
Moon uses equirectangular (2:1). Patterson coefficients follow Patterson,
Savric and Jenny's published polynomial, also documented by PROJ:
https://proj.org/en/stable/operations/projections/patterson.html
Display area is not physical area. All authoritative area and adjacency data
remain spherical. East/west pan wraps at the antimeridian when zoomed in.
The map-only button hides the floating panels; FIT restores the full map.
Desktop map is full-bleed below HUD; narrow devices use responsive stacked UI.

Earth now has 1,200 cells and 22 individually bound city sites; Moon has 500
cells and 5 landmark sites. The builder preserves v004 seed identities,
adds separated site seeds and fills spatial gaps with deterministic spherical
Voronoi candidates. Original seed IDs survive but their extents and site
bindings can change; new maps have version 0.5.0. Old save migration is not
provided. The old map packs are retained as authoring sources.
`parentV004` records nearest previous seed for initial-ownership derivation,
not real administrative affiliation. The new grids remain irregular,
not exactly equal-area. Polar display distortion is a deliberate trade-off.

Earth surface uses the installed Basemap physical land/sea mask
(`basemap-data` 2.0.0, 5-minute sample grid, high shoreline source), averaged
to 2160x1080 samples. Nine times the old raster sample count, not a claim of
nine times cartographic accuracy. Source, licenses and reproducible generator
are in `third_party/basemap-data/` and `scripts/refine-atlas.py`. The new
data are not Natural Earth 1:50m. Only physical land/lake/coast information is
used. Moon's surface remains illustrative, not a scientific terrain product.

`physical-names.json` provides curated approximate land reference points.
Ocean names use approximate basin rules; broad labels are explicitly data
driven. Labels are not precise real-world geographic-region boundaries.
Several cells may share the same broad geographic name; coordinates and codes
disambiguate them. `sectorCode` is retained in detail, not the map's primary
display name. `E-0199` now displays Eastern South Pacific / 南太平洋东部.
Only cities/sites and broad theater labels show at normal overview;
the GRID toggle and higher zoom reveal finer cell labels.

The data model does not contain a country or sovereignty system, national
flags or real administrative boundary layer. Faction colors and ownership
are fictional gameplay. This minimizes political coupling but does not
guarantee regulatory or cultural acceptability in every target market.

## Strategic city cores

Site is a permanent geographic marker. Its control is **derived** from
`state.regions[site.regionId].ownerFactionId`; it has no independent mutable
owner, conquest pool or destruction state. A fallen sector means loss of
control, not erasing the geographic city. By the provisional policy, a
captured site's configured effects transfer to the new owner.

`scenario.siteBonuses` maps site IDs to validated typed effect lists:

```json
{
  "shanghai": [
    {"type": "strategic.capacity", "value": 1}
  ]
}
```

`strategic.capacity` is a displayed, aggregated strategic bonus metric for
future global force simulation. Its combat formula is intentionally unset.
Both bundled scenarios assign one point per key site. The default personal
reward and contribution formulas are unchanged. An optional
`battle.rewardFlat` effect can add a fixed amount to a victorious battle's
personal funds; it is supported and tested but not enabled in bundled
scenarios. This value is snapshotted at issuance, so an in-progress battle
retains its authorized conditions. Next battles use the current site status.
Neither site effect multiplies actual battles, personal cycles, or war points.

The eastern demo front is now the Shanghai core. Twenty solo victories at
10x satisfy the 200-point contest (no passive growth on this front). The
controlling faction gains the core's capacity, and the former owner loses
it. `site.control_changed` is emitted on combat capture or authorized owner
change and is available in the archive. A localized scenario news message
announces the demo capture.

Dashboard provides `siteControl` and `factionBonuses`. Core bonuses are
calculated from authoritative state, not accepted from client fields.
No complex city facility/economy, separate site integrity, terrain effect
simulation, tactical map binding, real-game integration, automated virtual
actors or public multiplayer authentication are introduced.

## Compatibility and verification

Versioned `*-v005-campaign.json` saves do not overwrite old campaigns.
Local guest identity is retained. 33 Node tests pass; three campaign presets
and 231 matching message keys per locale validate. Tests include cylindrical
projection round trips, polar/seam coverage, site binding, capture-based
bonus transfer, optional effect snapshots, invalid effects, and previous
contribution and HTTP behavior. Browser harness verified actual Canvas UI,
HUD toggle, core lookup, pan/zoom, Earth/Moon and Chinese localization.
Direct real-device navigation and performance remain to be checked.
