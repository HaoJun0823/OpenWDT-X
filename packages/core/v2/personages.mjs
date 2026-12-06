import {requireThat as check,shape,id,int,record,text,own,get,clone,digest,pair} from './model.mjs';
export const personageEvents=['personage.changed'];
const live=(s,k)=>k!==null&&own(s.factions,k)&&s.factions[k].status!=='terminated';
const relation=(s,a,b)=>a===b?'cooperative':s.relations[pair(a,b)];
const loc=v=>{shape(v,['zh-CN','en']);check(Object.values(v).every(x=>text(x,1000)),'Invalid personage text')};
const site=(w,k)=>w.sites.find(x=>x.id===k);
const effect=(s,factionId,key)=>Object.values(s.personages??{}).filter(p=>p.factionId===factionId&&p.status==='active'&&live(s,factionId)&&s.regions[p.regionId]?.ownerFactionId===factionId).reduce((n,p)=>n+p.effects[key],0);
export const personageIncomeBps=(s,f)=>effect(s,f,'facilityIncomeBps');
export const personageCapacity=(s,f)=>effect(s,f,'simulationCapacity');
export function validatePersonages(def,map){
 const p=def.personages;if(!p)return;
 check(def.war&&def.governance&&def.strategic,'Personages require strategic governance and war');
 shape(p,['rescueTemplateId','rescueTTL','people']);
 check(id(p.rescueTemplateId)&&int(p.rescueTTL,1,100)&&def.war.templates.some(t=>t.id===p.rescueTemplateId&&!t.allowBot),'Invalid rescue policy');
 check(Array.isArray(p.people)&&p.people.length<=64,'Invalid personage list');
 const seen=new Set(),factions=new Set(def.initial.factions.map(f=>f.id));
 for(const n of p.people){
  shape(n,['id','name','role','biography','factionId','siteId','effects']);
  check(id(n.id)&&!seen.has(n.id)&&!def.initial.actors.some(a=>a.id===n.id)&&factions.has(n.factionId),'Invalid personage identity');seen.add(n.id);
  loc(n.name);loc(n.role);loc(n.biography);
  const x=site(def.war,n.siteId);
  check(x&&map.regions.some(r=>r.id===x.regionId&&r.domain==='land')&&def.initial.owners[x.regionId]===n.factionId,'Personage must start at an owned land site');
  shape(n.effects,['facilityIncomeBps','simulationCapacity']);
  check(int(n.effects.facilityIncomeBps,0,10000)&&int(n.effects.simulationCapacity,0,10),'Invalid personage effect');
 }
}
function opening(def){
 return Object.fromEntries(def.personages.people.map(n=>[n.id,{id:n.id,factionId:n.factionId,siteId:n.siteId,regionId:site(def.war,n.siteId).regionId,status:'active',holderFactionId:null,rescue:null,effects:clone(n.effects)}]))
}
export function initializePersonages(s,def){if(def.personages)s.personages=opening(def)}
function change(ctx,p,reason,patch){
 const before=clone(p);Object.assign(p,patch);
 if(digest(before)!==digest(p))ctx.emit('personage.changed',{personageId:p.id,factionId:p.factionId,fromFactionId:before.factionId,holderFactionId:p.holderFactionId,regionId:p.regionId,status:p.status,reason,before,after:clone(p)})
}
const requirePerson=(ctx,k)=>{check(ctx.p&&ctx.s.personages,'Personages unavailable','CONFLICT');return get(ctx.s.personages,k,'Personage')};
function safeSite(ctx,f,k){
 const x=site(ctx.w,k);check(live(ctx.s,f)&&x&&ctx.s.regions[x.regionId]?.ownerFactionId===f&&ctx.map.regions.some(r=>r.id===x.regionId&&r.domain==='land'),'Destination must be an owned land site','CONFLICT');return x
}
function fields(a,keys){shape(a,keys);check(keys.every(k=>id(a[k])),'Invalid personage action IDs')}
export const personageCommands={
 'personage.transfer':{rule:false,validate:a=>fields(a,['factionId','personageId','destinationFactionId','siteId']),execute:(ctx,a)=>{
  const p=requirePerson(ctx,a.personageId),s=ctx.s;
  check(!s.war.paused&&p.factionId===a.factionId&&p.status==='active'&&s.regions[p.regionId].ownerFactionId===p.factionId&&live(s,p.factionId),'Personage cannot transfer','CONFLICT');
  const x=safeSite(ctx,a.destinationFactionId,a.siteId);
  check(relation(s,s.factions[a.factionId].campId,s.factions[a.destinationFactionId].campId)==='cooperative','Transfer requires cooperation','FORBIDDEN');
  check(p.siteId!==x.id||p.factionId!==a.destinationFactionId,'Personage already at destination','CONFLICT');
  change(ctx,p,'transferred',{factionId:a.destinationFactionId,siteId:x.id,regionId:x.regionId,status:'active',holderFactionId:null,rescue:null})
 }},
 'personage.rescue':{rule:false,validate:a=>fields(a,['factionId','personageId','destinationSiteId','missionId']),execute:(ctx,a)=>{
  const p=requirePerson(ctx,a.personageId);
  check(!ctx.s.war.paused&&live(ctx.s,a.factionId)&&p.factionId===a.factionId&&p.status!=='active'&&!p.rescue,'Personage rescue unavailable','CONFLICT');
  safeSite(ctx,a.factionId,a.destinationSiteId);
  ctx.perform({type:'mission.publish',args:{missionId:a.missionId,templateId:ctx.p.rescueTemplateId,target:{kind:'site',siteId:p.siteId},factionIds:[a.factionId],ttl:ctx.p.rescueTTL,maxCompletions:1}});
  change(ctx,p,'rescue_published',{rescue:{missionId:a.missionId,destinationSiteId:a.destinationSiteId}})
 }}
};
export function reconcilePersonages(ctx,event=null){
 if(!ctx.p)return;
 const s=ctx.s;
 for(const p of Object.values(s.personages)){
  if(event?.type==='faction.terminated'&&event.payload.factionId===p.factionId&&live(s,event.payload.successorFactionId))change(ctx,p,'affiliation_inherited',{factionId:event.payload.successorFactionId,rescue:null});
  // A successful, still-valid tactical result returns the person to the
  // approved owned destination. Stale/lost matches never release them.
  if(event?.type==='battle.settled'&&p.rescue?.missionId===event.payload.missionId&&event.payload.outcome==='win'&&event.payload.worldApplied&&event.payload.factionId===p.factionId&&p.status!=='active'){
   const x=site(ctx.w,p.rescue.destinationSiteId);
   if(live(s,p.factionId)&&s.regions[x.regionId].ownerFactionId===p.factionId){
    change(ctx,p,'rescued',{siteId:x.id,regionId:x.regionId,status:'active',holderFactionId:null,rescue:null});continue
   }
  }
  const owner=s.regions[p.regionId].ownerFactionId,own=owner===p.factionId&&live(s,p.factionId);
  const status=own?'active':owner===null?'missing':'captured',holderFactionId=status==='captured'?owner:null;
  if(status!==p.status||holderFactionId!==p.holderFactionId)change(ctx,p,status==='active'?'recovered':status,{status,holderFactionId,rescue:status==='active'?null:p.rescue});
  // A completion is handled at battle.settled, not mission.completed (which precedes it).
  if(p.rescue){
   const m=s.war.missions[p.rescue.missionId];
   if(!m||['expired','closed'].includes(m.status)||m.status==='completed'&&event?.type==='battle.settled')change(ctx,p,'rescue_closed',{rescue:null})
  }
 }
}
export function assertPersonages(s,def){
 if(!def.personages){check(!own(s,'personages'),'Unexpected personage state','INVALID_STATE');return}
 check(record(s.personages),'Missing personages','INVALID_STATE');
 const rows=opening(def);
 for(const e of s.history)if(e.type==='personage.changed'){
  const p=e.payload;check(own(rows,p.personageId)&&digest(rows[p.personageId])===digest(p.before)&&p.after?.id===p.personageId,'Personage history mismatch','INVALID_STATE');rows[p.personageId]=clone(p.after)
 }
 check(digest(rows)===digest(s.personages),'Personage state/history mismatch','INVALID_STATE');
 for(const p of Object.values(rows)){
  shape(p,['id','factionId','siteId','regionId','status','holderFactionId','rescue','effects']);
  const n=def.personages.people.find(x=>x.id===p.id),x=site(def.war,p.siteId),owner=s.regions[p.regionId]?.ownerFactionId;
  check(n&&x?.regionId===p.regionId&&own(s.factions,p.factionId)&&digest(n.effects)===digest(p.effects),'Invalid saved personage','INVALID_STATE');
  const active=owner===p.factionId&&live(s,p.factionId);
  check(p.status===(active?'active':owner===null?'missing':'captured')&&p.holderFactionId===(p.status==='captured'?owner:null),'Personage control mismatch','INVALID_STATE');
  if(p.rescue){
   shape(p.rescue,['missionId','destinationSiteId']);const m=s.war.missions[p.rescue.missionId];
   check(!active&&m?.status==='open'&&m.templateId===def.personages.rescueTemplateId&&m.target.siteId===p.siteId&&m.factionIds.includes(p.factionId)&&site(def.war,p.rescue.destinationSiteId),'Invalid rescue mission','INVALID_STATE')
  }
 }
}
export function personageView(s,def,factionId){
 if(!def.personages||!live(s,factionId))return [];
 const camp=s.factions[factionId].campId;
 return Object.values(s.personages).filter(p=>p.factionId===factionId||p.holderFactionId===factionId||live(s,p.factionId)&&relation(s,camp,s.factions[p.factionId].campId)==='cooperative').map(p=>{
  const n=def.personages.people.find(x=>x.id===p.id);
  return {...clone(p),name:clone(n.name),role:clone(n.role),biography:clone(n.biography)}
 })
}
