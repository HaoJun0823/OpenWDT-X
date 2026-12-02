"""Build the Earth sector map using only dissolved Natural Earth geometry.
Optional build dependencies: geopandas, shapely>=2, pyproj.
Usage: python scripts/build-earth.py <land-or-polygon-shapefile>
The runtime uses the checked-in generated JSON; no Python is needed to play.
"""
import json, sys
from pathlib import Path
import geopandas as gpd
from shapely import make_valid, union_all, segmentize
from shapely.geometry import box
from shapely.ops import transform
from pyproj import Transformer

source=Path(sys.argv[1])
land=union_all([make_valid(g) for g in gpd.read_file(source).to_crs("EPSG:4326").geometry])
project=Transformer.from_crs("EPSG:4326","EPSG:8857",always_xy=True)
W,H=1600,780
scale=min((W-36)/(2*project.transform(180,0)[0]),(H-36)/(2*project.transform(0,90)[1]))
def xy(lon,lat):
    x,y=project.transform(lon,lat)
    return W/2+x*scale,H/2-y*scale
def projected(g):
    return transform(lambda x,y,z=None:(W/2+project.transform(x,y)[0]*scale,H/2-project.transform(x,y)[1]*scale),segmentize(g,1))
def polys(g):
    if g.is_empty:return []
    if g.geom_type=="Polygon":return [g]
    return [p for child in getattr(g,"geoms",[]) for p in polys(child)]
def ring_path(ring):
    return "M"+"L".join(f"{a:.2f},{b:.2f}" for a,b in list(ring.coords)[:-1])+"Z"
def path(g):
    return "".join(ring_path(p.exterior)+"".join(ring_path(r) for r in p.interiors) for p in polys(g))
def line(points):
    return "M"+"L".join(f"{x:.2f},{y:.2f}" for x,y in [xy(lon,lat) for lon,lat in points])
def ll(v,pos,neg):return f"{abs(v)}°{pos if v>0 else neg if v<0 else ''}"
regions=[]
for row,lat in enumerate(range(-90,90,15)):
    for col,lon in enumerate(range(-180,180,20)):
        parts=[p for p in polys(land.intersection(box(lon,lat,lon+20,lat+15))) if p.area>1e-9]
        if not parts:continue
        pg=projected(union_all(parts))
        if pg.is_empty:continue
        pt=max(polys(pg),key=lambda p:p.area).representative_point()
        rid=f"R{row+1:02d}-{col+1:02d}"
        regions.append({"id":rid,"name":f"Sector {rid[1:]}","nameZh":f"地理区 {rid[1:]}",
          "coordinates":f"{ll(lat,'N','S')}–{ll(lat+15,'N','S')} / {ll(lon,'E','W')}–{ll(lon+20,'E','W')}",
          "bounds":[lon,lat,lon+20,lat+15],"grid":[row,col],"path":path(pg),
          "labelPoint":[round(pt.x,2),round(pt.y,2)],"neighbors":[]})
grid_lookup={tuple(r["grid"]):r for r in regions}
for r in regions:
    row,col=r["grid"]
    r["neighbors"]=[grid_lookup[k]["id"] for k in [(row-1,col),(row+1,col),(row,(col-1)%18),(row,(col+1)%18)] if k in grid_lookup]
graticule=[line([(lon,lat) for lat in range(-90,91,2)]) for lon in range(-180,181,20)]
graticule += [line([(lon,lat) for lon in range(-180,181,2)]) for lat in range(-75,76,15)]
outline=line([(-180,lat) for lat in range(-90,91,2)]+[(lon,90) for lon in range(-180,181,2)]+[(180,lat) for lat in range(90,-91,-2)]+[(lon,-90) for lon in range(180,-181,-2)])+"Z"
data={"schemaVersion":1,"id":"earth-grid","version":"0.1.0","name":"Earth / geographic sectors","nameZh":"地球 / 地理分区","projection":"Equal Earth","viewBox":[0,0,W,H],"outline":outline,"graticule":graticule,"regions":regions}
dest=Path(__file__).resolve().parents[1]/"content/maps/earth.json"
dest.parent.mkdir(parents=True,exist_ok=True)
dest.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(f"{len(regions)} geographic sectors")
