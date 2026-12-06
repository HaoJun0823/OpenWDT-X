import {callsignText} from '../core/identity-catalog.mjs';
import {requireThat as check,shape,int,clone,own} from '../core/v2/model.mjs';

export const reviewCategories=['all','battle','territory','command','diplomacy','facility','campaign','other'];
function category(type){
 if(type==='battle.settled')return 'battle';
 if(type.startsWith('region.')||type==='city.integrity_changed'||type.startsWith('strategic.control_')||type==='strategic.network_changed')return 'territory';
 if(type.startsWith('personage.')||type.startsWith('mission.')||type.startsWith('actor.')||type.startsWith('squad.')||type.startsWith('invitation.'))return 'command';
 if(type.startsWith('camp.')||type.startsWith('faction.'))return 'diplomacy';
 if(type.startsWith('facility.'))return 'facility';
 if(type.startsWith('campaign.'))return 'campaign';
 return 'other'
}
// All rows must come through the kernel's role-specific historical audience.
// A forward-only cache would miss retroactive public disclosures.
export function visibleHistory(kernel,actorId,pack=null){
 const rows=[];let after=0;
 for(;;){
  const page=kernel.playerHistory(actorId,{after,limit:500});
  for(const e of page.items){check(int(e.sequence,after+1),'Nonmonotonic projected history','INVALID_STATE');const p=e.payload,n=pack?.commanders?.commanders.find(n=>n.actorId===p.actorId);if(typeof p.callsign==='string'&&(n||p.callsignParts)){const localized=Object.fromEntries(['zh-CN','en'].map(locale=>[locale,callsignText(p.callsignParts,locale)??n?.callsign[locale]??p.callsign]));rows.push({...e,payload:{...p,callsignLocalized:localized}})}else rows.push(e);after=e.sequence}
  if(page.next===null)return rows;
  check(page.items.length>0&&page.next===after,'Invalid history pagination','INVALID_STATE')
 }
}
export function reviewPage(rows,query={}){
 shape(query,[],['before','limit','category','search']);
 const before=query.before??null,limit=query.limit??50,kind=query.category??'all',search=query.search??'';
 check((before===null||int(before,1))&&int(limit,1,100)&&reviewCategories.includes(kind)&&typeof search==='string'&&search.length<=120,'Invalid review query');
 const needle=search.trim().toLowerCase(),matches=e=>(kind==='all'||category(e.type)===kind)&&(!needle||[e.type,String(e.tick),...Object.values(e.payload).flatMap(v=>v&&typeof v==='object'&&!Array.isArray(v)?Object.values(v):[v]).flat(1).filter(v=>typeof v==='string'||typeof v==='number').map(String)].some(v=>v.toLowerCase().includes(needle)));
 const result=[];let total=0,older=false;
 for(let i=rows.length-1;i>=0;i--){
  const e=rows[i];if(!matches(e))continue;total++;
  if(before!==null&&e.sequence>=before)continue;
  if(result.length<limit)result.push({...e,category:category(e.type)});
  else older=true
 }
 return {items:clone(result),nextBefore:older?result.at(-1).sequence:null,total}
}
function battleStats(rows){
 const result={settled:0,win:0,loss:0,draw:0,absoluteWP:0,captures:0,worldApplied:0,withoutWorldEffect:0};
 for(const b of rows){
  result.settled++;result[b.outcome]++;
  result.absoluteWP+=Math.abs(b.appliedWP);
  result.captures+=Number(b.captured===true);
  result.worldApplied+=Number(b.worldApplied===true);
  result.withoutWorldEffect+=Number(b.worldApplied!==true)
 }
 return result
}
export function campaignReport(view,presentation){
 const a=view.commander,personal=view.personalBattles.filter(b=>b.actorId===a.id),proxy=view.personalBattles.filter(b=>b.actorId!==a.id&&b.proxyOf===a.id);
 const known=new Map(view.regions.map(r=>[r.regionId,r]));
 const objectives=presentation.objectives.map(regionId=>{
  const r=known.get(regionId);
  // An unknown region must not be counted as unowned or an achieved objective.
  // Observation is not an authoritative objective completion flag.
  if(!r||r.level===0||!own(r,'ownerFactionId'))return {regionId,intel:'unknown'};
  return {regionId,intel:r.stale?'stale':'current',ownerFactionId:r.ownerFactionId,observedAt:r.observedAt}
 });
 return clone({tick:view.tick,revision:view.revision,campaignStatus:view.status,outcome:view.outcome,
  commander:{id:a.id,name:a.name,callsign:a.callsign,...(a.callsignParts?{callsignParts:a.callsignParts}:{}),status:a.status,rankId:a.rankId,experience:a.experience,funds:a.funds,factionId:a.factionId,proxyCount:a.proxies.length},
  personal:battleStats(personal),proxy:battleStats(proxy),activeDeployments:view.activeBattles.length,
  objectives,soloMultiplier:view.policy.soloMultiplier})
}

// Read-only dispatch summaries, deliberately excluding routine commands and duplicate
// capture messages. Authorization is performed by visibleHistory before this helper.
const dispatchTypes=new Set([
 'battle.settled','region.owner_changed','region.ownership_batch_changed','region.occupied',
 'city.integrity_changed','facility.completed','facility.destroyed','facility.disabled','facility.restored',
 'strategic.disclosed','strategic.control_started','strategic.control_ended','strategic.network_changed',
 'camp.relation_changed','camp.created','faction.created','faction.camp_changed','faction.terminated',
 'actor.promoted','actor.recovery_started','actor.recovered','actor.out','campaign.finished','mission.closed','mission.expired','personage.changed'
]);
export function dispatchFeed(rows){
 const relevant=rows.filter(r=>dispatchTypes.has(r.type));
 return {total:relevant.length,items:relevant.slice(-120).reverse().map(r=>({...clone(r),category:category(r.type)}))}
}
