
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

export class Geoscape{
 constructor(host,{onSelect=()=>{},onZoom=()=>{},getLabel=r=>r.name,getSiteLabel=r=>r.name}={}){
  this.host=host;this.onSelect=onSelect;this.onZoom=onZoom;this.getLabel=getLabel;this.getSiteLabel=getSiteLabel;this.zoom=1;this.center=[800,VIEW[3]/2];this.grid=false;this.frame=0;
  this.svg=node('svg',{class:'geoscape-svg',role:'img','aria-label':'SVG strategic world atlas',tabindex:0,preserveAspectRatio:'none','data-renderer':'svg-paths-v007'});
  this.overlay=node('svg',{class:'geoscape-labels','aria-hidden':'true'});
  host.replaceChildren(this.svg,this.overlay);
  this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(host);
  const point=e=>{const b=this.svg.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]};
  this.svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;this.drag={start:point(e),center:[...this.center],moved:false};this.svg.setPointerCapture(e.pointerId)});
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
   const ll=unproject(wrap(x,w),y,this.projection);if(!ll)return;
   const r=this.map.type==='geographic-planar'?pickProjected(this.map,wrap(x,w),y):pickRegion(this.map,...ll);if(r)this.onSelect(r.id);
  });
  this.svg.addEventListener('pointercancel',()=>this.drag=null);
  this.svg.addEventListener('wheel',e=>{e.preventDefault();this.setZoom(this.zoom*(e.deltaY<0?1.15:1/1.15),point(e))},{passive:false});
  this.svg.addEventListener('keydown',e=>{
   if(!['+','-','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;e.preventDefault();
   if(e.key==='+')this.setZoom(this.zoom*1.25);else if(e.key==='-')this.setZoom(this.zoom/1.25);else if(e.key==='Home')this.fit();else{const d=80/this.zoom;this.center[0]+=e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0;this.center[1]+=e.key==='ArrowDown'?d:e.key==='ArrowUp'?-d:0;this.clamp();this.schedule()}
  });
 }
 setMap(map){
  // Old Earth payloads must not silently fall back to raster.
  if(map.planet==='earth'&&(map.type!=='geographic-planar'||map.partition!=='physical-coast-grid-v1'||map.displayVersion!=='0.7.0'))throw Error('Stale Earth atlas: reload the v0.0.7 runtime');
  this.map=map;this.projection=map.projection??'patterson';this.view=map.viewBox??viewFor(this.projection);this.state=null;this.selected=null;this.zoom=1;this.center=[800,this.view[3]/2];this.revisionKey=null;
  this.defs=new Map(map.regions.map(r=>[r.id,r]));
  this.edges=map.edges??edgePaths(map);
  this.paths=new Map(map.type==='geographic-planar'?map.regions.map(r=>[r.id,r.path]):projectedCells(map).map(r=>[r.id,ringsPath(r.parts)]));
  const [,,w,h]=this.view;
  const defs=node('defs'),scene=node('g',{id:'owdt-atlas-world'});
  this.svg.replaceChildren(defs);
  const clip=node('clipPath',{id:'owdt-atlas-clip'});clip.append(node('rect',{x:0,y:0,width:w,height:h}));defs.append(clip);
  scene.setAttribute('clip-path','url(#owdt-atlas-clip)');
  scene.append(node('rect',{x:0,y:0,width:w,height:h,fill:'var(--ocean)'}));
  if(map.coastPath)scene.append(path(map.coastPath,{fill:'#78958b',stroke:'none'}));
  this.ownerLayer=node('g');scene.append(this.ownerLayer);
  // Physical coast is independent of control. It is an actual SVG path.
  if(map.coastPath)scene.append(path(map.coastPath,{fill:'none',stroke:'var(--glow)','stroke-opacity':.38,'stroke-width':.75}));
  this.gridLayer=path([...this.paths.values()].join(''),{fill:'none',stroke:'var(--glow)','stroke-opacity':.26,'stroke-width':.65});
  this.landGridLayer=path(this.map.regions.filter(r=>r.domain!=='water').map(r=>this.paths.get(r.id)).join(''),{fill:'none',stroke:'var(--glow)','stroke-opacity':.26,'stroke-width':.65});
  scene.append(this.gridLayer,this.landGridLayer);
  this.frontierLayer=path('',{fill:'none',stroke:'var(--glow)','stroke-opacity':.76,'stroke-width':1.05});scene.append(this.frontierLayer);
  this.contestLayer=node('g');this.selectionLayer=path('',{fill:'var(--accent)','fill-opacity':.16,stroke:'var(--accent)','stroke-width':1.45});scene.append(this.contestLayer,this.selectionLayer);
  defs.append(scene);
  this.copies=[-1,0,1].map(n=>node('use',{href:'#owdt-atlas-world',x:n*w,y:0,'data-copy':n}));
  this.svg.append(...this.copies);
  this.onZoom(1);this.resize();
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
 updateState(){
  const s=this.state??{},revisionKey=`${s.campaignId??''}:${s.revision??0}`;
  if(this.revisionKey===revisionKey)return;
  this.revisionKey=revisionKey;const state=s.regions??{},colors=Object.fromEntries((s.factions??[]).map(f=>[f.id,f.color])),groups=new Map();
  for(const r of this.map.regions){
   const owner=state[r.id]?.ownerFactionId??'',domain=r.domain??'land',key=owner+'|'+domain;
   if(!groups.has(key))groups.set(key,{owner,domain,paths:[]});groups.get(key).paths.push(this.paths.get(r.id));
  }
  this.ownerLayer.replaceChildren(...[...groups.values()].map(g=>path(g.paths.join(''),{fill:colors[g.owner]??'var(--line)','fill-opacity':g.domain==='water'?.16:.76,stroke:'none'})));
  const front=this.edges.filter(e=>state[e.a]?.ownerFactionId&&state[e.b]?.ownerFactionId&&state[e.a].ownerFactionId!==state[e.b].ownerFactionId).map(e=>e.path).join('');
  this.frontierLayer.setAttribute('d',front);
  this.contestLayer.replaceChildren(...Object.entries(state).filter(([id,r])=>r.contest&&this.paths.has(id)).map(([id])=>path(this.paths.get(id),{fill:'var(--accent)','fill-opacity':.10,stroke:'var(--accent)','stroke-width':1.2,'stroke-dasharray':'4 3'})));
 }
 draw(){
  if(!this.map||!this.w||!this.h||this.host.clientWidth<1)return;
  this.updateState();
  const [,,W,H]=this.view,scale=this.scale,worldWidth=this.w/scale,worldHeight=this.h/scale;
  this.svg.setAttribute('viewBox',`${this.center[0]-worldWidth/2} ${this.center[1]-worldHeight/2} ${worldWidth} ${worldHeight}`);
  this.gridLayer.setAttribute('visibility',this.grid?'visible':'hidden');
  this.landGridLayer.setAttribute('visibility',!this.grid&&this.zoom>=3?'visible':'hidden');
  this.selectionLayer.setAttribute('d',this.paths.get(this.selected)??'');
  for(let i=0;i<this.copies.length;i++)this.copies[i].setAttribute('visibility',this.zoom<=1&&i!==1?'hidden':'visible');
  const boxes=[],markers=[],labelNodes=[],visible=(x,y)=>x>4&&x<this.w-4&&y>4&&y<this.h-4;
  const copies=this.zoom<=1?[0]:[-1,0,1],pointCopies=pt=>copies.map(n=>this.screenPoint([pt[0]+n*W,pt[1]])).filter(q=>visible(...q));
  const put=(text,x,y,kind='normal')=>{
   if(!text)return false;const fs=kind==='priority'?12:kind==='theater'?11:10;
   // Conservative collision estimates; use a real screen-coordinate text layer.
   const width=[...text].reduce((n,c)=>n+(c.charCodeAt(0)>255?fs:fs*.57),8),rect=[x-width/2,y-fs-3,x+width/2,y+2];
   if(rect[0]<3||rect[2]>this.w-3||rect[1]<1||rect[3]>this.h-1||boxes.some(a=>a[0]<rect[2]&&a[2]>rect[0]&&a[1]<rect[3]&&a[3]>rect[1]))return false;
   boxes.push(rect);labelNodes.push(node('text',{x,y:y-2,'text-anchor':'middle','font-size':fs,'font-weight':kind==='priority'?600:400,fill:kind==='priority'?'var(--accent)':'var(--text-muted)',stroke:'var(--background)','stroke-width':2.5,'paint-order':'stroke',opacity:kind==='theater'?.75:1},text));return true;
  };
  const state=this.state?.regions??{},colors=Object.fromEntries((this.state?.factions??[]).map(f=>[f.id,f.color]));
  for(const r of this.map.regions){
   if(!state[r.id]?.contest&&r.id!==this.selected)continue;
   for(const [x,y] of pointCopies(this.centerOf(r))){
    markers.push({x,y,regionId:r.id});
    labelNodes.push(node('circle',{cx:x,cy:y,r:9,fill:'none',stroke:'var(--accent)','stroke-width':1.25}),node('path',{d:`M${x} ${y-4}l4 4-4 4-4-4Z`,fill:'var(--background)',stroke:'var(--accent)'}));
    put(this.getLabel(r,'priority'),x,y-14,'priority');
   }
  }
  for(const site of this.map.sites??[])for(const [x,y] of pointCopies(project(site.lat,site.lon,this.projection))){
   markers.push({x,y,regionId:site.regionId});labelNodes.push(node('circle',{cx:x,cy:y,r:3.8,fill:colors[this.state?.siteControl?.[site.id]?.ownerFactionId]??'var(--background)',stroke:'var(--glow)','stroke-width':1.1}));
   put(this.getSiteLabel(site),x,y-7);
  }
  if(this.zoom<2&&!this.grid)for(const t of this.map.theaters??[])for(const [x,y] of pointCopies(project(t.lat,t.lon,this.projection)))put(this.getSiteLabel(t).toUpperCase(),x,y,'theater');
  if(this.zoom>=2)for(const t of this.map.features??[])for(const [x,y] of pointCopies(project(t.lat,t.lon,this.projection)))put(this.getSiteLabel(t),x,y,'theater');
  if(this.grid){
   const shown=[];
   for(const r of this.map.regions){
    if(r.id===this.selected||state[r.id]?.contest)continue;
    const name=this.getLabel(r);
    for(const [x,y] of pointCopies(this.centerOf(r))){
     if(shown.some(q=>q.name===name&&Math.hypot(q.x-x,q.y-y)<220))continue;
     if(put(name,x,y))shown.push({name,x,y});
    }
   }
  }
  this.overlay.replaceChildren(...labelNodes);this.markers=markers;
 }
}
