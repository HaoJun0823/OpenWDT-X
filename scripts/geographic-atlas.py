
"""Authoring only. Build a political-boundary-free land/water game atlas.

Requires numpy and shapely. Source is the bundled GSHHS physical coastline.
All polygons are in Patterson projected coordinates; area uses spherical
latitude integration. No administrative dataset is consulted.
"""
from pathlib import Path
import math,json,numpy as np
from shapely import Polygon, box, make_valid, union_all, set_precision
from shapely.geometry import Point
from shapely.strtree import STRtree
from shapely.affinity import translate
from shapely.ops import transform
R=Path(__file__).resolve().parents[1]
W=1600;S=W/(2*math.pi)
def poly(t):return 1.0148*t+.23185*t**5-.14499*t**7+.02406*t**9
H=2*S*poly(math.pi/2)
def project(x,y,z=None):
 return 800+np.radians(x)*S,H/2-S*poly(np.radians(y))
def inverse(x,y):
 t=(H/2-np.asarray(y))/S/1.2
 target=(H/2-np.asarray(y))/S
 for _ in range(10):
  t-=(poly(t)-target)/(1.0148+5*.23185*t**4-7*.14499*t**6+9*.02406*t**8)
 return np.degrees((np.asarray(x)-800)/S),np.degrees(np.clip(t,-math.pi/2,math.pi/2))
def load(p):return json.loads((R/p).read_text())
def save(p,d):(R/p).write_text(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
def polygons(g):
 if g.geom_type=='Polygon':
  if not g.is_empty:yield g
 elif hasattr(g,'geoms'):
  for x in g.geoms:yield from polygons(x)
def polygonal(g):
 p=list(polygons(g))
 return union_all(p,grid_size=.001) if p else Polygon()
def rings(g):
 for p in polygons(g):
  yield p.exterior
  yield from p.interiors
def area(g):
 total=0
 for p in polygons(g):
  def ring_area(r):
   xy=np.asarray(r.coords);lon,lat=inverse(xy[:,0],xy[:,1])
   sn=np.sin(np.radians(lat))
   return abs(float(np.sum(np.diff(np.radians(lon))*(sn[1:]+sn[:-1])/2)))
  total+=ring_area(p.exterior)-sum(ring_area(r) for r in p.interiors)
 return max(total,1e-12)
def num(v):return f'{v:.3f}'.rstrip('0').rstrip('.') or '0'
def path(g):
 return ''.join('M'+'L'.join(f'{num(x)} {num(y)}' for x,y in list(r.coords)[:-1])+'Z' for r in rings(g))
def linepath(g):
 if g.geom_type=='LineString' and g.length>.003:
  return 'M'+'L'.join(f'{num(x)} {num(y)}' for x,y in g.coords)
 if hasattr(g,'geoms'):return ''.join(linepath(x) for x in g.geoms)
 return ''
def coast():
 raw=(R/'third_party/basemap-data/gshhs_i.dat').read_bytes()
 levels={1:[],2:[],3:[],5:[]}
 for line in (R/'third_party/basemap-data/gshhsmeta_i.dat').read_text().splitlines():
  level,a,n,_,_,offset,_,ident=line.split();level=int(level)
  if level not in levels or float(a)<20:continue
  xy=np.frombuffer(raw,dtype='<f4',count=int(n)*2,offset=int(offset)).reshape(-1,2).astype(float)
  if len(xy)<4:continue
  g=make_valid(Polygon(xy)).intersection(box(-180,-90,180,90)).simplify(.014,preserve_topology=True)
  for p in polygons(g):
   q=transform(project,p)
   if q.area>.00001:levels[level].append(q)
 # Land minus physical inland water, plus islands in lakes.
 land=union_all(levels[1]+levels[5],grid_size=.001)
 lakes=union_all(levels[2],grid_size=.001)
 islands=union_all(levels[3],grid_size=.001)
 return polygonal(union_all([land.difference(lakes),islands],grid_size=.001))
def coord(lat,lon):
 return f"{abs(lat):.1f}°{'N' if lat>=0 else 'S'} {abs(lon):.1f}°{'E' if lon>=0 else 'W'}"
def broad(lat,lon):
 if lat>=70:return 'Arctic','北极'
 if lat<=-60:return 'Antarctic','南极'
 if lon<-30 and lat>=12:return 'North American','北美'
 if lon<-30 and lat<12:return 'South American','南美'
 if -30<=lon<45:return ('European','欧洲') if lat>=35 else ('African','非洲')
 if lon>=110 and lat<-10:return 'Oceanian','大洋洲'
 return 'Asian','亚洲'
def main():
 old=load('content/maps/earth/planet-v006.json')
 land=coast();print('Physical coast prepared',flush=True)
 parts=list(polygons(land));landtree=STRtree(parts)
 # Major physical islands, irrespective of country. No small island is
 # removed; the remaining smaller pieces stay in their geometric cell.
 islandparts=[]
 for p in parts:
  x0,y0,x1,y1=p.bounds;a=area(p)*6371**2
  if 4000<=a<=90000 and x1-x0<45 and y1-y0<45 and x0>.005 and x1<W-.005:
   islandparts.append(p)
 islandmask=union_all(islandparts,grid_size=.001)
 mainland=polygonal(land.difference(islandmask))
 mainlandparts=list(polygons(mainland));tree=STRtree(mainlandparts)
 sites=old['sites']
 sitepoints=[Point(*project(s['lon'],s['lat'])) for s in sites]
 # Snap a city to its nearby dry coastline only if the original point is
 # just offshore in the source. Never change the displayed city coordinates.
 from shapely.ops import nearest_points
 for i,p in enumerate(sitepoints):
  if not land.covers(p):
   q=nearest_points(land,p)[0];d=p.distance(q)
   if d>1.5:raise ValueError(f"Site not near land: {sites[i]['id']} {d}")
   sitepoints[i]=q
 geoms=[];rows=[]
 def add(g,domain,kind,tag):
  g=polygonal(g)
  if g.is_empty or g.area<=1e-8:return
  geoms.append(g);rows.append((domain,kind,tag))
 for k,p in enumerate(islandparts):
  add(p,'land','island',f'i{k+1:04d}')
 def intersect_parts(g,tree,parts):
  q=[parts[int(i)].intersection(g) for i in tree.query(g,predicate='intersects')]
  return polygonal(union_all(q,grid_size=.001)) if q else Polygon()
 def split_tile(tile,tag,depth=0):
  contains=[p for p in sitepoints if tile.covers(p) and not islandmask.covers(p)]
  if len(contains)>1 and depth<5:
   x0,y0,x1,y1=tile.bounds;xm=round((x0+x1)/2,3);ym=round((y0+y1)/2,3)
   for k,b in enumerate([(x0,y0,xm,ym),(xm,y0,x1,ym),(x0,ym,xm,y1),(xm,ym,x1,y1)]):
    split_tile(box(*b),tag+str(k),depth+1)
   return
  l=intersect_parts(tile,tree,mainlandparts)
  water=polygonal(tile.difference(intersect_parts(tile,landtree,parts)))
  add(l,'land','land',tag+'l')
  add(water,'water','water',tag+'w')
 for j in range(48):
  if j%8==0:print('Grid latitude row',j,flush=True)
  a=-90+3.75*j;b=a+3.75;mid=(a+b)/2
  n=max(1,round(360*math.cos(math.radians(mid))/3.75))
  y0=round(float(project(0,b)[1]),3);y1=round(float(project(0,a)[1]),3)
  # Exact shared row/column coordinates. No country-shaped seeds.
  for i in range(n):
   x0=round(W*i/n,3);x1=round(W*(i+1)/n,3)
   split_tile(box(x0,y0,x1,y1),f'g{j:02d}-{i:03d}-')
 # Each polygon has a permanent opaque ID and actual interior label point.
 ids=['geo-'+tag for _,_,tag in rows]
 regs=[]
 for i,(g,(domain,kind,tag)) in enumerate(zip(geoms,rows)):
  p=max(polygons(g),key=lambda p:p.area).representative_point()
  lon,lat=map(float,inverse(p.x,p.y))
  # Natural names are presentation only, not a boundary-generation input.
  if kind=='island':name,zh='Island sector','岛屿地块'
  elif domain=='land':
   name,zh='Land sector','陆地地块'
  else:name,zh='Water sector','水域地块'
  if kind=='island' and g.covers(Point(*project(121,23.7))):name,zh='Taiwan Island','台湾岛'
  regs.append(dict(id=ids[i],sectorCode=f'G-{i+1:04d}',name=name,nameZh=zh,domain=domain,terrain=kind,coordinateLabel=coord(lat,lon),lat=round(lat,5),lon=round(lon,5),labelPoint=[round(p.x,3),round(p.y,3)],areaSteradians=round(area(g),10),path=path(g),neighbors=[]))
 # Shared-edge adjacency, including antimeridian. Coastlines are valid
 # land-water links; mode/adapter rules may later restrict traversal.
 print('Physical cells prepared',len(geoms),flush=True);gt=STRtree(geoms);edges=[]
 def connect(i,j,g,seam=False):
  if i==j:return
  d=linepath(g)
  if not d:return
  if ids[j] not in regs[i]['neighbors']:
   regs[i]['neighbors'].append(ids[j]);regs[j]['neighbors'].append(ids[i])
  edges.append(dict(a=ids[i],b=ids[j],path=d))
 for i,g in enumerate(geoms):
  for j0 in gt.query(g,predicate='intersects'):
   j=int(j0)
   if j<=i:continue
   connect(i,j,g.boundary.intersection(geoms[j].boundary))
 for i,g in enumerate(geoms):
  if g.bounds[0]>.001:continue
  shifted=translate(g,xoff=W)
  for j0 in gt.query(shifted,predicate='intersects'):
   j=int(j0)
   if geoms[j].bounds[2]<W-.001:continue
   connect(i,j,shifted.boundary.intersection(geoms[j].boundary))
 for r in regs:r['neighbors'].sort()
 def land_at(p):
  hits=[int(j) for j in gt.query(p,predicate='intersects') if rows[int(j)][0]=='land']
  if hits:return ids[hits[0]]
  # Points on rounded coastal boundaries may be a few metres off.
  hits=[int(j) for j in gt.query(p.buffer(.003)) if rows[int(j)][0]=='land']
  if hits:return ids[min(hits,key=lambda j:geoms[j].distance(p))]
  raise ValueError('No land sector at '+str(p))
 for s,p in zip(sites,sitepoints):
  s['regionId']=land_at(p)
 assert len({s['regionId'] for s in sites})==len(sites),'City sectors must be independent'
 # Rebind the existing fictional scenario to physical coordinates.
 remap={'great-basin':land_at(Point(*project(-111.4,40.5))),
        'core-shanghai':next(s['regionId'] for s in sites if s['id']=='shanghai'),
        'southern-africa':land_at(Point(*project(25,-24))),
        'eastern-australia':land_at(Point(*project(149,-27)))}
 sc=load('tests/fixtures/operation-zero-v006.json')
 def rewrite(x):
  if isinstance(x,list):return [rewrite(y) for y in x]
  if isinstance(x,dict):return {k:rewrite(v) for k,v in x.items()}
  if isinstance(x,str):
   if x in remap:return remap[x]
   for k,v in remap.items():x=x.replace('state.regions.'+k+'.','state.regions.'+v+'.')
  return x
 sc=rewrite(sc)
 sc['version']='0.7.0'
 # Fictional starting factions; use a simple geometric rule, not any
 # real political entity, and explicitly set the existing story fronts.
 sc['initialOwners']={r['id']:'aegis' if r['lon']<-30 else 'vanguard' for r in regs}
 for oldid,newid in remap.items():sc['initialOwners'][newid]='vanguard' if oldid=='core-shanghai' else 'aegis'
 new={k:old[k] for k in ['schemaVersion','id','name','nameZh','planet','radiusKm','initialView','projection','theaters']}
 new.update(version='0.7.0',displayVersion='0.7.0',type='geographic-planar',viewBox=[0,0,W,round(H,3)],regions=regs,sites=sites,coastPath=path(land),edges=edges,partition='physical-coast-grid-v1')
 new['features']=[{'name':'Korean Peninsula','nameZh':'朝鲜半岛','lat':37.6,'lon':127.6},{'name':'Taiwan Island','nameZh':'台湾岛','lat':23.7,'lon':121.0}]
 print('Sectors',len(regs),'land',sum(r['domain']=='land' for r in regs),'islands',len(islandparts),'edges',len(edges),'area',sum(r['areaSteradians'] for r in regs))
 print('Front mappings',remap,'city cores',len(sites),'isolated',sum(not r['neighbors'] for r in regs))
 assert len(regs)<=5000
 save('content/maps/earth/planet.json',new);save('content/legacy/scenarios/operation-zero.json',sc)
if __name__=='__main__':main()
