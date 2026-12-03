
"""Prepare static SVG LOD tiles for the v007 authoritative map.

Authoring dependencies: NumPy, Shapely. Runtime: none.
Geometry simplification is display-only; exact region paths are retained
in detail tiles for selection and high zoom. No region ID or save change.
"""
from pathlib import Path
import json,re,math,hashlib,numpy as np
from shapely import Polygon,MultiPolygon,LineString,MultiLineString,orient_polygons,line_merge
ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'content/maps/earth/planet.json'
OUT=SRC.parent/'render-v008'
NUM=re.compile(r'-?\d+(?:\.\d+)?')
def points(s):
 return np.array(NUM.findall(s),dtype=float).reshape(-1,2)
def polygons_from_path(s):
 rings=[Polygon(points(p)) for p in re.findall(r'M([^Z]+)Z',s)]
 rings.sort(key=lambda p:p.area,reverse=True)
 groups=[]
 for p in rings:
  if p.is_empty or not p.area:continue
  parents=[i for i,(o,hs) in enumerate(groups) if o.covers(p.representative_point()) and not any(h.covers(p.representative_point()) for h in hs)]
  if parents:groups[parents[-1]][1].append(p)
  else:groups.append((p,[]))
 ps=[Polygon(o.exterior.coords,[h.exterior.coords for h in hs]) for o,hs in groups]
 return MultiPolygon(ps) if len(ps)>1 else ps[0]
def num(x):return f'{x:.3f}'.rstrip('0').rstrip('.') or '0'
def fmt_ring(r):
 return 'M'+'L'.join(f'{num(x)} {num(y)}' for x,y in list(r.coords)[:-1])+'Z'
def fmt_poly(g):
 ps=g.geoms if g.geom_type=='MultiPolygon' else [g]
 return ''.join(fmt_ring(r) for p in ps for r in [p.exterior,*p.interiors])
def simplified_poly(g,tolerance):
 ps=list(g.geoms) if g.geom_type=='MultiPolygon' else [g]
 keep=[]
 for p in ps:
  if p.area<tolerance*tolerance*.5 and len(ps)>1:continue
  h=[r.coords for r in p.interiors if Polygon(r).area>=tolerance*tolerance*.5]
  keep.append(Polygon(p.exterior.coords,h))
 if not keep:keep=[max(ps,key=lambda p:p.area)]
 g=MultiPolygon(keep) if len(keep)>1 else keep[0]
 q=g.simplify(tolerance,preserve_topology=True)
 return fmt_poly(orient_polygons(q,exterior_cw=True))
def simplified_line(d,tolerance):
 lines=[]
 for piece in re.findall(r'M([^M]+)',d):
  p=points(piece)
  if len(p)>=2:lines.append(LineString(p))
 if not lines:return ''
 merged=line_merge(MultiLineString(lines)) if len(lines)>1 else lines[0]
 out=[]
 for line in (merged.geoms if hasattr(merged,'geoms') else [merged]):
  if line.length<tolerance*.22:continue
  q=line.simplify(tolerance,preserve_topology=False)
  if q.is_empty:continue
  out.append('M'+'L'.join(f'{num(x)} {num(y)}' for x,y in q.coords))
 return ''.join(out)
def bounds(d):
 p=points(d);return [float(x) for x in [*p.min(axis=0),*p.max(axis=0)]]
def merged_bounds(a,b):
 if a is None:return b
 return [min(a[0],b[0]),min(a[1],b[1]),max(a[2],b[2]),max(a[3],b[3])]
def save(p,o):
 p.parent.mkdir(parents=True,exist_ok=True)
 p.write_text(json.dumps(o,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
def main():
 raw=SRC.read_bytes();m=json.loads(raw)
 assert m['type']=='geographic-planar'
 tiles={};details={}
 def tile_at(x,y):
  k=f't{int(x//96):02d}-{int(y//96):02d}'
  if k not in tiles:
   tiles[k]={'id':k,'bounds':None,'regions':[],'edges':[]}
   details[k]={'id':k,'regions':[],'edges':[]}
  return tiles[k],details[k]
 regs=[];full_n=coarse_n=medium_n=0
 for r in m['regions']:
  d=r['path'];g=polygons_from_path(d)
  b=[round(x,3) for x in g.bounds]
  c=simplified_poly(g,.9);m1=simplified_poly(g,.18)
  t,dt=tile_at(*r['labelPoint'])
  t['bounds']=merged_bounds(t['bounds'],b)
  t['regions'].append([r['id'],c]);dt['regions'].append([r['id'],m1,d])
  regs.append({**{k:v for k,v in r.items() if k not in ('path','neighbors')},'bounds':b,'tileId':t['id']})
  full_n+=d.count('L')+d.count('M');coarse_n+=c.count('L')+c.count('M');medium_n+=m1.count('L')+m1.count('M')
 for i,e in enumerate(m['edges']):
  d=e['path'];b=bounds(d);t,dt=tile_at((b[0]+b[2])/2,(b[1]+b[3])/2)
  t['bounds']=merged_bounds(t['bounds'],b)
  t['edges'].append([i,e['a'],e['b'],simplified_line(d,.9)])
  dt['edges'].append([i,simplified_line(d,.18),simplified_line(d,0)])
 out={k:v for k,v in m.items() if k not in ('regions','edges','coastPath')}
 out.update(renderVersion='svg-tiles-v1',sourceHash=hashlib.sha256(raw).hexdigest(),regions=regs,tiles=list(tiles.values()),tileBase='/api/atlas/008/earth-sphere/'+hashlib.sha256(raw).hexdigest()[:12]+'/')
 save(OUT/'overview.json',out)
 for k,d in details.items():save(OUT/'tiles'/f'{k}.json',d)
 print('Tiles:',len(tiles),'region vertices full/overview/medium:',full_n,coarse_n,medium_n)
 print('Overview:',(OUT/'overview.json').stat().st_size,'bytes; detail:',sum(p.stat().st_size for p in (OUT/'tiles').glob('*.json')),'bytes')
if __name__=='__main__':main()
