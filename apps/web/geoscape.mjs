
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
function outlinePoints(p){const [, ,w,h]=viewFor(p);return [[0,0],[w,0],[w,h],[0,h]]}
function pathFor(parts){
 const p=new Path2D();for(const poly of parts){if(!poly.length)continue;p.moveTo(...poly[0]);for(const q of poly.slice(1))p.lineTo(...q);p.closePath()}return p;
}
function lineForEdge(a,b,projection){
 const line=new Path2D(),p=unwrap(Array.from({length:13},(_,i)=>toLL(blend(a,b,i/12))));
 // Split continuous longitude segments at the antimeridian, never draw across the map.
 for(let i=1;i<p.length;i++){
  const [la,lo]=p[i-1],[lb,lp]=p[i];
  for(let shift=-2;shift<=2;shift++){
   const x=lo+360*shift,y=lp+360*shift,d=y-x;
   let t0=0,t1=1;
   if(Math.abs(d)<1e-12){if(x<-180||x>180)continue}
   else {const tA=(-180-x)/d,tB=(180-x)/d;t0=Math.max(0,Math.min(tA,tB));t1=Math.min(1,Math.max(tA,tB))}
   if(t0>t1)continue;
   line.moveTo(...project(la+(lb-la)*t0,x+d*t0,projection));line.lineTo(...project(la+(lb-la)*t1,x+d*t1,projection));
  }
 }return line;
}
function edgePaths(map){
 const edges=new Map();
 for(const r of map.regions)for(let i=0;i<r.boundary.length;i++){
  const a=r.boundary[i],b=r.boundary[(i+1)%r.boundary.length],key=a<b?`${a}:${b}`:`${b}:${a}`;
  if(edges.has(key))edges.get(key).owners.push(r.id);
  else edges.set(key,{owners:[r.id],path:lineForEdge(map.vertices[a],map.vertices[b],map.projection)});
 }return [...edges.values()];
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
function landPath(rings,projection){
 const p=new Path2D();
 for(const ring of rings){
  const points=projectLandRing(ring,projection);
  if(points.length<3)continue;p.moveTo(...points[0]);for(const point of points.slice(1))p.lineTo(...point);p.closePath();
 }
 return p;
}
function surfaceCanvas(map,view){
 const s=map.surface,bytes=Uint8Array.from(atob(s.data),c=>c.charCodeAt(0)),p=map.projection;
 const cv=document.createElement('canvas');cv.width=map.planet==='moon'?1600:2880;cv.height=Math.round(cv.width*view[3]/view[2]);
 const c=cv.getContext('2d'),im=c.createImageData(cv.width,cv.height);
 const xs=Array.from({length:cv.width},(_,x)=>(x+.5)*s.width/cv.width-.5);
 for(let y=0;y<cv.height;y++){
  const lat=latitudeAt((y+.5)*view[3]/cv.height,p),sy=Math.max(0,Math.min(s.height-1,(lat+90)/180*s.height-.5)),r0=Math.floor(sy),r1=Math.min(s.height-1,r0+1),fy=sy-r0;
  for(let x=0;x<cv.width;x++){
   const sx=Math.max(0,Math.min(s.width-1,xs[x])),c0=Math.floor(sx),c1=Math.min(s.width-1,c0+1),fx=sx-c0;
   const v=(bytes[r0*s.width+c0]*(1-fx)+bytes[r0*s.width+c1]*fx)*(1-fy)+(bytes[r1*s.width+c0]*(1-fx)+bytes[r1*s.width+c1]*fx)*fy,i=(y*cv.width+x)*4;
   const tone=map.planet==='moon'?Math.round(66+v*.39):136;
   im.data[i]=tone;im.data[i+1]=map.planet==='moon'?tone+5:177;im.data[i+2]=map.planet==='moon'?tone+12:155;im.data[i+3]=map.planet==='moon'?255:Math.round(v);
  }
 }c.putImageData(im,0,0);return cv;
}
export class Geoscape{
 constructor(host,{onSelect=()=>{},onZoom=()=>{},getLabel=r=>r.name,getSiteLabel=r=>r.name}={}){
  this.host=host;this.onSelect=onSelect;this.onZoom=onZoom;this.getLabel=getLabel;this.getSiteLabel=getSiteLabel;this.zoom=1;this.center=[800,viewFor()[3]/2];this.grid=false;this.frame=0;
  this.canvas=document.createElement('canvas');this.canvas.className='geoscape-canvas';this.canvas.tabIndex=0;this.canvas.setAttribute('aria-label','Flat world map');
  host.replaceChildren(this.canvas);this.ctx=this.canvas.getContext('2d');
  this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(host);
  const point=e=>{const b=this.canvas.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]};
  this.canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;this.drag={start:point(e),center:[...this.center],moved:false};this.canvas.setPointerCapture(e.pointerId)});
  this.canvas.addEventListener('pointermove',e=>{
   if(!this.drag)return;const p=point(e),dx=p[0]-this.drag.start[0],dy=p[1]-this.drag.start[1];
   if(Math.abs(dx)+Math.abs(dy)>5)this.drag.moved=true;
   if(this.drag.moved){this.center=[this.drag.center[0]-dx/this.scale,this.drag.center[1]-dy/this.scale];this.clamp();this.schedule()}
  });
  this.canvas.addEventListener('pointerup',e=>{
   const d=this.drag;this.drag=null;if(!d||d.moved||!this.map)return;
   const p=point(e),marker=this.markers?.find(m=>Math.hypot(p[0]-m.x,p[1]-m.y)<10);
   if(marker){this.onSelect(marker.regionId);return}
   const ll=unproject(wrap(this.worldPoint(p)[0]),this.worldPoint(p)[1],this.projection);if(ll){const r=pickRegion(this.map,...ll);if(r)this.onSelect(r.id)}
  });
  this.canvas.addEventListener('pointercancel',()=>this.drag=null);
  this.canvas.addEventListener('wheel',e=>{e.preventDefault();this.setZoom(this.zoom*(e.deltaY<0?1.15:1/1.15),point(e))},{passive:false});
  this.canvas.addEventListener('keydown',e=>{
   if(!['+','-','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;e.preventDefault();
   if(e.key==='+')this.setZoom(this.zoom*1.25);else if(e.key==='-')this.setZoom(this.zoom/1.25);else if(e.key==='Home')this.fit();else{const d=80/this.zoom;this.center[0]+=e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0;this.center[1]+=e.key==='ArrowDown'?d:e.key==='ArrowUp'?-d:0;this.clamp();this.schedule()}
  });
 }
 setMap(map){
  this.map=map;this.projection=map.projection??'patterson';this.view=viewFor(this.projection);this.state=null;this.selected=null;this.zoom=1;this.center=[800,this.view[3]/2];this.atlas=null;this.ownerPaths=null;
  this.cells=projectedCells(map).map(r=>({...r,path:pathFor(r.parts)}));this.edges=edgePaths(map);this.outline=pathFor([outlinePoints(this.projection)]);this.vectorLand=map.vectorLand?Object.fromEntries(Object.entries(map.vectorLand).map(([key,rings])=>[key,landPath(rings,this.projection)])):null;
  this.surface=this.vectorLand?null:surfaceCanvas(map,this.view);
  this.onZoom(1);this.resize();
 }
 setState(state,selected){if(this.state?.revision!==state?.revision||this.state?.campaignId!==state?.campaignId){this.atlas=null;this.ownerPaths=null}this.state=state;this.selected=selected;this.schedule()}
 setGrid(value){this.grid=!!value;this.schedule()}
 resize(){
  const b=this.host.getBoundingClientRect();this.w=Math.max(1,b.width);this.h=Math.max(1,b.height);this.dpr=Math.min(window.devicePixelRatio||1,2);
  this.canvas.width=Math.round(this.w*this.dpr);this.canvas.height=Math.round(this.h*this.dpr);this.clamp();this.schedule();
 }
 get baseScale(){return Math.min((this.w-12)/1600,(this.h-20)/(this.view?.[3]??VIEW[3]))||1}
 get scale(){return Math.max(.001,this.baseScale)*this.zoom}
 worldPoint(p){return [(p[0]-this.w/2)/this.scale+this.center[0],(p[1]-this.h/2)/this.scale+this.center[1]]}
 screenPoint(p){return [(p[0]-this.center[0])*this.scale+this.w/2,(p[1]-this.center[1])*this.scale+this.h/2]}
 clamp(){
  if(!this.w||!this.h||!this.view)return;
  if(this.zoom<=1){this.center=[800,this.view[3]/2];return}
  this.center[0]=wrap(this.center[0]);const half=this.h/(2*this.scale),h=this.view[3];this.center[1]=half>=h/2?h/2:Math.max(half,Math.min(h-half,this.center[1]));
 }
 setZoom(z,point=null){const anchor=point?this.worldPoint(point):null;this.zoom=Math.max(1,Math.min(12,z));if(anchor){this.center=[anchor[0]-(point[0]-this.w/2)/this.scale,anchor[1]-(point[1]-this.h/2)/this.scale]}this.clamp();this.onZoom(this.zoom);this.schedule()}
 fit(){this.center=[800,this.view[3]/2];this.setZoom(1)}
 focus(id){
  const r=this.map?.regions.find(r=>r.id===id);if(!r)return;
  // Selecting a mission in the global view should not hide the rest of the world.
  if(this.zoom>1){this.center=project(r.lat,r.lon,this.projection);this.clamp()}
  this.schedule();
 }
 focusSite(id){const s=this.map?.sites?.find(s=>s.id===id);if(s&&this.zoom>1){this.center=project(s.lat,s.lon,this.projection);this.clamp();this.schedule()}}
 schedule(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw()})}
 buildAtlas(colors,state,ocean,line){
  const cv=document.createElement('canvas');cv.width=this.surface.width;cv.height=this.surface.height;
  const c=cv.getContext('2d'),[,,w,h]=this.view;const sx=cv.width/w,sy=cv.height/h;
  c.scale(sx,sy);c.fillStyle=ocean;c.fillRect(0,0,w,h);
  // The ocean remains visually quiet; actual land ownership is clipped to physical coastline.
  for(const cell of this.cells){c.fillStyle=colors[state[cell.id]?.ownerFactionId]??line;c.globalAlpha=.16;c.fill(cell.path)}
  c.globalAlpha=1;c.drawImage(this.surface,0,0,w,h);
  const ownership=document.createElement('canvas');ownership.width=cv.width;ownership.height=cv.height;
  const d=ownership.getContext('2d');d.scale(sx,sy);
  for(const cell of this.cells){d.fillStyle=colors[state[cell.id]?.ownerFactionId]??line;d.fill(cell.path)}
  d.globalCompositeOperation='destination-in';d.drawImage(this.surface,0,0,w,h);
  c.globalAlpha=.68;c.drawImage(ownership,0,0,w,h);c.globalAlpha=1;
  return cv;
 }
 draw(){
  if(!this.map||!this.w||!this.h)return;
  const c=this.ctx,css=getComputedStyle(document.documentElement),color=k=>css.getPropertyValue('--'+k).trim()||'#6c9689';
  const accent=color('accent'),line=color('line'),glow=color('glow'),ocean=color('ocean'),bg=color('background'),scale=this.scale,p=this.projection,[,,W,H]=this.view;
  const colors=Object.fromEntries((this.state?.factions??[]).map(f=>[f.id,f.color])),state=this.state?.regions??{};
  if(this.vectorLand&&!this.ownerPaths){
   this.ownerPaths=new Map();
   for(const cell of this.cells){
    const owner=state[cell.id]?.ownerFactionId??'';
    if(!this.ownerPaths.has(owner))this.ownerPaths.set(owner,new Path2D());
    this.ownerPaths.get(owner).addPath(cell.path);
   }
  }
  const signature=[ocean,line,...Object.values(colors)].join('|');if(!this.vectorLand&&(!this.atlas||this.atlasPalette!==signature)){this.atlas=this.buildAtlas(colors,state,ocean,line);this.atlasPalette=signature}
  c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,this.w,this.h);
  const copies=this.zoom<=1?[0]:[-1,0,1];
  for(const copy of copies){
   const left=this.screenPoint([copy*W,0])[0],right=this.screenPoint([(copy+1)*W,0])[0];if(right<0||left>this.w)continue;
   c.save();c.translate(this.w/2,this.h/2);c.scale(scale,scale);c.translate(-this.center[0]+copy*W,-this.center[1]);
   // Earth coastline and sector fills are vector geometry at every zoom.
   if(this.vectorLand){
    c.fillStyle=ocean;c.fillRect(0,0,W,H);
    c.globalAlpha=.12;
    for(const [owner,path] of this.ownerPaths){c.fillStyle=colors[owner]??line;c.fill(path)}
    c.globalAlpha=1;
    c.save();
    const land=this.zoom>=2?this.vectorLand.detail:this.vectorLand.overview;
    c.clip(land,'evenodd');
    c.fillStyle='#83ab98';c.fillRect(0,0,W,H);
    c.globalAlpha=.68;
    for(const [owner,path] of this.ownerPaths){c.fillStyle=colors[owner]??line;c.fill(path)}
    c.restore();
    c.globalAlpha=.28;c.strokeStyle=glow;c.lineWidth=.55/scale;c.stroke(land);
    c.globalAlpha=1;
   }else c.drawImage(this.atlas,0,0,W,H);
   c.save();c.clip(this.outline);
   c.strokeStyle=glow;c.globalAlpha=.105;c.lineWidth=.55/scale;
   for(let lon=-150;lon<=150;lon+=30){c.beginPath();c.moveTo(...project(-90,lon,p));c.lineTo(...project(90,lon,p));c.stroke()}
   for(let lat=-60;lat<=60;lat+=30){c.beginPath();c.moveTo(...project(lat,-180,p));c.lineTo(...project(lat,180,p));c.stroke()}
   for(const edge of this.edges){
    const [a,b]=edge.owners.map(id=>state[id]?.ownerFactionId),front=a&&b&&a!==b;
    if(!front&&!this.grid&&this.zoom<2.2)continue;
    c.strokeStyle=glow;c.globalAlpha=front?.65:.28;c.lineWidth=(front?1.05:.7)/scale;c.stroke(edge.path);
   }
   for(const cell of this.cells){
    if(!state[cell.id]?.contest&&cell.id!==this.selected)continue;
    c.fillStyle=accent;c.globalAlpha=cell.id===this.selected?.24:.14;c.fill(cell.path);
    c.strokeStyle=accent;c.globalAlpha=.93;c.lineWidth=1.3/scale;c.setLineDash(cell.id===this.selected?[]:[4/scale,3/scale]);c.stroke(cell.path);c.setLineDash([]);
   }
   c.restore();c.globalAlpha=.65;c.strokeStyle=line;c.lineWidth=.85/scale;c.stroke(this.outline);c.restore();
  }
  const boxes=[],markers=[],sectorLabels=[],visible=(x,y)=>x>4&&x<this.w-4&&y>4&&y<this.h-4;
  const pointCopies=(lat,lon)=>copies.map(n=>{const [x,y]=project(lat,lon,p);return this.screenPoint([x+n*W,y])}).filter(q=>visible(...q));
  const put=(text,x,y,kind='normal')=>{
   const priority=kind==='priority',theater=kind==='theater',fs=priority?12:theater?11:10;
   c.font=`${priority?'600':'400'} ${fs}px system-ui,sans-serif`;const width=c.measureText(text).width+8,rect=[x-width/2,y-fs-3,x+width/2,y+2];
   if(rect[0]<3||rect[2]>this.w-3||rect[1]<1||rect[3]>this.h-1||boxes.some(a=>a[0]<rect[2]&&a[2]>rect[0]&&a[1]<rect[3]&&a[3]>rect[1]))return;
   boxes.push(rect);c.textAlign='center';c.lineWidth=3;c.strokeStyle=bg;c.globalAlpha=theater?.7:1;c.strokeText(text,x,y-2);c.fillStyle=priority?accent:glow;c.fillText(text,x,y-2);c.globalAlpha=1;
  };
  for(const r of this.map.regions){
   if(!state[r.id]?.contest&&r.id!==this.selected)continue;
   for(const [x,y] of pointCopies(r.lat,r.lon)){
    markers.push({x,y,regionId:r.id});c.save();c.translate(x,y);c.strokeStyle=accent;c.lineWidth=1.2;c.shadowColor=accent;c.shadowBlur=6;c.beginPath();c.arc(0,0,10,0,Math.PI*2);c.stroke();c.rotate(Math.PI/4);c.fillStyle=bg;c.fillRect(-4,-4,8,8);c.strokeRect(-4,-4,8,8);c.restore();
    put(this.getLabel(r),x,y-15,'priority');
   }
  }
  const cores=this.state?.siteControl??{};
  for(const site of this.map.sites??[]){
   for(const [x,y] of pointCopies(site.lat,site.lon)){
    markers.push({x,y,regionId:site.regionId});
    c.fillStyle=colors[cores[site.id]?.ownerFactionId]??bg;c.strokeStyle=glow;c.lineWidth=1.1;c.beginPath();c.arc(x,y,4.1,0,Math.PI*2);c.fill();c.stroke();
    c.fillStyle=accent;c.fillRect(x-1,y-1,2,2);
    put(this.getSiteLabel(site),x,y-8);
   }
  }
  if(!this.grid&&this.zoom<1.85)for(const region of this.map.theaters??[])for(const [x,y] of pointCopies(region.lat,region.lon))put(this.getSiteLabel(region).toUpperCase(),x,y,'theater');
  if(this.grid||this.zoom>=2.8)for(const r of this.map.regions){
   if(state[r.id]?.contest||r.id===this.selected)continue;
   const name=this.getLabel(r);
   for(const [x,y] of pointCopies(r.lat,r.lon)){
    // Do not repeat the same broad geographic name on every adjacent cell.
    if(sectorLabels.some(q=>q.name===name&&Math.hypot(q.x-x,q.y-y)<250))continue;
    put(name,x,y);sectorLabels.push({name,x,y});
   }
  }
  this.markers=markers;
 }
}
