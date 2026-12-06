import {reconcileStrategic,secretEligible,secretMissionPolicy,simulationCapacity,effectiveFaction} from './strategic.mjs';
import {reconcileFacilities,freezeFacilityLoadout,facilityLoadoutValid} from './facilities.mjs';
import {canAffordDeployment} from './card-rules.mjs';
import {prepareBattleEconomy,consumeBattleGear,cancelBattleEconomy,settleBattleEconomy,spendFunds} from './economy.mjs';
// Generic war mechanics. All values and identifiers come from content.
// No tactical executable, faction lore, scenario name or UI dependency.
import {requireThat as check,shape,id,int,text,record,own,get,unique,clone,digest,pair,rankFor} from './model.mjs';

export const warEvents=['contest.opened','contest.closed','contest.progress_changed','region.captured','mission.published','mission.closed','mission.expired','mission.completed','battle.issued','battle.started','battle.canceled','battle.invalidated','battle.settled','world.paused','world.resumed','region.occupied'];
const outcomes=['win','loss','draw'];
const terminal=new Set(['settled','canceled','expired','error']);
const active=b=>!terminal.has(b.status);
const ordered=rows=>Object.values(rows).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const relation=(s,a,b)=>a===b?'cooperative':s.relations[pair(a,b)]??'neutral';
const validFaction=(s,k)=>id(k)&&own(s.factions,k)&&s.factions[k].status!=='terminated';
const live=(s,k)=>{check(validFaction(s,k),'Inactive faction','CONFLICT');return s.factions[k]};
const identifier=x=>check(id(x),'Invalid ID');
const amount=x=>check(int(x,1,1e6),'Invalid positive amount');
const nullableId=x=>{if(x!==null)identifier(x)};
const boolean=x=>check(typeof x==='boolean','Invalid boolean');
const choice=(x,values)=>check(values.includes(x),'Invalid option');
const fields=(a,spec)=>{shape(a,Object.keys(spec));for(const [k,fn] of Object.entries(spec))fn(a[k])};
const hash=x=>check(typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),'Invalid digest');
const ids=x=>check(Array.isArray(x)&&x.length>0&&x.length<=128&&x.every(id)&&new Set(x).size===x.length,'Invalid ID list');
const human=(s,k)=>{const a=get(s.actors,k,'Actor');check(a.kind==='human'&&a.status!=='out','Human unavailable','FORBIDDEN');return a};
const count=(obj,p)=>Object.values(obj).filter(p).length;
const blankStats=()=>({win:0,loss:0,draw:0,appliedWP:0});
function policy(ctx){check(ctx.w,'War module is not enabled','CONFLICT');return ctx.w}
function points(x,max){shape(x,outcomes);check(outcomes.every(k=>int(x[k],0,max)),'Invalid outcome values')}
export function validateWar(w,map){
 shape(w,['soloMultiplier','limits','occupationCost','profiles','templates','sites']);
 check(int(w.soloMultiplier,1,100)&&int(w.occupationCost,0,1e9),'Invalid war policy');
 shape(w.limits,['activeContests','activeMissions','records','simulationsPerTick','simulationsPerContest']);
 for(const [k,v] of Object.entries(w.limits))check(int(v,1,k==='records'?100000:k==='activeMissions'?512:128),'Invalid war limit');
 check(w.limits.simulationsPerContest<=w.limits.simulationsPerTick,'Invalid simulation budget');
 const profiles=unique(w.profiles,'profile',128),templates=unique(w.templates,'template',512),sites=unique(w.sites,'site',1000);
 check(Object.keys(profiles).length&&Object.keys(templates).length,'Missing profiles/templates');
 for(const p of Object.values(profiles)){
  shape(p,['id','backendId','domains','mapSource','rulesId']);identifier(p.backendId);identifier(p.rulesId);
  check(Array.isArray(p.domains)&&p.domains.length>0&&new Set(p.domains).size===p.domains.length&&p.domains.every(d=>['land','water'].includes(d)),'Invalid profile domains');
  shape(p.mapSource,['kind','resourceId']);choice(p.mapSource.kind,['generated','fixed']);identifier(p.mapSource.resourceId)
 }
 for(const t of Object.values(templates)){
  shape(t,['id','profileId','reward','contribution','experience','allowBot'],['autonomousOnly']);
  if(own(t,'autonomousOnly'))check(typeof t.autonomousOnly==='boolean'&&(!t.autonomousOnly||t.allowBot),'Invalid autonomous-only mission template');check(own(profiles,t.profileId),'Unknown profile');
  points(t.reward,1e6);points(t.contribution,1e4);points(t.experience,1e6);boolean(t.allowBot)
 }
 for(const x of Object.values(sites)){shape(x,['id','regionId']);check(map.regions.some(r=>r.id===x.regionId),'Unknown site region')}
}
export function initialWar(s){
 return {paused:false,pendingAdvance:false,contests:{},missions:{},battles:{},stats:{},proxyStats:{},botUsedThrough:{},recoveryGrace:{}}
}
const template=(w,k)=>w.templates.find(t=>t.id===k);
const profile=(w,k)=>w.profiles.find(p=>p.id===k);
const site=(w,k)=>w.sites.find(p=>p.id===k);
const region=(map,k)=>map.regions.find(r=>r.id===k);
function contestValid(s,c){
 return validFaction(s,c.attackerFactionId)&&validFaction(s,c.defenderFactionId)&&s.regions[c.regionId]?.ownerFactionId===c.defenderFactionId&&s.factions[c.attackerFactionId].campId===c.attackerCampId&&s.factions[c.defenderFactionId].campId===c.defenderCampId&&relation(s,c.attackerCampId,c.defenderCampId)==='hostile'
}
function targetInfo(ctx,target){
 const {s,w,map}=ctx;
 if(target.kind==='contest'){
  const c=get(s.war.contests,target.contestId,'Contest');check(c.status==='open'&&contestValid(s,c)&&c.expiresAt>s.tick,'Contest unavailable','CONFLICT');
  return {regionId:c.regionId,beneficiaryFactionId:target.side==='attack'?c.attackerFactionId:c.defenderFactionId,expiresAt:c.expiresAt}
 }
 if(target.kind==='recovery'){
  const o=get(s.invitations,target.invitationId,'Invitation');check(o.status==='open'&&o.kind==='recovery'&&!o.ready&&o.expiresAt>s.tick,'Recovery unavailable','CONFLICT');
  get(s.regions,target.regionId,'Region');return {regionId:target.regionId,beneficiaryFactionId:o.factionId,expiresAt:o.expiresAt}
 }
 const x=site(w,target.siteId);check(x,'Unknown site');return {regionId:x.regionId,beneficiaryFactionId:null,expiresAt:Number.MAX_SAFE_INTEGER}
}
function targetValidate(t){
 check(record(t),'Invalid target');
 if(t.kind==='contest')fields(t,{kind:v=>choice(v,['contest']),contestId:identifier,side:v=>choice(v,['attack','defense'])});
 else if(t.kind==='recovery')fields(t,{kind:v=>choice(v,['recovery']),invitationId:identifier,regionId:identifier});
 else fields(t,{kind:v=>choice(v,['site']),siteId:identifier})
}
function targetLive(ctx,m){
 const {s}=ctx,t=m.target;
 if(t.kind==='contest'){const c=s.war.contests[t.contestId];return c?.status==='open'&&contestValid(s,c)}
 if(t.kind==='recovery'){const o=s.invitations[t.invitationId];return o?.status==='open'&&o.kind==='recovery'&&!o.ready&&validFaction(s,o.factionId)&&s.regions[m.regionId]?.ownerFactionId===m.ownerAtPublish}
 // Site control is intentionally not a capture condition; authors use rules
 // attached to a successful mission. Changing the site's owner invalidates
 // old attempts and offers, rather than silently attacking a new controller.
 return s.regions[m.regionId]?.ownerFactionId===m.ownerAtPublish
}
function supports(s,m,factionId){
 if(!validFaction(s,factionId)||!m.factionIds.includes(factionId))return false;
 if(m.beneficiaryFactionId===null)return true;
 if(!validFaction(s,m.beneficiaryFactionId))return false;
 const camp=s.factions[factionId].campId,beneficiary=s.factions[m.beneficiaryFactionId].campId;
 if(relation(s,camp,beneficiary)!=='cooperative')return false;
 if(m.target.kind==='contest'){
  const c=s.war.contests[m.target.contestId];
  const opponent=m.target.side==='attack'?c.defenderCampId:c.attackerCampId;
  return relation(s,camp,opponent)==='hostile'
 }
 return true
}
function eligible(ctx,m,a,humanLed=false){
 if(!a||a.status==='out'||!targetLive(ctx,m)||m.status!=='open'||m.expiresAt<=ctx.s.tick||m.completed>=m.maxCompletions)return false;
 const t=template(ctx.w,m.templateId);if(t.autonomousOnly&&(a.kind!=='bot'||a.proxyOf!==null)||a.kind==='bot'&&!t.allowBot&&!humanLed||!secretEligible(ctx.s,m,a))return false;
 if(a.status==='awaiting'){
  if(m.target.kind!=='recovery')return false;
  const o=ctx.s.invitations[m.target.invitationId];return o.actorId===(a.proxyOf??a.id)
 }
 return a.status==='normal'&&supports(ctx.s,m,a.factionId)
}
// Temporary guests are not proxies. They may accept a single open, same-faction,
 // non-secret solo assignment; existing roster and office rules are unchanged.
function guestEligible(ctx,m,a,x,humanLed=false){
 const s=ctx.s,office=s.governance?.offices[a.factionId];
 return s.mode==='solo'&&a.kind==='human'&&a.status==='normal'&&a.factionId!==null&&
  !m.secret&&x?.kind==='bot'&&x.proxyOf===null&&!x.locked&&x.status==='normal'&&x.factionId===a.factionId&&
  office?.representative!==x.id&&!office?.officers?.includes(x.id)&&!s.strategic?.clearances[x.id]&&eligible(ctx,m,x,humanLed&&m.target.kind==='contest')
}
export function missionGuests(ctx,missionId,actorId,humanLed=false){
 const {s}=ctx,m=s.war.missions[missionId],a=s.actors[actorId];
 if(!m||!a||!eligible(ctx,m,a)||m.secret||s.mode!=='solo'||a.status!=='normal'||a.factionId===null)return [];
 const occupied=new Set(Object.values(s.war.battles).filter(active).flatMap(b=>[b.actorId,...b.teammates]));
 const queued=new Set(Object.values(s.director?.orders??{}).filter(o=>o.status==='queued').map(o=>o.botId));
 return Object.values(s.actors).filter(x=>guestEligible(ctx,m,a,x,humanLed)).map(x=>({
  id:x.id,status:occupied.has(x.id)?'deployed':queued.has(x.id)?'queued':own(s.war.botUsedThrough,x.id)&&s.war.botUsedThrough[x.id]>=s.tick+(s.war.realtime?0:1)?'used':'ready'
 }))
}
function attemptValid(ctx,b){
 const a=ctx.s.actors[b.actorId],m=ctx.s.war.missions[b.missionId];
 return facilityLoadoutValid(ctx,b)&&eligible(ctx,m,a)&&a.factionId===b.factionId&&(a.factionId===null?null:ctx.s.factions[a.factionId].campId)===b.campId&&a.proxyOf===b.proxyOf&&a.status===b.actorStatus&&b.teammates.every(k=>{
  const x=ctx.s.actors[k];return b.request.guestIds?.includes(k)?guestEligible(ctx,m,a,x,b.source==='external'&&!!b.request.execution):x?.kind==='bot'&&x.proxyOf===a.id&&x.status===a.status&&x.factionId===a.factionId
 })
}
function closeMission(ctx,m,status,reason){
 if(m.status!=='open')return;
 m.status=status;m.closedReason=reason;
 ctx.emit(status==='expired'?'mission.expired':status==='completed'?'mission.completed':'mission.closed',{missionId:m.id,regionId:m.regionId,reason,completed:m.completed})
}
function closeContest(ctx,c,reason){
 if(c.status!=='open')return;
 c.status='closed';c.reason=reason;c.closedAt=ctx.s.tick;
 ctx.emit('contest.closed',{contestId:c.id,regionId:c.regionId,reason,progress:c.progress,target:c.target})
}
function cancel(ctx,b,status,reason){
 cancelBattleEconomy(ctx,b);
 b.status=status;b.worldEligible=false;b.reason=reason;
 ctx.emit('battle.canceled',{battleId:b.id,missionId:b.missionId,actorId:b.actorId,status,reason})
}
export function reconcileWar(ctx){
 reconcileFacilities(ctx);
 reconcileStrategic(ctx);
 if(!ctx.w)return;
 const {s}=ctx;
 for(const c of ordered(s.war.contests))if(c.status==='open'){
  if(s.status!=='active')closeContest(ctx,c,'campaign_finished');
  else if(!contestValid(s,c))closeContest(ctx,c,'ownership_or_relation_changed');
  else if(c.expiresAt<=s.tick)closeContest(ctx,c,'defended')
 }
 for(const m of ordered(s.war.missions))if(m.status==='open'){
  if(s.status!=='active')closeMission(ctx,m,'closed','campaign_finished');
  else if(m.completed>=m.maxCompletions)closeMission(ctx,m,'completed','target_met');
  else if(m.expiresAt<=s.tick)closeMission(ctx,m,'expired','deadline');
  else if(!targetLive(ctx,m)||!m.factionIds.some(f=>supports(s,m,f)))closeMission(ctx,m,'closed','target_unavailable')
 }
 for(const b of ordered(s.war.battles))if(active(b)&&b.worldEligible&&(!attemptValid(ctx,b)||s.status!=='active')){
  if(b.status==='issued'){const m=s.war.missions[b.missionId];cancel(ctx,b,m.status==='expired'?'expired':'canceled',m.status==='expired'?'deadline':'authorization_changed')}
  else {b.worldEligible=false;ctx.emit('battle.invalidated',{battleId:b.id,missionId:b.missionId,actorId:b.actorId,reason:'world_changed'})}
 }
 for(const k of Object.keys(s.war.recoveryGrace))if(s.actors[k]?.status!=='awaiting')delete s.war.recoveryGrace[k];
 if(s.status!=='active'){s.war.pendingAdvance=false;s.war.paused=false}
 reconcileStrategic(ctx);
}
export function beforeAdvance(ctx){
 if(!ctx.w)return;
 const {s}=ctx;
 check(!s.war.paused&&!s.war.pendingAdvance,'World paused','CONFLICT');
 if(s.mode==='solo'&&!s.war.realtime)check(!Object.values(s.war.battles).some(b=>active(b)&&s.actors[b.actorId].kind==='human'),'A solo battle is still active','CONFLICT')
}
function validateBudget(ctx,a,teammates=[]){
 const {s}=ctx,battles=Object.values(s.war.battles);
 // A participant cannot be allocated twice simultaneously. For simulation,
 // use the issue/start cycle as the one-action-per-cycle occupancy marker.
 const participant=[a.id,...teammates];
 const occupancyTick=s.tick+(a.kind==='human'&&s.mode==='solo'&&!s.war.realtime?1:0);
 for(const k of participant)if(s.actors[k].kind==='bot')check(!own(s.war.botUsedThrough,k)||s.war.botUsedThrough[k]<occupancyTick,'BOT already used this cycle','CONFLICT');
 for(const b of battles){
  const used=[b.actorId,...b.teammates];
  if(!participant.some(k=>used.includes(k)))continue;
  check(!active(b),'Participant already deployed','CONFLICT');

 }
 if(a.kind==='human'&&s.mode==='solo')check(!battles.some(b=>active(b)&&s.actors[b.actorId].kind==='human'),'Solo battle already active','CONFLICT')
}
function issue(ctx,{battleId,missionId,actorId,teammates,guestIds=[],mcvId,orderId,cardIds,optionIds,execution},source){
 const w=policy(ctx),{s}=ctx;check(!s.war.paused&&!s.war.pendingAdvance,'World paused','CONFLICT');
 check(!own(s.war.battles,battleId)&&Object.keys(s.war.battles).length<w.limits.records,'Battle ID/capacity conflict','CONFLICT');
 const a=get(s.actors,actorId,'Actor'),m=get(s.war.missions,missionId,'Mission');
 check(eligible(ctx,m,a),'Actor not eligible for mission','FORBIDDEN');
 check((source==='simulated')===(a.kind==='bot'),'Execution source mismatch');
 check(a.kind==='human'||teammates.length===0,'Simulated BOT cannot have teammates');
 check(!m.secret||m.secret.allowProxy||teammates.length===0,'Restricted mission forbids proxy teammates','FORBIDDEN');
 for(const k of teammates){
  const b=get(s.actors,k,'BOT');check(b.kind==='bot'&&b.proxyOf===a.id&&b.status===a.status&&b.factionId===a.factionId,'Not your available proxy','FORBIDDEN')
 }
 if(guestIds.length){
  check((source==='mock'||source==='external'&&execution)&&s.mode==='solo'&&a.kind==='human'&&!m.secret,'Temporary guest invitations unavailable','FORBIDDEN');
  const allowed=new Set(missionGuests(ctx,missionId,actorId,source==='external'&&!!execution).filter(x=>x.status==='ready').map(x=>x.id));
  check(guestIds.every(k=>allowed.has(k)),'Guest not available for this operation','FORBIDDEN');
  check(teammates.length+guestIds.length<=128&&new Set([...teammates,...guestIds]).size===teammates.length+guestIds.length,'Duplicate or excess participants');
  teammates=[...teammates,...guestIds]
 }
 validateBudget(ctx,a,teammates);
 const t=template(w,m.templateId),p=profile(w,t.profileId);
 const faction=a.factionId===null?s.factions[m.beneficiaryFactionId]:s.factions[a.factionId];
 const campId=a.factionId===null?null:faction.campId;
 if(execution){
  check(source==='external'&&m.target.kind==='contest'&&s.mode==='solo'&&!m.secret,'Invalid external execution','FORBIDDEN');
  const c=s.war.contests[m.target.contestId],enemy=s.factions[m.target.side==='attack'?c.defenderFactionId:c.attackerFactionId];
  check(execution.playerArsenalId===faction.arsenalId&&execution.opponentArsenalId===enemy.arsenalId&&teammates.length<=execution.maxGuests,'Execution roster or arsenal mismatch','FORBIDDEN');
 }
 const request={schemaVersion:1,campaignId:s.campaignId,scenarioId:s.scenarioId,scenarioVersion:s.scenarioVersion,contentDigest:s.contentDigest,battleId,missionId,templateId:t.id,regionId:m.regionId,target:clone(m.target),actorId,actorName:a.name,callsign:a.callsign,...(a.callsignParts?{callsignParts:clone(a.callsignParts)}:{}),teammates:[...teammates],...(guestIds.length?{guestIds:[...guestIds]}:{}),proxyOf:a.proxyOf,factionId:a.factionId,campId,arsenalId:faction.arsenalId,profile:clone(p),settlementPolicy:{reward:clone(t.reward),contribution:clone(t.contribution),experience:clone(t.experience),multiplier:a.kind==='human'&&s.mode==='solo'?w.soloMultiplier:1},seed:parseInt(digest([s.campaignId,battleId]).slice(0,8),16),source,...(execution?{execution:clone(execution)}:{})};
 prepareBattleEconomy(ctx,request,a,m,{mcvId,orderId,cardIds,optionIds});
 freezeFacilityLoadout(ctx,request,m);
 const b={id:battleId,missionId,actorId,proxyOf:a.proxyOf,actorStatus:a.status,factionId:a.factionId,campId,teammates:[...teammates],request,requestDigest:digest(request),source,status:'issued',issuedTick:s.tick,startedTick:null,worldEligible:true,reason:null,result:null,settlement:null};
 s.war.battles[b.id]=b;
 ctx.emit('battle.issued',{battleId,missionId,actorId,source,proxyOf:a.proxyOf});return b
}
function start(ctx,b,d){
 check(!ctx.s.war.paused&&b.status==='issued'&&b.requestDigest===d&&attemptValid(ctx,b),'Battle cannot start','CONFLICT');
 consumeBattleGear(ctx,b);
 b.status='running';b.startedTick=ctx.s.tick;
 if(b.source==='simulated'||ctx.s.mode==='coop'||ctx.s.war.realtime){
  for(const k of [b.actorId,...b.teammates])if(ctx.s.actors[k].kind==='bot')ctx.s.war.botUsedThrough[k]=ctx.s.tick;
 }
 ctx.emit('battle.started',{battleId:b.id,missionId:b.missionId,actorId:b.actorId,source:b.source})
}
function stat(rows,key,outcome,applied){
 if(!own(rows,key))rows[key]=blankStats();
 const r=rows[key];r[outcome]++;r.appliedWP+=Math.abs(applied)
}
function experience(ctx,a,n){
 if(!n||a.kind!=='human'||a.status==='out')return 0;
 const old=rankFor(ctx.c,a.experience);const gained=Math.min(n,1e9-a.experience);
 if(!gained)return 0;
 a.experience+=gained;const rank=rankFor(ctx.c,a.experience);
 ctx.emit('actor.experience_awarded',{actorId:a.id,amount:gained,experience:a.experience});
 if(rank.id!==old.id)ctx.emit('actor.promoted',{actorId:a.id,fromRankId:old.id,rankId:rank.id,proxySlots:rank.proxySlots});
 return gained
}

export function grantRecoveryGrace(ctx,o){
 if(!ctx.w||o.kind!=='recovery')return;
 const h=ctx.s.actors[o.actorId];
 if(h?.status!=='awaiting')return;
 if(!own(ctx.s.war.recoveryGrace,h.id)){
  ctx.s.war.recoveryGrace[h.id]=true;
  h.recoveryUntil=Math.max(h.recoveryUntil,ctx.s.tick+ctx.c.invitationTicks+1);
  for(const b of Object.values(ctx.s.actors))if(b.proxyOf===h.id)b.recoveryUntil=h.recoveryUntil
 }
 o.expiresAt=Math.min(h.recoveryUntil,Math.max(o.expiresAt,ctx.s.tick+ctx.c.invitationTicks+1))
}
function settle(ctx,b,result){
 const {s,w}=ctx;
 check(b.requestDigest===result.requestDigest&&b.source===result.source,'Result does not match issued request','CONFLICT');
 if(b.status==='settled'){check(digest(b.result)===digest(result),'Conflicting result','CONFLICT');return false}
 check(b.status==='running','Battle not running','CONFLICT');
 const a=s.actors[b.actorId],m=s.war.missions[b.missionId],t=b.request.settlementPolicy;
 const effective=s.status==='active'&&b.worldEligible&&attemptValid(ctx,b);
 // In solo the real deployment belongs to the upcoming world cycle.
 // Cancel/error releases it; a valid result occupies it exactly once.
 if(a.kind==='human')for(const k of b.teammates)s.war.botUsedThrough[k]=Math.max(s.war.botUsedThrough[k]??0,s.tick+(s.mode==='solo'&&s.status==='active'&&!s.war.realtime?1:0));
 const multiplier=t.multiplier;
 const baseWP=m.target.kind==='contest'?t.contribution[result.outcome]:0;
 let appliedWP=0,captured=false;
 // Running but stale attempts still receive frozen personal rewards, but
 // can never affect a new contest, expired objective or new faction.

 if(effective&&m.target.kind==='contest'){
  const c=s.war.contests[m.target.contestId],direction=m.target.side==='attack'?1:-1,old=c.progress;
  c.progress=Math.max(0,Math.min(c.target,old+baseWP*multiplier*direction));appliedWP=c.progress-old;
  if(appliedWP)ctx.emit('contest.progress_changed',{contestId:c.id,regionId:c.regionId,previous:old,progress:c.progress,appliedWP});
  if(c.progress===c.target){
   captured=true;s.regions[c.regionId].ownerFactionId=c.attackerFactionId;
   ctx.emit('region.owner_changed',{regionId:c.regionId,fromFactionId:c.defenderFactionId,factionId:c.attackerFactionId,reason:'contest_captured'});
   ctx.emit('region.captured',{regionId:c.regionId,contestId:c.id,fromFactionId:c.defenderFactionId,factionId:c.attackerFactionId});
   closeContest(ctx,c,'captured')
  }
 }
 if(effective&&result.outcome==='win'){
  m.completed++;
  if(m.target.kind==='recovery'){
   const o=s.invitations[m.target.invitationId];o.ready=true;grantRecoveryGrace(ctx,o);
   ctx.emit('invitation.unlocked',{invitationId:o.id,actorId:o.actorId,factionId:o.factionId});
   closeMission(ctx,m,'completed','recovery_ready')
  }else if(m.completed>=m.maxCompletions)closeMission(ctx,m,'completed','target_met')
 }
 const payment=settleBattleEconomy(ctx,b,result.outcome,effective);
 const gained=experience(ctx,a,t.experience[result.outcome]);
 stat(s.war.stats,a.id,result.outcome,appliedWP);
 if(b.proxyOf!==null)stat(s.war.proxyStats,b.proxyOf,result.outcome,appliedWP);
 b.status='settled';b.result=clone(result);b.worldEligible=false;b.reason=null;
 b.settlement={battleId:b.id,missionId:m.id,actorId:a.id,actorName:b.request.actorName,callsign:b.request.callsign,...(b.request.callsignParts?{callsignParts:clone(b.request.callsignParts)}:{}),proxyOf:b.proxyOf,factionId:b.factionId,campId:b.campId,regionId:m.regionId,source:b.source,...(b.request.execution?{backendId:b.request.execution.backendId,teammates:[...b.teammates]}:{}),outcome:result.outcome,baseWP,multiplier,appliedWP,...payment,experience:gained,worldApplied:effective,captured,tick:s.tick};
 ctx.emit('battle.settled',b.settlement);
 reconcileWar(ctx);
 return true
}
function resultFields(a){fields(a,{battleId:identifier,requestDigest:hash,source:v=>choice(v,['mock','external','simulated']),outcome:v=>choice(v,outcomes)})}


// Read-only eligibility used by both proxy orders and the autonomous scheduler.
export function factionEligible(ctx,missionId,factionId){
 const m=ctx.s.war?.missions[missionId];return !!m&&m.status==='open'&&m.expiresAt>ctx.s.tick&&targetLive(ctx,m)&&supports(ctx.s,m,factionId)
}
export function missionEligible(ctx,missionId,actorId){
 const m=ctx.s.war?.missions[missionId];return !!m&&eligible(ctx,m,ctx.s.actors[actorId])
}
export function simulationIndex(ctx){
 const {s,w}=ctx,battles=Object.values(s.war.battles),busy=new Set(),byContest=new Map(),byFaction=new Map();
 let runningHuman=false,runs=0;
 for(const b of battles){
  if(active(b)){
   for(const k of [b.actorId,...b.teammates])busy.add(k);
   if(s.actors[b.actorId].kind==='human')runningHuman=true
  }
  if(b.source==='simulated'&&b.startedTick===s.tick){
   runs++;
   const m=s.war.missions[b.missionId],f=b.factionId??m.beneficiaryFactionId;
   byFaction.set(f,(byFaction.get(f)??0)+1);
   const t=m.target;
   if(t.kind==='contest')byContest.set(t.contestId,(byContest.get(t.contestId)??0)+1)
  }
 }
 return {busy,byContest,byFaction,blocked:battles.length>=w.limits.records||runs>=w.limits.simulationsPerTick||s.mode==='solo'&&!s.war.realtime&&runningHuman}
}
export function simulationAvailable(ctx,actorId,missionId,index=simulationIndex(ctx)){
 const {s,w}=ctx,a=s.actors[actorId],m=s.war.missions[missionId];
 if(index.blocked||!a||a.kind!=='bot'||s.status!=='active'||s.war.paused||s.war.pendingAdvance||index.busy.has(actorId)||(own(s.war.botUsedThrough,actorId)&&s.war.botUsedThrough[actorId]>=s.tick)||!missionEligible(ctx,missionId,actorId))return false;
 if(!canAffordDeployment(ctx,a,m))return false;
 const f=effectiveFaction(s,a,m);
 if(ctx.x&&(index.byFaction.get(f)??0)>=simulationCapacity(ctx,f))return false;
 return m.target.kind!=='contest'||(index.byContest.get(m.target.contestId)??0)<w.limits.simulationsPerContest
}
export function missionCategory(m){return m.target.kind==='contest'?m.target.side:m.target.kind}
export const warCommands={
 'contest.open':{validate:a=>fields(a,{contestId:identifier,regionId:identifier,attackerFactionId:identifier,target:amount,progress:v=>check(int(v,0,1e6),'Invalid progress'),ttl:amount}),
 execute:(ctx,a)=>{
  const w=policy(ctx),{s}=ctx,r=get(s.regions,a.regionId,'Region'),attacker=live(s,a.attackerFactionId),defender=live(s,r.ownerFactionId);
  check(!own(s.war.contests,a.contestId)&&Object.keys(s.war.contests).length<w.limits.records&&count(s.war.contests,c=>c.status==='open')<w.limits.activeContests&&!Object.values(s.war.contests).some(c=>c.status==='open'&&c.regionId===a.regionId),'Contest ID/capacity conflict','CONFLICT');
  check(a.progress<a.target&&relation(s,attacker.campId,defender.campId)==='hostile','Invalid contest','CONFLICT');
  // Trusted authored opening is explicit; dynamic generator will enforce
  // adjacency. No ordinary actor can call this command.
  const c={id:a.contestId,regionId:a.regionId,attackerFactionId:attacker.id,defenderFactionId:defender.id,attackerCampId:attacker.campId,defenderCampId:defender.campId,target:a.target,progress:a.progress,openedAt:s.tick,expiresAt:s.tick+a.ttl,status:'open',reason:null};
  s.war.contests[c.id]=c;ctx.emit('contest.opened',c)
 }},
 'contest.close':{validate:a=>fields(a,{contestId:identifier,reason:v=>check(text(v),'Invalid reason')}),execute:(ctx,a)=>{policy(ctx);const c=get(ctx.s.war.contests,a.contestId,'Contest');check(c.status==='open','Contest closed','CONFLICT');closeContest(ctx,c,a.reason)}},
 'mission.publish':{validate:a=>fields(a,{missionId:identifier,templateId:identifier,target:targetValidate,factionIds:ids,ttl:amount,maxCompletions:amount}),
 execute:(ctx,a)=>{
  const w=policy(ctx),{s,map}=ctx,t=template(w,a.templateId);check(t,'Unknown template');
  check(!own(s.war.missions,a.missionId)&&Object.keys(s.war.missions).length<w.limits.records&&count(s.war.missions,m=>m.status==='open')<w.limits.activeMissions,'Mission ID/capacity conflict','CONFLICT');
  const info=targetInfo(ctx,a.target),p=profile(w,t.profileId);
  check(p.domains.includes(region(map,info.regionId).domain),'Profile cannot execute target domain');
  const secret=secretMissionPolicy(ctx,t.id,a.target);
  const m={id:a.missionId,templateId:t.id,...(secret?{secret}:{}),target:clone(a.target),regionId:info.regionId,beneficiaryFactionId:info.beneficiaryFactionId,factionIds:[...a.factionIds],ownerAtPublish:s.regions[info.regionId].ownerFactionId,openedAt:s.tick,expiresAt:Math.min(s.tick+a.ttl,info.expiresAt),maxCompletions:a.maxCompletions,completed:0,status:'open',closedReason:null};
  check(m.factionIds.every(f=>supports(s,m,f)),'Unauthorized support faction','FORBIDDEN');
  s.war.missions[m.id]=m;ctx.emit('mission.published',m)
 }},
 'mission.close':{validate:a=>fields(a,{missionId:identifier,reason:v=>check(text(v),'Invalid reason')}),execute:(ctx,a)=>{policy(ctx);const m=get(ctx.s.war.missions,a.missionId,'Mission');check(m.status==='open','Mission closed','CONFLICT');closeMission(ctx,m,'closed',a.reason)}},
 'battle.claim':{actor:true,rule:false,validate:a=>{shape(a,['actorId','battleId','missionId','teammates','source'],['mcvId','cardIds','optionIds','guestIds','execution']);if(own(a,'execution')){const x=a.execution;shape(x,['backendId','objective','playerArsenalId','opponentArsenalId','playerBinding','opponentBinding','policyDigest','maxGuests'],['modRef']);if(own(x,'modRef')){shape(x.modRef,['id','version']);check(id(x.modRef.id)&&/^\d+\.\d+\.\d+$/.test(x.modRef.version),'Invalid Mod reference')}check([x.backendId,x.playerArsenalId,x.opponentArsenalId,x.playerBinding,x.opponentBinding].every(id)&&x.objective==='annihilation'&&[0,1].includes(x.maxGuests),'Invalid execution plan');hash(x.policyDigest)}if(own(a,'guestIds'))check(Array.isArray(a.guestIds)&&a.guestIds.length<=128&&a.guestIds.every(id)&&new Set(a.guestIds).size===a.guestIds.length,'Invalid guest IDs');if(own(a,'optionIds'))check(Array.isArray(a.optionIds)&&a.optionIds.length<=8&&a.optionIds.every(id)&&new Set(a.optionIds).size===a.optionIds.length,'Invalid tactical option selection');for(const k of ['actorId','battleId','missionId'])identifier(a[k]);check(Array.isArray(a.teammates)&&a.teammates.length<=128&&a.teammates.every(id)&&new Set(a.teammates).size===a.teammates.length,'Invalid teammates');choice(a.source,['mock','external']);if(own(a,'mcvId'))identifier(a.mcvId);if(own(a,'cardIds'))check(Array.isArray(a.cardIds)&&a.cardIds.length<=9&&a.cardIds.every(id)&&new Set(a.cardIds).size===a.cardIds.length,'Invalid card selection')},
 execute:(ctx,a)=>{human(ctx.s,a.actorId);const b=issue(ctx,a,a.source);return {request:clone(b.request),requestDigest:b.requestDigest}}},
 'battle.start':{rule:false,validate:a=>fields(a,{battleId:identifier,requestDigest:hash}),execute:(ctx,a)=>{policy(ctx);const b=get(ctx.s.war.battles,a.battleId,'Battle');check(b.source!=='simulated','Use simulation command');start(ctx,b,a.requestDigest)}},
 'battle.settle':{rule:false,finished:true,validate:resultFields,execute:(ctx,a)=>{
  policy(ctx);const b=get(ctx.s.war.battles,a.battleId,'Battle');check(b.source!=='simulated','Use simulation command');
  const fresh=settle(ctx,b,a);
  if(fresh){if(b.settlement.worldApplied)ctx.notePlayerIntent(b.actorId,b.missionId);ctx.drain();if(ctx.s.status==='active'&&ctx.s.mode==='solo'&&!ctx.s.war.realtime){if(ctx.s.war.paused)ctx.s.war.pendingAdvance=true;else ctx.advance(1)}}
  return clone(b.settlement)
 }},
 'battle.abort':{actor:true,rule:false,finished:true,validate:a=>fields(a,{actorId:identifier,battleId:identifier,reason:v=>choice(v,['canceled','error'])}),
 execute:(ctx,a)=>{policy(ctx);const b=get(ctx.s.war.battles,a.battleId,'Battle');check(b.actorId===a.actorId&&active(b),'Battle unavailable','CONFLICT');
  if(ctx.e?.cardRules&&ctx.s.mode==='solo'&&b.status==='running'){
   const fresh=settle(ctx,b,{battleId:b.id,requestDigest:b.requestDigest,source:b.source,outcome:'loss'});
   if(fresh){if(b.settlement.worldApplied)ctx.notePlayerIntent(b.actorId,b.missionId);ctx.drain();if(ctx.s.status==='active'&&!ctx.s.war.realtime){if(ctx.s.war.paused)ctx.s.war.pendingAdvance=true;else ctx.advance(1)}}
   return clone(b.settlement)
  }
  cancel(ctx,b,a.reason,a.reason)}},
 'battle.simulate':{rule:false,validate:a=>{shape(a,['actorId','battleId','missionId','outcome'],['orderId']);for(const k of ['actorId','battleId','missionId'])identifier(a[k]);choice(a.outcome,outcomes);if(own(a,'orderId'))identifier(a.orderId)},
 execute:(ctx,a)=>{
  const w=policy(ctx),{s}=ctx,m=get(s.war.missions,a.missionId,'Mission'),actor=get(s.actors,a.actorId,'Actor');
  check(!ctx.d||ctx.directing===true,'Director owns simulated results','FORBIDDEN');
  check(actor.kind==='bot','Simulation requires BOT');check(!Object.values(s.war.battles).some(b=>active(b)&&s.mode==='solo'&&!s.war.realtime&&s.actors[b.actorId].kind==='human'),'Solo battle in progress','CONFLICT');
  const runs=Object.values(s.war.battles).filter(b=>b.source==='simulated'&&b.startedTick===s.tick);
  check(runs.length<w.limits.simulationsPerTick&&(m.target.kind!=='contest'||runs.filter(b=>s.war.missions[b.missionId].target.contestId===m.target.contestId).length<w.limits.simulationsPerContest),'Simulation budget reached','CONFLICT');
  const f=effectiveFaction(s,actor,m);
  check(!ctx.x||runs.filter(b=>(b.factionId??s.war.missions[b.missionId].beneficiaryFactionId)===f).length<simulationCapacity(ctx,f),'Faction command capacity reached','CONFLICT');
  const b=issue(ctx,{...a,teammates:[]},'simulated');start(ctx,b,b.requestDigest);
  settle(ctx,b,{battleId:b.id,requestDigest:b.requestDigest,source:'simulated',outcome:a.outcome});return clone(b.settlement)
 }},
 'world.pause':{rule:false,validate:a=>shape(a,[]),execute:ctx=>{policy(ctx);check(!ctx.s.war.paused,'Already paused');ctx.s.war.paused=true;ctx.emit('world.paused',{})}},
 'world.resume':{rule:false,validate:a=>shape(a,[]),execute:ctx=>{policy(ctx);check(ctx.s.war.paused,'Not paused');ctx.s.war.paused=false;const pending=ctx.s.war.pendingAdvance;ctx.s.war.pendingAdvance=false;ctx.emit('world.resumed',{});ctx.drain();if(pending&&ctx.s.status==='active')ctx.advance(1)}},
 'region.occupy':{actor:true,rule:false,validate:a=>fields(a,{actorId:identifier,regionId:identifier}),execute:(ctx,a)=>{
  const w=policy(ctx),{s,map}=ctx,h=human(s,a.actorId);beforeAdvance(ctx);
  check(h.status==='normal'&&s.mode==='solo'&&validFaction(s,h.factionId),'Occupation unavailable','FORBIDDEN');
  const r=get(s.regions,a.regionId,'Region'),topo=region(map,a.regionId);
  check(r.ownerFactionId===null&&topo.domain==='land'&&topo.neighbors.some(n=>s.regions[n].ownerFactionId===h.factionId),'Requires adjacent unowned land','CONFLICT');
  check(h.funds>=w.occupationCost,'Insufficient funds','CONFLICT');spendFunds(ctx,'actor',h.id,w.occupationCost,'region_occupation',a.regionId);r.ownerFactionId=h.factionId;
  ctx.emit('region.owner_changed',{regionId:a.regionId,fromFactionId:null,factionId:h.factionId,reason:'occupied'});
  ctx.emit('region.occupied',{actorId:h.id,factionId:h.factionId,regionId:a.regionId,cost:w.occupationCost});
  reconcileWar(ctx);ctx.drain();if(s.status==='active'&&!s.war.realtime)ctx.advance(1)
 }}
};

export function assertWar(s,w,map){
 if(!w){check(!own(s,'war'),'Unexpected war state','INVALID_STATE');return}
 const x=s.war;shape(x,['paused','pendingAdvance','contests','missions','battles','stats','proxyStats','botUsedThrough','recoveryGrace'],['cities','realtime']);
 check(!own(x,'realtime')||x.realtime===true&&s.mode==='solo'&&!x.pendingAdvance,'Invalid realtime clock state','INVALID_STATE');
 check(typeof x.paused==='boolean'&&typeof x.pendingAdvance==='boolean'&&(!x.pendingAdvance||x.paused&&s.mode==='solo'),'Invalid pause state','INVALID_STATE');
 for(const k of ['contests','missions','battles','stats','proxyStats','botUsedThrough','recoveryGrace'])check(record(x[k]),'Invalid war records','INVALID_STATE');
 for(const k of ['contests','missions','battles'])check(Object.keys(x[k]).length<=w.limits.records,'War records exceeded','INVALID_STATE');
 const opened=new Set();
 for(const [k,c] of Object.entries(x.contests)){
  check(id(k)&&c.id===k&&own(s.regions,c.regionId)&&own(s.factions,c.attackerFactionId)&&own(s.factions,c.defenderFactionId)&&own(s.camps,c.attackerCampId)&&own(s.camps,c.defenderCampId)&&int(c.target,1,1e6)&&int(c.progress,0,c.target)&&int(c.openedAt,0,s.tick)&&int(c.expiresAt,c.openedAt+1)&&['open','closed'].includes(c.status),'Invalid contest','INVALID_STATE');
  if(c.status==='open'){check(!opened.has(c.regionId)&&contestValid(s,c)&&c.expiresAt>s.tick&&c.progress<c.target&&s.status==='active','Invalid active contest','INVALID_STATE');opened.add(c.regionId)}
 }
 check(opened.size<=w.limits.activeContests,'Too many contests','INVALID_STATE');
 for(const [k,m] of Object.entries(x.missions)){
  check(id(k)&&k===m.id&&template(w,m.templateId)&&own(s.regions,m.regionId)&&Array.isArray(m.factionIds)&&m.factionIds.length&&m.factionIds.every(f=>own(s.factions,f))&&int(m.openedAt,0,s.tick)&&int(m.expiresAt,m.openedAt+1)&&int(m.maxCompletions,1,1e6)&&int(m.completed,0,m.maxCompletions)&&['open','closed','expired','completed'].includes(m.status),'Invalid mission','INVALID_STATE');
  targetValidate(m.target);
  check(m.target.kind==='contest'?own(x.contests,m.target.contestId):m.target.kind==='recovery'?own(s.invitations,m.target.invitationId):!!site(w,m.target.siteId),'Invalid mission target','INVALID_STATE');
  if(m.status==='open')check(s.status==='active'&&m.expiresAt>s.tick&&m.completed<m.maxCompletions&&targetLive({s,w,map},m)&&m.factionIds.some(f=>supports(s,m,f)),'Invalid open mission','INVALID_STATE')
 }
 check(count(x.missions,m=>m.status==='open')<=w.limits.activeMissions,'Too many missions','INVALID_STATE');
 for(const [k,v] of Object.entries(x.botUsedThrough))check(s.actors[k]?.kind==='bot'&&int(v,0,s.tick+1),'Invalid BOT occupancy','INVALID_STATE');
 for(const [k,v] of Object.entries(x.recoveryGrace))check(s.actors[k]?.kind==='human'&&s.actors[k].status==='awaiting'&&v===true,'Invalid recovery grace','INVALID_STATE');
 const busy=new Set();
 for(const [k,b] of Object.entries(x.battles)){
  check(id(k)&&b.id===k&&own(s.actors,b.actorId)&&own(x.missions,b.missionId)&&['issued','running',...terminal].includes(b.status)&&['mock','external','simulated'].includes(b.source)&&b.requestDigest===digest(b.request)&&b.request.battleId===k&&b.request.campaignId===s.campaignId&&b.request.actorId===b.actorId&&b.request.missionId===b.missionId&&int(b.issuedTick,0,s.tick)&&(b.startedTick===null||int(b.startedTick,b.issuedTick,s.tick))&&typeof b.worldEligible==='boolean'&&Array.isArray(b.teammates)&&new Set(b.teammates).size===b.teammates.length&&b.teammates.every(t=>own(s.actors,t)&&s.actors[t].kind==='bot'),'Invalid battle','INVALID_STATE');
  const m=x.missions[b.missionId],t=template(w,m.templateId),p=profile(w,t.profileId);
  check(b.request.source===b.source&&b.request.scenarioId===s.scenarioId&&b.request.scenarioVersion===s.scenarioVersion&&b.request.contentDigest===s.contentDigest&&b.request.regionId===m.regionId&&b.request.templateId===m.templateId&&b.request.proxyOf===b.proxyOf&&b.request.factionId===b.factionId&&b.request.campId===b.campId&&digest(b.request.teammates)===digest(b.teammates)&&digest(b.request.target)===digest(m.target)&&digest(b.request.profile)===digest(p)&&text(b.request.actorName)&&text(b.request.callsign)&&digest(b.request.settlementPolicy)===digest({reward:t.reward,contribution:t.contribution,experience:t.experience,multiplier:s.actors[b.actorId].kind==='human'&&s.mode==='solo'?w.soloMultiplier:1})&&(b.source==='simulated')===(s.actors[b.actorId].kind==='bot'),'Invalid frozen battle request','INVALID_STATE');
  if(own(b.request,'guestIds'))check((b.source==='mock'||b.source==='external'&&b.request.execution)&&s.mode==='solo'&&Array.isArray(b.request.guestIds)&&b.request.guestIds.length>0&&new Set(b.request.guestIds).size===b.request.guestIds.length&&b.request.guestIds.every(k=>b.teammates.includes(k)),'Invalid temporary guest receipt','INVALID_STATE');
  if(active(b)){for(const a of [b.actorId,...b.teammates]){check(!busy.has(a),'Duplicate active participant','INVALID_STATE');busy.add(a)}}
  if(b.status==='issued')check(b.startedTick===null&&b.worldEligible&&attemptValid({s,w,map},b),'Invalid issued battle','INVALID_STATE');
  if(b.status==='running')check(b.startedTick!==null&&(!b.worldEligible||attemptValid({s,w,map},b)),'Invalid running battle','INVALID_STATE');
  if(b.status==='settled')check(b.startedTick!==null&&record(b.result)&&record(b.settlement)&&b.settlement.battleId===k&&b.result.requestDigest===b.requestDigest&&b.result.source===b.source&&outcomes.includes(b.result.outcome)&&b.settlement.outcome===b.result.outcome&&!b.worldEligible,'Invalid settled battle','INVALID_STATE');
  else check(b.result===null&&b.settlement===null,'Unexpected battle result','INVALID_STATE')
 }
 for(const rows of [x.stats,x.proxyStats])for(const [k,v] of Object.entries(rows)){check(own(s.actors,k),'Unknown stats actor','INVALID_STATE');shape(v,['win','loss','draw','appliedWP']);check(Object.values(v).every(n=>int(n)),'Invalid stats','INVALID_STATE')}
}
export function warView(ctx,actorId){
 const {s}=ctx;if(!ctx.w)return undefined;
 return {paused:s.war.paused,pendingAdvance:s.war.pendingAdvance,contests:ordered(s.war.contests).filter(c=>c.status==='open'),missions:ordered(s.war.missions).filter(m=>m.status==='open'&&(actorId===null||eligible(ctx,m,s.actors[actorId]))),activeBattles:ordered(s.war.battles).filter(b=>active(b)&&(actorId===null||b.actorId===actorId||b.proxyOf===actorId)),stats:actorId===null?s.war.stats:s.war.stats[actorId]??blankStats(),proxyStats:actorId===null?s.war.proxyStats:s.war.proxyStats[actorId]??blankStats()}
}
