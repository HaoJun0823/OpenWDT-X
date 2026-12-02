// True unit-sphere geometry, orthographic 3D camera, WebGL rendering with a CPU
// projection fallback. All positions and hit tests share the same camera basis.
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const normalize=v=>{const n=Math.hypot(...v);return v.map(x=>x/n)};
const rad=Math.PI/180,deg=180/Math.PI;
export const fromLatLon=(lat,lon)=>[Math.cos(lat*rad)*Math.sin(lon*rad),Math.sin(lat*rad),Math.cos(lat*rad)*Math.cos(lon*rad)];
export function cameraBasis(lat,lon){
 const a=lat*rad,b=lon*rad;
 return {front:fromLatLon(lat,lon),right:[Math.cos(b),0,-Math.sin(b)],up:[-Math.sin(a)*Math.sin(b),Math.cos(a),-Math.sin(a)*Math.cos(b)]};
}
export const cameraPoint=(v,b)=>[dot(v,b.right),dot(v,b.up),dot(v,b.front)];
export function sphereHit(x,y,b){
 const r=x*x+y*y;if(r>1)return null;
 const z=Math.sqrt(Math.max(0,1-r));return normalize(b.right.map((v,i)=>v*x+b.up[i]*y+b.front[i]*z));
}
export function nearestRegion(v,regions){
 let best=null,max=-Infinity;for(const r of regions){const d=dot(v,r.center);if(d>max){best=r;max=d}}return best;
}
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const hex=v=>{const s=(v||'#627b76').trim();return /^#[0-9a-f]{6}$/i.test(s)?[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255):[.4,.5,.48]};
const rgb=(a,alpha=1)=>`rgba(${a.map(x=>Math.round(Math.max(0,Math.min(1,x))*255)).join(',')},${alpha})`;
const interpolate=(a,b,t)=>normalize(mix(a,b,t));
export function clipHemisphere(poly){
 const out=[];
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],ai=a[2]>=0,bi=b[2]>=0;
  if(ai)out.push(a);
  if(ai!==bi){const t=a[2]/(a[2]-b[2]);const v=mix(a,b,t);const n=Math.hypot(v[0],v[1]);if(n>0)out.push([v[0]/n,v[1]/n,0])}
 }
 return out;
}
function tessellate(a,b,c,n=4){
 const p=(i,j)=>normalize(a.map((v,k)=>(v*(n-i-j)+b[k]*i+c[k]*j)/n));
 const out=[];
 for(let i=0;i<n;i++)for(let j=0;j<n-i;j++){
  out.push(p(i,j),p(i+1,j),p(i,j+1));
  if(i+j<n-1)out.push(p(i+1,j),p(i+1,j+1),p(i,j+1));
 }
 return out;
}
function geometry(map){
 const fills=[],edges=[],rings=[];
 for(const r of map.regions){
  const ring=r.boundary.map(i=>map.vertices[i]),fill=[],edge=[],smooth=[];
  for(let j=0;j<ring.length;j++){
   const a=ring[j],b=ring[(j+1)%ring.length];
   fill.push(...tessellate(r.center,a,b));
   for(let k=0;k<5;k++){const x=interpolate(a,b,k/5),y=interpolate(a,b,(k+1)/5);edge.push(x,y);smooth.push(x)}
  }
  fills.push(fill);edges.push(edge);rings.push(smooth);
 }
 return {fills,edges,rings};
}
const VS=`attribute vec3 a_pos;attribute vec3 a_color;attribute vec2 a_flags;
uniform vec3 u_right,u_up,u_front;uniform vec2 u_scale;
varying vec3 v_pos,v_color;varying vec2 v_flags;
void main(){
 v_pos=a_pos;v_color=a_color;v_flags=a_flags;
 gl_Position=vec4(dot(a_pos,u_right)*u_scale.x,dot(a_pos,u_up)*u_scale.y,-dot(a_pos,u_front)*0.8,1.0);
}`;
const FS=`precision mediump float;
varying vec3 v_pos,v_color;varying vec2 v_flags;
uniform vec3 u_right,u_up,u_front,u_accent,u_line,u_land,u_ocean;
uniform sampler2D u_surface;uniform float u_moon,u_mode;
void main(){
 vec3 p=normalize(v_pos);
 float z=dot(p,u_front);if(z<0.001)discard;
 if(u_mode>0.5){
   vec3 line=mix(u_line,u_accent,max(v_flags.x*0.76,v_flags.y));
   gl_FragColor=vec4(line,mix(0.58,0.98,max(v_flags.x,v_flags.y)));return;
 }
 vec2 uv=vec2(atan(p.x,p.z)/6.28318530718+0.5,asin(clamp(p.y,-1.0,1.0))/3.14159265+0.5);
 float mask=texture2D(u_surface,uv).r;
 vec3 terrain=mix(u_ocean,u_land,smoothstep(0.32,0.68,mask));
 if(u_moon>0.5)terrain=mix(u_ocean,u_land,mask);
 float weight=u_moon>0.5?0.48:mix(0.20,0.59,smoothstep(0.12,0.8,mask));
 vec3 color=mix(terrain,v_color,weight);
 if(v_flags.x>0.5){float stripe=step(0.81,fract((gl_FragCoord.x+gl_FragCoord.y)*0.105));color=mix(color,u_accent,0.11+stripe*0.15);}
 if(v_flags.y>0.5)color=mix(color,u_accent,0.19);
 vec3 light=normalize(u_front*0.9-u_right*0.47+u_up*0.53);
 float lighting=0.70+0.30*max(0.0,dot(p,light));
 float limb=pow(1.0-clamp(z,0.0,1.0),3.0);
 color=color*lighting+u_line*limb*0.21;
 gl_FragColor=vec4(color,1.0);
}`;
function compile(gl,kind,source){
 const s=gl.createShader(kind);gl.shaderSource(s,source);gl.compileShader(s);
 if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const m=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(m)}return s;
}
class GLBackend{
 constructor(canvas){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false});
  if(!gl)throw Error('WebGL unavailable');this.gl=gl;
  const p=gl.createProgram(),v=compile(gl,gl.VERTEX_SHADER,VS),f=compile(gl,gl.FRAGMENT_SHADER,FS);
  gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);this.p=p;
  this.attrs=['a_pos','a_color','a_flags'].map(n=>gl.getAttribLocation(p,n));
  this.uniforms=Object.fromEntries(['u_right','u_up','u_front','u_scale','u_accent','u_line','u_land','u_ocean','u_surface','u_moon','u_mode'].map(n=>[n,gl.getUniformLocation(p,n)]));
  this.fb=gl.createBuffer();this.eb=gl.createBuffer();this.texture=gl.createTexture();
 }
 setMap(map){
  const gl=this.gl,s=map.surface;
  const bytes=Uint8Array.from(atob(s.data),c=>c.charCodeAt(0));
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,s.width,s.height,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,bytes);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 }
 update(map,g,state,selected){
  const colors=Object.fromEntries((state?.factions??[]).map(f=>[f.id,hex(f.color)]));
  const pack=(groups)=>{
   const n=groups.reduce((s,a)=>s+a.length,0),buf=new Float32Array(n*8);let offset=0;
   groups.forEach((points,i)=>{
    const r=map.regions[i],sr=state?.regions?.[r.id],c=colors[sr?.ownerFactionId]??[.32,.43,.44],flags=[sr?.contest?1:0,r.id===selected?1:0];
    for(const p of points){buf.set(p,offset);buf.set(c,offset+3);buf.set(flags,offset+6);offset+=8}
   });return buf;
  };
  const gl=this.gl,f=pack(g.fills),e=pack(g.edges);
  gl.bindBuffer(gl.ARRAY_BUFFER,this.fb);gl.bufferData(gl.ARRAY_BUFFER,f,gl.DYNAMIC_DRAW);this.fn=f.length/8;
  gl.bindBuffer(gl.ARRAY_BUFFER,this.eb);gl.bufferData(gl.ARRAY_BUFFER,e,gl.DYNAMIC_DRAW);this.en=e.length/8;
 }
 draw(basis,radius,w,h,map,palette){
  const gl=this.gl,u=this.uniforms;
  gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.p);
  gl.uniform3fv(u.u_right,basis.right);gl.uniform3fv(u.u_up,basis.up);gl.uniform3fv(u.u_front,basis.front);
  gl.uniform2f(u.u_scale,2*radius/w,2*radius/h);
  gl.uniform3fv(u.u_accent,palette.accent);gl.uniform3fv(u.u_line,palette.line);
  gl.uniform3fv(u.u_land,map.planet==='moon'?mix(palette.land,[.55,.55,.6],.45):palette.land);
  gl.uniform3fv(u.u_ocean,palette.ocean);gl.uniform1f(u.u_moon,map.planet==='moon'?1:0);gl.uniform1i(u.u_surface,0);
  const bind=buf=>{gl.bindBuffer(gl.ARRAY_BUFFER,buf);for(let i=0;i<3;i++){gl.enableVertexAttribArray(this.attrs[i]);gl.vertexAttribPointer(this.attrs[i],i===2?2:3,gl.FLOAT,false,32,[0,12,24][i])}};
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);
  gl.uniform1f(u.u_mode,0);bind(this.fb);gl.drawArrays(gl.TRIANGLES,0,this.fn);
  gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform1f(u.u_mode,1);bind(this.eb);gl.drawArrays(gl.LINES,0,this.en);
 }
}
export class Globe{
 constructor(host,{onSelect=()=>{},onZoom=()=>{},getLabel=r=>r.name}={}){
  this.host=host;this.onSelect=onSelect;this.onZoom=onZoom;this.getLabel=getLabel;this.zoom=1;this.lat=18;this.lon=110;
  this.canvas=document.createElement('canvas');this.canvas.className='globe-surface';this.overlay=document.createElement('canvas');this.overlay.className='globe-overlay';this.overlay.setAttribute('aria-label','Rotatable 3D world. Use region search for keyboard selection.');this.overlay.tabIndex=0;
  host.replaceChildren(this.canvas,this.overlay);this.ctx=this.overlay.getContext('2d');this.frame=0;
  try{this.backend=new GLBackend(this.canvas);this.mode='WebGL'}catch(e){
   console.warn('Using CPU sphere projection',e.message);const fallback=document.createElement('canvas');fallback.className='globe-surface';this.canvas.replaceWith(fallback);this.canvas=fallback;this.cpu=fallback.getContext('2d');this.mode='CPU 3D';
  }
  this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(host);
  this.overlay.addEventListener('pointerdown',e=>{if(e.button!==0)return;this.drag={x:e.clientX,y:e.clientY,lat:this.lat,lon:this.lon,moved:false};this.overlay.setPointerCapture(e.pointerId)});
  this.overlay.addEventListener('pointermove',e=>{
   if(!this.drag)return;const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;
   if(Math.abs(dx)+Math.abs(dy)>4)this.drag.moved=true;
   if(this.drag.moved){this.lon=this.drag.lon-dx*75/Math.max(110,this.radius??220);this.lat=Math.max(-89,Math.min(89,this.drag.lat+dy*75/Math.max(110,this.radius??220)));this.schedule()}
  });
  this.overlay.addEventListener('pointerup',e=>{
   const d=this.drag;this.drag=null;if(!d||d.moved)return;
   const box=this.overlay.getBoundingClientRect(),x=(e.clientX-box.left-this.w/2)/this.radius,y=(this.h/2-(e.clientY-box.top))/this.radius;
   const hit=sphereHit(x,y,cameraBasis(this.lat,this.lon));if(hit&&this.map)this.onSelect(nearestRegion(hit,this.map.regions).id);
  });
  this.overlay.addEventListener('pointercancel',()=>this.drag=null);
  this.overlay.addEventListener('wheel',e=>{e.preventDefault();this.setZoom(this.zoom*(e.deltaY<0?1.12:1/1.12))},{passive:false});
  this.overlay.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(e.key)){e.preventDefault();if(e.key==='ArrowLeft')this.lon-=10;if(e.key==='ArrowRight')this.lon+=10;if(e.key==='ArrowUp')this.lat=Math.min(89,this.lat+10);if(e.key==='ArrowDown')this.lat=Math.max(-89,this.lat-10);if(e.key==='+')this.setZoom(this.zoom*1.2);if(e.key==='-')this.setZoom(this.zoom/1.2);this.schedule()}});
 }
 setMap(map){
  this.map=map;this.geo=geometry(map);this.lat=map.initialView.lat;this.lon=map.initialView.lon;this.zoom=1;this.state=null;this.selected=null;
  if(this.backend){this.backend.setMap(map);this.backend.update(map,this.geo,null,null)}
  this.onZoom(this.zoom);this.resize();
 }
 setState(state,selected){
  this.state=state;this.selected=selected;
  if(this.map&&this.backend)this.backend.update(this.map,this.geo,state,selected);this.schedule();
 }
 setZoom(z){this.zoom=Math.max(.78,Math.min(3.6,z));this.onZoom(this.zoom);this.schedule()}
 fit(){if(!this.map)return;this.lat=this.map.initialView.lat;this.lon=this.map.initialView.lon;this.setZoom(1)}
 focus(id,zoom=1.5){
  const r=this.map?.regions.find(r=>r.id===id);if(!r)return;this.lat=r.lat;this.lon=r.lon;this.setZoom(Math.max(this.zoom,zoom));
 }
 resize(){
  const box=this.host.getBoundingClientRect();this.w=Math.max(1,box.width);this.h=Math.max(1,box.height);this.dpr=Math.min(window.devicePixelRatio||1,2);
  for(const c of [this.canvas,this.overlay]){c.width=Math.round(this.w*this.dpr);c.height=Math.round(this.h*this.dpr)}
  this.schedule();
 }
 schedule(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw()})}
 palette(){
  const s=getComputedStyle(document.documentElement);
  return {accent:hex(s.getPropertyValue('--accent')),line:hex(s.getPropertyValue('--line')),glow:hex(s.getPropertyValue('--glow')),ocean:hex(s.getPropertyValue('--ocean')),land:mix(hex(s.getPropertyValue('--glow')),[.25,.37,.36],.65)};
 }
 draw(){
  if(!this.map||!this.w||!this.h)return;
  const w=this.w,h=this.h,r=this.radius=Math.min(w,h)*.455*this.zoom,b=cameraBasis(this.lat,this.lon),pal=this.palette(),cx=w/2,cy=h/2;
  if(this.backend)this.backend.draw(b,r,w,h,this.map,pal);
  else this.drawCPU(b,r,w,h,pal);
  const c=this.ctx;c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,w,h);
  c.save();c.shadowBlur=18;c.shadowColor=rgb(pal.glow,.56);c.strokeStyle=rgb(pal.glow,.7);c.lineWidth=1.15;c.beginPath();c.arc(cx,cy,r+.6,0,Math.PI*2);c.stroke();c.restore();
  // restrained coordinate ticks outside the atmosphere
  c.strokeStyle=rgb(pal.line,.75);c.lineWidth=1;
  for(let i=0;i<48;i++){const a=i*Math.PI/24;const inner=r+7,outer=r+(i%4===0?16:11);c.beginPath();c.moveTo(cx+Math.cos(a)*inner,cy+Math.sin(a)*inner);c.lineTo(cx+Math.cos(a)*outer,cy+Math.sin(a)*outer);c.stroke()}
  const labels=[];
  const put=(text,x,y,important)=>{
   c.font=`${important?'600':'400'} ${important?11:10}px system-ui,sans-serif`;const width=c.measureText(text).width+9;
   const rect=[x-width/2,y-13,x+width/2,y+2];
   if(rect[0]<4||rect[2]>w-4||rect[1]<2||rect[3]>h-2||labels.some(a=>!(a[2]<rect[0]||rect[2]<a[0]||a[3]<rect[1]||rect[3]<a[1])))return;
   labels.push(rect);c.fillStyle='rgba(9,17,22,.76)';c.fillRect(rect[0],rect[1],width,15);c.fillStyle=important?rgb(pal.accent):rgb(mix(pal.glow,[1,1,1],.26));c.textAlign='center';c.fillText(text,x,y-2);
  };
  const visible=this.map.regions.map(q=>({q,p:cameraPoint(q.center,b),s:this.state?.regions?.[q.id]})).filter(o=>o.p[2]>.12);
  visible.sort((a,b)=>Number(!!b.s?.contest||b.q.id===this.selected)-Number(!!a.s?.contest||a.q.id===this.selected)||b.p[2]-a.p[2]);
  for(const {q,p,s} of visible){
   const x=cx+p[0]*r,y=cy-p[1]*r;if(x<0||x>w||y<0||y>h)continue;
   const active=!!s?.contest||q.id===this.selected;
   if(active){
    c.save();c.translate(x,y);c.strokeStyle=rgb(pal.accent,.92);c.fillStyle=rgb(pal.accent,.23);c.shadowColor=rgb(pal.accent,.6);c.shadowBlur=7;c.lineWidth=1.2;c.beginPath();c.arc(0,0,10,0,Math.PI*2);c.stroke();c.rotate(Math.PI/4);c.fillRect(-4,-4,8,8);c.strokeRect(-4,-4,8,8);c.restore();
    put(this.getLabel(q),x,y-14,true);
   }else if(q.named&&(this.zoom>1.15||p[2]>.78&&labels.length<6)){
    c.fillStyle=rgb(pal.glow,.75);c.fillRect(x-1,y-1,2,2);put(this.getLabel(q),x,y-4,false);
   }
  }
  c.fillStyle=rgb(pal.glow,.8);c.font='10px monospace';c.textAlign='left';c.fillText(`${this.mode.toUpperCase()}  /  ${this.lat.toFixed(1)}°  ${((((this.lon+180)%360+360)%360)-180).toFixed(1)}°`,10,h-9);
 }
 drawCPU(b,r,w,h,pal){
  const c=this.cpu,cx=w/2,cy=h/2;c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,w,h);
  c.save();c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.clip();
  const grad=c.createRadialGradient(cx-r*.25,cy-r*.25,r*.05,cx,cy,r);grad.addColorStop(0,rgb(mix(pal.ocean,pal.land,.23)));grad.addColorStop(1,rgb(pal.ocean));c.fillStyle=grad;c.fillRect(0,0,w,h);
  const colors=Object.fromEntries((this.state?.factions??[]).map(f=>[f.id,hex(f.color)]));
  for(let i=0;i<this.map.regions.length;i++){
   const q=this.map.regions[i],s=this.state?.regions?.[q.id],poly=clipHemisphere(this.geo.rings[i].map(v=>cameraPoint(v,b)));if(poly.length<3)continue;
   const z=Math.max(0,dot(q.center,b.front)),terrain=mix(pal.ocean,pal.land,this.map.planet==='moon'?(q.terrain==='mare'?.37:.85):q.landFraction),color=mix(terrain,colors[s?.ownerFactionId]??pal.land,this.map.planet==='moon'?.44:.24+.3*q.landFraction);
   c.beginPath();poly.forEach((v,j)=>{const x=cx+r*v[0],y=cy-r*v[1];j?c.lineTo(x,y):c.moveTo(x,y)});c.closePath();
   c.fillStyle=rgb(mix(color,pal.accent,(s?.contest||q.id===this.selected)? .19:0).map(v=>v*(.78+.22*z)));c.fill();c.strokeStyle=s?.contest||q.id===this.selected?rgb(pal.accent,.95):rgb(pal.line,.7);c.lineWidth=s?.contest||q.id===this.selected?1.25:.6;c.stroke();
  }
  c.strokeStyle=rgb(pal.glow,.55);c.lineWidth=.8;c.beginPath();
  for(const ring of this.map.coastlines??[]){let prev=null;for(const v of ring){const p=cameraPoint(v,b);if(p[2]>0){const x=cx+r*p[0],y=cy-r*p[1];prev?c.lineTo(x,y):c.moveTo(x,y);prev=p}else prev=null}}
  c.stroke();c.restore();
 }
}
