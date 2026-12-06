import {personageCapacity} from './personages.mjs';
// Optional strategic closure. No scenario IDs or tactical backend commands.
// Routes, charged effects, puppet slots, capacity and secret permissions are
// authored data; all consequential changes reuse existing transactions.
import {requireThat as check,shape,id,int,record,own,get,unique,clone,pair,digest,isPuppetSlot,refreshCampStatus} from './model.mjs';
import {strategicFacilityEffects} from './facilities.mjs';
import {spendFunds} from './economy.mjs';

export const strategicEvents=['strategic.route_granted','strategic.route_closed','strategic.operation_opened','strategic.operation_closed','strategic.control_started','strategic.control_ended','strategic.network_changed','strategic.clearance_granted','strategic.clearance_revoked','strategic.disclosed'];
const at=(o,k,v=null)=>own(o,k)?o[k]:v;
const live=(s,k)=>id(k)&&own(s.factions,k)&&s.factions[k].status!=='terminated';
const relation=(s,a,b)=>a===b?'cooperative':s.relations[pair(a,b)]??'neutral';
const hostile=(s,a,b)=>live(s,a)&&live(s,b)&&relation(s,s.factions[a].campId,s.factions[b].campId)==='hostile';
const sorted=o=>Object.values(o).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const identifier=v=>check(id(v),'Invalid identifier');
const nullableId=v=>{if(v!==null)identifier(v)};
const positive=v=>check(int(v,1,1000000),'Invalid positive integer');
const list=(v,fn,max=5000)=>check(Array.isArray(v)&&v.length>0&&v.length<=max&&new Set(v).size===v.length&&v.every(fn),'Invalid reference list');
const route=(x,k)=>x.routes.find(r=>r.id===k);
const ability=(x,k)=>x.abilities.find(r=>r.abilityId===k);
const puppetSlots=x=>[...new Set(x.abilities.filter(a=>a.kind==='control').flatMap(a=>Object.values(a.puppetByArsenal)))].sort();
const requireModule=ctx=>{check(ctx.x,'Strategic module not enabled','CONFLICT');return ctx.x};
const activeFacility=(s,k,f)=>{const a=at(s.facilities.instances,k);return !!a&&a.status==='active'&&a.ownerFactionId===f&&live(s,f)&&s.regions[a.regionId].ownerFactionId===f};
const controlled=(s,f,r)=>live(s,f)&&s.regions[r]?.ownerFactionId===f;
function frontPolicy(p,def,domains){
 check(int(p.targetWP,1,1000000)&&int(p.ttl,1,1000000),'Invalid operation balance');
 for(const k of ['attackTemplateId','defenseTemplateId']){
  const t=def.war.templates.find(t=>t.id===p[k]),profile=t&&def.war.profiles.find(v=>v.id===t.profileId);
  check(t&&t.contribution.win>0&&domains.every(d=>profile.domains.includes(d)),'Invalid operation battle template');
  check(!def.strategic.secretTemplates.some(v=>v.templateId===t.id),'Secret template cannot be used for a public front')
 }
}
export function validateStrategic(x,def,map){
 check(def.governance&&def.director&&def.facilities&&def.economy&&def.war,'Strategic closure requires governance and director');
 shape(x,['maxOperations','maxGrants','maxControls','baseSimulationCapacity','routes','abilities','secretTemplates','initialClearances']);
 for(const k of ['maxOperations','maxGrants','maxControls'])check(int(x[k],1,10000),'Invalid strategic record cap');
 check(int(x.baseSimulationCapacity,1,def.war.limits.simulationsPerTick),'Invalid base simulation capacity');
 const regions=new Map(map.regions.map(r=>[r.id,r])),factions=new Map(def.initial.factions.map(f=>[f.id,f]));
 const relayIds=new Set(def.facilities.templates.flatMap(t=>t.effects.filter(e=>e.type==='relay').map(e=>e.capabilityId)));
 const abilityIds=new Set(def.facilities.templates.flatMap(t=>t.effects.filter(e=>e.type==='ability').map(e=>e.abilityId)));
 check(Array.isArray(x.secretTemplates)&&x.secretTemplates.length<=128,'Invalid secret template list');
 const secrets=new Set();
 for(const q of x.secretTemplates){
  shape(q,['templateId','allowProxy']);check(def.war.templates.some(t=>t.id===q.templateId)&&!secrets.has(q.templateId)&&typeof q.allowProxy==='boolean','Invalid secret template');secrets.add(q.templateId)
 }
 check(def.director.fronts.policies.every(p=>!secrets.has(p.attackTemplateId)&&!secrets.has(p.defenseTemplateId)),'Secret templates cannot generate ordinary fronts');
 const rs=unique(x.routes,'route policy',128);
 for(const r of Object.values(rs)){
  shape(r,['id','originRegionIds','targetRegionIds','domain','maxDistance','relayId','cost','targetWP','ttl','attackTemplateId','defenseTemplateId']);
  check(['land','water'].includes(r.domain)&&int(r.maxDistance,2,5000)&&int(r.cost,0,1e9)&&(r.relayId===null||relayIds.has(r.relayId)),'Invalid route policy');
  list(r.originRegionIds,k=>regions.has(k));list(r.targetRegionIds,k=>regions.get(k)?.domain===r.domain);
  frontPolicy(r,def,[r.domain])
 }
 check(Array.isArray(x.abilities)&&x.abilities.length<=128,'Invalid strategic abilities');
 const seen=new Set();
 for(const a of x.abilities){
  check(record(a)&&abilityIds.has(a.abilityId)&&!seen.has(a.abilityId),'Invalid charged effect');seen.add(a.abilityId);
  if(a.kind==='route'){
   shape(a,['abilityId','kind','routeId','ttl','discount']);
   check(own(rs,a.routeId)&&int(a.ttl,1,1000000)&&int(a.discount,1,rs[a.routeId].cost),'Invalid route discount')
  }else{
   shape(a,['abilityId','kind','targetRegionIds','puppetByArsenal','maxActivePerFacility','liberation']);
   check(a.kind==='control'&&int(a.maxActivePerFacility,1,128)&&record(a.puppetByArsenal),'Invalid control policy');
   list(a.targetRegionIds,k=>regions.has(k));
   const slots=new Set();
   for(const [arsenal,k] of Object.entries(a.puppetByArsenal)){
    const f=factions.get(k);
    check(def.config.arsenals.includes(arsenal)&&f?.arsenalId===arsenal&&!slots.has(k)&&!def.initial.actors.some(v=>v.factionId===k)&&!Object.values(def.initial.owners).includes(k)&&f.funds===0,'Control slots must be authored empty factions with matching arsenal');
    slots.add(k)
   }
   check(slots.size>0,'Missing control slots');
   shape(a.liberation,['targetWP','ttl','attackTemplateId','defenseTemplateId','alternateFactionIds']);
   const alternates=a.liberation.alternateFactionIds;
   check(Array.isArray(alternates)&&new Set(alternates).size===alternates.length&&alternates.every(k=>factions.has(k)&&!slots.has(k)),'Invalid alternate liberators');
   frontPolicy(a.liberation,def,[...new Set(a.targetRegionIds.map(k=>regions.get(k).domain))])
  }
 }
 check(Array.isArray(x.initialClearances)&&new Set(x.initialClearances).size===x.initialClearances.length&&x.initialClearances.every(k=>{const a=def.initial.actors.find(v=>v.id===k);return a&&a.factionId!==null&&!(a.proxyOf??null)}),'Invalid initial clearance')
}
export function initialStrategic(x,s){
 return {puppetSlots:puppetSlots(x),nextGrant:0,nextControl:0,operations:{},grants:{},controls:{},clearances:Object.fromEntries(x.initialClearances.map(k=>[k,{actorId:k,factionId:s.actors[k].factionId,campId:s.factions[s.actors[k].factionId].campId}])),disclosures:{},audiences:{}}
}
function clearanceValid(s,c){
 const a=s.actors[c.actorId];return a?.status==='normal'&&a.proxyOf===null&&a.factionId===c.factionId&&live(s,c.factionId)&&s.factions[c.factionId].campId===c.campId
}
export function isCleared(s,actorId){
 const c=s.strategic&&at(s.strategic.clearances,actorId);return !!c&&clearanceValid(s,c)
}
export function secretMissionPolicy(ctx,templateId,target){
 const p=ctx.x?.secretTemplates.find(v=>v.templateId===templateId);
 if(!p)return null;
 check(target.kind==='site','Restricted missions must use explicit site objectives');
 return {allowProxy:p.allowProxy}
}
export function secretEligible(s,m,a){
 if(!m.secret)return true;
 if(!a||a.status!=='normal')return false;
 return a.proxyOf===null?isCleared(s,a.id):m.secret.allowProxy&&isCleared(s,a.proxyOf)
}
export function canRecruitCleared(ctx,actorId){return !ctx.x||!isCleared(ctx.s,actorId)}
export function effectiveFaction(s,a,m){return a.factionId??m.beneficiaryFactionId}
export function simulationCapacity(ctx,factionId){
 if(!ctx.x)return ctx.w.limits.simulationsPerTick;
 if(!live(ctx.s,factionId))return 0;
 return Math.min(ctx.w.limits.simulationsPerTick,ctx.x.baseSimulationCapacity+personageCapacity(ctx.s,factionId)+strategicFacilityEffects(ctx.s,ctx.f,ctx.map,factionId).commandCapacity)
}
function routeDistance(map,from,to,max){
 const adjacency=new Map(map.regions.map(r=>[r.id,r.neighbors])),seen=new Set([from]);
 let frontier=[from];
 for(let d=1;d<=max&&frontier.length;d++){
  const next=[];
  for(const k of frontier)for(const n of adjacency.get(k)??[])if(!seen.has(n)){
   if(n===to)return d;seen.add(n);next.push(n)
  }
  frontier=next
 }
 return from===to?0:null
}
function routeValid(ctx,r,f,origin,target,{requireRemote=true}={}){
 const {s,map}=ctx;
 if(!r||!controlled(s,f,origin)||!r.originRegionIds.includes(origin)||!r.targetRegionIds.includes(target)||!hostile(s,f,s.regions[target]?.ownerFactionId))return false;
 const distance=routeDistance(map,origin,target,r.maxDistance);
 if(distance===null||distance<2)return false;
 if(requireRemote&&map.regions.find(v=>v.id===target).neighbors.some(k=>controlled(s,f,k)))return false;
 return r.relayId===null||strategicFacilityEffects(s,ctx.f,map,f).relays.includes(r.relayId)
}
function grantValid(ctx,g){
 const {s,x}=ctx;
 return s.status==='active'&&g.expiresAt>s.tick&&activeFacility(s,g.facilityId,g.factionId)&&s.factions[g.factionId].campId===g.campId&&s.regions[g.targetRegionId].ownerFactionId===g.defenderFactionId&&routeValid(ctx,route(x,g.routeId),g.factionId,g.originRegionId,g.targetRegionId)
}
function closeGrant(ctx,g,reason,status='closed'){
 g.status=status;g.closedAt=ctx.s.tick;g.reason=reason;ctx.emit('strategic.route_closed',{grantId:g.id,factionId:g.factionId,regionId:g.targetRegionId,reason,status})
}
function networkOnline(s,c){
 return c.status==='controlled'&&activeFacility(s,c.facilityId,c.controllerFactionId)&&live(s,c.puppetFactionId)&&s.factions[c.controllerFactionId].campId===c.controllerCampId&&s.factions[c.puppetFactionId].campId===c.controllerCampId
}
function operationValid(ctx,o){
 const {s,x}=ctx,c=s.war.contests[o.id];
 if(s.status!=='active'||c?.status!=='open'||s.regions[o.targetRegionId].ownerFactionId!==o.defenderFactionId||!controlled(s,o.factionId,o.originRegionId)||!hostile(s,o.factionId,o.defenderFactionId)||s.factions[o.factionId].campId!==o.campId)return false;
 if(o.kind==='remote'){
  const r=route(x,o.policyId);return r&&routeValid(ctx,r,o.factionId,o.originRegionId,o.targetRegionId,{requireRemote:false})
 }
 // A liberation already opened remains a legitimate attack even if the
 // source network subsequently comes back online.
 return ctx.map.regions.find(r=>r.id===o.targetRegionId).neighbors.includes(o.originRegionId)
}
export function reconcileStrategic(ctx){
 if(!ctx.x)return;
 const {s}=ctx,z=s.strategic;
 refreshCampStatus(s);
 for(const [k,c] of Object.entries(z.clearances))if(!clearanceValid(s,c)){
  delete z.clearances[k];ctx.emit('strategic.clearance_revoked',{actorId:k,factionId:c.factionId,reason:'authorization_changed'})
 }
 for(const g of sorted(z.grants))if(g.status==='open'&&!grantValid(ctx,g))closeGrant(ctx,g,'authorization_or_expiry');
 for(const c of sorted(z.controls))if(c.status==='controlled'){
  if(s.regions[c.regionId].ownerFactionId!==c.puppetFactionId){
   c.status='ended';c.endedAt=s.tick;c.networkOnline=false;
   ctx.emit('strategic.control_ended',{controlId:c.id,regionId:c.regionId,originalFactionId:c.originalFactionId,puppetFactionId:c.puppetFactionId,factionId:s.regions[c.regionId].ownerFactionId})
  }else{
   const online=networkOnline(s,c);
   if(online!==c.networkOnline){c.networkOnline=online;ctx.emit('strategic.network_changed',{controlId:c.id,facilityId:c.facilityId,regionId:c.regionId,factionId:c.controllerFactionId,online})}
  }
 }
 for(const o of sorted(z.operations))if(o.status==='open'&&!operationValid(ctx,o)){
  o.status='closed';o.closedAt=s.tick;o.reason='operation_ended';
  // Mark closed first: nested command reconciliation must not recurse.
  if(s.status==='active'&&s.war.contests[o.id]?.status==='open'&&s.war.contests[o.id].expiresAt>s.tick)ctx.perform({type:'contest.close',args:{contestId:o.id,reason:'strategic_route_ended'}});
  ctx.emit('strategic.operation_closed',{operationId:o.id,factionId:o.factionId,regionId:o.targetRegionId,reason:o.reason})
 }
}
function openFront(ctx,o,p){
 const {s,x}=ctx,rows=s.strategic.operations;
 check(!own(rows,o.id)&&Object.keys(rows).length<x.maxOperations,'Operation capacity conflict','CONFLICT');
 check(o.id.length<=80,'Operation ID too long');
 const attackId=o.id+'-attack',defenseId=o.id+'-defense';
 ctx.perform({type:'contest.open',args:{contestId:o.id,regionId:o.targetRegionId,attackerFactionId:o.factionId,target:p.targetWP,progress:0,ttl:p.ttl}});
 for(const [side,missionId,templateId,factionId] of [
  ['attack',attackId,p.attackTemplateId,o.factionId],
  ['defense',defenseId,p.defenseTemplateId,o.defenderFactionId]
 ])ctx.perform({type:'mission.publish',args:{missionId,templateId,target:{kind:'contest',contestId:o.id,side},factionIds:[factionId],ttl:p.ttl,maxCompletions:p.targetWP}});
 rows[o.id]={...o,attackId,defenseId,openedAt:s.tick,status:'open',closedAt:null,reason:null};
 ctx.emit('strategic.operation_opened',{operationId:o.id,kind:o.kind,factionId:o.factionId,regionId:o.targetRegionId,cost:o.cost})
}
export function activateStrategic(ctx,x,facility,effect,targetRegionId){
 const p=ctx.x&&ability(ctx.x,effect.abilityId);if(!p)return;
 const {s}=ctx,z=s.strategic,f=facility.ownerFactionId,owner=s.regions[targetRegionId].ownerFactionId;
 if(p.kind==='route'){
  const r=route(ctx.x,p.routeId);
  check(routeValid(ctx,r,f,facility.regionId,targetRegionId),'Charged route unavailable','CONFLICT');
  check(Object.keys(z.grants).length<ctx.x.maxGrants&&!Object.values(z.grants).some(g=>g.status==='open'&&g.facilityId===facility.id),'Route grant capacity conflict','CONFLICT');
  const k='route-grant-'+(++z.nextGrant);
  z.grants[k]={id:k,facilityId:facility.id,abilityId:p.abilityId,routeId:r.id,factionId:f,campId:s.factions[f].campId,originRegionId:facility.regionId,targetRegionId,defenderFactionId:owner,discount:p.discount,openedAt:s.tick,expiresAt:s.tick+p.ttl,status:'open',closedAt:null,reason:null};
  ctx.emit('strategic.route_granted',{grantId:k,facilityId:facility.id,factionId:f,regionId:targetRegionId,discount:p.discount,expiresAt:s.tick+p.ttl})
 }else{
  check(hostile(s,f,owner)&&p.targetRegionIds.includes(targetRegionId),'Control target unavailable','CONFLICT');
  const puppet=at(p.puppetByArsenal,s.factions[owner].arsenalId);
  check(live(s,puppet)&&s.factions[puppet].campId===s.factions[f].campId&&s.factions[puppet].arsenalId===s.factions[owner].arsenalId&&puppet!==f,'No compatible puppet slot','CONFLICT');
  check(Object.keys(z.controls).length<ctx.x.maxControls&&Object.values(z.controls).filter(c=>c.status==='controlled'&&c.facilityId===facility.id).length<p.maxActivePerFacility&&!Object.values(z.controls).some(c=>c.status==='controlled'&&c.regionId===targetRegionId),'Control capacity conflict','CONFLICT');
  const k='control-'+(++z.nextControl),c={id:k,abilityId:p.abilityId,facilityId:facility.id,controllerFactionId:f,controllerCampId:s.factions[f].campId,regionId:targetRegionId,originalFactionId:owner,puppetFactionId:puppet,openedAt:s.tick,status:'controlled',networkOnline:true,endedAt:null};
  // No transfer of the victim faction's treasury, people, army identity
  // or personal assets. The common ownership path handles invalidation.
  ctx.perform({type:'region.set_owner',args:{regionId:targetRegionId,factionId:puppet,reason:'strategic_control'}});
  z.controls[k]=c;ctx.emit('strategic.control_started',{controlId:k,facilityId:facility.id,regionId:targetRegionId,originalFactionId:owner,puppetFactionId:puppet,factionId:f})
 }
}
export const strategicCommands={
 'strategic.open_operation':{validate:a=>{
  shape(a,['operationId','policyId','factionId','originRegionId','targetRegionId','grantId']);for(const k of ['operationId','policyId','factionId','originRegionId','targetRegionId'])identifier(a[k]);nullableId(a.grantId)
 },execute:(ctx,a)=>{
  const x=requireModule(ctx),s=ctx.s,r=route(x,a.policyId);
  check(routeValid(ctx,r,a.factionId,a.originRegionId,a.targetRegionId),'Strategic route unavailable','CONFLICT');
  let cost=r.cost,g=null;
  if(a.grantId!==null){
   g=get(s.strategic.grants,a.grantId,'Route grant');
   check(g.status==='open'&&grantValid(ctx,g)&&g.routeId===r.id&&g.factionId===a.factionId&&g.originRegionId===a.originRegionId&&g.targetRegionId===a.targetRegionId,'Route grant unavailable','FORBIDDEN');
   cost-=g.discount
  }
  spendFunds(ctx,'faction',a.factionId,cost,'strategic_operation',a.operationId);
  openFront(ctx,{id:a.operationId,kind:'remote',policyId:r.id,controlId:null,factionId:a.factionId,campId:s.factions[a.factionId].campId,originRegionId:a.originRegionId,targetRegionId:a.targetRegionId,defenderFactionId:s.regions[a.targetRegionId].ownerFactionId,grantId:a.grantId,cost},r);
  if(g)closeGrant(ctx,g,'used','used')
 }},
 'strategic.open_liberation':{validate:a=>{
  shape(a,['operationId','controlId','factionId','originRegionId']);for(const v of Object.values(a))identifier(v)
 },execute:(ctx,a)=>{
  const x=requireModule(ctx),{s,map}=ctx,c=get(s.strategic.controls,a.controlId,'Control record'),p=ability(x,c.abilityId);
  check(c.status==='controlled'&&!c.networkOnline&&controlled(s,a.factionId,a.originRegionId)&&hostile(s,a.factionId,c.puppetFactionId)&&map.regions.find(r=>r.id===c.regionId).neighbors.includes(a.originRegionId),'Liberation unavailable','CONFLICT');
  check(a.factionId===c.originalFactionId||p.liberation.alternateFactionIds.includes(a.factionId),'Liberation beneficiary unavailable','FORBIDDEN');
  openFront(ctx,{id:a.operationId,kind:'liberation',policyId:c.abilityId,controlId:c.id,factionId:a.factionId,campId:s.factions[a.factionId].campId,originRegionId:a.originRegionId,targetRegionId:c.regionId,defenderFactionId:c.puppetFactionId,grantId:null,cost:0},p.liberation)
 }},
 'strategic.grant_clearance':{validate:a=>{shape(a,['actorId','factionId']);identifier(a.actorId);identifier(a.factionId)},execute:(ctx,a)=>{
  requireModule(ctx);const s=ctx.s;check(live(s,a.factionId),'Clearance faction unavailable','CONFLICT');
  const c={actorId:a.actorId,factionId:a.factionId,campId:s.factions[a.factionId].campId};
  check(clearanceValid(s,c)&&!own(s.strategic.clearances,a.actorId),'Clearance unavailable','FORBIDDEN');
  s.strategic.clearances[a.actorId]=c;ctx.emit('strategic.clearance_granted',c)
 }},
 'strategic.revoke_clearance':{validate:a=>{shape(a,['actorId']);identifier(a.actorId)},execute:(ctx,a)=>{
  requireModule(ctx);const c=get(ctx.s.strategic.clearances,a.actorId,'Clearance');delete ctx.s.strategic.clearances[a.actorId];ctx.emit('strategic.clearance_revoked',{actorId:a.actorId,factionId:c.factionId,reason:'authorized'})
 }},
 'strategic.disclose':{validate:a=>{shape(a,['missionId']);identifier(a.missionId)},execute:(ctx,a)=>{
  requireModule(ctx);const s=ctx.s,m=get(s.war.missions,a.missionId,'Mission');
  check(m.secret&&m.status!=='open'&&!own(s.strategic.disclosures,m.id),'Disclosure requires a closed restricted mission','CONFLICT');
  s.strategic.disclosures[m.id]=s.tick;ctx.emit('strategic.disclosed',{missionId:m.id})
 }}
};

// Journal projection preserves result metadata, not arbitrary private
// payloads. Audience snapshots are recorded at occurrence, not inferred
// later from a player's new affiliation.
const publicFields={
 'faction.identity_changed':['factionId','actorId','colorId','emblemKind'],
 'campaign.started':['campaignId'],'campaign.finished':['outcome'],
 'camp.created':['campId','name','color'],'camp.relation_changed':['a','b','oldStatus','status'],
 'faction.created':['factionId','campId'],'faction.camp_changed':['factionId','fromCampId','campId'],
 'faction.terminated':['factionId','successorFactionId'],'strategic.disclosed':['missionId']
};
const resultFields={
 'personage.changed':['personageId','factionId','fromFactionId','holderFactionId','regionId','status','reason'],
 'mission.closed':['missionId','regionId','reason','completed'],
 'mission.expired':['missionId','regionId','reason','completed'],
 'region.renamed':['regionId','factionId','actorId','nickname'],
 'city.integrity_changed':['actionId','actorId','sourceFactionId','factionId','siteId','regionId','cardId','before','after'],
 'facility.card_authorized':['actionId','actorId','factionId','facilityId','itemId','cost'],
 'battle.settled':['battleId','missionId','actorId','actorName','callsign','callsignParts','proxyOf','factionId','campId','regionId','source','backendId','teammates','outcome','appliedWP','captured','worldApplied'],
 'region.owner_changed':['regionId','fromFactionId','factionId'],
 'region.captured':['regionId','contestId','fromFactionId','factionId'],
 'region.ownership_batch_changed':['regionIds','fromFactionId','factionId'],
 'region.occupied':['actorId','factionId','regionId'],
 'facility.completed':['facilityId','regionId','factionId','status'],
 'facility.destroyed':['facilityId','regionId','factionId'],
 'facility.disabled':['facilityId','regionId','factionId'],
 'facility.restored':['facilityId','regionId','factionId'],
 'strategic.operation_opened':['operationId','kind','factionId','regionId'],
 'strategic.operation_closed':['operationId','factionId','regionId'],
 'strategic.control_started':['controlId','facilityId','regionId','originalFactionId','puppetFactionId','factionId'],
 'strategic.control_ended':['controlId','regionId','originalFactionId','puppetFactionId','factionId'],
 'strategic.network_changed':['controlId','regionId','factionId','online'],
 'actor.promoted':['actorId','fromRankId','rankId','proxySlots'],
 'actor.recovered':['actorId','factionId','invitationId'],
 'actor.recovery_started':['actorId','formerFactionId','expiresAt'],
 'actor.out':['actorId','reason'],
 'actor.joined':['actorId','fromFactionId','factionId'],
 'actor.left':['actorId','factionId'],
 'squad.recruited':['actorId','botId'],'squad.released':['actorId','botId']
};
const ownActorEvents=new Set(['actor.promoted','actor.recovered','actor.recovery_started','actor.out','actor.joined','actor.left','squad.recruited','squad.released']);
export function recordAudience(s,event,{alliedVision=false}={}){
 if(!s.strategic)return;
 const {type,payload:p,sequence}=event;
 if(own(publicFields,type)){s.strategic.audiences[sequence]={public:true,actorIds:[],secretMissionId:null};return}
 if(!own(resultFields,type)||(['mission.closed','mission.expired'].includes(type)&&!s.personages))return;
 const m=['battle.settled','mission.closed','mission.expired'].includes(type)?s.war.missions[p.missionId]:null;
 const secret=m?.secret?m.id:null,recipients=new Set();
 for(const k of [p.actorId,p.proxyOf])if(s.actors[k]?.kind==='human')recipients.add(k);
 if(!ownActorEvents.has(type)&&!(type==='facility.card_authorized'&&p.actorId!==null)){
  const affected=(m&&type!=='battle.settled')||secret?m.factionIds:[p.factionId,p.fromFactionId,p.holderFactionId,p.originalFactionId,p.puppetFactionId,...(type==='city.integrity_changed'&&p.actorId===null?[p.sourceFactionId]:[])];
  for(const a of Object.values(s.actors))if(a.kind==='human'&&a.status==='normal'&&a.factionId!==null&&affected.includes(a.factionId)&&(!secret||isCleared(s,a.id)))recipients.add(a.id)
 }
 // Cooperation can grant access to the limited, non-secret battle report.
 // This is a historical audience snapshot, not a recursive intelligence relay.
 if(alliedVision&&type==='battle.settled'&&!secret&&live(s,p.factionId)){
  const origin=s.factions[p.factionId].campId;
  for(const a of Object.values(s.actors))if(a.kind==='human'&&a.status==='normal'&&live(s,a.factionId)&&relation(s,origin,s.factions[a.factionId].campId)==='cooperative')recipients.add(a.id);
 }
 s.strategic.audiences[sequence]={public:false,actorIds:[...recipients].sort(),secretMissionId:secret}
}
export function projectedEvent(s,actorId,event){
 const a=at(s.strategic.audiences,event.sequence);
 if(!a||!a.public&&!a.actorIds.includes(actorId)&&!(a.secretMissionId&&own(s.strategic.disclosures,a.secretMissionId)))return null;
 const fields=at(publicFields,event.type,at(resultFields,event.type,[]));
 return {sequence:event.sequence,tick:event.tick,...(own(event,'campaignHour')?{campaignHour:event.campaignHour}:{}),occurredAt:event.occurredAt,type:event.type,payload:Object.fromEntries(fields.filter(k=>own(event.payload,k)).map(k=>[k,clone(event.payload[k])]))}
}
export function playerHistory(s,actorId,{after=0,limit=100}={}){
 const a=get(s.actors,actorId,'Actor');check(a.kind==='human'&&int(after)&&int(limit,1,500),'Invalid player history query');
 const items=[];
 for(const e of s.history)if(e.sequence>after){
  const v=projectedEvent(s,actorId,e);if(v)items.push(v);
  if(items.length>limit)break
 }
 return {items:items.slice(0,limit),next:items.length>limit?items[limit-1].sequence:null}
}
export function strategicView(s,def,map,actorId){
 const a=s.actors[actorId],f=a.status==='normal'?a.factionId:null;
 const ownFaction=live(s,f),z=s.strategic;
 const missions=Object.values(s.war.missions);
 const capacity=ownFaction?simulationCapacity({s,x:def.strategic,w:def.war,f:def.facilities,map},f):0;
 const used=ownFaction?Object.values(s.war.battles).filter(b=>b.source==='simulated'&&b.startedTick===s.tick&&(b.factionId??s.war.missions[b.missionId].beneficiaryFactionId)===f).length:0;
 return {cleared:isCleared(s,actorId),simulationCapacity:capacity,simulationsUsed:used,
  operations:ownFaction?sorted(z.operations).filter(o=>o.factionId===f||o.defenderFactionId===f).map(o=>o.factionId===f?o:{
   id:o.id,kind:o.kind,factionId:o.factionId,defenderFactionId:o.defenderFactionId,targetRegionId:o.targetRegionId,defenseId:o.defenseId,openedAt:o.openedAt,status:o.status,closedAt:o.closedAt
  }):[],
  grants:ownFaction?sorted(z.grants).filter(g=>g.factionId===f):[],
  controls:ownFaction?sorted(z.controls).filter(c=>[c.controllerFactionId,c.originalFactionId,c.puppetFactionId].includes(f)):[],
  // Never expose an unrecognized secret template or full hidden mission
  // catalog. Only actual eligible tasks are projected by intelligence.
  disclosedResults:missions.filter(m=>m.secret&&own(z.disclosures,m.id)).map(m=>({missionId:m.id,disclosedAt:z.disclosures[m.id]}))}
}
export function assertStrategic(s,def,map){
 const x=def.strategic;
 if(!x){check(!own(s,'strategic'),'Unexpected strategic state','INVALID_STATE');return}
 const z=s.strategic,ctx={s,x,map,f:def.facilities,w:def.war};
 shape(z,['puppetSlots','nextGrant','nextControl','operations','grants','controls','clearances','disclosures','audiences']);
 check(digest(z.puppetSlots)===digest(puppetSlots(x))&&Object.values(s.actors).every(a=>!isPuppetSlot(s,a.factionId))&&z.puppetSlots.every(k=>s.factions[k]?.campId===def.initial.factions.find(f=>f.id===k).campId),'Invalid reserved puppet slots','INVALID_STATE');
 check(int(z.nextGrant)&&int(z.nextControl),'Invalid strategic counters','INVALID_STATE');
 for(const k of ['operations','grants','controls','clearances','disclosures','audiences'])check(record(z[k]),'Invalid strategic records','INVALID_STATE');
 check(Object.keys(z.operations).length<=x.maxOperations&&Object.keys(z.grants).length<=x.maxGrants&&Object.keys(z.controls).length<=x.maxControls,'Strategic capacity exceeded','INVALID_STATE');
 for(const [k,c] of Object.entries(z.clearances)){
  shape(c,['actorId','factionId','campId']);check(k===c.actorId&&clearanceValid(s,c),'Invalid clearance','INVALID_STATE')
 }
 for(const [k,m] of Object.entries(s.war.missions)){
  const p=x.secretTemplates.find(v=>v.templateId===m.templateId);
  check(p?m.target.kind==='site'&&record(m.secret)&&digest(m.secret)===digest({allowProxy:p.allowProxy}):!own(m,'secret'),'Invalid restricted mission classification','INVALID_STATE')
 }
 for(const b of Object.values(s.war.battles)){
  const m=s.war.missions[b.missionId];
  if(m.secret&&!m.secret.allowProxy)check(b.proxyOf===null&&b.teammates.length===0,'Invalid restricted proxy participation','INVALID_STATE')
 }
 for(const [k,t] of Object.entries(z.disclosures))check(s.war.missions[k]?.secret&&s.war.missions[k].status!=='open'&&int(t,s.war.missions[k].openedAt,s.tick),'Invalid disclosure','INVALID_STATE');
 const activeControls=new Set(),controlsPerFacility=new Map(),openGrantFacilities=new Set();
 const supportsAbility=(facility,abilityId)=>def.facilities.templates.find(t=>t.id===facility?.templateId)?.effects.some(e=>e.type==='ability'&&e.abilityId===abilityId);
 for(const [k,c] of Object.entries(z.controls)){
  shape(c,['id','abilityId','facilityId','controllerFactionId','controllerCampId','regionId','originalFactionId','puppetFactionId','openedAt','status','networkOnline','endedAt']);
  const p=ability(x,c.abilityId),facility=s.facilities.instances[c.facilityId];
  check(/^control-[1-9][0-9]*$/.test(k)&&int(Number(k.slice(8)),1,z.nextControl)&&k===c.id&&p?.kind==='control'&&supportsAbility(facility,c.abilityId)&&p.targetRegionIds.includes(c.regionId)&&[c.controllerFactionId,c.originalFactionId,c.puppetFactionId].every(v=>own(s.factions,v))&&own(s.camps,c.controllerCampId)&&c.controllerFactionId!==c.puppetFactionId&&p.puppetByArsenal[s.factions[c.originalFactionId].arsenalId]===c.puppetFactionId&&int(c.openedAt,0,s.tick)&&['controlled','ended'].includes(c.status)&&typeof c.networkOnline==='boolean','Invalid control provenance','INVALID_STATE');
  if(c.status==='controlled'){
   check(!activeControls.has(c.regionId)&&s.regions[c.regionId].ownerFactionId===c.puppetFactionId&&c.networkOnline===networkOnline(s,c)&&c.endedAt===null,'Invalid active control','INVALID_STATE');activeControls.add(c.regionId);
   const n=(controlsPerFacility.get(c.facilityId)??0)+1;controlsPerFacility.set(c.facilityId,n);check(n<=p.maxActivePerFacility,'Control capacity exceeded','INVALID_STATE')
  }else check(!c.networkOnline&&int(c.endedAt,c.openedAt,s.tick),'Invalid ended control','INVALID_STATE')
 }
 for(const [k,g] of Object.entries(z.grants)){
  shape(g,['id','facilityId','abilityId','routeId','factionId','campId','originRegionId','targetRegionId','defenderFactionId','discount','openedAt','expiresAt','status','closedAt','reason']);
  const p=ability(x,g.abilityId),r=route(x,g.routeId),facility=s.facilities.instances[g.facilityId];
  check(/^route-grant-[1-9][0-9]*$/.test(k)&&int(Number(k.slice(12)),1,z.nextGrant)&&k===g.id&&p?.kind==='route'&&supportsAbility(facility,g.abilityId)&&r&&p.routeId===r.id&&p.discount===g.discount&&facility?.regionId===g.originRegionId&&r.originRegionIds.includes(g.originRegionId)&&r.targetRegionIds.includes(g.targetRegionId)&&own(s.factions,g.factionId)&&own(s.factions,g.defenderFactionId)&&own(s.camps,g.campId)&&int(g.openedAt,0,s.tick)&&g.expiresAt===g.openedAt+p.ttl&&['open','closed','used'].includes(g.status),'Invalid route grant','INVALID_STATE');
  if(g.status==='open'){check(!openGrantFacilities.has(g.facilityId),'Duplicate live route grant','INVALID_STATE');openGrantFacilities.add(g.facilityId)}
  check(g.status==='open'?g.closedAt===null&&g.reason===null&&grantValid(ctx,g):int(g.closedAt,g.openedAt,s.tick)&&typeof g.reason==='string','Invalid grant lifecycle','INVALID_STATE')
 }
 const usedGrants=new Set();
 const charges=new Map();for(const r of s.economy.ledger)if(r.reason==='strategic_operation'){if(!charges.has(r.ref))charges.set(r.ref,[]);charges.get(r.ref).push(r)}
 for(const [k,o] of Object.entries(z.operations)){
  shape(o,['id','kind','policyId','controlId','factionId','campId','originRegionId','targetRegionId','defenderFactionId','grantId','cost','attackId','defenseId','openedAt','status','closedAt','reason']);
  const c=s.war.contests[k],p=o.kind==='remote'?route(x,o.policyId):ability(x,o.policyId)?.liberation;
  check(id(k)&&k===o.id&&['remote','liberation'].includes(o.kind)&&p&&c&&c.regionId===o.targetRegionId&&c.attackerFactionId===o.factionId&&c.defenderFactionId===o.defenderFactionId&&c.attackerCampId===o.campId&&c.target===p.targetWP&&c.openedAt===o.openedAt&&own(s.regions,o.originRegionId)&&int(o.openedAt,0,s.tick)&&['open','closed'].includes(o.status)&&int(o.cost),'Invalid strategic operation','INVALID_STATE');
  for(const [side,mid,tid,f] of [['attack',o.attackId,p.attackTemplateId,o.factionId],['defense',o.defenseId,p.defenseTemplateId,o.defenderFactionId]]){
   const m=s.war.missions[mid];check(mid===k+'-'+side&&m?.target.kind==='contest'&&m.target.contestId===k&&m.target.side===side&&m.templateId===tid&&m.beneficiaryFactionId===f,'Invalid operation mission','INVALID_STATE')
  }
  if(o.kind==='remote'){
   const g=o.grantId===null?null:z.grants[o.grantId];
   check(o.controlId===null&&p.originRegionIds.includes(o.originRegionId)&&p.targetRegionIds.includes(o.targetRegionId)&&
    (o.grantId===null?o.cost===p.cost:g?.status==='used'&&!usedGrants.has(g.id)&&g.factionId===o.factionId&&g.routeId===o.policyId&&g.originRegionId===o.originRegionId&&g.targetRegionId===o.targetRegionId&&g.closedAt===o.openedAt&&o.cost===p.cost-g.discount),'Invalid operation price','INVALID_STATE');
   if(g)usedGrants.add(g.id)
  }else check(o.grantId===null&&o.cost===0&&z.controls[o.controlId]?.regionId===o.targetRegionId&&z.controls[o.controlId].abilityId===o.policyId,'Invalid liberation linkage','INVALID_STATE');
  const paid=charges.get(k)??[];
  check(o.cost===0?paid.length===0:paid.length===1&&paid[0].amount===o.cost&&paid[0].from==='faction:'+o.factionId&&paid[0].to==='sink'&&paid[0].asset==='funds'&&paid[0].tick===o.openedAt,'Operation ledger mismatch','INVALID_STATE');
  check(o.status==='open'?o.closedAt===null&&o.reason===null&&operationValid(ctx,o):int(o.closedAt,o.openedAt,s.tick)&&typeof o.reason==='string'&&c.status!=='open','Invalid operation lifecycle','INVALID_STATE')
 }
 check([...charges.keys()].every(k=>own(z.operations,k)),'Orphan strategic expenditure','INVALID_STATE');
 check(Object.values(z.grants).every(g=>g.status!=='used'||usedGrants.has(g.id)),'Orphan used route grant','INVALID_STATE');
 for(const [k,a] of Object.entries(z.audiences)){
  const seq=Number(k),e=s.history[seq-1];shape(a,['public','actorIds','secretMissionId']);
  check(String(seq)===k&&int(seq,1,s.sequence)&&e&&(own(publicFields,e.type)||own(resultFields,e.type))&&a.public===own(publicFields,e.type)&&Array.isArray(a.actorIds)&&new Set(a.actorIds).size===a.actorIds.length&&a.actorIds.every(v=>s.actors[v]?.kind==='human')&&(!a.public||a.actorIds.length===0)&&a.secretMissionId===(['battle.settled','mission.closed','mission.expired'].includes(e.type)&&s.war.missions[e.payload.missionId]?.secret?e.payload.missionId:null),'Invalid journal audience','INVALID_STATE')
 }
 check(s.history.every(e=>!(own(publicFields,e.type)||own(resultFields,e.type)&&(!['mission.closed','mission.expired'].includes(e.type)||s.personages))||own(z.audiences,e.sequence)),'Missing journal audience','INVALID_STATE')
}
