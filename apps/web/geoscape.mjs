
// Equal Earth planar view of the existing spherical Voronoi cells.
// Pure geometry is testable in Node. Rendering and input remain client-side.
const A1=1.340264,A2=-0.081106,A3=0.000893,A4=0.003796,M=Math.sqrt(3)/2;
const DEG=Math.PI/180;
const thetaFor=lat=>Math.asin(M*Math.sin(lat*DEG));
const dy=t=>A1+3*A2*t*t+7*A3*t**6+9*A4*t**8;
const py=t=>t*(A1+A2*t*t+A3*t**6+A4*t**8);
const X=Math.PI/(M*A1),Y=py(thetaFor(90));
const SCALE=760/X;
export const VIEW=[0,0,1600,Math.ceil(2*Y*SCALE+70)];
const CX=VIEW[2]/2,CY=VIEW[3]/2;
export function project(lat,lon){
 const t=thetaFor(Math.max(-90,Math.min(90,lat)));
 return [CX+SCALE*lon*DEG*Math.cos(t)/(M*dy(t)),CY-SCALE*py(t)];
}
function thetaAt(y){
 const target=(CY-y)/SCALE;
 if(Math.abs(target)>Y+1e-8)return null;
 let t=target/A1;
 for(let i=0;i<8;i++)t-=(py(t)-target)/dy(t);
 return t;
}
export function unproject(x,y){
 const t=thetaAt(y);if(t===null)return null;
 const lon=(x-CX)/SCALE*M*dy(t)/Math.cos(t)/DEG;
 if(Math.abs(lon)>180.000001)return null;
 return [Math.asin(Math.max(-1,Math.min(1,Math.sin(t)/M)))/DEG,Math.max(-180,Math.min(180,lon))];
}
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
function denseProject(poly){
 const out=[];
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],n=Math.max(1,Math.ceil(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))/3));
  for(let j=0;j<n;j++)out.push(project(a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n));
 }
 return out;
}
export function projectedCells(map){
 return map.regions.map(r=>{
  const ring=sampleBoundary(r,map),min=Math.min(...ring.map(p=>p[1])),max=Math.max(...ring.map(p=>p[1])),parts=[];
  for(let shift=Math.ceil((-180-max)/360);shift<=Math.floor((180-min)/360);shift++){
   const q=clipLongitude(clipLongitude(ring.map(p=>[p[0],p[1]+360*shift]),-180,true),180,false);
   if(q.length>=3)parts.push(denseProject(q));
  }
  return {id:r.id,parts,center:project(r.lat,r.lon)};
 });
}
function outlinePoints(){
 const a=[];for(let lat=-90;lat<=90;lat+=2)a.push(project(lat,-180));
 for(let lon=-180;lon<=180;lon+=3)a.push(project(90,lon));
 for(let lat=90;lat>=-90;lat-=2)a.push(project(lat,180));
 for(let lon=180;lon>=-180;lon-=3)a.push(project(-90,lon));return a;
}
function pathFor(parts){
 const p=new Path2D();for(const poly of parts){if(!poly.length)continue;p.moveTo(...poly[0]);for(const q of poly.slice(1))p.lineTo(...q);p.closePath()}return p;
}
function lineForEdge(a,b){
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
   line.moveTo(...project(la+(lb-la)*t0,x+d*t0));line.lineTo(...project(la+(lb-la)*t1,x+d*t1));
  }
 }return line;
}
function edgePaths(map){
 const edges=new Map();
 for(const r of map.regions)for(let i=0;i<r.boundary.length;i++){
  const a=r.boundary[i],b=r.boundary[(i+1)%r.boundary.length],key=a<b?`${a}:${b}`:`${b}:${a}`;
  if(edges.has(key))edges.get(key).owners.push(r.id);
  else edges.set(key,{owners:[r.id],path:lineForEdge(map.vertices[a],map.vertices[b])});
 }return [...edges.values()];
}
function surfaceCanvas(map){
 const s=map.surface,bytes=Uint8Array.from(atob(s.data),c=>c.charCodeAt(0));
 const cv=document.createElement('canvas');cv.width=1200;cv.height=Math.round(cv.width*VIEW[3]/VIEW[2]);
 const c=cv.getContext('2d'),im=c.createImageData(cv.width,cv.height);
 for(let y=0;y<cv.height;y++){
  const t=thetaAt((y+.5)*VIEW[3]/cv.height);if(t===null)continue;
  const lat=Math.asin(Math.max(-1,Math.min(1,Math.sin(t)/M)))/DEG;
  const row=Math.max(0,Math.min(s.height-1,Math.floor((lat+90)/180*s.height)));
  const lonPerX=M*dy(t)/Math.cos(t)/SCALE/DEG;
  for(let x=0;x<cv.width;x++){
   const lon=((x+.5)*VIEW[2]/cv.width-CX)*lonPerX;if(Math.abs(lon)>180)continue;
   const col=Math.max(0,Math.min(s.width-1,Math.floor((lon+180)/360*s.width))),v=bytes[row*s.width+col],i=(y*cv.width+x)*4;
   if(map.planet==='moon'){im.data[i]=172;im.data[i+1]=179;im.data[i+2]=192;im.data[i+3]=Math.round(v*.43)}
   else {im.data[i]=137;im.data[i+1]=185;im.data[i+2]=162;im.data[i+3]=Math.round(v*.38)}
  }
 }c.putImageData(im,0,0);return cv;
}
export class Geoscape{
 constructor(host,{onSelect=()=>{},onZoom=()=>{},getLabel=r=>r.name,getSiteLabel=r=>r.name}={}){
  this.host=host;this.onSelect=onSelect;this.onZoom=onZoom;this.getLabel=getLabel;this.getSiteLabel=getSiteLabel;this.zoom=1;this.center=[CX,CY];this.grid=false;this.frame=0;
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
   const ll=unproject(...this.worldPoint(p));if(ll){const r=pickRegion(this.map,...ll);if(r)this.onSelect(r.id)}
  });
  this.canvas.addEventListener('pointercancel',()=>this.drag=null);
  this.canvas.addEventListener('wheel',e=>{e.preventDefault();this.setZoom(this.zoom*(e.deltaY<0?1.15:1/1.15),point(e))},{passive:false});
  this.canvas.addEventListener('keydown',e=>{
   if(!['+','-','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;e.preventDefault();
   if(e.key==='+')this.setZoom(this.zoom*1.25);else if(e.key==='-')this.setZoom(this.zoom/1.25);else if(e.key==='Home')this.fit();else{const d=80/this.zoom;this.center[0]+=e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0;this.center[1]+=e.key==='ArrowDown'?d:e.key==='ArrowUp'?-d:0;this.clamp();this.schedule()}
  });
 }
 setMap(map){
  this.map=map;this.state=null;this.selected=null;this.zoom=1;this.center=[CX,CY];
  this.cells=projectedCells(map).map(r=>({...r,path:pathFor(r.parts)}));this.edges=edgePaths(map);this.outline=pathFor([outlinePoints()]);this.surface=surfaceCanvas(map);
  this.onZoom(1);this.resize();
 }
 setState(state,selected){this.state=state;this.selected=selected;this.schedule()}
 setGrid(value){this.grid=!!value;this.schedule()}
 resize(){
  const b=this.host.getBoundingClientRect();this.w=Math.max(1,b.width);this.h=Math.max(1,b.height);this.dpr=Math.min(window.devicePixelRatio||1,2);
  this.canvas.width=Math.round(this.w*this.dpr);this.canvas.height=Math.round(this.h*this.dpr);this.clamp();this.schedule();
 }
 get baseScale(){return Math.min((this.w-16)/VIEW[2],(this.h-12)/VIEW[3])||1}
 get scale(){return Math.max(.001,this.baseScale)*this.zoom}
 worldPoint(p){return [(p[0]-this.w/2)/this.scale+this.center[0],(p[1]-this.h/2)/this.scale+this.center[1]]}
 screenPoint(p){return [(p[0]-this.center[0])*this.scale+this.w/2,(p[1]-this.center[1])*this.scale+this.h/2]}
 clamp(){
  if(!this.w||!this.h)return;
  if(this.zoom<=1){this.center=[CX,CY];return}
  for(let i=0;i<2;i++){const size=VIEW[i+2],half=(i?this.h:this.w)/(2*this.scale);this.center[i]=half>=size/2?size/2:Math.max(half,Math.min(size-half,this.center[i]))}
 }
 setZoom(z,point=null){const anchor=point?this.worldPoint(point):null;this.zoom=Math.max(1,Math.min(5,z));if(anchor){this.center=[anchor[0]-(point[0]-this.w/2)/this.scale,anchor[1]-(point[1]-this.h/2)/this.scale]}this.clamp();this.onZoom(this.zoom);this.schedule()}
 fit(){this.center=[CX,CY];this.setZoom(1)}
 focus(id){
  const r=this.map?.regions.find(r=>r.id===id);if(!r)return;
  // Selecting a mission in the global view should not hide the rest of the world.
  if(this.zoom>1){this.center=project(r.lat,r.lon);this.clamp()}
  this.schedule();
 }
 focusSite(id){const s=this.map?.sites?.find(s=>s.id===id);if(s&&this.zoom>1){this.center=project(s.lat,s.lon);this.clamp();this.schedule()}}
 schedule(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw()})}
 draw(){
  if(!this.map||!this.w||!this.h)return;
  const c=this.ctx,css=getComputedStyle(document.documentElement),color=k=>css.getPropertyValue('--'+k).trim()||'#6c9689';
  const accent=color('accent'),line=color('line'),glow=color('glow'),ocean=color('ocean'),bg=color('background'),scale=this.scale;
  const colors=Object.fromEntries((this.state?.factions??[]).map(f=>[f.id,f.color]));
  const state=this.state?.regions??{};
  c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,this.w,this.h);
  c.save();c.translate(this.w/2,this.h/2);c.scale(scale,scale);c.translate(-this.center[0],-this.center[1]);
  c.fillStyle=ocean;c.fill(this.outline);
  c.save();c.clip(this.outline);
  for(const cell of this.cells){const r=state[cell.id];c.fillStyle=colors[r?.ownerFactionId]??line;c.globalAlpha=.44;c.fill(cell.path)}
  c.globalAlpha=1;c.drawImage(this.surface,0,0,VIEW[2],VIEW[3]);
  // Graticule is only a subtle geographic reference, not a political border.
  c.strokeStyle=glow;c.globalAlpha=.13;c.lineWidth=.6/scale;
  for(let lon=-150;lon<=150;lon+=30){c.beginPath();for(let lat=-90;lat<=90;lat+=3){const p=project(lat,lon);lat===-90?c.moveTo(...p):c.lineTo(...p)}c.stroke()}
  for(let lat=-60;lat<=60;lat+=30){c.beginPath();for(let lon=-180;lon<=180;lon+=3){const p=project(lat,lon);lon===-180?c.moveTo(...p):c.lineTo(...p)}c.stroke()}
  for(const edge of this.edges){
   const [a,b]=edge.owners.map(id=>state[id]?.ownerFactionId),front=a&&b&&a!==b;
   if(!front&&!this.grid&&this.zoom<2.2)continue;
   c.strokeStyle=front?glow:line;c.globalAlpha=front?.78:.34;c.lineWidth=(front?1.25:.55)/scale;c.stroke(edge.path);
  }
  for(const cell of this.cells){
   if(!state[cell.id]?.contest&&cell.id!==this.selected)continue;
   c.fillStyle=accent;c.globalAlpha=cell.id===this.selected?.22:.12;c.fill(cell.path);
   c.strokeStyle=accent;c.globalAlpha=.92;c.lineWidth=1.1/scale;c.setLineDash(cell.id===this.selected?[]:[4/scale,3/scale]);c.stroke(cell.path);c.setLineDash([]);
  }
  c.restore();c.globalAlpha=.78;c.strokeStyle=line;c.lineWidth=1/scale;c.stroke(this.outline);c.restore();
  const boxes=[],markers=[];
  function label(text,x,y,priority=false){
   c.font=`${priority?'600':'400'} ${priority?11:10}px system-ui,sans-serif`;const width=c.measureText(text).width+8;
   const rect=[x-width/2,y-13,x+width/2,y+2];
   if(rect[0]<3||rect[2]>this.w-3||rect[1]<1||rect[3]>this.h-1||boxes.some(a=>a[0]<rect[2]&&a[2]>rect[0]&&a[1]<rect[3]&&a[3]>rect[1]))return;
   boxes.push(rect);c.fillStyle=bg;c.globalAlpha=.83;c.fillRect(rect[0],rect[1],width,15);c.globalAlpha=1;c.fillStyle=priority?accent:glow;c.textAlign='center';c.fillText(text,x,y-2);
  }
  const put=label.bind(this),visible=(x,y)=>x>2&&x<this.w-2&&y>2&&y<this.h-2;
  c.globalAlpha=1;
  // Render active fronts first; important cities are independent map nodes.
  for(const r of this.map.regions){
   if(!state[r.id]?.contest&&r.id!==this.selected)continue;
   const [x,y]=this.screenPoint(project(r.lat,r.lon));if(!visible(x,y))continue;
   markers.push({x,y,regionId:r.id});
   c.save();c.translate(x,y);c.strokeStyle=accent;c.lineWidth=1.2;c.shadowColor=accent;c.shadowBlur=6;c.beginPath();c.arc(0,0,11,0,Math.PI*2);c.stroke();c.rotate(Math.PI/4);c.fillStyle=bg;c.fillRect(-4,-4,8,8);c.strokeRect(-4,-4,8,8);c.restore();
   put(this.getLabel(r),x,y-15,true);
  }
  for(const site of this.map.sites??[]){
   const [x,y]=this.screenPoint(project(site.lat,site.lon));if(!visible(x,y))continue;
   markers.push({x,y,regionId:site.regionId});
   c.fillStyle=bg;c.strokeStyle=glow;c.lineWidth=1;c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.fill();c.stroke();
   put(this.getSiteLabel(site),x,y-7,false);
  }
  if(this.grid||this.zoom>=3)for(const r of this.map.regions){const [x,y]=this.screenPoint(project(r.lat,r.lon));if(visible(x,y))put(this.getLabel(r),x,y,false)}
  this.markers=markers;
 }
}
