
"""Authoring only: GSHHS physical vectors + local natural-geography refinement.
Run with numpy, scipy, shapely. No runtime GIS dependencies.
"""
from pathlib import Path
import json, math, numpy as np, base64
from shapely.geometry import Polygon, box
from shapely import make_valid
from scipy.spatial import SphericalVoronoi
R=Path(__file__).resolve().parents[1]
def load(p):return json.loads((R/p).read_text())
def save(p,o):(R/p).write_text(json.dumps(o,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def vec(lat,lon):
 a,b=np.radians([lat,lon]);return np.array([np.cos(a)*np.sin(b),np.sin(a),np.cos(a)*np.cos(b)])
def ll(v):return float(np.degrees(np.arcsin(np.clip(v[1],-1,1)))),float(np.degrees(np.arctan2(v[0],v[2])))
def unit(x):return x/np.linalg.norm(x,axis=-1,keepdims=True)
def polys(g):
 if g.geom_type=='Polygon':yield g
 elif hasattr(g,'geoms'):
  for x in g.geoms:yield from polys(x)
def coastline():
 raw=(R/'third_party/basemap-data/gshhs_i.dat').read_bytes()
 meta=(R/'third_party/basemap-data/gshhsmeta_i.dat').read_text().splitlines()
 result={}
 for label,tol,minarea in [('overview',.075,90),('detail',.014,20)]:
  rings=[]
  for line in meta:
   level,area,n,_,_,offset,_,ident=line.split()
   level=int(level);area=float(area)
   if level not in (1,2,3,5) or area<minarea:continue
   xy=np.frombuffer(raw,dtype='<f4',count=int(n)*2,offset=int(offset)).reshape(-1,2).astype(float)
   if len(xy)<4:continue
   # Source has antimeridian-split continents including Antarctica, level 5.
   # Validated clip to the cylindrical world avoids stray off-map coordinates.
   geom=make_valid(Polygon(xy)).intersection(box(-180,-90,180,90)).simplify(tol,preserve_topology=True)
   for p in polys(geom):
    if p.is_empty or p.area<1e-7:continue
    for ring in [p.exterior,*p.interiors]:
     coords=np.round(np.asarray(ring.coords)[:-1],4)
     if len(coords)>=3:rings.append(coords.ravel().tolist())
  result[label]=rings
  print(label,len(rings),'rings',sum(len(r)//2 for r in rings),'vertices')
 return result
def refine():
 m=load('content/maps/earth/planet-v005.json');old=m['regions'];sites=m['sites']
 # These are gameplay seed locations, not borders or national divisions.
 extras=[
 ('peninsula-north','Korean Peninsula — northern highlands','朝鲜半岛北部山地',40.8,127.3,'land'),
 ('peninsula-west','Korean Peninsula — western coast','朝鲜半岛西部沿岸',38.8,126.1,'coastal'),
 ('peninsula-south','Korean Peninsula — southern hills','朝鲜半岛南部丘陵',35.5,127.6,'land'),
 ('yellow-sea-central','Yellow Sea','黄海中部',36.2,124.0,'ocean'),
 ('yellow-sea-north','Yellow Sea — northern waters','黄海北部',39.0,123.4,'ocean'),
 ('peninsula-east-sea','Waters east of Korean Peninsula','朝鲜半岛东部海域',38.9,131.4,'ocean'),
 ('taiwan-strait','Taiwan Strait','台湾海峡',23.8,118.3,'ocean'),
 ('taiwan-east-sea','Waters east of Taiwan Island','台湾岛东部海域',23.8,124.4,'ocean'),
 ('taiwan-south-sea','Waters south of Taiwan Island','台湾岛南部海域',19.6,120.9,'ocean')]
 points=unit(np.array([r['center'] for r in old]+[vec(a,b) for _,_,_,a,b,_ in extras]))
 ids=[r['id'] for r in old]+[x[0] for x in extras]
 sv=SphericalVoronoi(points);sv.sort_vertices_of_regions();areas=sv.calculate_areas()
 edges={};neighbors=[set() for _ in points]
 for i,ring in enumerate(sv.regions):
  for a,b in zip(ring,ring[1:]+ring[:1]):
   key=tuple(sorted((a,b)))
   if key in edges:
    j=edges[key];neighbors[i].add(ids[j]);neighbors[j].add(ids[i])
   else:edges[key]=i
 mask=np.frombuffer(base64.b64decode(m['surface']['data']),dtype=np.uint8).reshape(m['surface']['height'],m['surface']['width'])
 def fraction(v,ring):
  corners=sv.vertices[ring]
  samples=unit(np.vstack([v,corners,unit((corners+v)/2),unit((corners+np.roll(corners,1,axis=0))/2)]))
  a,b=np.array([ll(x) for x in samples]).T
  rr=np.clip(((a+90)/180*mask.shape[0]).astype(int),0,mask.shape[0]-1);cc=np.clip(((b+180)/360*mask.shape[1]).astype(int),0,mask.shape[1]-1)
  return float(mask[rr,cc].mean()/255)
 out=[]
 for i,v in enumerate(points):
  a,b=ll(v);ring=sv.regions[i];f=fraction(v,ring)
  if i<len(old):r=dict(old[i]);r['parentV005']=r['id']
  else:
   id,n,z,_,_,terrain=extras[i-len(old)];parent=old[int(np.argmax(points[:len(old)]@v))]
   r=dict(id=id,name=n,nameZh=z,sectorCode=f'E-{i+1:04d}',coordinateLabel=f"{abs(a):.0f}°{'N' if a>=0 else 'S'} {abs(b):.0f}°{'E' if b>=0 else 'W'}",terrain=terrain,parentV004=parent['parentV004'],parentV005=parent['id'])
  if r['id']=='taiwan':r.update(name='Taiwan Island',nameZh='台湾岛',terrain='coastal')
  if r['id']=='korean-peninsula':r.update(name='Korean Peninsula — central uplands',nameZh='朝鲜半岛中部山地',terrain='land')
  if r['id']=='kyushu':r.update(name='Kyushu Island',nameZh='九州岛',terrain='coastal')
  # Approximate natural sea-basin labels, not territorial water boundaries.
  # Keep explicit local geographic anchors; correct older over-broad heuristics.
  if i<len(old) and r['terrain']=='ocean' and r['id']!='taiwan':
   label=None
   if 32<=a<=41 and 121<=b<127:label=('Yellow Sea','黄海')
   elif 34<=a<=46 and 128<=b<142:label=('Waters east of Korean Peninsula','朝鲜半岛东侧海域')
   elif 24<=a<34 and 120<=b<130:label=('East China Sea','东海')
   elif 4<=a<24 and 105<=b<121:label=('South China Sea','南海')
   elif 5<=a<30 and 121<=b<148:label=('Philippine Sea','菲律宾海')
   if label:r['name'],r['nameZh']=label

  if r['id'] in ('korean-peninsula','peninsula-north','peninsula-west','peninsula-south'):
   r['terrain']='land' if f>=.67 else 'coastal'
  r.update(center=np.round(v,7).tolist(),boundary=list(map(int,ring)),neighbors=sorted(neighbors[i]),lat=round(a,5),lon=round(b,5),areaSteradians=round(float(areas[i]),8),landFraction=round(f,3))
  out.append(r)
 for s in sites:s['regionId']=ids[int(np.argmax(points@vec(s['lat'],s['lon'])))]
 m.update(version='0.6.0',displayVersion='0.6.0',vertices=np.round(sv.vertices,7).tolist(),regions=out,sites=sites,vectorLand=coastline())
 save('content/maps/earth/planet.json',m)
 print('Earth:',len(out),'regions',len({s['regionId'] for s in sites}),'site cores')
refine()
