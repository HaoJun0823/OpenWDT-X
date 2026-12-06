import {markerSites} from './map-markers.mjs';
import {paletteColor} from '../../packages/core/identity-catalog.mjs';
import {Geoscape} from './geoscape.mjs';
const NS='http://www.w3.org/2000/svg';
function node(tag,attrs={}){const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e}
const path=(d,attrs)=>node('path',{d,'vector-effect':'non-scaling-stroke',...attrs});
const hex=/^#[a-fA-F0-9]{6}$/;
function mix(a,b,t){
 const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
 return '#'+rgb(a).map((v,i)=>Math.round(v*t+rgb(b)[i]*(1-t)).toString(16).padStart(2,'0')).join('')
}
// An owner is never inferred from geography, mission targets or a lack of
// observation. Unknown, confirmed unowned and stale observations differ.
export function intelPaint(r,domain,colors){
 const water=domain==='water',sea='#142932',unknown=water?'#172a34':'#37474b',neutral=water?'#283b40':'#666b59';
 if(!r||r.level===0||!Object.hasOwn(r,'ownerFactionId'))return {fill:unknown,key:'unknown',currentOwner:null};
 const c=r.ownerFactionId===null?neutral:(hex.test(colors[r.ownerFactionId]??'')?colors[r.ownerFactionId]:'#82959a');
 let fill=r.ownerFactionId===null?neutral:mix(c,water?sea:'#354c4e',water?.23:r.level===2?.78:.48);
 if(r.stale)fill=mix(fill,unknown,.5);
 return {fill,key:r.stale?'stale':'known',currentOwner:!r.stale?r.ownerFactionId:null}
}
export function intelBoundary(a,b){
 return !!a&&!!b&&a.level>0&&b.level>0&&!a.stale&&!b.stale&&typeof a.ownerFactionId==='string'&&typeof b.ownerFactionId==='string'&&a.ownerFactionId!==b.ownerFactionId
}
class IntelGeoscape extends Geoscape{
 tileNodesFor(tile,level,grid,colors,state,stateKey){
  const old=this.tileNodes.get(tile.id),detail=this.detail(tile),actual=detail?level:0;
  if(old&&old.level===actual&&old.grid===grid&&old.stateKey===stateKey)return old;
  const domain=k=>this.defs.get(k)?.domain??'land';
  const paint=k=>intelPaint(state[k],domain(k),colors);
  const signature=tile.regions.map(([k])=>paint(k).fill).join('|')+';'+tile.edges.map(([,a,b])=>intelBoundary(state[a],state[b])?'1':'0').join('');
  if(old&&old.level===actual&&old.grid===grid&&old.signature===signature){old.stateKey=stateKey;return old}
  const fill=node('g',{id:`owdt-tile-${tile.id}-fill`}),water=node('g',{id:`owdt-tile-${tile.id}-water`}),lines=node('g',{id:`owdt-tile-${tile.id}-lines`}),groups=new Map(),borders={coast:[],land:[],water:[],owner:[]};
  for(const [k,preview] of tile.regions){
   const d=domain(k),p=paint(k),key=d+'|'+p.fill;
   if(!groups.has(key))groups.set(key,{d,fill:p.fill,paths:[]});
   groups.get(key).paths.push(actual?detail.regions.get(k)[actual-1]:preview)
  }
  for(const g of groups.values())(g.d==='water'?water:fill).append(path(g.paths.join(''),{fill:g.fill,'fill-rule':'nonzero',stroke:'none'}));
  for(const [k,a,b,preview] of tile.edges){
   const d=actual?detail.edges.get(k)[actual-1]:preview;if(!d)continue;
   if(domain(a)!==domain(b))borders.coast.push(d);
   else if(intelBoundary(state[a],state[b]))borders.owner.push(d);
   else if(domain(a)==='land'&&grid)borders.land.push(d);
   else if(domain(a)==='water'&&grid===2)borders.water.push(d)
  }
  for(const [key,color,opacity,width] of [['land','#7d969b',.31,.65],['water','#597d8a',.32,.65],['coast','#a5bec3',.66,.85],['owner','#d1dfdc',.83,1.15]])if(borders[key].length)lines.append(path(borders[key].join(''),{fill:'none',stroke:color,'stroke-opacity':opacity,'stroke-width':width}));
  if(old){old.fill.replaceWith(fill);old.water.replaceWith(water);old.lines.replaceWith(lines)}else this.svgDefs.append(water,fill,lines);
  const result={fill,water,lines,level:actual,grid,signature,stateKey,chars:[...water.children,...fill.children,...lines.children].reduce((n,p)=>n+p.getAttribute('d').length,0)};
  this.tileNodes.set(tile.id,result);return result
 }
 drawLabels(box,visible,highlightIds,state,colors,offsets){
  const markers=[],labels=[];
  const pointCopies=pt=>offsets.map(n=>this.screenPoint([pt[0]+n,pt[1]])).filter(([x,y])=>x>14&&x<this.w-14&&y>14&&y<this.h-14);
  const occupied=[];
  const symbol=(site,x,y,kind,value,stroke,stale=false)=>{
   const width=kind==='activity'?Math.max(24,String(value).length*7+14):kind==='mission'?Math.max(18,String(value).length*7+10):15;
   // At low zoom, protect the selected sector and prioritize important operation counters.
   if(this.zoom<3&&site.regionId!==this.selected&&occupied.some(p=>Math.abs(p[0]-x)<22&&Math.abs(p[1]-y)<17))return;
   occupied.push([x,y]);
   const group=node('g',{'data-marker-kind':kind,'data-region-id':site.regionId,opacity:stale?.65:1});
   group.append(node('rect',{x:x-width/2,y:y-7.5,width,height:15,rx:kind==='activity'?3:1,fill:'#13272b',stroke,'stroke-width':1.4,'stroke-dasharray':stale?'2 2':'none'}));
   const t=node('text',{x,y:y+3.4,'text-anchor':'middle','font-size':10,'font-weight':700,fill:stroke});t.textContent=String(value);group.append(t);
   labels.push(group);markers.push({x,y,regionId:site.regionId,siteId:site.id});
  };
  const sites=[...(this.map.sites??[])].sort((a,b)=>Number(b.regionId===this.selected)-Number(a.regionId===this.selected)||Number(!!b.activity?.length)-Number(!!a.activity?.length)||Number(b.objective)-Number(a.objective));
  for(const site of sites){
   const r=this.defs.get(site.regionId);if(!r)continue;
   for(const [x,y] of pointCopies(this.centerOf(r))){
    if(site.activity?.length){
     const n=new Set(site.activity.flatMap(a=>a.commanderIds)).size;
     const active=site.activity.some(a=>a.status==='running');
     const queued=site.activity.every(a=>a.status==='queued');
     const cycle=site.activity.every(a=>a.status==='cycle');
     symbol(site,x,y-23,'activity',(active?'▶ ':queued?'… ':cycle?'· ':'→ ')+n,cycle?'#8fbcab':'#d8c58c');
    }
    if(site.objective)symbol(site,x,y,'mission',site.missionCount||'◇','#e3c38c');
    if(site.city)symbol(site,x-17,y-16,'city','◆','#d4ddcf',site.city.stale);
     if(site.personages?.length)symbol(site,x+19,y-18,'personage','P','#d5b380');
    if(this.zoom>=5&&(site.city||site.regionId===this.selected&&site.objective)){
     const t=node('text',{x,y:y+25,'font-size':10,'text-anchor':'middle',fill:'#e0e5d8',stroke:'#14272a','stroke-width':3,'paint-order':'stroke',opacity:site.city?.stale ? .7 : 1});t.textContent=site.label;labels.push(t)
    }
    if(site.facility){
     const f=site.facility,mark=({refinery:'R','radar-matrix':'D','phase-array':'P','mind-array':'M','special-factory':'F','command-post':'C',relay:'L'})[f.templateId]??'F';
     symbol(site,x+(site.objective?18:0),y+(site.objective?12:0),'facility',mark,f.status==='active'?'#8fbcab':f.status==='building'?'#d7bd85':'#9eaaa6',f.stale);
    }
   }
  }
  if(this.selected&&this.defs.has(this.selected))for(const [x,y] of pointCopies(this.centerOf(this.defs.get(this.selected))))labels.push(node('circle',{cx:x,cy:y,r:12,fill:'none',stroke:'#e2c68b','stroke-width':1.2}));
  this.overlay.replaceChildren(...labels);this.markers=markers;
 }

}
// Mount/reuse one camera across UI renders. Geometry fetches are bound to
// the active campaign; dispose observers, jobs and pending selection on switch.
export class AtlasController{
 constructor({request,onSelect,onError}){
  this.request=request;this.onSelect=onSelect;this.onError=onError;this.generation=0;
  this.host=document.createElement('div');this.host.className='atlas-host';
  this.status=document.createElement('span');this.status.className='muted mono atlas-status';
  this.status.textContent='ATLAS / LOADING';
  this.renderer=new IntelGeoscape(this.host,{onSelect:k=>this.onSelect(k),onError:e=>this.onError(e),onZoom:z=>{this.zoom=z;this.refreshStatus()},onStatus:s=>{this.stats=s;this.refreshStatus()},loadTile:(url,signal)=>this.request(url,signal,this.campaignId)})
 }
 refreshStatus(){
  const s=this.stats;
  this.status.textContent=this.failed?'ATLAS / UNAVAILABLE':!this.renderer.map?'ATLAS / LOADING':`${(this.zoom??1).toFixed(1)}× · LOD ${s?.level??0} · ${s?.tiles??0} tiles${s?.pending?' · '+s.pending+' loading':''}${s?.failed?' · '+s.failed+' retry':''}`
 }
 async open(campaignId,presentation){
  const gen=++this.generation;this.campaignId=campaignId;this.failed=false;
  try{
   const map=await this.request('/api/atlas/earth',undefined,campaignId);
   if(gen!==this.generation)return;
   this.renderer.setMap(map);this.renderer.setZoom(presentation.initialZoom??1);this.renderer.focus(presentation.focusRegionId);
   this.refreshStatus();if(this.pending)this.update(...this.pending)
  }catch(e){if(gen===this.generation){this.failed=true;this.refreshStatus();this.onError(e)}}
 }
 update(data,selected,focus=false,mode='all',language='en'){
  this.pending=[data,selected,focus,mode,language];
  if(!this.renderer.map)return;
  const v=data.view,map=this.renderer.map,defs=this.renderer.defs;
  map.sites=markerSites(data,defs,mode,language);
  const factions=v.governance.directory.map(f=>({id:f.id,color:paletteColor(f.identity?.colorId)??f.campColor}));
  this.renderer.setState({campaignId:data.save.id,revision:v.revision,regions:Object.fromEntries(v.regions.map(r=>[r.regionId,r])),factions},selected);
  if(focus&&selected){if(this.renderer.zoom<4)this.renderer.setZoom(6);this.renderer.focus(selected)}
  this.renderer.resize()
 }
 zoomBy(n){this.renderer.map&&this.renderer.setZoom(this.renderer.zoom*n)}
 fit(){this.renderer.map&&this.renderer.fit()}
 focus(k){if(this.renderer.map&&k){if(this.renderer.zoom<4)this.renderer.setZoom(6);this.renderer.focus(k)}}
 grid(){this.renderer.setGrid(!this.renderer.grid)}
 dispose(){this.generation++;this.renderer.suspend();this.renderer.observer.disconnect();this.host.remove();this.status.remove();this.pending=null}
}
