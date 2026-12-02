
"""Rebuild atlas geometry/metadata from v004 source packs; no runtime dependencies.
Requires numpy/scipy. The included physical raster is LGPL data; see third_party.
"""
from pathlib import Path
import json, gzip, base64, math, numpy as np
from scipy.spatial import SphericalVoronoi
R=Path(__file__).resolve().parents[1]
def load(p):return json.loads((R/p).read_text())
def save(p,o):(R/p).write_text(json.dumps(o,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def vec(a,b):
 a,b=np.radians(a),np.radians(b)
 return np.array([np.cos(a)*np.sin(b),np.sin(a),np.cos(a)*np.cos(b)]).T
def ll(v):
 return float(np.degrees(np.arcsin(np.clip(v[1],-1,1)))),float(np.degrees(np.arctan2(v[0],v[2])))
def unit(x):return x/np.linalg.norm(x,axis=-1,keepdims=True)
def roundv(x):return np.round(x,7).tolist()
raw=np.frombuffer(gzip.open(R/'third_party/basemap-data/lsmask_5min_h.bin','rb').read(),dtype=np.uint8).reshape(2160,4320)
mask=((raw==1).reshape(1080,2,2160,2).mean(axis=(1,3))*255).astype(np.uint8)
geo=load('content/maps/earth/physical-names.json')
gv=np.array([vec(a['lat'],a['lon']) for a in geo])
def sea(a,b):
 if a>=68:return ('Arctic Ocean','北冰洋')
 if a<=-60:return ('Southern Ocean','南大洋')
 if b>=120 or b<=-75 and (a<-5 or b<=-115):
  ew=('Western','西部') if b>=120 else ('Eastern','东部')
  ns=('North','北') if a>=0 else ('South','南')
  return (f'{ew[0]} {ns[0]} Pacific',f'{ns[1]}太平洋{ew[1]}')
 if 20<=b<120 and a<25:return ('Indian Ocean','印度洋')
 return ('North Atlantic','北大西洋') if a>=0 else ('South Atlantic','南大西洋')
def broad(a,b):
 if a<=-60:return ('Antarctica','南极洲')
 if b<-30:return ('North America','北美洲') if a>=12 else ('South America','南美洲')
 if -30<=b<=45:return ('Europe','欧洲') if a>35 else ('Africa','非洲')
 if b>110 and a<-10:return ('Oceania','大洋洲')
 return ('Asia','亚洲')
def position(a,b):
 return f"{abs(a):.0f}°{'N' if a>=0 else 'S'} {abs(b):.0f}°{'E' if b>=0 else 'W'}"
def frac(samples):
 llv=np.array([ll(v) for v in samples])
 rr=np.clip(((llv[:,0]+90)/180*1080).astype(int),0,1079);cc=np.clip(((llv[:,1]+180)/360*2160).astype(int),0,2159)
 return float(mask[rr,cc].mean()/255)
def label(planet,v,terrain,old,sites):
 a,b=ll(v)
 if planet=='earth':
  if terrain=='ocean':name,zh=sea(a,b)
  else:
   j=int(np.argmax(gv@v));anchor=geo[j];name,zh=anchor['name'],anchor['nameZh']
   distance=math.degrees(math.acos(np.clip(gv[j]@v,-1,1)))
   if distance>19:name,zh=broad(a,b)
  if terrain!='ocean' and sites:
   s=min(sites,key=lambda s:np.linalg.norm(v-vec(s['lat'],s['lon'])))
   if np.dot(v,vec(s['lat'],s['lon']))>math.cos(math.radians(2.0)):
    name,zh=s['name']+' vicinity',s['nameZh']+'周边'
 else:
  s=min(sites,key=lambda s:np.linalg.norm(v-vec(s['lat'],s['lon'])))
  if np.dot(v,vec(s['lat'],s['lon']))>math.cos(math.radians(15)):name,zh=s['name']+' area',s['nameZh']+'区域'
  elif a<-60:name,zh='South polar highlands','月球南极高地'
  elif a>60:name,zh='North polar highlands','月球北极高地'
  else:name,zh=('Near-side highlands','月球正面高地') if abs(b)<90 else ('Far-side highlands','月球背面高地')
 return name,zh,position(a,b)
def build(planet,total):
 old=load(f'content/maps/{planet}/planet-v004.json');original=old['regions'];sites=old['sites'];seeds=unit(np.array([r['center'] for r in original]))
 # Insert separated city/landmark anchors if needed, then fill largest gaps.
 points=[v for v in seeds];ids=[r['id'] for r in original]
 codes=[r['sectorCode'] for r in original];prefix='E' if planet=='earth' else 'M'
 for s in sites:
  v=vec(s['lat'],s['lon'])
  if max(np.array(points)@v)<math.cos(math.radians(1.5)):
   points.append(v);ids.append(f'core-{s["id"]}');codes.append(f'{prefix}-{len(ids):04d}')
 n=10000;z=1-2*(np.arange(n)+.5)/n;theta=np.arange(n)*math.pi*(3-math.sqrt(5));candidates=np.array([np.sqrt(1-z*z)*np.sin(theta),z,np.sqrt(1-z*z)*np.cos(theta)]).T
 points=np.array(points);scores=np.max(candidates@points.T,axis=1);new=[]
 while len(points)+len(new)<total:
  i=int(np.argmin(scores));v=candidates[i];new.append(v);scores=np.maximum(scores,candidates@v)
  ids.append(f'atlas-{planet}-{len(ids)+1:04d}');codes.append(f'{prefix}-{len(ids):04d}')
 points=unit(np.vstack([points,new]));sv=SphericalVoronoi(points);sv.sort_vertices_of_regions();areas=sv.calculate_areas()
 neighbors=[set() for _ in points];edge={}
 for i,ring in enumerate(sv.regions):
  for a,b in zip(ring,ring[1:]+ring[:1]):
   key=tuple(sorted((a,b)))
   if key in edge:j=edge[key];neighbors[i].add(ids[j]);neighbors[j].add(ids[i])
   else:edge[key]=i
 oldIndex=np.argmax(points@seeds.T,axis=1)
 regions=[]
 for i,v in enumerate(points):
  a,b=ll(v);ring=sv.regions[i]
  if planet=='earth':
   corners=sv.vertices[ring];samples=unit(np.vstack([v,corners,unit((corners+v)/2),unit((corners+np.roll(corners,1,axis=0))/2)]))
   f=frac(samples);terrain='ocean' if f<=.12 else 'land' if f>=.67 else 'coastal'
  else:f=1.;terrain=original[oldIndex[i]]['terrain']
  name,zh,coord=label(planet,v,terrain,original[oldIndex[i]],sites)
  regions.append(dict(id=ids[i],sectorCode=codes[i],name=name,nameZh=zh,coordinateLabel=coord,center=roundv(v),boundary=list(map(int,ring)),neighbors=sorted(neighbors[i]),lat=round(a,5),lon=round(b,5),areaSteradians=round(float(areas[i]),8),terrain=terrain,landFraction=round(f,3),parentV004=original[oldIndex[i]]['id']))
 for s in sites:s['regionId']=ids[int(np.argmax(points@vec(s['lat'],s['lon'])))]
 old.update(version='0.5.0',displayVersion='0.5.0',projection='patterson' if planet=='earth' else 'equirectangular',vertices=roundv(sv.vertices),regions=regions,sites=sites,theaters=load(f'content/maps/{planet}/theaters.json'))
 if planet=='earth':
  old['surface']=dict(width=2160,height=1080,encoding='base64-u8',data=base64.b64encode(mask.tobytes()).decode(),style='physical-land-mask',source='basemap-data 2.0.0 / lsmask_5min_h.bin, averaged 2x2')
  old['coastlines']=[] # physical raster is the single source of display shorelines
 save(f'content/maps/{planet}/planet.json',old)
 print(planet,len(regions),len({s['regionId'] for s in sites}), 'unique site cores')
build('earth',1200)
build('moon',500)
