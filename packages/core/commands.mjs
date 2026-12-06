import {validIdentity,validParts,callsignText} from './identity.mjs';
import {cityCommands} from './cities.mjs';
import {authorizationCommands} from './authorizations.mjs';
import {runAutonomy} from './autonomy.mjs';
import {strategicCommands,canRecruitCleared} from './strategic.mjs';
import {personageCommands} from './personages.mjs';
import {intelligenceCommands} from './intelligence.mjs';
import {governanceCommands,reconcileGovernance,runGovernance,canRecruitOfficial} from './governance.mjs';
import {facilityCommands,runFacilities,inheritFacilityStock} from './facilities.mjs';
import {economyCommands,spendFunds,inheritFunds,beforeFactionTerminate,reconcileEconomy} from './economy.mjs';
import {directorCommands,reconcileDirector,runDirector,pulseDirector} from './director.mjs';
import {warCommands,reconcileWar,beforeAdvance,grantRecoveryGrace} from './war.mjs';
import {requireThat as check,shape,id,int,text,scalar,own,get,pair,RELATIONS,rankFor,isPuppetSlot,refreshCampStatus} from './model.mjs';

const identifier=v=>check(id(v),'Invalid ID');
const name=v=>check(text(v),'Invalid name');
const color=v=>check(typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v),'Invalid color');
const choice=(v,values)=>check(values.includes(v),'Invalid option');
const nullableId=v=>{if(v!==null)identifier(v)};
const boolean=v=>check(typeof v==='boolean','Invalid boolean');
const amount=v=>check(int(v,1,1e9),'Invalid amount');
const fields=(a,spec)=>{shape(a,Object.keys(spec));for(const [k,fn] of Object.entries(spec))fn(a[k])};
const live=(s,id)=>{const f=get(s.factions,id,'Faction');check(f.status!=='terminated','Faction terminated','CONFLICT');return f};
const human=(s,id)=>{const a=get(s.actors,id,'Actor');check(a.kind==='human'&&a.status!=='out','Human actor unavailable','FORBIDDEN');return a};
const normal=(s,id)=>{const a=human(s,id);check(a.status==='normal','Actor awaiting recovery','CONFLICT');return a};
export function campRelation(s,a,b){
 if(a===b)return 'cooperative';
 return s.relations[pair(a,b)]??'neutral'
}
function refreshCamps(s){
 refreshCampStatus(s)
}
function newCamp(ctx,id,label,tint){
 const {s,c}=ctx;check(!own(s.camps,id)&&Object.keys(s.camps).length<c.limits.camps,'Camp ID/capacity conflict','CONFLICT');
 for(const other of Object.keys(s.camps))s.relations[pair(id,other)]='neutral';
 s.camps[id]={id,name:label,color:tint,status:'active'};
 ctx.emit('camp.created',{campId:id})
}
function syncProxies(s,h){
 for(const a of Object.values(s.actors))if(a.proxyOf===h.id){
  a.factionId=h.factionId;a.status=h.status;a.recoveryUntil=h.recoveryUntil;a.formerFactionId=h.formerFactionId
 }
}
function closeOffers(ctx,actorId,reason,except=null){
 for(const o of Object.values(ctx.s.invitations))if(o.actorId===actorId&&o.status==='open'&&o.id!==except){
  o.status='closed';ctx.emit('invitation.closed',{invitationId:o.id,actorId,reason})
 }
}
function setFaction(ctx,h,factionId){
 const from=h.factionId??h.formerFactionId;h.factionId=factionId;h.status='normal';h.recoveryUntil=null;h.formerFactionId=null;
 syncProxies(ctx.s,h);
 ctx.emit('actor.joined',{actorId:h.id,fromFactionId:from,factionId})
}
function out(ctx,h,reason){
 h.formerFactionId=h.factionId??h.formerFactionId;h.factionId=null;h.status='out';h.recoveryUntil=null;
 syncProxies(ctx.s,h);closeOffers(ctx,h.id,reason);ctx.emit('actor.out',{actorId:h.id,reason})
}
function owner(ctx,regionId,factionId,reason){
 const r=get(ctx.s.regions,regionId,'Region');
 if(factionId!==null)live(ctx.s,factionId);
 if(r.ownerFactionId!==factionId){
  const previous=r.ownerFactionId;r.ownerFactionId=factionId;
  ctx.emit('region.owner_changed',{regionId,fromFactionId:previous,factionId,reason})
 }
}
function eligible(ctx,h,f){
 if(f.id===h.factionId||isPuppetSlot(ctx.s,f.id))return false;
 const origin=h.factionId??h.formerFactionId;
 return origin===null||campRelation(ctx.s,ctx.s.factions[origin].campId,f.campId)!=='hostile'
}
// Expiration is an explicit world-cycle operation, never wall-clock time.
export function advance(ctx,n){
 beforeAdvance(ctx);
 for(let i=0;i<n&&ctx.s.status==='active';i++){
  ctx.s.tick++;
  if(ctx.c.calendar)ctx.s.calendarHour=ctx.s.tick*6;
  for(const o of Object.values(ctx.s.invitations))if(o.status==='open'&&o.expiresAt<=ctx.s.tick){o.status='expired';ctx.emit('invitation.expired',{invitationId:o.id,actorId:o.actorId})}
  for(const a of Object.values(ctx.s.actors))if(a.kind==='human'&&a.status==='awaiting'&&a.recoveryUntil<=ctx.s.tick)out(ctx,a,'recovery_deadline');
  reconcileWar(ctx);reconcileDirector(ctx);reconcileEconomy(ctx);reconcileGovernance(ctx);
  ctx.emit('world.ticked',{tick:ctx.s.tick});ctx.drain();
  runGovernance(ctx);
  runFacilities(ctx);
  reconcileWar(ctx);reconcileDirector(ctx);reconcileEconomy(ctx);reconcileGovernance(ctx);ctx.drain();
  runAutonomy(ctx);
  runDirector(ctx);
  ctx.observeCycle?.()
 }
}
const registry={
 ...personageCommands,
 ...warCommands,
 ...directorCommands,
 ...economyCommands,
 ...facilityCommands,
 ...governanceCommands,
 ...intelligenceCommands,
 ...strategicCommands,
 ...cityCommands,
 ...authorizationCommands,
 'contract.publish':{
  validate:a=>{
   shape(a,['contractId','planId','payer','mission']);
   warCommands['mission.publish'].validate(a.mission);
   economyCommands['contract.open'].validate({contractId:a.contractId,missionId:a.mission.missionId,planId:a.planId,payer:a.payer})
  },
  execute:(ctx,a)=>{
   warCommands['mission.publish'].execute(ctx,a.mission);
   return economyCommands['contract.open'].execute(ctx,{contractId:a.contractId,missionId:a.mission.missionId,planId:a.planId,payer:a.payer})
  }
 },
 'camp.set_relation':{
  validate:a=>fields(a,{a:identifier,b:identifier,status:v=>choice(v,RELATIONS)}),
  execute:(ctx,a)=>{
   const x=get(ctx.s.camps,a.a,'Camp'),y=get(ctx.s.camps,a.b,'Camp');check(x.id!==y.id&&x.status==='active'&&y.status==='active','Relation requires distinct active camps');
   const key=pair(x.id,y.id),oldStatus=ctx.s.relations[key];if(oldStatus===a.status)return;
   ctx.s.relations[key]=a.status;ctx.emit('camp.relation_changed',{a:[x.id,y.id].sort()[0],b:[x.id,y.id].sort()[1],oldStatus,status:a.status});
   // Old offers cannot bypass a newly hostile relationship.
   for(const o of Object.values(ctx.s.invitations))if(o.status==='open'&&!eligible(ctx,ctx.s.actors[o.actorId],ctx.s.factions[o.factionId])){
    o.status='closed';ctx.emit('invitation.closed',{invitationId:o.id,actorId:o.actorId,reason:'relation_changed'})
   }
  }
 },
 'faction.create':{
  actor:true,validate:a=>{shape(a,['actorId','factionId','name','campId','campName','color','arsenalId'],['identity']);for(const k of ['actorId','factionId','campId','arsenalId'])identifier(a[k]);name(a.name);name(a.campName);color(a.color);if(own(a,'identity'))check(validIdentity(a.identity),'Invalid faction identity') },
  execute:(ctx,a)=>{
   const h=normal(ctx.s,a.actorId);check(h.factionId===null,'Leave your faction before creating one','CONFLICT');
   check(!own(ctx.s.factions,a.factionId)&&Object.keys(ctx.s.factions).length<ctx.c.limits.factions&&ctx.c.arsenals.includes(a.arsenalId),'Faction ID/capacity/arsenal conflict');
   check(ctx.c.creation.enabled&&h.experience>=ctx.c.creation.minExperience,'Faction founding unavailable','FORBIDDEN');
   check(h.funds>=ctx.c.creation.cost,'Insufficient personal funds','CONFLICT');
   newCamp(ctx,a.campId,a.campName,a.color);spendFunds(ctx,'actor',h.id,ctx.c.creation.cost,'faction_creation',a.factionId);
   ctx.s.factions[a.factionId]={id:a.factionId,name:a.name,campId:a.campId,arsenalId:a.arsenalId,funds:0,status:'normal',...(ctx.f?{stock:{}}:{}),...(a.identity?{identity:a.identity}:{})};
   ctx.emit('faction.created',{factionId:a.factionId,campId:a.campId,actorId:h.id,cost:ctx.c.creation.cost});
   setFaction(ctx,h,a.factionId);closeOffers(ctx,h.id,'joined')
  }
 },
 'faction.set_identity':{
  actor:true,rule:false,validate:a=>{shape(a,['actorId','identity']);identifier(a.actorId);check(validIdentity(a.identity),'Invalid faction identity')},
  execute:(ctx,a)=>{
   const h=normal(ctx.s,a.actorId),f=h.factionId,office=f===null?null:ctx.s.governance?.offices[f];
   check(office&&(office.representative===h.id||office.officers.includes(h.id))&&h.experience>=ctx.g.officerMinExperience,'Faction representative or officer required','FORBIDDEN');
   ctx.s.factions[f].identity=a.identity;
   ctx.emit('faction.identity_changed',{factionId:f,actorId:h.id,colorId:a.identity.colorId,emblemKind:a.identity.emblem.kind})
  }
 },
 'faction.independent':{
  validate:a=>fields(a,{factionId:identifier,campId:identifier,name,color}),
  execute:(ctx,a)=>{
   const f=live(ctx.s,a.factionId),old=f.campId;check(!isPuppetSlot(ctx.s,f.id),'Reserved puppet slot cannot change camp','FORBIDDEN');newCamp(ctx,a.campId,a.name,a.color);f.campId=a.campId;refreshCamps(ctx.s);
   ctx.emit('faction.camp_changed',{factionId:f.id,fromCampId:old,campId:f.campId})
  }
 },
 'faction.move':{
  validate:a=>fields(a,{factionId:identifier,campId:identifier}),
  execute:(ctx,a)=>{
   const f=live(ctx.s,a.factionId),c=get(ctx.s.camps,a.campId,'Camp');check(!isPuppetSlot(ctx.s,f.id),'Reserved puppet slot cannot change camp','FORBIDDEN');check(c.status==='active','Cannot join archived camp','CONFLICT');
   if(f.campId===c.id)return;const from=f.campId;f.campId=c.id;refreshCamps(ctx.s);ctx.emit('faction.camp_changed',{factionId:f.id,fromCampId:from,campId:c.id})
  }
 },
 'faction.set_status':{
  validate:a=>fields(a,{factionId:identifier,status:v=>choice(v,['normal','crisis'])}),
  execute:(ctx,a)=>{const f=live(ctx.s,a.factionId);if(f.status===a.status)return;const oldStatus=f.status;f.status=a.status;ctx.emit('faction.status_changed',{factionId:f.id,oldStatus,status:a.status})}
 },
 'region.attack':{actor:true,rule:false,validate:a=>fields(a,{actorId:identifier,regionId:identifier,contestId:identifier,attackMissionId:identifier,defenseMissionId:identifier}),execute:(ctx,a)=>{
  const p=ctx.c.regionalActions,h=normal(ctx.s,a.actorId),s=ctx.s,f=live(s,h.factionId),r=get(s.regions,a.regionId,'Region'),target=ctx.map.regions.find(x=>x.id===a.regionId);
  check(p&&ctx.w&&ctx.d?.fronts&&!s.war.paused&&target?.domain==='land'&&target.neighbors.some(k=>s.regions[k].ownerFactionId===f.id),'Adjacent land target required','CONFLICT');
  check(!ctx.d.fronts.enabledFlag||s.flags[ctx.d.fronts.enabledFlag]===true,'Campaign fronts not unlocked','CONFLICT');
  const enemy=live(s,r.ownerFactionId);check(campRelation(s,f.campId,enemy.campId)==='hostile','Target is not hostile','FORBIDDEN');
  check(Object.values(s.war.contests).filter(c=>c.status==='open'&&c.attackerFactionId===f.id).length<ctx.d.fronts.maxPerAttacker,'Faction front limit reached','CONFLICT');
  spendFunds(ctx,'actor',h.id,p.attackCost,'regional_attack',a.contestId);
  ctx.perform({type:'contest.open',args:{contestId:a.contestId,regionId:a.regionId,attackerFactionId:f.id,target:p.targetWP,progress:0,ttl:p.ttl}});
  for(const [side,factionId,missionId] of [['attack',f.id,a.attackMissionId],['defense',enemy.id,a.defenseMissionId]])ctx.perform({type:'mission.publish',args:{missionId,templateId:p.templateId,target:{kind:'contest',contestId:a.contestId,side},factionIds:[factionId],ttl:p.ttl,maxCompletions:1000}})
 }},
 'region.scout':{actor:true,rule:false,validate:a=>fields(a,{actorId:identifier,regionId:identifier,actionId:identifier}),execute:(ctx,a)=>{
  const p=ctx.c.regionalActions,h=normal(ctx.s,a.actorId),s=ctx.s,f=live(s,h.factionId),target=ctx.map.regions.find(x=>x.id===a.regionId);
  check(p&&ctx.g&&!s.war.paused&&target&&target.neighbors.some(k=>s.regions[k].ownerFactionId===f.id),'Adjacent sector required','CONFLICT');
  spendFunds(ctx,'actor',h.id,p.scoutCost,'regional_scout',a.actionId);
  ctx.perform({type:'intelligence.observe',args:{factionId:f.id,regionId:a.regionId,level:2}})
 }},
 'region.nickname':{
  actor:true,rule:false,validate:a=>fields(a,{actorId:identifier,regionId:identifier,nickname:v=>check(v===''||text(v,40),'Invalid region nickname')}),
  execute:(ctx,a)=>{
   const h=normal(ctx.s,a.actorId),r=get(ctx.s.regions,a.regionId,'Region'),f=h.factionId;
   check(f!==null&&r.ownerFactionId===f,'Only the controlling faction may name a region','FORBIDDEN');
   const office=ctx.s.governance?.offices[f];
   check(office&&(office.representative===h.id||office.officers.includes(h.id))&&h.experience>=ctx.g.officerMinExperience,'Faction representative or officer required','FORBIDDEN');
   const nickname=a.nickname.trim(),old=r.nicknames?.[f]??'';
   if(old===nickname)return;
   if(nickname){r.nicknames??={};r.nicknames[f]=nickname}
   else if(r.nicknames){delete r.nicknames[f];if(!Object.keys(r.nicknames).length)delete r.nicknames}
   ctx.emit('region.renamed',{regionId:a.regionId,factionId:f,actorId:h.id,nickname})
  }
 },
 'region.set_owner':{
  validate:a=>fields(a,{regionId:identifier,factionId:nullableId,reason:name}),
  execute:(ctx,a)=>owner(ctx,a.regionId,a.factionId,a.reason)
 },
 'faction.terminate':{
  validate:a=>fields(a,{factionId:identifier,successorFactionId:nullableId,reason:name}),
  execute:(ctx,a)=>{
   const {s,c}=ctx,f=live(s,a.factionId);check(a.successorFactionId!==f.id,'Invalid successor');
   const successor=a.successorFactionId===null?null:live(s,a.successorFactionId);
   // Transfer remaining treasury only to the explicitly named successor.
   // Otherwise it remains frozen on the archived record; no personal payout.
   beforeFactionTerminate(ctx,f.id);
   const funds=f.funds;
   if(successor){inheritFunds(ctx,f.id,successor.id,funds);inheritFacilityStock(ctx,f.id,successor.id)}
   const changed=[];
   for(const [regionId,r] of Object.entries(s.regions))if(r.ownerFactionId===f.id){r.ownerFactionId=successor?.id??null;changed.push(regionId)}
   if(changed.length)ctx.emit('region.ownership_batch_changed',{regionIds:changed.sort(),fromFactionId:f.id,factionId:successor?.id??null,reason:'faction_terminated'});
   f.status='terminated';refreshCamps(s);
   for(const h of Object.values(s.actors))if(h.kind==='human'&&h.factionId===f.id){
    h.factionId=null;h.formerFactionId=f.id;h.status='awaiting';h.recoveryUntil=s.tick+c.recoveryTicks;syncProxies(s,h);
    ctx.emit('actor.recovery_started',{actorId:h.id,formerFactionId:f.id,expiresAt:h.recoveryUntil});
    // A crisis invitation already made by another eligible faction survives.
    for(const o of Object.values(s.invitations))if(o.actorId===h.id&&o.status==='open'){
     if(o.factionId===f.id||!eligible(ctx,h,s.factions[o.factionId])){o.status='closed';ctx.emit('invitation.closed',{invitationId:o.id,actorId:h.id,reason:'faction_terminated'})}
     else{o.kind='recovery';o.expiresAt=Math.min(o.expiresAt,h.recoveryUntil)}
    }
   }
   for(const b of Object.values(s.actors))if(b.kind==='bot'&&b.proxyOf===null&&b.factionId===f.id){b.factionId=null;b.formerFactionId=f.id;ctx.emit('actor.unassigned',{actorId:b.id,fromFactionId:f.id,reason:'faction_terminated'})}
   for(const o of Object.values(s.invitations))if(o.factionId===f.id&&o.status==='open'){o.status='closed';ctx.emit('invitation.closed',{invitationId:o.id,actorId:o.actorId,reason:'faction_terminated'})}
   ctx.emit('faction.terminated',{factionId:f.id,successorFactionId:a.successorFactionId,treasuryTransferred:successor?funds:0,reason:a.reason})
  }
 },
 'actor.rename':{
  actor:true,validate:a=>{shape(a,['actorId','name','callsign'],['callsignParts']);identifier(a.actorId);name(a.name);name(a.callsign);if(own(a,'callsignParts'))check(validParts(a.callsignParts)&&a.callsign===callsignText(a.callsignParts),'Invalid callsign word keys')},
  execute:(ctx,a)=>{
   const h=human(ctx.s,a.actorId);if(h.name===a.name&&h.callsign===a.callsign&&JSON.stringify(h.callsignParts??null)===JSON.stringify(a.callsignParts??null))return;
   const previous={name:h.name,callsign:h.callsign};h.name=a.name;h.callsign=a.callsign;
   if(a.callsignParts)h.callsignParts=a.callsignParts;else delete h.callsignParts;
   ctx.emit('actor.renamed',{actorId:h.id,previous,name:h.name,callsign:h.callsign})
  }
 },
 'actor.leave':{
  actor:true,validate:a=>fields(a,{actorId:identifier}),
  execute:(ctx,a)=>{
   const h=normal(ctx.s,a.actorId);check(h.factionId!==null,'No faction to leave','CONFLICT');
   const previous=h.factionId;h.factionId=null;h.formerFactionId=previous;syncProxies(ctx.s,h);
   closeOffers(ctx,h.id,'voluntary_leave');ctx.emit('actor.left',{actorId:h.id,factionId:previous})
  }
 },
 'actor.award_experience':{
  validate:a=>fields(a,{actorId:identifier,amount}),
  execute:(ctx,a)=>{
   const h=normal(ctx.s,a.actorId);check(int(h.experience+a.amount,0,1e9),'Experience overflow');
   const old=rankFor(ctx.c,h.experience);h.experience+=a.amount;
   const rank=rankFor(ctx.c,h.experience);ctx.emit('actor.experience_awarded',{actorId:h.id,amount:a.amount,experience:h.experience});
   if(rank.id!==old.id)ctx.emit('actor.promoted',{actorId:h.id,fromRankId:old.id,rankId:rank.id,proxySlots:rank.proxySlots})
  }
 },
 'squad.recruit':{
  actor:true,validate:a=>fields(a,{actorId:identifier,botId:identifier}),
  execute:(ctx,a)=>{
   const h=normal(ctx.s,a.actorId),b=get(ctx.s.actors,a.botId,'BOT');
   check(h.factionId!==null&&b.kind==='bot'&&b.status==='normal'&&b.factionId===h.factionId&&b.proxyOf===null&&!b.locked,'BOT unavailable','CONFLICT');
   check(Object.values(ctx.s.actors).filter(x=>x.proxyOf===h.id).length<rankFor(ctx.c,h.experience).proxySlots,'Rank capacity reached','CONFLICT');
   check(canRecruitOfficial(ctx,b.id),'Official must relinquish office before recruitment','CONFLICT');
   check(canRecruitCleared(ctx,b.id),'BOT clearance must be revoked before recruitment','CONFLICT');
   b.proxyOf=h.id;b.formerFactionId=h.formerFactionId;ctx.emit('squad.recruited',{actorId:h.id,botId:b.id})
  }
 },
 'squad.release':{
  actor:true,validate:a=>fields(a,{actorId:identifier,botId:identifier}),
  execute:(ctx,a)=>{
   const h=human(ctx.s,a.actorId),b=get(ctx.s.actors,a.botId,'BOT');check(b.proxyOf===h.id,'Not your proxy','FORBIDDEN');
   b.proxyOf=null;b.status='normal';b.recoveryUntil=null;b.formerFactionId=null;
   ctx.emit('squad.released',{actorId:h.id,botId:b.id})
  }
 },
 'invitation.issue':{
  validate:a=>fields(a,{invitationId:identifier,actorId:identifier,factionId:identifier,requiresRescue:boolean}),
  execute:(ctx,a)=>{
   const {s,c}=ctx,h=human(s,a.actorId),f=live(s,a.factionId);
   check(!own(s.invitations,a.invitationId)&&eligible(ctx,h,f),'Invitation conflict','CONFLICT');
   check(!Object.values(s.invitations).some(o=>o.status==='open'&&o.actorId===h.id&&o.factionId===f.id),'Invitation already open','CONFLICT');
   const kind=h.status==='awaiting'?'recovery':'join';
   const expiresAt=Math.min(s.tick+c.invitationTicks,h.recoveryUntil??Number.MAX_SAFE_INTEGER);
   s.invitations[a.invitationId]={id:a.invitationId,actorId:h.id,factionId:f.id,kind,ready:!a.requiresRescue,expiresAt,status:'open'};
   ctx.emit('invitation.issued',{invitationId:a.invitationId,actorId:h.id,factionId:f.id,kind,requiresRescue:a.requiresRescue,expiresAt})
  }
 },
 'invitation.unlock':{
  // Trusted rule/operator primitive; later battle settlement invokes this
  // after a verified recovery objective. Not a client "win rescue" endpoint.
  validate:a=>fields(a,{invitationId:identifier}),
  execute:(ctx,a)=>{
   const o=get(ctx.s.invitations,a.invitationId,'Invitation');check(o.status==='open'&&!o.ready,'Invitation not awaiting unlock','CONFLICT');
   check(eligible(ctx,human(ctx.s,o.actorId),live(ctx.s,o.factionId)),'Invitation no longer legal','CONFLICT');
   o.ready=true;grantRecoveryGrace(ctx,o);ctx.emit('invitation.unlocked',{invitationId:o.id,actorId:o.actorId,factionId:o.factionId})
  }
 },
 'invitation.accept':{
  actor:true,validate:a=>fields(a,{actorId:identifier,invitationId:identifier}),
  execute:(ctx,a)=>{
   const h=human(ctx.s,a.actorId),o=get(ctx.s.invitations,a.invitationId,'Invitation');
   check(o.actorId===h.id&&o.status==='open'&&o.ready&&o.expiresAt>ctx.s.tick,'Invitation not available','CONFLICT');
   const f=live(ctx.s,o.factionId);check(eligible(ctx,h,f),'Invitation no longer legal','CONFLICT');
   const recovery=h.status==='awaiting';o.status='accepted';setFaction(ctx,h,f.id);closeOffers(ctx,h.id,'joined',o.id);
   ctx.emit(recovery?'actor.recovered':'invitation.accepted',{actorId:h.id,factionId:f.id,invitationId:o.id})
  }
 },
 'invitation.decline':{
  actor:true,validate:a=>fields(a,{actorId:identifier,invitationId:identifier}),
  execute:(ctx,a)=>{
   human(ctx.s,a.actorId);const o=get(ctx.s.invitations,a.invitationId,'Invitation');check(o.actorId===a.actorId&&o.status==='open','Invitation not available','CONFLICT');
   o.status='closed';ctx.emit('invitation.closed',{invitationId:o.id,actorId:a.actorId,reason:'declined'})
  }
 },
 'actor.abandon':{
  actor:true,validate:a=>fields(a,{actorId:identifier}),
  execute:(ctx,a)=>{const h=human(ctx.s,a.actorId);check(h.status==='awaiting','Only awaiting actors can abandon recovery','CONFLICT');out(ctx,h,'abandoned')}
 },
 'flag.set':{
  validate:a=>fields(a,{key:identifier,value:v=>check(scalar(v),'Invalid flag')}),
  execute:(ctx,a)=>{if(own(ctx.s.flags,a.key)&&ctx.s.flags[a.key]===a.value)return;ctx.s.flags[a.key]=a.value;ctx.emit('flag.changed',{key:a.key,value:a.value})}
 },
 'campaign.finish':{
  validate:a=>fields(a,{outcome:name}),
  execute:(ctx,a)=>{for(const o of Object.values(ctx.s.invitations))if(o.status==='open'){o.status='closed';ctx.emit('invitation.closed',{invitationId:o.id,actorId:o.actorId,reason:'campaign_finished'})}
   ctx.s.status='finished';ctx.s.outcome=a.outcome;ctx.emit('campaign.finished',{outcome:a.outcome})}
 },
 'world.realtime':{rule:false,validate:a=>shape(a,[]),execute:ctx=>{
  check(ctx.s.mode==='solo'&&ctx.w&&!ctx.s.war.pendingAdvance&&!Object.values(ctx.s.war.battles).some(b=>['issued','running'].includes(b.status)),'Clock migration requires an idle solo world','CONFLICT');
  ctx.s.war.realtime=true
 }},
 'world.hour':{rule:false,validate:a=>shape(a,[]),execute:ctx=>{check(ctx.c.calendar&&ctx.s.war?.realtime&&!ctx.s.war.paused&&ctx.s.calendarHour<ctx.s.tick*6+5,'Hour unavailable','CONFLICT');ctx.s.calendarHour++;return true}},
 'world.pulse':{rule:false,validate:a=>shape(a,[]),execute:ctx=>{
  check(ctx.s.war?.realtime&&!ctx.s.war.paused,'Realtime clock paused','CONFLICT');return pulseDirector(ctx)
 }},
 'world.advance':{
  rule:false,validate:a=>fields(a,{ticks:amount}),
  execute:(ctx,a)=>{check(a.ticks<=ctx.c.limits.advanceTicks,'Advance exceeds budget');advance(ctx,a.ticks)}
 },
 'world.wait':{
  actor:true,rule:false,validate:a=>fields(a,{actorId:identifier}),
  execute:(ctx,a)=>{human(ctx.s,a.actorId);check(ctx.c.mode==='solo'&&!ctx.s.war?.realtime,'Manual advance is not available in realtime','FORBIDDEN');advance(ctx,1)}
 }
};
export const commandTypes=Object.freeze(Object.keys(registry));
export function validateAction(action,{rule=false}={}){
 shape(action,['type','args']);check(typeof action.type==='string'&&own(registry,action.type),'Unknown command');
 const d=registry[action.type];check(!rule||d.rule!==false,'Command not available in rules');d.validate(action.args);return d
}
export function execute(ctx,action,principal){
 const d=validateAction(action,{rule:principal.kind==='rule'});
 check(ctx.s.status==='active'||d.finished===true&&principal.kind!=='rule','Campaign finished','CONFLICT');
 if(principal.kind==='actor')check(d.actor&&principal.actorId===action.args.actorId,'Command forbidden for actor','FORBIDDEN');
 else check(principal.kind==='operator'||principal.kind==='rule','Unknown principal','FORBIDDEN');
 const value=d.execute(ctx,action.args);
 // Invalidation after any organization change, including independence.
 for(const o of Object.values(ctx.s.invitations))if(o.status==='open'&&!eligible(ctx,ctx.s.actors[o.actorId],ctx.s.factions[o.factionId])){
  o.status='closed';ctx.emit('invitation.closed',{invitationId:o.id,actorId:o.actorId,reason:'eligibility_changed'})
 }
 reconcileWar(ctx);reconcileDirector(ctx);reconcileEconomy(ctx);reconcileGovernance(ctx);
 return value
}
