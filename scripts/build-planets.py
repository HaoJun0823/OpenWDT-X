"""Offline map authoring. Runtime has no Python dependencies.
Usage: python scripts/build-planets.py /path/to/NaturalEarth-land-or-polygon.shp
Dependencies: numpy, scipy, geopandas, shapely>=2.
Only dissolved geometry is read; no political attributes or internal administrative lines are emitted.
"""
from pathlib import Path
import sys, json, math, base64
import numpy as np
from scipy.spatial import ConvexHull, SphericalVoronoi
import geopandas as gpd
from shapely import make_valid, union_all, contains_xy, segmentize

ROOT=Path(__file__).resolve().parents[1]
def unit(x):return x/np.linalg.norm(x,axis=-1,keepdims=True)
def vec(lat,lon):
    a,b=np.radians(lat),np.radians(lon)
    return np.stack([np.cos(a)*np.sin(b),np.sin(a),np.cos(a)*np.cos(b)],axis=-1)
def coords(v):
    return np.degrees(np.arcsin(np.clip(v[...,1],-1,1))),np.degrees(np.arctan2(v[...,0],v[...,2]))
def ico(n):
    phi=(1+math.sqrt(5))/2
    verts=unit(np.array([(0,a,b*phi) for a in (-1,1) for b in (-1,1)]+[(a,b*phi,0) for a in (-1,1) for b in (-1,1)]+[(a*phi,0,b) for a in (-1,1) for b in (-1,1)]))
    points={}
    for f in ConvexHull(verts).simplices:
        a,b,c=verts[f]
        for i in range(n+1):
            for j in range(n+1-i):
                p=unit(a*i+b*j+c*(n-i-j));points[tuple(np.round(p,10))]=p
    return np.array(list(points.values()))
def roundv(v):return np.round(v,7).tolist()
def polygon_iter(g):
    if g.is_empty:return
    if g.geom_type=='Polygon':yield g
    else:
        for child in getattr(g,'geoms',[]):yield from polygon_iter(child)
source=Path(sys.argv[1])
land=union_all([make_valid(g) for g in gpd.read_file(source).to_crs('EPSG:4326').geometry])
W,H=720,360
lon=np.linspace(-180+180/W,180-180/W,W)
lat=np.linspace(-90+90/H,90-90/H,H)
L,A=np.meshgrid(lon,lat)
earth_mask=contains_xy(land,L,A).astype(np.uint8)*255
coast=[]
for p in polygon_iter(segmentize(land,0.7)):
    for r in [p.exterior,*p.interiors]:
        ll=np.array(r.coords)
        # Adjacent longitudes separated by 360 degrees are the same physical point.
        coast.append(roundv(vec(ll[:,1],ll[:,0])))
# Lunar surface is intentionally stylized, not a lunar survey texture.
moon_vec=vec(A,L)
moon_mask=np.full((H,W),175.0)
for a,b,r in [(34,-15,14),(20,-57,21),(8,31,12),(28,18,11),(17,59,7),(-7,52,10),(-16,34,8),(-21,-16,11),(-24,-39,7),(-20,-95,11),(27,148,8),(-54,169,20)]:
    dist=np.degrees(np.arccos(np.clip(moon_vec@vec(a,b),-1,1)))
    moon_mask-=65*np.exp(-((dist/r)**4))
for a,b,r in [(-43,-11,2),(10,-20,2.5),(5,5,2),(50,120,4),(-20,110,5),(18,-135,5),(55,-80,4),(-62,-55,3)]:
    d=np.degrees(np.arccos(np.clip(moon_vec@vec(a,b),-1,1)))
    moon_mask+=28*np.exp(-((d-r)/.7)**2)-18*np.exp(-(d/(r*.7))**2)
moon_mask=np.uint8(np.clip(moon_mask,35,235))
def build(planet,n,mask):
    anchors=json.loads((ROOT/f'content/maps/{planet}/anchors.json').read_text())
    named=unit(np.array([vec(a['lat'],a['lon']) for a in anchors]))
    base=ico(n)
    # Keep geographic anchors at their actual reference coordinates; remove nearby base points.
    # A modest local refinement permits nearby names (e.g. Zhejiang and Taiwan) without pretending
    # their cells are the actual administrative outlines.
    threshold=math.cos(math.radians(4.3 if planet=='earth' else 5.0))
    base=base[np.max(base@named.T,axis=1)<threshold]
    # Sort unnamed seeds for repeatable IDs.
    base=np.array(sorted(base,key=lambda v:(round(float(v[1]),8),round(float(np.arctan2(v[0],v[2])),8))))
    seeds=np.vstack([named,base]);sv=SphericalVoronoi(seeds,radius=1,center=np.zeros(3));sv.sort_vertices_of_regions()
    areas=sv.calculate_areas()
    ids=[a['id'] for a in anchors]+[f'{planet[0]}-{i+1:04d}' for i in range(len(base))]
    edge_owners={}
    for i,poly in enumerate(sv.regions):
        for a,b in zip(poly,poly[1:]+poly[:1]):
            edge_owners.setdefault(tuple(sorted([a,b])),[]).append(i)
    assert all(len(v)==2 for v in edge_owners.values())
    neighbors=[set() for _ in ids]
    for a,b in edge_owners.values():neighbors[a].add(ids[b]);neighbors[b].add(ids[a])
    regions=[]
    for i,p in enumerate(seeds):
        a,b=coords(p);ring=sv.regions[i]
        sample=unit(np.vstack([p,sv.vertices[ring],unit((sv.vertices[ring]+p)/2),unit((sv.vertices[ring]+np.roll(sv.vertices[ring],1,axis=0))/2)]))
        slat,slon=coords(sample)
        row=np.clip(((slat+90)/180*H).astype(int),0,H-1);col=np.clip(((slon+180)/360*W).astype(int),0,W-1)
        frac=float((mask[row,col]>127).mean()) if planet=='earth' else 1
        terrain=('land' if frac>=.67 else 'ocean' if frac<=.12 else 'coastal') if planet=='earth' else ('mare' if mask[int(np.clip((a+90)/180*H,0,H-1)),int(np.clip((b+180)/360*W,0,W-1))]<145 else 'highland')
        item=anchors[i] if i<len(anchors) else {'name':f'Sector {ids[i].upper()}','nameZh':f'地理区 {ids[i].upper()}'}
        regions.append(dict(id=ids[i],name=item['name'],nameZh=item['nameZh'],named=i<len(anchors),center=roundv(p),boundary=list(map(int,ring)),neighbors=sorted(neighbors[i]),lat=round(float(a),4),lon=round(float(b),4),areaSteradians=round(float(areas[i]),8),terrain=terrain,landFraction=round(frac,3)))
    pack=dict(schemaVersion=1,id=planet+'-sphere',version='0.2.0',type='sphere',name='Earth' if planet=='earth' else 'Moon',nameZh='地球' if planet=='earth' else '月球',
      planet=planet,radiusKm=6371 if planet=='earth' else 1737.4,initialView={'lat':23 if planet=='earth' else 9,'lon':112 if planet=='earth' else 5},
      vertices=roundv(sv.vertices),regions=regions,surface={'width':W,'height':H,'encoding':'base64-u8','data':base64.b64encode(mask.tobytes()).decode('ascii'),'style':'earth-land-mask' if planet=='earth' else 'illustrative-lunar-albedo'},coastlines=coast if planet=='earth' else [])
    dest=ROOT/f'content/maps/{planet}/planet.json';dest.write_text(json.dumps(pack,ensure_ascii=False,separators=(',',':'))+'\n')
    print(planet,len(regions),'cells, area ratio max/min',round(float(max(areas)/min(areas)),2),'mean area',round(float(np.mean(areas)),5),'area CV',round(float(np.std(areas)/np.mean(areas)),3))
build('earth',8,earth_mask)
build('moon',6,moon_mask)
