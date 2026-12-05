
// Cylindrical atlas view of the existing spherical Voronoi cells.
// Pure geometry is testable in Node. Rendering and input remain client-side.
const DEG=Math.PI/180;
const K1=1.0148,K2=.23185,K3=-.14499,K4=.02406;
const py=(t,p)=>p==='equirectangular'?t:K1*t+K2*t**5+K3*t**7+K4*t**9;
const dy=(t,p)=>p==='equirectangular'?1:K1+5*K2*t**4+7*K3*t**6+9*K4*t**8;
const SCALE=1600/(2*Math.PI);
export const viewFor=(p='patterson')=>[0,0,1600,2*py(Math.PI/2,p)*SCALE];
export const VIEW=viewFor();
export function project(lat,lon,p='patterson'){
 const view=viewFor(p);
 return [view[2]/2+lon*DEG*SCALE,view[3]/2-SCALE*py(Math.max(-90,Math.min(90,lat))*DEG,p)];
}
function latitudeAt(y,p='patterson'){
 const view=viewFor(p),target=(view[3]/2-y)/SCALE,max=py(Math.PI/2,p);
 if(Math.abs(target)>max+1e-8)return null;
 let t=target/max*Math.PI/2;
 for(let i=0;i<12;i++)t-=(py(t,p)-target)/dy(t,p);
 return Math.max(-90,Math.min(90,t/DEG));
}
export function unproject(x,y,p='patterson'){
 const lat=latitudeAt(y,p),lon=(x-800)/SCALE/DEG;
 if(lat===null||Math.abs(lon)>180.000001)return null;
 return [lat,Math.max(-180,Math.min(180,lon))];
}
const wrap=(x,w=1600)=>((x%w)+w)%w;
export const unitVector=(lat,lon)=>[Math.cos(lat*DEG)*Math.sin(lon*DEG),Math.sin(lat*DEG),Math.cos(lat*DEG)*Math.cos(lon*DEG)];
const normal=v=>{const n=Math.hypot(...v);return v.map(x=>x/n)};
const blend=(a,b,t)=>normal(a.map((v,i)=>v+(b[i]-v)*t));
const toLL=v=>[Math.asin(Math.max(-1,Math.min(1,v[1])))/DEG,Math.atan2(v[0],v[2])/DEG];
export function pickRegion(map,lat,lon){
 if(map.type==='geographic-planar')return pickProjected(map,...project(lat,lon,map.projection));
 const v=unitVector(lat,lon);let best=null,score=-Infinity;
 for(const r of map.regions){const d=r.center.reduce((s,x,i)=>s+x*v[i],0);if(d>score){score=d;best=r}}
 return best;
}
function unwrap(points){
 const out=[];
 for(const [lat,lon0] of points){let lon=lon0;if(out.length){const prev=out.at(-1)[1];while(lon-prev>180)lon-=360;while(lon-prev< -180)lon+=360}out.push([lat,lon])}
 return out;
}
function clipLongitude(poly,bound,keepGreater){
 if(!poly.length)return [];
 const out=[],inside=p=>keepGreater?p[1]>=bound-1e-8:p[1]<=bound+1e-8;
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],ai=inside(a),bi=inside(b);
  if(ai)out.push(a);
  if(ai!==bi){const t=(bound-a[1])/(b[1]-a[1]);out.push([a[0]+t*(b[0]-a[0]),bound])}
 }
 return out;
}
function sampleBoundary(r,map){
 const vs=r.boundary.map(i=>map.vertices[i]),pts=[];
 for(let i=0;i<vs.length;i++)for(let k=0;k<8;k++)pts.push(toLL(blend(vs[i],vs[(i+1)%vs.length],k/8)));
 pts.push(pts[0]);const ring=unwrap(pts),turn=ring.at(-1)[1]-ring[0][1];
 // A ring enclosing a pole winds by +/- 360 degrees: close it along the pole.
 if(Math.abs(turn)>180){const pole=r.center[1]>0?90:-90;ring.push([pole,ring.at(-1)[1]],[pole,ring[0][1]])}
 else ring.pop();
 return ring;
}
function denseProject(poly,p){
 const out=[];
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],n=Math.max(1,Math.ceil(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))/3));
  for(let j=0;j<n;j++)out.push(project(a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n,p));
 }
 return out;
}
export function projectedCells(map){
 if(map.type==='geographic-planar')return map.regions.map(r=>({id:r.id,parts:parsePath(r.path),center:r.labelPoint}));
 const p=map.projection??'patterson';
 return map.regions.map(r=>{
  const ring=sampleBoundary(r,map),min=Math.min(...ring.map(p=>p[1])),max=Math.max(...ring.map(p=>p[1])),parts=[];
  for(let shift=Math.ceil((-180-max)/360);shift<=Math.floor((180-min)/360);shift++){
   const q=clipLongitude(clipLongitude(ring.map(p=>[p[0],p[1]+360*shift]),-180,true),180,false);
   if(q.length>=3)parts.push(denseProject(q,p));
  }
  return {id:r.id,parts,center:project(r.lat,r.lon,p)};
 });
}
export function projectLandRing(ring,projection='patterson'){
 const points=[];
 for(let i=0;i<ring.length;i+=2){
  const j=(i+2)%ring.length,lon=ring[i],lat=ring[i+1],dlon=ring[j]-lon,dlat=ring[j+1]-lat;
  // Long geographic segments are sampled so nonlinear latitude projection
  // doesn't introduce visible corner shortcuts at high zoom.
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dlon),Math.abs(dlat))/2));
  for(let k=0;k<steps;k++)points.push(project(lat+dlat*k/steps,lon+dlon*k/steps,projection));
 }
 return points;
}

// Geometry source of truth and picking use the same SVG polygon paths.
const cache=new WeakMap();
export function parsePath(d){
 const rings=[];
 for(const match of d.matchAll(/M([^Z]+)Z/g)){
  const nums=match[1].match(/-?\d+(?:\.\d+)?/g)?.map(Number)??[];
  const ring=[];for(let i=0;i<nums.length;i+=2)ring.push([nums[i],nums[i+1]]);
  if(ring.length>=3)rings.push(ring);
 }return rings;
}
function polygonContains(ring,x,y){
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[c,d]=ring[j];
  if(Math.abs((x-a)*(d-b)-(y-b)*(c-a))<1e-7&&x>=Math.min(a,c)-1e-7&&x<=Math.max(a,c)+1e-7&&y>=Math.min(b,d)-1e-7&&y<=Math.max(b,d)+1e-7)return true;
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
 }return inside;
}
export function pickProjected(map,x,y){
 let entries=cache.get(map);
 if(!entries){
  entries=map.regions.map(r=>{
   const parts=parsePath(r.path);let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
   for(const p of parts)for(const [x,y] of p){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}
   return {r,parts,minX,minY,maxX,maxY};
  });cache.set(map,entries);
 }
 for(const e of entries){
  if(x<e.minX||x>e.maxX||y<e.minY||y>e.maxY)continue;
  let inside=false;for(const p of e.parts)if(polygonContains(p,x,y))inside=!inside;
  if(inside)return e.r;
 }return null;
}
const NS='http://www.w3.org/2000/svg';
function node(tag,attrs={},text){
 const e=document.createElementNS(NS,tag);
 for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
 if(text!==undefined)e.textContent=text;return e;
}
const number=v=>Number(v.toFixed(4));
function ringsPath(parts){
 return parts.filter(p=>p.length>=3).map(p=>'M'+p.map(a=>a.map(number).join(' ')).join('L')+'Z').join('');
}
function path(d,attrs={}){return node('path',{d,'fill-rule':'evenodd','vector-effect':'non-scaling-stroke',...attrs})}
function lineForEdge(a,b,projection){
 let line='',p=unwrap(Array.from({length:13},(_,i)=>toLL(blend(a,b,i/12))));
 // Split continuous longitude segments at the antimeridian, never draw across the map.
 for(let i=1;i<p.length;i++){
  const [la,lo]=p[i-1],[lb,lp]=p[i];
  for(let shift=-2;shift<=2;shift++){
   const x=lo+360*shift,y=lp+360*shift,d=y-x;
   let t0=0,t1=1;
   if(Math.abs(d)<1e-12){if(x<-180||x>180)continue}
   else {const tA=(-180-x)/d,tB=(180-x)/d;t0=Math.max(0,Math.min(tA,tB));t1=Math.min(1,Math.max(tA,tB))}
   if(t0>t1)continue;
   line+='M'+project(la+(lb-la)*t0,x+d*t0,projection).map(number).join(' ')+'L'+project(la+(lb-la)*t1,x+d*t1,projection).map(number).join(' ');
  }
 }return line;
}
function edgePaths(map){
 const edges=new Map();
 for(const r of map.regions)for(let i=0;i<r.boundary.length;i++){
  const a=r.boundary[i],b=r.boundary[(i+1)%r.boundary.length],key=a<b?`${a}:${b}`:`${b}:${a}`;
  if(edges.has(key))edges.get(key).owners.push(r.id);
  else edges.set(key,{owners:[r.id],path:lineForEdge(map.vertices[a],map.vertices[b],map.projection)});
 }return [...edges.values()].filter(e=>e.owners.length===2).map(e=>({a:e.owners[0],b:e.owners[1],path:e.path}));
}


const TILE_SIZE=96,MAX_DETAIL_TILES=48,MAX_REQUESTS=4;
export const renderLevel=zoom=>zoom<2.25?0:zoom<6?1:2;
const intersects=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
export function visibleTileCopies(tiles,box,width,zoom,margin=0){
 const result=[];
 for(const offset of zoom<=1?[0]:[-width,0,width]){
  const b=[box[0]-offset-margin,box[1]-margin,box[2]-offset+margin,box[3]+margin];
  for(const t of tiles)if(intersects(t.bounds,b))result.push({tile:t,offset});
 }
 return result;
}
function extent(d){
 const a=d.match(/-?\d+(?:\.\d+)?/g)?.map(Number)??[];
 const b=[Infinity,Infinity,-Infinity,-Infinity];
 for(let i=0;i<a.length;i+=2){b[0]=Math.min(b[0],a[i]);b[1]=Math.min(b[1],a[i+1]);b[2]=Math.max(b[2],a[i]);b[3]=Math.max(b[3],a[i+1])}
 return b;
}
function unionBounds(a,b){return a?[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]:b}
function localTiles(map){
 // Small Moon pack: all geometry is already local. Apply the same viewport
 // culling without network tile requests or a raster fallback.
 const tiles=new Map(),at=(x,y,b)=>{
  const id=`t${Math.floor(x/TILE_SIZE)}-${Math.floor(y/TILE_SIZE)}`;
  if(!tiles.has(id))tiles.set(id,{id,bounds:null,regions:[],edges:[]});
  const t=tiles.get(id);t.bounds=unionBounds(t.bounds,b);return t;
 };
 for(const r of projectedCells(map)){
  const d=ringsPath(r.parts),b=extent(d),t=at(...r.center,b);
  t.regions.push([r.id,d]);
 }
 for(const [i,e] of (map.edges??edgePaths(map)).entries()){
  const b=extent(e.path),t=at((b[0]+b[2])/2,(b[1]+b[3])/2,b);
  t.edges.push([i,e.a,e.b,e.path]);
 }
 return [...tiles.values()];
}
function makeDetail(tile,data){
 if(data.id!==tile.id||!Array.isArray(data.regions)||!Array.isArray(data.edges))throw Error('Invalid map detail tile');
 const regions=new Map(data.regions.map(([id,mid,full])=>[id,[mid,full]])),edges=new Map(data.edges.map(([id,mid,full])=>[id,[mid,full]]));
 if(regions.size!==tile.regions.length||edges.size!==tile.edges.length||tile.regions.some(([id])=>!regions.has(id))||tile.edges.some(([id])=>!edges.has(id)))throw Error('Incomplete map detail tile');
 return {regions,edges,parsed:new Map()};
}
export class Geoscape{
 constructor(host,{onSelect=()=>{},onZoom=()=>{},getLabel=r=>r.name,getSiteLabel=r=>r.name,onStatus=()=>{},onError=()=>{},loadTile=async(url,signal)=>{
  const res=await fetch(url,{signal,cache:'force-cache'});if(!res.ok)throw Error('Map tile unavailable: '+res.status);return res.json();
 }}={}){
  this.host=host;Object.assign(this,{onSelect,onZoom,getLabel,getSiteLabel,onStatus,onError,loadTile});
  this.zoom=1;this.center=[800,VIEW[3]/2];this.grid=false;this.frame=0;this.clickSerial=0;
  this.svg=node('svg',{class:'geoscape-svg',role:'img','aria-label':'Tiled SVG strategic world atlas',tabindex:0,preserveAspectRatio:'none','data-renderer':'svg-tiles-v009'});
  this.overlay=node('svg',{class:'geoscape-labels','aria-hidden':'true'});
  host.replaceChildren(this.svg,this.overlay);
  this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(host);
  const point=e=>{const b=this.svg.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]};
  this.svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;this.clickSerial++;this.drag={start:point(e),center:[...this.center],moved:false};this.svg.setPointerCapture(e.pointerId)});
  this.svg.addEventListener('pointermove',e=>{
   if(!this.drag)return;const p=point(e),dx=p[0]-this.drag.start[0],dy=p[1]-this.drag.start[1];
   if(Math.abs(dx)+Math.abs(dy)>5)this.drag.moved=true;
   if(this.drag.moved){this.center=[this.drag.center[0]-dx/this.scale,this.drag.center[1]-dy/this.scale];this.clamp();this.schedule()}
  });
  this.svg.addEventListener('pointerup',e=>{
   const drag=this.drag;this.drag=null;if(!drag||drag.moved||!this.map)return;
   const p=point(e),marker=this.markers?.find(m=>Math.hypot(p[0]-m.x,p[1]-m.y)<9);
   if(marker){this.onSelect(marker.regionId);return}
   const [x,y]=this.worldPoint(p),[,,w,h]=this.view;
   if(y<0||y>h||(this.zoom<=1&&(x<0||x>w)))return;
   const serial=++this.clickSerial,ctx=this.detailContext;
   this.pickAt(wrap(x,w),y).then(r=>{if(r&&serial===this.clickSerial&&ctx===this.detailContext&&this.host.clientWidth>0)this.onSelect(r.id)}).catch(e=>{if(ctx===this.detailContext&&serial===this.clickSerial)this.onError(e)});
  });
  this.svg.addEventListener('pointercancel',()=>{this.drag=null;this.clickSerial++});
  this.svg.addEventListener('wheel',e=>{e.preventDefault();this.clickSerial++;this.setZoom(this.zoom*(e.deltaY<0?1.15:1/1.15),point(e))},{passive:false});
  this.svg.addEventListener('keydown',e=>{
   if(!['+','-','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;e.preventDefault();
   if(e.key==='+')this.setZoom(this.zoom*1.25);else if(e.key==='-')this.setZoom(this.zoom/1.25);else if(e.key==='Home')this.fit();else{const d=80/this.zoom;this.center[0]+=e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0;this.center[1]+=e.key==='ArrowDown'?d:e.key==='ArrowUp'?-d:0;this.clamp();this.schedule()}
  });
 }
 setMap(map){
  if(map.planet==='earth'&&(map.renderVersion!=='svg-tiles-v1'||map.displayVersion!=='0.7.0'))throw Error('Stale Earth atlas: reload v0.0.8');
  this.stopDetails();
  this.map=map;this.projection=map.projection??'patterson';this.view=map.viewBox??viewFor(this.projection);
  this.state=null;this.selected=null;this.zoom=1;this.center=[800,this.view[3]/2];this.grid=false;this.clickSerial++;
  this.defs=new Map(map.regions.map(r=>[r.id,r]));
  this.tiles=map.tiles??localTiles(map);this.tileById=new Map(this.tiles.map(t=>[t.id,t]));
  this.regionTiles=new Map();this.previewPaths=new Map();
  for(const tile of this.tiles)for(const [id,d] of tile.regions){this.regionTiles.set(id,tile);this.previewPaths.set(id,d)}
  this.detailContext={alive:true,base:map.tileBase,cache:new Map(),jobs:new Map(),queue:[],active:0,needed:new Set(),failed:new Map()};
  this.tileNodes=new Map();this.copyKey=null;this.backgroundKey=null;this.focusKey=null;this.lastStatus=null;
  this.svgDefs=node('defs');this.background=node('g');this.waters=node('g');this.fills=node('g');this.lines=node('g');this.focusLayer=node('g');
  this.svg.replaceChildren(this.svgDefs,this.background,this.waters,this.fills,this.lines,this.focusLayer);
  this.overlay.replaceChildren();this.onZoom(1);this.resize();
 }
 stopDetails(){
  const ctx=this.detailContext;if(!ctx)return;ctx.alive=false;
  for(const job of ctx.jobs.values()){job.controller?.abort();job.resolve(null)}
  ctx.queue.length=0;ctx.jobs.clear();ctx.cache.clear();
 }
 suspend(){this.clickSerial++;this.stopDetails();if(this.frame)cancelAnimationFrame(this.frame);this.frame=0}
 detail(tile){return this.detailContext?.cache.get(tile.id)}
 requestDetail(tile,urgent=false){
  const ctx=this.detailContext;
  if(!ctx?.alive||!ctx.base)return Promise.resolve(null);
  if(ctx.cache.has(tile.id))return Promise.resolve(ctx.cache.get(tile.id));
  if(ctx.jobs.has(tile.id)){
   const job=ctx.jobs.get(tile.id);if(urgent)job.urgent=true;
   if(urgent&&ctx.queue.includes(job)){ctx.queue.splice(ctx.queue.indexOf(job),1);ctx.queue.unshift(job)}
   return job.promise;
  }
  if(!urgent&&(ctx.failed.get(tile.id)??0)>Date.now())return Promise.resolve(null);
  const job={tile,urgent,controller:null};job.promise=new Promise(resolve=>job.resolve=resolve);ctx.jobs.set(tile.id,job);
  if(urgent)ctx.queue.unshift(job);else ctx.queue.push(job);
  this.pump(ctx);return job.promise;
 }
 pump(ctx){
  while(ctx.alive&&ctx.active<MAX_REQUESTS&&ctx.queue.length){
   const job=ctx.queue.shift(),tile=job.tile;ctx.active++;job.controller=new AbortController();
   Promise.resolve().then(()=>this.loadTile(ctx.base+tile.id+'.json',job.controller.signal)).then(raw=>{
    if(!ctx.alive)return null;
    const data=makeDetail(tile,raw);ctx.cache.set(tile.id,data);ctx.failed.delete(tile.id);return data;
   }).catch(()=>{if(ctx.alive)ctx.failed.set(tile.id,Date.now()+3000);return null}).then(data=>{
    job.resolve(data);ctx.jobs.delete(tile.id);ctx.active--;
    if(ctx.alive){this.pruneCache(ctx);this.pump(ctx);if(ctx===this.detailContext)this.schedule()}
   });
  }
 }
 pruneCache(ctx){
  for(const id of ctx.cache.keys()){
   if(ctx.cache.size<=MAX_DETAIL_TILES)break;
   if(!ctx.needed.has(id)&&!ctx.jobs.has(id))ctx.cache.delete(id);
  }
 }
 updateRequests(visible,level){
  const ctx=this.detailContext;if(!ctx.alive||!ctx.base)return;
  ctx.needed=new Set(level?visible.map(a=>a.tile.id):[]);
  ctx.queue=ctx.queue.filter(job=>{
   if(job.urgent||ctx.needed.has(job.tile.id))return true;
   ctx.jobs.delete(job.tile.id);job.resolve(null);return false;
  });
  for(const id of ctx.needed){
   if(ctx.cache.has(id)){const data=ctx.cache.get(id);ctx.cache.delete(id);ctx.cache.set(id,data)}
   else if(!ctx.jobs.has(id))this.requestDetail(this.tileById.get(id));
  }
  this.pruneCache(ctx);
 }
 async pickAt(x,y){
  if(this.map.type!=='geographic-planar'){const ll=unproject(x,y,this.projection);return ll?pickRegion(this.map,...ll):null}
  // Picking always uses original, full-resolution polygons, never the
  // simplified overview. Only candidate tiles need to be decoded.
  const candidates=this.map.regions.filter(r=>intersects(r.bounds,[x,y,x,y]));
  const ids=[...new Set(candidates.map(r=>r.tileId))];
  const data=await Promise.all(ids.map(id=>this.requestDetail(this.tileById.get(id),true)));
  if(data.some(d=>!d))throw Error('Precise map detail is unavailable');
  const lookup=new Map(ids.map((id,i)=>[id,data[i]]));
  for(const r of candidates){
   const tile=lookup.get(r.tileId);let rings=tile.parsed.get(r.id);
   if(!rings){rings=parsePath(tile.regions.get(r.id)[1]);tile.parsed.set(r.id,rings)}
   let inside=false;for(const ring of rings)if(polygonContains(ring,x,y))inside=!inside;
   if(inside)return r;
  }
  return null;
 }
 setState(state,selected){this.state=state;this.selected=selected;this.schedule()}
 setGrid(value){this.grid=!!value;this.schedule()}
 resize(){
  const b=this.host.getBoundingClientRect();this.w=Math.max(1,b.width);this.h=Math.max(1,b.height);
  this.overlay.setAttribute('viewBox',`0 0 ${this.w} ${this.h}`);this.clamp();this.schedule();
 }
 get baseScale(){return Math.max(.001,Math.min((this.w-12)/1600,(this.h-20)/(this.view?.[3]??VIEW[3])))}
 get scale(){return this.baseScale*this.zoom}
 worldPoint(p){return [(p[0]-this.w/2)/this.scale+this.center[0],(p[1]-this.h/2)/this.scale+this.center[1]]}
 screenPoint(p){return [(p[0]-this.center[0])*this.scale+this.w/2,(p[1]-this.center[1])*this.scale+this.h/2]}
 clamp(){
  if(!this.w||!this.h||!this.view)return;
  if(this.zoom<=1){this.center=[800,this.view[3]/2];return}
  this.center[0]=wrap(this.center[0]);const half=this.h/(2*this.scale),h=this.view[3];
  this.center[1]=half>=h/2?h/2:Math.max(half,Math.min(h-half,this.center[1]));
 }
 setZoom(z,point=null){
  const anchor=point?this.worldPoint(point):null;this.zoom=Math.max(1,Math.min(12,z));
  if(anchor)this.center=[anchor[0]-(point[0]-this.w/2)/this.scale,anchor[1]-(point[1]-this.h/2)/this.scale];
  this.clamp();this.onZoom(this.zoom);this.schedule()
 }
 fit(){this.center=[800,this.view[3]/2];this.setZoom(1)}
 centerOf(r){return r.labelPoint??project(r.lat,r.lon,this.projection)}
 focus(id){const r=this.defs?.get(id);if(!r)return;if(this.zoom>1){this.center=[...this.centerOf(r)];this.clamp()}this.schedule()}
 focusSite(id){const s=this.map?.sites?.find(s=>s.id===id);if(s&&this.zoom>1){this.center=project(s.lat,s.lon,this.projection);this.clamp();this.schedule()}}
 schedule(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw()})}
 regionPath(id,level){
  const t=this.regionTiles.get(id),detail=t?this.detail(t):null;
  return level&&detail?detail.regions.get(id)?.[level-1]??this.previewPaths.get(id):this.previewPaths.get(id);
 }
 tileNodesFor(tile,level,grid,colors,state,stateKey){
  const old=this.tileNodes.get(tile.id),detail=this.detail(tile),actual=detail?level:0;
  // Fast path for a camera-only update: no large path serialization.
  if(old&&old.level===actual&&old.grid===grid&&old.stateKey===stateKey)return old;
  const owner=id=>state[id]?.ownerFactionId??'',domain=id=>this.defs.get(id)?.domain??'land';
  const signature=tile.regions.map(([id])=>owner(id)).join('|')+';'+tile.edges.map(([,a,b])=>owner(a)+'/'+owner(b)).join('|')+';'+JSON.stringify(colors);
  if(old&&old.level===actual&&old.grid===grid&&old.signature===signature){old.stateKey=stateKey;return old}
  const fill=node('g',{id:`owdt-tile-${tile.id}-fill`}),water=node('g',{id:`owdt-tile-${tile.id}-water`}),lines=node('g',{id:`owdt-tile-${tile.id}-lines`}),groups=new Map(),borders={coast:[],land:[],water:[],front:[]};
  for(const [id,preview] of tile.regions){
   const o=owner(id),d=domain(id),key=o+'|'+d,geometry=actual?detail.regions.get(id)[actual-1]:preview;
   if(!groups.has(key))groups.set(key,{o,d,paths:[]});groups.get(key).paths.push(geometry);
  }
  const byDomain=d=>d==='water'?0:1;
  for(const g of [...groups.values()].sort((a,b)=>byDomain(a.d)-byDomain(b.d))){
   const color=colors[g.o]??'var(--line)',isWater=g.d==='water';
   // Opaque blends prevent double alpha at tile seams. All Earth exterior
   // rings share orientation; nonzero fill also avoids overlap cancellation.
   (isWater?water:fill).append(path(g.paths.join(''),{fill:`color-mix(in srgb, ${color} ${isWater?7:62}%, ${isWater?'var(--sea-surface)':'#9cb4a0'})`,'fill-rule':this.map.planet==='earth'?'nonzero':'evenodd',stroke:'none'}));
  }
  for(const [id,a,b,preview] of tile.edges){
   const d=actual?detail.edges.get(id)[actual-1]:preview;if(!d)continue;
   const da=domain(a),db=domain(b);
   if(da!==db)borders.coast.push(d);
   else if(owner(a)&&owner(b)&&owner(a)!==owner(b))borders.front.push(d);
   else if(da==='land'){if(grid)borders.land.push(d)}
   else if(grid===2)borders.water.push(d);
  }
  for(const [key,opacity,width] of [['land',.26,.65],['water',.26,.65],['coast',.78,.9],['front',.76,1.05]]){
   if(borders[key].length)lines.append(path(borders[key].join(''),{fill:'none',stroke:key==='coast'?'var(--coast-line)':key==='water'?'var(--sea-line)':'var(--glow)','stroke-opacity':opacity,'stroke-width':width}));
  }
  if(old){old.fill.replaceWith(fill);old.water.replaceWith(water);old.lines.replaceWith(lines)}else this.svgDefs.append(water,fill,lines);
  const next={fill,water,lines,level:actual,grid,stateKey,signature,chars:[...water.children,...fill.children,...lines.children].reduce((n,p)=>n+p.getAttribute('d').length,0)};
  this.tileNodes.set(tile.id,next);return next;
 }
 draw(){
  if(!this.map||!this.w||!this.h||this.host.clientWidth<1)return;
  const [,,W,H]=this.view,scale=this.scale,ww=this.w/scale,wh=this.h/scale,box=[this.center[0]-ww/2,this.center[1]-wh/2,this.center[0]+ww/2,this.center[1]+wh/2];
  this.svg.setAttribute('viewBox',`${box[0]} ${box[1]} ${ww} ${wh}`);
  const level=this.map.tileBase?renderLevel(this.zoom):0,grid=this.grid?2:this.zoom>=3?1:0;
  // Overscan only a small strip, so tiny pans do not churn DOM or requests.
  const visible=visibleTileCopies(this.tiles,box,W,this.zoom,24/scale),unique=[...new Map(visible.map(v=>[v.tile.id,v.tile])).values()];
  this.updateRequests(visible,level);
  const state=this.state?.regions??{},colors=Object.fromEntries((this.state?.factions??[]).map(f=>[f.id,f.color])),stateKey=`${this.state?.campaignId??''}:${this.state?.revision??0}`;
  for(const tile of unique)this.tileNodesFor(tile,level,grid,colors,state,stateKey);
  const wanted=new Set(unique.map(t=>t.id));
  for(const [id,n] of this.tileNodes)if(!wanted.has(id)){n.water.remove();n.fill.remove();n.lines.remove();this.tileNodes.delete(id)}
  const copyKey=visible.map(v=>v.tile.id+':'+v.offset).join('|');
  if(copyKey!==this.copyKey){
   this.waters.replaceChildren(...visible.map(({tile,offset})=>node('use',{href:`#owdt-tile-${tile.id}-water`,x:offset})));
   this.fills.replaceChildren(...visible.map(({tile,offset})=>node('use',{href:`#owdt-tile-${tile.id}-fill`,x:offset})));
   this.lines.replaceChildren(...visible.map(({tile,offset})=>node('use',{href:`#owdt-tile-${tile.id}-lines`,x:offset})));
   this.copyKey=copyKey;
  }
  const offsets=[...new Set(visible.map(v=>v.offset))],bk=offsets.join('|');
  if(bk!==this.backgroundKey){this.background.replaceChildren(...offsets.map(x=>node('rect',{x,y:0,width:W,height:H,fill:'var(--ocean)'})));this.backgroundKey=bk}
  const contestedIds=Object.keys(state).filter(id=>state[id].contest),highlightIds=[...new Set([...contestedIds,...(this.selected?[this.selected]:[])])];
  const focusKey=JSON.stringify([highlightIds,this.selected,copyKey,level,highlightIds.map(id=>!!this.detail(this.regionTiles.get(id)??{}))]);
  if(focusKey!==this.focusKey){
   const paths=[];
   for(const id of highlightIds){
    const tile=this.regionTiles.get(id),d=this.regionPath(id,level);if(!tile||!d)continue;
    for(const offset of offsets)if(visible.some(v=>v.tile.id===tile.id&&v.offset===offset)){
     paths.push(path(d,{transform:`translate(${offset} 0)`,fill:'var(--accent)','fill-opacity':id===this.selected?.16:.10,stroke:'var(--accent)','stroke-width':id===this.selected?1.45:1.2,...(id===this.selected?{}:{'stroke-dasharray':'4 3'})}));
    }
   }
   this.focusLayer.replaceChildren(...paths);this.focusKey=focusKey;
  }
  const pending=level?unique.filter(t=>!this.detail(t)).length:0,failed=level?unique.filter(t=>(this.detailContext.failed.get(t.id)??0)>Date.now()).length:0;
  const status={level,pending,failed,tiles:unique.length,pathChars:[...this.tileNodes.values()].reduce((n,t)=>n+t.chars,0)};
  this.svg.dataset.lod=String(level);this.svg.dataset.visibleTiles=String(status.tiles);this.svg.dataset.pathChars=String(status.pathChars);this.svg.dataset.detailPending=String(pending);
  const statusKey=JSON.stringify(status);
  if(statusKey!==this.lastStatus){this.lastStatus=statusKey;this.onStatus(status)}
  this.drawLabels(box,unique,highlightIds,state,colors,offsets);
 }
 drawLabels(box,visible,highlightIds,state,colors,offsets){
  const markers=[],labels=[];
  const pointCopies=pt=>offsets.map(n=>this.screenPoint([pt[0]+n,pt[1]])).filter(([x,y])=>x>4&&x<this.w-4&&y>4&&y<this.h-4);
  // Objective nodes, never geographic or city names. Node identity is shown
  // in the region intelligence panel on selection, not on the map itself.
  for(const site of this.map.sites??[])for(const [x,y] of pointCopies(site.regionMarker&&this.defs.has(site.regionId)?this.centerOf(this.defs.get(site.regionId)):project(site.lat,site.lon,this.projection))){
   markers.push({x,y,regionId:site.regionId,siteId:site.id});
   const color=colors[this.state?.siteControl?.[site.id]?.ownerFactionId]??'var(--background)';
   if(site.facility){
    const f=site.facility,active=f.status==='active'&&!f.stale,building=f.status==='building'&&!f.stale;
    const symbol=({refinery:'R','radar-matrix':'D','phase-array':'P','mind-array':'M','special-factory':'F','command-post':'C',relay:'L'})[f.templateId]??'F';
    const fx=x+(site.objective?9:0),fy=y-(site.objective?9:0);
    markers.push({x:fx,y:fy,regionId:site.regionId,siteId:site.id});
    labels.push(node('rect',{x:fx-6,y:fy-6,width:12,height:12,fill:'var(--background)',stroke:active?'var(--glow)':building?'var(--accent)':'#9caaac','stroke-dasharray':f.stale?'2 2':building?'3 1':'none','stroke-width':1.5,opacity:f.stale?.6:1}));
    const mark=node('text',{x:fx,y:fy+3.3,'font-size':9,'text-anchor':'middle','font-weight':700,fill:active?'var(--glow)':'var(--text)',opacity:f.stale?.6:1});mark.textContent=symbol;labels.push(mark);
   }
   if(!site.facility||site.objective)labels.push(node('rect',{x:x-4.5,y:y-4.5,width:9,height:9,rx:1,fill:color,stroke:site.regionMarker?'var(--accent)':'var(--glow)','stroke-width':1.3}),
    node('path',{d:`M${x-2.4} ${y}h4.8M${x} ${y-2.4}v4.8`,fill:'none',stroke:'var(--text)','stroke-width':1.1}));
  }
  for(const id of highlightIds){
   const r=this.defs.get(id);if(!r)continue;
   for(const [x,y] of pointCopies(this.centerOf(r))){
    markers.push({x,y,regionId:r.id});
    labels.push(node('circle',{cx:x,cy:y,r:10,fill:'none',stroke:'var(--accent)','stroke-width':1.3}),
      node('path',{d:`M${x} ${y-4}l4 4-4 4-4-4Z`,fill:'var(--background)',stroke:'var(--accent)'}));
   }
  }
  this.overlay.replaceChildren(...labels);this.markers=markers;
 }
}
