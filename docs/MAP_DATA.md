# Planetary map data · v0.0.2

## Data model

A spherical map has `type: "sphere"`, `id`, `version`, `planet`, `radiusKm`, `initialView`, shared unit-vector `vertices`, `regions`, and an equirectangular `surface` raster encoded as base64-u8. Earth also includes dissolved coastline polylines for the CPU fallback.

Each region contains `id`, `name`, `nameZh`, `named`, unit vector `center`, polygon `boundary` vertex indices, symmetric `neighbors`, `lat`, `lon`, `areaSteradians`, `terrain`, and an approximate sampled `landFraction`. No country, nation, administrative parent or sovereignty field exists.

A region is a **game cell** around a geographic reference point. Labels such as Taiwan, Zhejiang, California, Nevada, Hokkaido and others identify geographic anchors. They do not assert actual administrative boundaries, legal relationships or political status. Map packs do not store faction ownership; a scenario does.

## Geometry

The offline generator samples an icosahedron (Earth frequency 8; Moon frequency 6). It adds curated geographic anchors at approximate reference coordinates and removes nearby base seeds. SciPy SphericalVoronoi constructs convex spherical cells and shared boundaries, with adjacency derived from shared edges. This covers the complete sphere, including seas and poles. It is not H3, not a strict hex-only grid, and not a precisely equal-area administrative dataset.

| Pack | Regions | Named anchors | Area CV | Polar/equatorial mean ratio |
|---|---:|---:|---:|---:|
| Earth | 653 | 87 | 0.152 | 1.089 |
| Moon | 365 | 16 | 0.132 | 1.074 |

Polar: absolute center latitude greater than 70 degrees. Equatorial: absolute center latitude less than 15 degrees. Cell area is measured as spherical solid angle; Earth approximate displayed area multiplies by 6371 km squared in radius units, Moon by 1737.4 km squared in radius units (i.e. area = solid angle × radiusKm²). Local anchor refinements can produce smaller cells; Earth max/min area ratio is about 4.61 and Moon about 2.65. The polygons are game geography, not authoritative province/state outlines.

## Earth source and license

The checked-in Earth land mask and coastline derive from the locally available Natural Earth `naturalearth_lowres` fixture provided with pyogrio. The simplified polygons are dissolved into land before rasterizing or drawing; all source political attributes and internal administrative boundaries are discarded. Small islands or detailed shores may be missing because of the low-resolution source. No raw political polygon attributes are distributed.

Natural Earth terms: https://www.naturalearthdata.com/about/terms-of-use/
Official physical land source for a future rebuild: https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/

## Moon

The lunar data uses curated approximate geographic anchors and a procedural, low-resolution illustrative surface suggesting lunar maria and a few craters. It is not NASA imagery, real lunar elevation or a scientific map. Names and positions are gameplay locators; future open scientific lunar terrain can replace the surface raster without changing the core engine.

## Rebuild

Optional authoring-only Python dependencies: numpy, scipy, geopandas, shapely >=2.

```sh
python scripts/build-planets.py /path/to/ne_110m_land.shp
npm run check
```

The runtime reads precomputed JSON and has no GIS/Python dependency. Keep old map versions when geometry, anchor IDs or polygon topology change. Recheck scenario owner maps and rule references after rebuilding.

`content/maps/earth.json` and `scripts/build-earth.py` are retained as the historical v0.0.1 flat-grid example. The core can still validate the flat format, but v0.0.2's active Web renderer handles the two spherical packs only. A future flat renderer can be added without changing campaign semantics.
