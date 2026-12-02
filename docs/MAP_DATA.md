# Earth geographic map

## Source

The checked-in first-version `content/maps/earth.json` was generated from the Natural Earth low-resolution geometry available as the `naturalearth_lowres` test fixture packaged with pyogrio. That fixture contains simplified country polygons. The generation process reads **geometry only**, repairs and dissolves all polygons into land, then intersects the union with a geographic grid. No country attributes or original administrative boundary lines are shipped. This is a low-resolution derivative, not a survey-accurate coastline or the complete current Natural Earth physical-land distribution.

Natural Earth terms: https://www.naturalearthdata.com/about/terms-of-use/
Natural Earth states its vector/raster data are public domain. Recommended official physical land source for the next rebuild:
https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/

## Partition and projection

- WGS84 input; grid cells are 20 degrees longitude by 15 degrees latitude.
- Every land-bearing cell becomes a game sector, yielding 154 regions in this version (18 in the southernmost Antarctic band).
- Sector IDs `R01-01` through the grid indices encode row/column, not a political entity. Labels use geographic coordinates.
- The whole projected extent is present; oceans are visual background, not game-control regions in this version. Small islands or detailed shorelines may be absent due to low-resolution source geometry.
- Equal Earth (EPSG:8857) projection, SVG paths. Longitude/latitude divisions define game regions; they are not equal-sized strategic regions.
- Adjacency is abstract orthogonal grid adjacency (including antimeridian wrapping), not guaranteed traversable land connections. The current campaign does not automatically expand across those links.
- Faction ownership is fictional scenario data. The map itself contains no faction or country information.

## Rebuild

The runtime does not require GIS libraries. Optional map authoring environment: Python, geopandas, shapely >=2, pyproj.

```sh
python scripts/build-earth.py /path/to/ne_110m_land.shp
```

After regenerating map geometry, check region IDs and update any scenario mappings if needed. `npm run check` validates basic content. Retain old map versions for incompatible changes. Future physical-feature or custom fictional maps can use the same SVG region format, with a different `id` and matching scenario.
