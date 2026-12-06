import {personageView} from './personages.mjs';
import {strategicView} from './strategic.mjs';
// Observation belongs to a faction, never to the region itself. Direct
// observations are kept separate from received shares (no recursive relay).
import {requireThat as check,shape,id,int,record,own,get,clone,digest,rankFor,text,pair} from './model.mjs';
import {strategicFacilityEffects} from './facilities.mjs';
import {missionEligible,missionGuests} from './war.mjs';
import {governanceView,publicProjectView} from './governance.mjs';
import {deploymentQuote} from './regional.mjs';
import {tacticalPreview} from './tactical.mjs';
import {cityHealth,cityView} from './cities.mjs';
import {authorizationView} from './authorizations.mjs';

const at=(o,k,v)=>own(o,k)?o[k]:v;
const live=(s,k)=>id(k)&&own(s.factions,k)&&s.factions[k].status!=='terminated';
const activeFactions=s=>Object.values(s.factions).filter(f=>f.status!=='terminated');
export const intelligenceEvents=['intelligence.observed'];
export function initialIntelligence(){return {observations:{},reports:{}}}
function visibility(s,def,map,factionId){
 const policy=def.governance.intel,score={},radar=strategicFacilityEffects(s,def.facilities,map,factionId).radar;
 for(const r of map.regions)if(s.regions[r.id].ownerFactionId===factionId){
  score[r.id]=100;
  for(const n of r.neighbors)score[n]=Math.max(at(score,n,0),policy.adjacentScore)
 }
 for(const [k,n] of Object.entries(radar))score[k]=Math.min(100,at(score,k,0)+n);
 return Object.fromEntries(Object.entries(score).filter(([,n])=>n>0).map(([k,n])=>[k,n>=policy.confirmScore?2:1]))
}
function index(s){
 const facilities={},contests={};
 for(const x of Object.values(s.facilities.instances))if(x.status!=='destroyed'){
  facilities[x.regionId]={id:x.id,templateId:x.templateId,status:x.status}
 }
 for(const c of Object.values(s.war.contests))if(c.status==='open'){
  contests[c.regionId]={id:c.id,attackerFactionId:c.attackerFactionId,defenderFactionId:c.defenderFactionId,progress:c.progress,target:c.target,expiresAt:c.expiresAt}
 }
 return {facilities,contests}
}
function observation(s,i,k,level){
 return {level,observedAt:s.tick,observedRevision:s.revision,ownerFactionId:s.regions[k].ownerFactionId,...(s.regions[k].nicknames?.[s.regions[k].ownerFactionId]?{nickname:s.regions[k].nicknames[s.regions[k].ownerFactionId]}:{}),...(level===2?{facility:at(i.facilities,k,null),contest:at(i.contests,k,null),...(s.war.cities&&own(s.war.cities,k)?{cityIntegrity:cityHealth(s,k)}:{})}:{})}
}
export function refreshIntelligence(s,def,map){
 if(!def.governance)return;
 const {observations:rows,reports}=s.intelligence,i=index(s);
 for(const k of Object.keys(rows))if(!live(s,k))delete rows[k];
 for(const k of Object.keys(reports))if(!live(s,k))delete reports[k];
 for(const f of activeFactions(s)){
  if(!own(rows,f.id))rows[f.id]={};
  if(!own(reports,f.id))reports[f.id]={};
  for(const [k,r] of Object.entries(reports[f.id]))if(s.tick-r.observedAt>def.governance.intel.maxAge)delete reports[f.id][k];
  const visible=visibility(s,def,map,f.id);
  for(const [k,level] of Object.entries(visible))rows[f.id][k]=observation(s,i,k,level);
  // Per-faction bound. All presently observable regions fit by definition.
  const old=Object.entries(rows[f.id]).filter(([k,r])=>!own(visible,k)&&s.tick-r.observedAt>def.governance.intel.maxAge);
  for(const [k] of old)delete rows[f.id][k]
 }
}
function freshest(a,b){
 if(!a)return b;if(!b)return a;
 return b.observedAt>a.observedAt||b.observedAt===a.observedAt&&(b.observedRevision>a.observedRevision||b.observedRevision===a.observedRevision&&b.level>a.level)?b:a
}
export const intelligenceCommands={
 'intelligence.observe':{validate:a=>{
  shape(a,['factionId','regionId','level']);check(id(a.factionId)&&id(a.regionId)&&[1,2].includes(a.level),'Invalid observation request')
 },execute:(ctx,a)=>{
  check(ctx.g&&live(ctx.s,a.factionId)&&own(ctx.s.regions,a.regionId),'Intelligence observation unavailable','CONFLICT');
  const s=ctx.s,rows=s.intelligence.reports;
  if(!own(rows,a.factionId))rows[a.factionId]={};
  const o=observation(s,index(s),a.regionId,a.level);
  // Tag with the pending committed revision. A report is always marked
  // non-live, even when obtained during the current cycle.
  o.observedRevision=s.revision+1;rows[a.factionId][a.regionId]=o;
  ctx.emit('intelligence.observed',{factionId:a.factionId,regionId:a.regionId,level:a.level})
 }}
};
// Cooperative sharing uses current camp relationships, not cached alliance data.
export function visionPartners(s,def,factionId){
 if(!def.governance.intel.alliedVision||!live(s,factionId))return [];
 const camp=s.factions[factionId].campId;
 return activeFactions(s).filter(f=>f.id!==factionId&&(f.campId===camp||s.relations[pair(camp,f.campId)]==='cooperative')&&Object.keys(s.intelligence.observations[f.id]??{}).length>0).map(f=>f.id).sort()
}
export function visibleRegions(s,def,map,factionId){
 const result={},rows=s.intelligence.observations,reports=s.intelligence.reports,ttl=def.governance.intel.maxAge;
 function source(f,k){
  const d=at(at(rows,f,{}),k,null),r=at(at(reports,f,{}),k,null);
  return freshest(d?{...d,sourceFactionId:f,sourceKind:'direct'}:null,r?{...r,sourceFactionId:f,sourceKind:'report'}:null)
 }
 if(live(s,factionId)){
  const keys=new Set([...Object.keys(at(rows,factionId,{})),...Object.keys(at(reports,factionId,{}))]);
  for(const k of keys)result[k]=source(factionId,k)
 }
 const incoming=live(s,factionId)?Object.values(s.governance.intelShares).filter(g=>g.status==='open'&&g.toFactionId===factionId):[];
 // A donor may share its own live observations and its own scout reports,
 // never data obtained from another donor.
 for(const g of incoming)for(const k of g.regionIds){
  const r=source(g.fromFactionId,k);
  if(r)result[k]=freshest(result[k],r)
 }
 // A live alliance grants current direct visibility only. It neither
 // imports stale reconnaissance nor forwards intelligence from other alliances.
 for(const donor of visionPartners(s,def,factionId))for(const [k,o] of Object.entries(at(rows,donor,{}))){
  if(o.observedRevision!==s.revision)continue;
  result[k]=freshest(result[k],{...o,sourceFactionId:donor,sourceKind:'allied'})
 }
 return map.regions.map(r=>{
  const v=at(result,r.id,null);
  if(!v||s.tick-v.observedAt>ttl)return {regionId:r.id,domain:r.domain,level:0};
  return {regionId:r.id,domain:r.domain,...v,stale:v.sourceKind==='report'||v.observedRevision!==s.revision}
 })
}
export function playerProjection(s,def,map,actorId){
 const a=get(s.actors,actorId,'Actor');check(a.kind==='human','Human actor required','FORBIDDEN');
 const factionId=a.status==='normal'?a.factionId:null,f=live(s,factionId)?s.factions[factionId]:null;
 const regions=visibleRegions(s,def,map,factionId),partners=visionPartners(s,def,factionId),alliedFactions=new Set(f?[f.id,...partners]:[]);
 // An entitled task can disclose its own objective, not the entire enemy
 // state. Awaiting actors only receive their eligible recovery tasks.
 const ctx={s,w:def.war,map,f:def.facilities,e:def.economy,x:def.strategic};
 const missions=Object.values(s.war.missions).filter(m=>missionEligible(ctx,m.id,a.id)).map(m=>{const tactical=tacticalPreview(ctx,a,m);return {id:m.id,templateId:m.templateId,regionId:m.regionId,target:clone(m.target),expiresAt:m.expiresAt,beneficiaryFactionId:m.beneficiaryFactionId,completed:m.completed,maxCompletions:m.maxCompletions,allowsTeammates:!m.secret||m.secret.allowProxy===true,guestCandidates:missionGuests(ctx,m.id,a.id),...(m.target.kind==='contest'?{humanLedGuestCandidates:missionGuests(ctx,m.id,a.id,true)}:{}),...(def.facilities.regionalSupport?{deploymentQuote:deploymentQuote(ctx,a,m)}:{}),...(tactical?{tactical}:{}),...(m.target.kind==='contest'?{contest:{id:m.target.contestId,progress:s.war.contests[m.target.contestId].progress,target:s.war.contests[m.target.contestId].target}}:{})}});
 const personalBattles=Object.values(s.war.battles).filter(b=>b.actorId===a.id||b.proxyOf===a.id).filter(b=>b.settlement!==null).map(b=>clone(b.settlement));
 const proxies=Object.values(s.actors).filter(b=>b.proxyOf===a.id).map(b=>({id:b.id,name:b.name,callsign:b.callsign,status:b.status}));
 // Only the current actor's own proxies; do not expose other actors' occupancy.
 const occupied=new Set(Object.values(s.war.battles).filter(b=>['issued','running'].includes(b.status)).flatMap(b=>[b.actorId,...b.teammates]));
 const occupancyTick=s.tick+(s.mode==='solo'&&!s.war.realtime?1:0);
 const teammateAvailability=Object.fromEntries(proxies.map(b=>[b.id,b.status!==a.status?'unavailable':occupied.has(b.id)?'deployed':own(s.war.botUsedThrough,b.id)&&s.war.botUsedThrough[b.id]>=occupancyTick?'used':Object.values(s.director.orders).some(o=>o.botId===b.id&&o.status==='queued')?'queued':'ready']));
 const rank=rankFor(def.config,a.experience);
 const ownedFacilities=f?Object.values(s.facilities.instances).filter(v=>v.ownerFactionId===f.id&&v.status!=='destroyed'): [];
 const offices=f?s.governance.offices[f.id]:null;
 const recruitable=f?Object.values(s.actors).filter(b=>b.kind==='bot'&&b.status==='normal'&&b.factionId===f.id&&b.proxyOf===null&&!b.locked&&offices?.representative!==b.id&&!offices?.officers.includes(b.id)&&!s.strategic?.clearances[b.id]).map(b=>({id:b.id,name:b.name,callsign:b.callsign})): [];
 // Activity markers are actual own active deployments or queued proxy orders.
 // A queued assignment is not a running battle; no historical results are shown as live.
 const ownActivity=[];
 for(const b of Object.values(s.war.battles))if(b.actorId===a.id&&['issued','running'].includes(b.status))
  ownActivity.push({id:b.id,regionId:b.request.regionId,missionId:b.missionId,status:b.status,commanderIds:[b.actorId,...b.teammates]});
 for(const o of Object.values(s.director?.orders??{}))if(o.actorId===a.id&&o.status==='queued'){
  const m=s.war.missions[o.missionId];if(m)ownActivity.push({id:o.id,regionId:m.regionId,missionId:o.missionId,status:'queued',commanderIds:[o.botId]})
 }
 // Latest cycle activity is a separate projection; it does not pretend that
 // instant simulated engagements are live deployments, nor expose secret operations.
 const alliedActivity=Object.values(s.director?.activities??{}).filter(x=>{
  const bot=s.actors[x.actorId];
  return s.status==='active'&&x.tick===s.tick&&bot?.status==='normal'&&bot.proxyOf===null&&bot.factionId===x.factionId&&alliedFactions.has(x.factionId)&&!occupied.has(x.actorId)&&
   (x.kind!=='battle'||!s.war.missions[x.missionId]?.secret)
 });
 const missionIds=new Set(missions.map(m=>m.id));
 const templates=def.war.templates.filter(t=>missions.some(m=>m.templateId===t.id));
 const profiles=def.war.profiles.filter(p=>templates.some(t=>t.profileId===p.id));
 const contracts=Object.values(s.economy.contracts).filter(c=>missionIds.has(c.missionId)||c.payer==='actor:'+a.id||f&&c.payer==='faction:'+f.id);
 const facilityShares=f?Object.values(s.facilities.shares).filter(g=>g.ownerFactionId===f.id||g.recipientFactionId===f.id).map(g=>({...g,capabilityIds:def.facilities.templates.find(t=>t.id===s.facilities.instances[g.facilityId].templateId).effects.filter(e=>e.type==='unlock').map(e=>e.capabilityId)})):[];
 const shareablePermits=f?(s.facilities.permits[f.id]??[]).filter(k=>def.governance.shareablePermitTemplates.includes(k)):[];
 const dailyUsed=f&&s.governance.daily[f.id]?.tick===s.tick?s.governance.daily[f.id].spent:0;
 const canDaily=!!f&&a.experience>=def.governance.officerMinExperience&&(offices?.representative===a.id||offices?.officers.includes(a.id));
 const invitations=Object.values(s.invitations).filter(o=>o.actorId===a.id&&o.status==='open');
 return clone({campaignId:s.campaignId,tick:s.tick,...(def.config.calendar?{calendar:{...def.config.calendar,hour:s.calendarHour}}:{}),revision:s.revision,status:s.status,outcome:s.outcome,paused:s.war.paused,pendingAdvance:s.war.pendingAdvance,realtime:!!s.war.realtime,
  commander:{...a,proxies,teammateAvailability,invitations,rankId:rank.id,proxyCapacity:rank.proxySlots,voteWeight:rank.voteWeight},faction:f?{id:f.id,name:f.name,campId:f.campId,arsenalId:f.arsenalId,funds:f.funds,stock:f.stock,status:f.status,...(f.identity?{identity:f.identity}:{})}:null,
  commanderRoster:f?Object.values(s.actors).filter(b=>b.kind==='bot'&&b.status==='normal'&&b.factionId!==null&&live(s,b.factionId)&&(b.factionId===f.id||s.factions[b.factionId].campId===f.campId||s.relations[pair(f.campId,s.factions[b.factionId].campId)]==='cooperative')).map(b=>({id:b.id,name:b.name,callsign:b.callsign,factionId:b.factionId,rankId:rankFor(def.config,b.experience).id})):[],
  ...(def.personages?{personages:personageView(s,def,factionId)}:{}),
  regions,missions,ownActivity,...(def.governance.intel.alliedVision?{alliedVision:{partners,regions:regions.filter(r=>r.sourceKind==='allied').length},alliedActivity}:{}),...(s.war.cities?{cities:cityView(s,regions)}:{}),personalBattles,recruitable,ownedFacilities,templates,profiles,contracts,facilityShares,shareablePermits,canDaily:!!canDaily,dailyUsed,policy:{...(def.config.regionalActions?{regionalActions:def.config.regionalActions,frontsUnlocked:!def.director?.fronts?.enabledFlag||s.flags[def.director.fronts.enabledFlag]===true}:{}),ranks:def.config.ranks,arsenals:def.config.arsenals,creation:def.config.creation,occupationCost:def.war.occupationCost,soloMultiplier:def.war.soloMultiplier,dailyBudget:def.governance.dailyBudget,proposalTicks:def.governance.proposalTicks},
  facilityTemplates:def.facilities.templates,
  buildPermits:f?(s.facilities.permits[f.id]??[]):[],
  gearItems:def.economy.items,
  ...(def.facilities.templates.some(t=>t.effects.some(e=>e.type==='authorization'))?{cardAuthorizations:authorizationView(s,def.facilities,actorId)}:{}),
  publicPlans:def.economy.plans.filter(p=>!def.strategic?.secretTemplates.some(t=>t.templateId===p.templateId)),
  routes:def.strategic?.routes.filter(r=>f&&r.originRegionIds.some(k=>s.regions[k].ownerFactionId===f.id))??[],
  governance:governanceView(s,actorId),...(def.facilities.publicProjects?{publicProjects:publicProjectView(s,def.facilities,actorId)}:{}),...(def.strategic?{strategic:strategicView(s,def,map,actorId),orders:Object.values(s.director.orders).filter(o=>o.actorId===a.id),activeBattles:Object.values(s.war.battles).filter(b=>b.actorId===a.id&&['issued','running'].includes(b.status)).map(b=>({id:b.id,status:b.status,request:clone(b.request),requestDigest:b.requestDigest}))}:{})})
}

function assertObservation(s,def,k,r){
 check(own(s.regions,k)&&record(r)&&[1,2].includes(r.level)&&int(r.observedAt,0,s.tick)&&s.tick-r.observedAt<=def.governance.intel.maxAge&&int(r.observedRevision,0,s.revision)&&(r.ownerFactionId===null||own(s.factions,r.ownerFactionId)),'Invalid observation','INVALID_STATE');
 shape(r,['level','observedAt','observedRevision','ownerFactionId'],['nickname',...(r.level===2?['facility','contest',...(s.war.cities&&own(s.war.cities,k)?['cityIntegrity']:[])]:[])]);
 if(own(r,'nickname'))check(r.ownerFactionId!==null&&text(r.nickname,40),'Invalid observed nickname','INVALID_STATE');
 if(r.level===2){
  check(own(r,'facility')&&own(r,'contest'),'Incomplete confirmed observation','INVALID_STATE');
  if(s.war.cities&&own(s.war.cities,k))check(int(r.cityIntegrity,0,100),'Invalid city observation','INVALID_STATE');
  if(r.facility!==null){
   shape(r.facility,['id','templateId','status']);
   check(own(s.facilities.instances,r.facility.id)&&s.facilities.instances[r.facility.id].regionId===k&&def.facilities.templates.some(t=>t.id===r.facility.templateId)&&['building','active','disabled'].includes(r.facility.status),'Invalid observed facility','INVALID_STATE')
  }
  if(r.contest!==null){
   const c=r.contest;shape(c,['id','attackerFactionId','defenderFactionId','progress','target','expiresAt']);
   check(own(s.war.contests,c.id)&&s.war.contests[c.id].regionId===k&&own(s.factions,c.attackerFactionId)&&own(s.factions,c.defenderFactionId)&&int(c.target,1)&&int(c.progress,0,c.target)&&int(c.expiresAt,1),'Invalid observed contest','INVALID_STATE')
  }
 }
}
export function assertIntelligence(s,def,map){
 if(!def.governance){check(!own(s,'intelligence'),'Unexpected intelligence state','INVALID_STATE');return}
 const x=s.intelligence;shape(x,['observations','reports']);check(record(x.observations)&&record(x.reports),'Invalid observations','INVALID_STATE');
 const factions=activeFactions(s),i=index(s);
 check(Object.keys(x.observations).length===factions.length&&Object.keys(x.reports).length===factions.length,'Observation faction coverage mismatch','INVALID_STATE');
 for(const f of factions){
  const rows=x.observations[f.id],reports=x.reports[f.id],visible=visibility(s,def,map,f.id);
  check(record(rows)&&record(reports)&&Object.keys(rows).length<=def.governance.intel.maxObservations&&Object.keys(reports).length<=def.governance.intel.maxObservations,'Observation capacity exceeded','INVALID_STATE');
  for(const [k,r] of Object.entries(rows)){
   assertObservation(s,def,k,r);
   if(own(visible,k))check(digest(r)===digest(observation(s,i,k,visible[k])),'Stale direct observation','INVALID_STATE');
   else check(r.observedRevision<s.revision,'Hidden region has current observation','INVALID_STATE')
  }
  for(const [k,r] of Object.entries(reports))assertObservation(s,def,k,r);
  check(Object.keys(visible).every(k=>own(rows,k)),'Missing direct observation','INVALID_STATE')
 }
}
