import {paletteColor} from '../../packages/core/identity-catalog.mjs';
import {Geoscape} from '../web/geoscape.mjs';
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
 update(data,selected,focus=false){
  this.pending=[data,selected,focus];
  if(!this.renderer.map)return;
  const v=data.view,map=this.renderer.map,defs=this.renderer.defs;
  const markerIds=new Set([...data.presentation.objectives,...v.missions.map(m=>m.regionId)]);
  const knownFacilities=new Map(v.regions.filter(r=>r.level===2&&r.facility).map(r=>[r.regionId,{...r.facility,stale:r.stale}]));
  for(const f of v.ownedFacilities)knownFacilities.set(f.regionId,{...f,stale:false});
  // A facility never acquires a new location from a UI marker. Use authoritative regionId.
  map.sites=[...new Set([...markerIds,...knownFacilities.keys()])].map(k=>defs.get(k)).filter(Boolean).map(r=>({
   id:r.id,regionId:r.id,lat:r.lat,lon:r.lon,regionMarker:true,facility:knownFacilities.get(r.id)??null,objective:markerIds.has(r.id)
  }));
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
