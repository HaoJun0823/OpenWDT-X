// Optional governance: fixed electorates, explicit scopes and whitelisted
// authoritative actions. No player-supplied operator principal.
import {constructionPlan} from './facilities.mjs';
import {validateAutonomy,eligibleRepresentative,autoProposal,autoExecutionAllowed,autonomousPolicyAllows} from './autonomy.mjs';
import {escrow,transferAsset} from './economy.mjs';
import {requireThat as check,shape,id,int,record,own,get,clone,pair,rankFor,digest,RELATIONS,isPuppetSlot} from './model.mjs';
export const governanceEvents=['governance.appointed','governance.office_vacated','governance.relation_changed','governance.proposed','governance.voted','governance.approved','governance.closed','governance.executed','governance.daily_action','diplomacy.intel_shared','diplomacy.agreement_closed','diplomacy.ceasefire_started','diplomacy.joint_opened','diplomacy.joint_closed'];
const levels=['distant','normal','close'],choices=['yes','no','abstain'];
const open=p=>['open','approved'].includes(p.status);
const live=(s,k)=>id(k)&&own(s.factions,k)&&s.factions[k].status!=='terminated';
const camp=(s,k)=>id(k)&&own(s.camps,k)&&s.camps[k].status==='active';
const rel=(s,a,b)=>a===b?'cooperative':s.relations[pair(a,b)]??'neutral';
const facRel=(s,a,b)=>rel(s,s.factions[a].campId,s.factions[b].campId);
const members=(s,f)=>Object.values(s.actors).filter(a=>a.status==='normal'&&a.factionId===f&&a.proxyOf===null);
const eligible=(s,k,f)=>members(s,f).some(a=>a.id===k)&&live(s,f);
const at=(o,k,v=null)=>own(o,k)?o[k]:v;
const sorted=o=>Object.values(o).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const ident=v=>check(id(v),'Invalid identifier');
const count=v=>check(int(v,1,1000000),'Invalid duration/count');
const requireModule=ctx=>{check(ctx.g,'Governance not enabled','CONFLICT');return ctx.g};
const factionRef=k=>'faction:'+k;
const permittedActions=new Set(['facility.build','facility.accelerate','facility.restore','facility.disable','facility.destroy','facility.activate','facility.share','facility.revoke_share','facility.grant_permit','economy.transfer','contract.publish','contract.close','invitation.issue','faction.independent','faction.move','diplomacy.set_relation','diplomacy.intel_share','diplomacy.close_intel','diplomacy.joint_operation','diplomacy.close_joint','governance.appoint','governance.set_relation','strategic.open_operation','strategic.open_liberation','facility.authorize_public_card','city.public_repair','city.public_use_card','personage.transfer','personage.rescue']);

export function validateGovernance(g,def,map){
 check(def.facilities&&def.economy&&def.war,'Governance requires facilities, economy and war');
 shape(g,['maxProposals','maxAgreements','maxOpenProposals','votesPerTick','executionsPerTick','relationBiasBps','proposalTicks','officerMinExperience','dailyBudget','botYesBps','botFollowBps','initialOffices','initialRelations','shareablePermitTemplates','recruitment','intel'],['autonomy']);
 validateAutonomy(g,def);
 for(const k of ['maxProposals','maxAgreements'])check(int(g[k],1,10000),'Invalid governance cap');
 check(int(g.maxOpenProposals,1,g.maxProposals)&&int(g.votesPerTick,1,128)&&int(g.executionsPerTick,1,16)&&int(g.relationBiasBps,0,10000),'Invalid governance cycle limits');
 check(int(g.proposalTicks,1,1000)&&int(g.officerMinExperience,0,1e9)&&int(g.dailyBudget,0,1e9)&&int(g.botYesBps,0,10000)&&int(g.botFollowBps,0,10000),'Invalid governance policy');
 check(record(g.initialOffices)&&Array.isArray(g.initialRelations),'Invalid governance initialization');
 for(const [f,o] of Object.entries(g.initialOffices)){
  check(def.initial.factions.some(x=>x.id===f),'Unknown office faction');
  shape(o,['representative','officers']);check(o.representative===null||id(o.representative),'Invalid representative');
  check(Array.isArray(o.officers)&&new Set(o.officers).size===o.officers.length&&o.officers.every(id),'Invalid officers');
  for(const k of [...o.officers,...(o.representative===null?[]:[o.representative])]){
   const a=def.initial.actors.find(x=>x.id===k);check(a&&a.factionId===f&&!(a.proxyOf??null)&&a.experience>=g.officerMinExperience,'Ineligible initial official')
  }
 }
 const pairs=new Set();
 for(const r of g.initialRelations){
  shape(r,['a','b','level']);check(r.a!==r.b&&[r.a,r.b].every(k=>def.initial.factions.some(x=>x.id===k))&&levels.includes(r.level)&&!pairs.has(pair(r.a,r.b)),'Invalid faction relation');pairs.add(pair(r.a,r.b))
 }
 check(Array.isArray(g.shareablePermitTemplates)&&new Set(g.shareablePermitTemplates).size===g.shareablePermitTemplates.length&&g.shareablePermitTemplates.every(k=>def.facilities.templates.some(t=>t.id===k&&t.requiresPermit)),'Invalid shareable permit templates');
 shape(g.recruitment,['modes','maxPerTick','cooldownTicks','offerCrisis'],['recoveryPreference']);
 if(own(g.recruitment,'recoveryPreference'))check(Array.isArray(g.recruitment.recoveryPreference)&&new Set(g.recruitment.recoveryPreference).size===g.recruitment.recoveryPreference.length&&g.recruitment.recoveryPreference.every(k=>def.initial.factions.some(f=>f.id===k)),'Invalid recovery preference');
 check(Array.isArray(g.recruitment.modes)&&new Set(g.recruitment.modes).size===g.recruitment.modes.length&&g.recruitment.modes.every(k=>['solo','coop'].includes(k))&&int(g.recruitment.maxPerTick,0,16)&&int(g.recruitment.cooldownTicks,1,10000)&&typeof g.recruitment.offerCrisis==='boolean','Invalid recruitment policy');
 shape(g.intel,['adjacentScore','confirmScore','maxAge','maxObservations'],['alliedVision']);
 check(!own(g.intel,'alliedVision')||typeof g.intel.alliedVision==='boolean','Invalid allied vision policy');
 check(int(g.intel.adjacentScore,0,99)&&int(g.intel.confirmScore,1,100)&&int(g.intel.maxAge,1,100000)&&int(g.intel.maxObservations,map.regions.length,500000),'Invalid intelligence policy')
}
export function initialGovernance(g){
 return {offices:clone(g.initialOffices),relations:Object.fromEntries(g.initialRelations.map(r=>[pair(r.a,r.b),r.level])),proposals:{},intelShares:{},jointOperations:{},ceasefires:{},daily:{},recruitment:{nextId:0,lastOffer:{}}}
}
function office(s,f){return at(s.governance.offices,f,{representative:null,officers:[]})}
function official(ctx,k,f){return eligible(ctx.s,k,f)&&ctx.s.actors[k].experience>=ctx.g.officerMinExperience}
function representative(s,f,k){return eligible(s,k,f)&&office(s,f).representative===k}
function officer(ctx,k,f){return official(ctx,k,f)&&(office(ctx.s,f).representative===k||office(ctx.s,f).officers.includes(k))}
function localHuman(ctx,k){
 const a=get(ctx.s.actors,k,'Actor');check(a.kind==='human'&&a.status==='normal'&&live(ctx.s,a.factionId),'Member unavailable','FORBIDDEN');return a
}
function parseFaction(ref){
 check(typeof ref==='string'&&ref.startsWith('faction:')&&id(ref.slice(8)),'Public faction account required','FORBIDDEN');return ref.slice(8)
}
function controlledFacility(s,k){
 const x=get(s.facilities.instances,k,'Facility');check(x.status!=='destroyed'&&live(s,x.ownerFactionId),'Facility unavailable','CONFLICT');return x.ownerFactionId
}
// Derive required approvals from the action, never from client-supplied
// scope. A cross-faction action cannot masquerade as a domestic proposal.
export function actionScopes(ctx,origin,action){
 const {s}=ctx,a=action.args,t=action.type;
 check(permittedActions.has(t),'Action not available to governance','FORBIDDEN');ctx.validateAction(action);
 const scopes=[{kind:'faction',id:origin}];
 const requireOrigin=f=>check(f===origin,'Action outside proposing faction','FORBIDDEN');
 const bilateral=f=>{check(f!==origin&&live(s,f)&&facRel(s,origin,f)!=='hostile','Counterparty unavailable','CONFLICT');scopes.push({kind:'faction',id:f})};
 if(t==='personage.transfer'){
   requireOrigin(a.factionId);check(s.personages?.[a.personageId]?.factionId===origin,'Personage outside proposing faction','FORBIDDEN');if(a.destinationFactionId!==origin){bilateral(a.destinationFactionId);check(facRel(s,origin,a.destinationFactionId)==='cooperative','Transfer requires cooperation','CONFLICT')}
  }else if(t==='personage.rescue'){requireOrigin(a.factionId);check(s.personages?.[a.personageId]?.factionId===origin,'Personage outside proposing faction','FORBIDDEN')}
  else if(['facility.build','faction.independent','governance.appoint','strategic.open_operation','strategic.open_liberation'].includes(t))requireOrigin(a.factionId);
 else if(['city.public_repair','city.public_use_card'].includes(t))requireOrigin(a.factionId);
  else if(t==='facility.authorize_public_card'){requireOrigin(a.factionId);requireOrigin(controlledFacility(s,a.facilityId))}
  else if(['facility.accelerate','facility.restore','facility.disable','facility.destroy','facility.activate','facility.share'].includes(t)){
  requireOrigin(controlledFacility(s,a.facilityId));if(t==='facility.share'){bilateral(a.recipientFactionId);check(facRel(s,origin,a.recipientFactionId)==='cooperative','Use sharing requires cooperation','CONFLICT')}
 }else if(t==='facility.revoke_share'){
  const g=get(s.facilities.shares,a.shareId,'Share');requireOrigin(g.ownerFactionId)
 }else if(t==='facility.grant_permit'){
  check(ctx.g.shareablePermitTemplates.includes(a.templateId)&&(s.facilities.permits[origin]??[]).includes(a.templateId),'No shareable construction permit','FORBIDDEN');bilateral(a.factionId)
 }else if(t==='economy.transfer'){
  requireOrigin(parseFaction(a.from));
  if(a.to.startsWith('faction:'))bilateral(parseFaction(a.to));
  else {check(a.to.startsWith('actor:')&&eligible(s,a.to.slice(6),origin)&&s.actors[a.to.slice(6)].kind==='human','Allocation outside faction','FORBIDDEN')}
 }else if(t==='contract.publish'){
  requireOrigin(parseFaction(a.payer));
  check(!ctx.x?.secretTemplates.some(p=>p.templateId===a.mission.templateId),'Restricted missions cannot be published by public governance','FORBIDDEN');
  check(a.mission.factionIds.length===1&&a.mission.factionIds[0]===origin,'Use explicit joint-operation approval','FORBIDDEN');
  const target=a.mission.target;
  if(target.kind==='contest'){
   const c=get(s.war.contests,target.contestId,'Contest');requireOrigin(target.side==='attack'?c.attackerFactionId:c.defenderFactionId)
  }
  if(target.kind==='recovery')requireOrigin(get(s.invitations,target.invitationId,'Invitation').factionId);
 }else if(t==='contract.close'){
  const c=get(s.economy.contracts,a.contractId,'Contract');requireOrigin(parseFaction(c.payer))
 }else if(t==='invitation.issue')requireOrigin(a.factionId);
 else if(t==='faction.move'){
  requireOrigin(a.factionId);check(camp(s,a.campId)&&a.campId!==s.factions[origin].campId&&rel(s,s.factions[origin].campId,a.campId)!=='hostile','Destination camp unavailable','CONFLICT');
  scopes.push({kind:'camp',id:a.campId})
 }else if(t==='diplomacy.set_relation'){
  check(a.a===s.factions[origin].campId&&camp(s,a.b)&&a.a!==a.b,'Relation outside proposing camp','FORBIDDEN');
  scopes.length=0;scopes.push({kind:'camp',id:a.a});
  if(a.status!=='hostile')scopes.push({kind:'camp',id:a.b})
 }else if(t==='diplomacy.intel_share'){
  requireOrigin(a.fromFactionId);bilateral(a.toFactionId)
 }else if(t==='diplomacy.close_intel'){
  const g=get(s.governance.intelShares,a.shareId,'Intel share');check([g.fromFactionId,g.toFactionId].includes(origin),'Share outside faction','FORBIDDEN')
 }else if(t==='diplomacy.joint_operation'){
  requireOrigin(a.factionId);bilateral(a.partnerFactionId);check(!ctx.x?.secretTemplates.some(p=>p.templateId===a.templateId),'Restricted mission cannot be a joint operation','FORBIDDEN');check(facRel(s,origin,a.partnerFactionId)==='cooperative','Joint operation requires cooperation','CONFLICT')
 }else if(t==='diplomacy.close_joint'){
  const g=get(s.governance.jointOperations,a.missionId,'Joint operation');check([g.factionId,g.partnerFactionId].includes(origin),'Operation outside faction','FORBIDDEN')
 }else if(t==='governance.set_relation'){
  requireOrigin(a.a);bilateral(a.b)
 }
 return scopes
}
function electorate(ctx,scope){
 const {s,c}=ctx;
 if(scope.kind==='faction'){
  return members(s,scope.id).map(a=>({id:a.id,actorId:a.id,factionId:scope.id,weight:rankFor(c,a.experience).voteWeight,revoked:false,vote:null})).sort((a,b)=>a.id.localeCompare(b.id))
 }
 return Object.values(s.factions).filter(f=>f.status!=='terminated'&&!isPuppetSlot(s,f.id)&&f.campId===scope.id).map(f=>({
  id:f.id,actorId:office(s,f.id).representative,factionId:f.id,weight:1,revoked:false,vote:null
 })).sort((a,b)=>a.id.localeCompare(b.id))
}
function chamberCurrent(s,ch){
 if(ch.kind==='faction')return live(s,ch.id)&&s.factions[ch.id].campId===ch.campId;
 return camp(s,ch.id)&&digest(Object.values(s.factions).filter(f=>f.status!=='terminated'&&!isPuppetSlot(s,f.id)&&f.campId===ch.id).map(f=>f.id).sort())===digest(ch.seats.map(x=>x.factionId).sort())
}
function seatCurrent(s,ch,v){
 return v.actorId!==null&&eligible(s,v.actorId,v.factionId)&&(ch.kind==='faction'||representative(s,v.factionId,v.actorId))
}
function totals(ch){
 const total=ch.seats.reduce((n,x)=>n+x.weight,0),yes=ch.seats.reduce((n,x)=>n+(x.vote==='yes'?x.weight:0),0);
 const possible=yes+ch.seats.reduce((n,x)=>n+(x.vote===null&&!x.revoked?x.weight:0),0);
 return {total,yes,possible}
}
const publicBuild=(ctx,p)=>!!ctx.f?.publicProjects&&p.action.type==='facility.build';
const projectRef=p=>'escrow:project:'+p.id;
const projectHeld=(s,p)=>s.economy.escrows['project:'+p.id]?.funds??0;
function refundProject(ctx,p){
 if(!publicBuild(ctx,p)||!projectHeld(ctx.s,p))return;
 const contributions=new Map();
 for(const r of ctx.s.economy.ledger)if(r.reason==='project_contribution'&&r.ref===p.id)contributions.set(r.from,(contributions.get(r.from)??0)+r.amount);
 for(const [ref,n] of contributions)transferAsset(ctx,projectRef(p),ref,'funds',n,'project_refund',p.id)
}
function close(ctx,p,status,reason){
 refundProject(ctx,p);
 p.status=status;p.reason=reason;p.closedAt=ctx.s.tick;
 ctx.emit('governance.closed',{proposalId:p.id,status,reason})
}
function evaluate(ctx,p){
 if(p.status!=='open')return;
 if(p.chambers.some(ch=>{const t=totals(ch);return t.possible*2<=t.total})){close(ctx,p,'rejected','majority_unreachable');return}
 if(p.chambers.every(ch=>{const t=totals(ch);return t.yes*2>t.total})){
  p.status='approved';p.approvedAt=ctx.s.tick;ctx.emit('governance.approved',{proposalId:p.id})
 }
}
function vote(ctx,p,ch,v,choice){
 check(p.status==='open'&&!v.revoked&&v.vote===null&&seatCurrent(ctx.s,ch,v),'Vote unavailable','FORBIDDEN');
 v.vote=choice;ctx.emit('governance.voted',{proposalId:p.id,chamberKind:ch.kind,chamberId:ch.id,seatId:v.id,actorId:v.actorId,choice});
 evaluate(ctx,p)
}
function shareCurrent(s,g){
 return s.status==='active'&&g.expiresAt>s.tick&&live(s,g.fromFactionId)&&live(s,g.toFactionId)&&s.factions[g.fromFactionId].campId===g.fromCampId&&s.factions[g.toFactionId].campId===g.toCampId&&facRel(s,g.fromFactionId,g.toFactionId)!=='hostile'
}
function closeShare(ctx,g,reason){
 g.status='closed';g.closedAt=ctx.s.tick;g.reason=reason;ctx.emit('diplomacy.agreement_closed',{shareId:g.id,reason})
}
export function reconcileGovernance(ctx){
 if(!ctx.g)return;
 const {s}=ctx,x=s.governance;
 for(const [f,o] of Object.entries(x.offices)){
  if(o.representative!==null&&!official(ctx,o.representative,f)){
   ctx.emit('governance.office_vacated',{factionId:f,actorId:o.representative,role:'representative'});o.representative=null
  }
  o.officers=o.officers.filter(k=>{if(official(ctx,k,f))return true;ctx.emit('governance.office_vacated',{factionId:f,actorId:k,role:'officer'});return false})
 }
 for(const p of sorted(x.proposals))if(open(p)){
  if(s.status!=='active'||!live(s,p.originFactionId)||s.factions[p.originFactionId].campId!==p.originCampId||p.chambers.some(ch=>!chamberCurrent(s,ch))){close(ctx,p,'canceled','organization_changed');continue}
  if(p.expiresAt<=s.tick){close(ctx,p,'expired','deadline');continue}
   if(autoProposal(s,p)&&!eligibleRepresentative(ctx,p.actorId,p.originFactionId)){close(ctx,p,'canceled','autonomous_representative_changed');continue}
   if(publicBuild(ctx,p)){try{constructionPlan(ctx,p.action.args)}catch(err){if(err?.name!=='KernelError')throw err;close(ctx,p,'canceled',err.code);continue}}
  for(const ch of p.chambers)for(const v of ch.seats)if(v.vote===null&&!v.revoked&&!seatCurrent(s,ch,v))v.revoked=true;
  evaluate(ctx,p)
 }
 for(const g of sorted(x.intelShares))if(g.status==='open'&&!shareCurrent(s,g))closeShare(ctx,g,'authorization_or_expiry');
 // Joint offers are scoped to their original parties and war target.
 for(const g of sorted(x.jointOperations))if(g.status==='open'&&!jointCurrent(s,g)){
  closeJoint(ctx,g,'authorization_or_target_changed')
 }
 for(const [k,v] of Object.entries(x.ceasefires)){
  if(s.status!=='active'||!camp(s,v.a)||!camp(s,v.b)||rel(s,v.a,v.b)!=='ceasefire')delete x.ceasefires[k];
  else if(v.expiresAt<=s.tick){delete x.ceasefires[k];ctx.perform({type:'camp.set_relation',args:{a:v.a,b:v.b,status:'neutral'}})}
 }
}
function jointCurrent(s,g){
 const m=s.war.missions[g.id];
 return s.status==='active'&&m?.status==='open'&&m.expiresAt>s.tick&&live(s,g.factionId)&&live(s,g.partnerFactionId)&&s.factions[g.factionId].campId===g.campId&&s.factions[g.partnerFactionId].campId===g.partnerCampId&&facRel(s,g.factionId,g.partnerFactionId)==='cooperative'
}
function closeJoint(ctx,g,reason){
 g.status='closed';g.closedAt=ctx.s.tick;g.reason=reason;
 if(ctx.s.status==='active'&&ctx.s.war.missions[g.id]?.status==='open')ctx.perform({type:'mission.close',args:{missionId:g.id,reason:'joint_authorization_ended'}});
 ctx.emit('diplomacy.joint_closed',{missionId:g.id,reason})
}
export function canRecruitOfficial(ctx,botId){
 if(!ctx.g)return true;
 return !Object.values(ctx.s.governance.offices).some(o=>o.representative===botId||o.officers.includes(botId))
}
function runApproved(ctx,p){
 check(p.status==='approved','Proposal not approved','CONFLICT');
 const key=p.id;
 if(autoProposal(ctx.s,p)&&!autoExecutionAllowed(ctx,p,publicBuild(ctx,p)?projectHeld(ctx.s,p):0)){close(ctx,p,'canceled','autonomous_budget_or_authority');return clone(p)}
  if(publicBuild(ctx,p)){
   let plan;try{plan=constructionPlan(ctx,p.action.args)}catch(err){if(err?.name!=='KernelError')throw err;close(ctx,p,'canceled',err.code);return clone(p)}
   if(plan.faction.funds+projectHeld(ctx.s,p)<plan.t.buildCost)return clone(p);
  }
  // All preconditions are rechecked at execution. No public money is
 // reserved during voting; failing execution closes without partial spend.
 p.status='executing';
 const result=ctx.tryPerform(()=>{
  check(digest(actionScopes(ctx,p.originFactionId,p.action))===digest(p.chambers.map(c=>({kind:c.kind,id:c.id}))),'Approval scope changed','CONFLICT');
  if(publicBuild(ctx,p))transferAsset(ctx,projectRef(p),'faction:'+p.originFactionId,'funds',projectHeld(ctx.s,p),'project_commit',p.id);
   ctx.perform(p.action)
});
 p=ctx.s.governance.proposals[key];
 if(!result.ok){close(ctx,p,'canceled',result.code);return clone(p)}
 p.status='executed';p.closedAt=ctx.s.tick;p.reason='approved';
 ctx.emit('governance.executed',{proposalId:p.id,actionType:p.action.type,originFactionId:p.originFactionId});
 return clone(p)
}
export function createProposal(ctx,a,autonomous=false){
  const g=requireModule(ctx),s=ctx.s,h=autonomous?get(s.actors,a.actorId,'Actor'):localHuman(ctx,a.actorId),rows=s.governance.proposals;
  if(autonomous)check(eligibleRepresentative(ctx,h.id,h.factionId)&&autonomousPolicyAllows(g,a.action),'Autonomous representative not authorized','FORBIDDEN');
  ident(a.proposalId);
  check(!own(rows,a.proposalId)&&Object.keys(rows).length<g.maxProposals&&Object.values(rows).filter(open).length<g.maxOpenProposals,'Proposal capacity conflict','CONFLICT');
  const scopes=actionScopes(ctx,h.factionId,a.action);
   if(ctx.f?.publicProjects&&a.action.type==='facility.build'){
    constructionPlan(ctx,a.action.args);
    const pending=Object.values(rows).filter(p=>open(p)&&p.action.type==='facility.build'&&p.originFactionId===h.factionId);
    const building=Object.values(s.facilities.instances).filter(x=>x.status==='building'&&x.ownerFactionId===h.factionId).length;
    check(pending.length+building<ctx.f.publicProjects.maxConcurrent&&!Object.values(rows).some(p=>open(p)&&p.action.type==='facility.build'&&(p.action.args.regionId===a.action.args.regionId||p.action.args.facilityId===a.action.args.facilityId)),'Public project capacity/slot conflict','CONFLICT');
   }
  if(scopes[0].kind==='camp')check(representative(s,h.factionId,h.id),'Only authorized representative may propose camp decision','FORBIDDEN');
  const chambers=scopes.map(scope=>({...scope,campId:scope.kind==='faction'?s.factions[scope.id].campId:null,seats:electorate(ctx,scope)}));
  check(chambers.every(c=>c.seats.length>0),'No eligible electorate','CONFLICT');
  const p={id:a.proposalId,actorId:h.id,originFactionId:h.factionId,originCampId:s.factions[h.factionId].campId,action:clone(a.action),chambers,openedAt:s.tick,expiresAt:s.tick+g.proposalTicks,status:'open',approvedAt:null,closedAt:null,reason:null};
  rows[p.id]=p;ctx.emit('governance.proposed',{proposalId:p.id,originFactionId:h.factionId,actionType:p.action.type});
  return clone(p)
}
export const governanceCommands={
 'governance.appoint':{validate:a=>{
  shape(a,['factionId','representative','officers']);ident(a.factionId);check(a.representative===null||id(a.representative),'Invalid representative');
  check(Array.isArray(a.officers)&&a.officers.length<=128&&new Set(a.officers).size===a.officers.length&&a.officers.every(id),'Invalid officer list')
 },execute:(ctx,a)=>{
  requireModule(ctx);check(live(ctx.s,a.factionId)&&[...a.officers,...(a.representative===null?[]:[a.representative])].every(k=>official(ctx,k,a.factionId)),'Ineligible official','FORBIDDEN');
  ctx.s.governance.offices[a.factionId]={representative:a.representative,officers:[...a.officers]};ctx.emit('governance.appointed',a)
 }},
 'governance.set_relation':{validate:a=>{shape(a,['a','b','level']);ident(a.a);ident(a.b);check(levels.includes(a.level),'Invalid relation level')},execute:(ctx,a)=>{
  requireModule(ctx);check(a.a!==a.b&&live(ctx.s,a.a)&&live(ctx.s,a.b),'Invalid faction pair');
  ctx.s.governance.relations[pair(a.a,a.b)]=a.level;ctx.emit('governance.relation_changed',a)
 }},
 'proposal.create':{actor:true,rule:false,validate:a=>{
  shape(a,['actorId','proposalId','action']);ident(a.actorId);ident(a.proposalId);shape(a.action,['type','args']);check(permittedActions.has(a.action.type)&&record(a.action.args),'Invalid proposed action')
 },execute:(ctx,a)=>{
  return createProposal(ctx,a)
 }},
 'project.contribute':{actor:true,rule:false,validate:a=>{
  shape(a,['actorId','proposalId','amount']);ident(a.actorId);ident(a.proposalId);check(int(a.amount,1,1e9),'Invalid contribution');
 },execute:(ctx,a)=>{
  const h=localHuman(ctx,a.actorId),p=get(ctx.s.governance?.proposals??{},a.proposalId,'Proposal');
  check(publicBuild(ctx,p)&&p.status==='approved'&&h.factionId===p.originFactionId,'Approved faction project required','FORBIDDEN');
  const {t}=constructionPlan(ctx,p.action.args),held=projectHeld(ctx.s,p);
  check(a.amount<=t.buildCost-held,'Contribution exceeds unfunded project budget','CONFLICT');
  if(!own(ctx.s.economy.escrows,'project:'+p.id))escrow(ctx,'project',p.id);
  transferAsset(ctx,'actor:'+h.id,projectRef(p),'funds',a.amount,'project_contribution',p.id);
  return {proposalId:p.id,budget:t.buildCost,contributed:projectHeld(ctx.s,p),remaining:Math.max(0,t.buildCost-projectHeld(ctx.s,p)-ctx.s.factions[p.originFactionId].funds)}
 }},
 'proposal.vote':{actor:true,rule:false,validate:a=>{
  shape(a,['actorId','proposalId','chamberKind','chamberId','choice']);for(const k of ['actorId','proposalId','chamberId'])ident(a[k]);check(['faction','camp'].includes(a.chamberKind)&&choices.includes(a.choice),'Invalid vote')
 },execute:(ctx,a)=>{
  requireModule(ctx);localHuman(ctx,a.actorId);const p=get(ctx.s.governance.proposals,a.proposalId,'Proposal');
  const ch=p.chambers.find(c=>c.kind===a.chamberKind&&c.id===a.chamberId),v=ch?.seats.find(v=>v.actorId===a.actorId);
  check(ch&&v,'No voting seat','FORBIDDEN');vote(ctx,p,ch,v,a.choice)
 }},
 'proposal.execute':{actor:true,rule:false,validate:a=>{shape(a,['actorId','proposalId']);ident(a.actorId);ident(a.proposalId)},execute:(ctx,a)=>{
  requireModule(ctx);const h=localHuman(ctx,a.actorId),p=get(ctx.s.governance.proposals,a.proposalId,'Proposal');
  check(h.factionId===p.originFactionId,'Proposal outside faction','FORBIDDEN');return runApproved(ctx,p)
 }},
 'governance.daily':{actor:true,rule:false,validate:a=>{
  shape(a,['actorId','action']);ident(a.actorId);shape(a.action,['type','args']);check(['contract.publish','invitation.issue'].includes(a.action.type)&&record(a.action.args),'Not a daily action')
 },execute:(ctx,a)=>{
  const g=requireModule(ctx),h=localHuman(ctx,a.actorId),s=ctx.s;
  check(officer(ctx,h.id,h.factionId),'Officer required','FORBIDDEN');
  check(actionScopes(ctx,h.factionId,a.action).length===1,'Daily action cannot bind counterparty','FORBIDDEN');
  let cost=0;
  if(a.action.type==='contract.publish'){
   const p=ctx.e.plans.find(p=>p.id===a.action.args.planId);check(p,'Unknown plan');
   cost=p.kind==='investment'?p.cost:p.executorFunds*p.slots
  }else check(a.action.args.requiresRescue===false,'Rescue expenditure requires proposal','FORBIDDEN');
  const prior=at(s.governance.daily,h.factionId,{tick:s.tick,spent:0}),spent=prior.tick===s.tick?prior.spent:0;
  check(spent+cost<=g.dailyBudget,'Daily faction budget exceeded','FORBIDDEN');
  ctx.perform(a.action);s.governance.daily[h.factionId]={tick:s.tick,spent:spent+cost};
  ctx.emit('governance.daily_action',{actorId:h.id,factionId:h.factionId,actionType:a.action.type,cost})
 }},
 'diplomacy.set_relation':{validate:a=>{
  shape(a,['a','b','status','ttl']);ident(a.a);ident(a.b);check(RELATIONS.includes(a.status)&&int(a.ttl,0,100000)&& (a.status==='ceasefire'||a.ttl===0),'Invalid relation duration')
 },execute:(ctx,a)=>{
  requireModule(ctx);ctx.perform({type:'camp.set_relation',args:{a:a.a,b:a.b,status:a.status}});
  const k=pair(a.a,a.b);delete ctx.s.governance.ceasefires[k];
  if(a.status==='ceasefire'&&a.ttl>0){
   ctx.s.governance.ceasefires[k]={a:a.a,b:a.b,expiresAt:ctx.s.tick+a.ttl};
   ctx.emit('diplomacy.ceasefire_started',{a:a.a,b:a.b,expiresAt:ctx.s.tick+a.ttl})
  }
 }},
 'diplomacy.intel_share':{validate:a=>{
  shape(a,['shareId','fromFactionId','toFactionId','regionIds','ttl']);for(const k of ['shareId','fromFactionId','toFactionId'])ident(a[k]);count(a.ttl);
  check(Array.isArray(a.regionIds)&&a.regionIds.length>0&&a.regionIds.length<=5000&&a.regionIds.every(id)&&new Set(a.regionIds).size===a.regionIds.length,'Invalid share scope')
 },execute:(ctx,a)=>{
  const g=requireModule(ctx),s=ctx.s,rows=s.governance.intelShares;
  check(a.fromFactionId!==a.toFactionId&&live(s,a.fromFactionId)&&live(s,a.toFactionId)&&facRel(s,a.fromFactionId,a.toFactionId)!=='hostile'&&a.regionIds.every(k=>own(s.regions,k)),'Invalid intel agreement','CONFLICT');
  check(!own(rows,a.shareId)&&Object.keys(rows).length<g.maxAgreements,'Agreement capacity conflict','CONFLICT');
  const r={id:a.shareId,fromFactionId:a.fromFactionId,toFactionId:a.toFactionId,fromCampId:s.factions[a.fromFactionId].campId,toCampId:s.factions[a.toFactionId].campId,regionIds:[...a.regionIds],openedAt:s.tick,expiresAt:s.tick+a.ttl,status:'open',closedAt:null,reason:null};
  rows[r.id]=r;ctx.emit('diplomacy.intel_shared',{shareId:r.id,fromFactionId:r.fromFactionId,toFactionId:r.toFactionId})
 }},
 'diplomacy.close_intel':{validate:a=>{shape(a,['shareId']);ident(a.shareId)},execute:(ctx,a)=>{
  requireModule(ctx);const g=get(ctx.s.governance.intelShares,a.shareId,'Intel share');check(g.status==='open','Agreement closed','CONFLICT');closeShare(ctx,g,'authorized')
 }},
 'diplomacy.joint_operation':{validate:a=>{
  shape(a,['factionId','partnerFactionId','missionId','templateId','contestId','side','ttl','maxCompletions']);
  for(const k of ['factionId','partnerFactionId','missionId','templateId','contestId'])ident(a[k]);check(['attack','defense'].includes(a.side),'Invalid side');count(a.ttl);count(a.maxCompletions)
 },execute:(ctx,a)=>{
  const g=requireModule(ctx),s=ctx.s,c=get(s.war.contests,a.contestId,'Contest');
  check(Object.keys(s.governance.jointOperations).length<g.maxAgreements&&!own(s.governance.jointOperations,a.missionId),'Joint operation capacity conflict','CONFLICT');
  check(c.status==='open'&&a.factionId===(a.side==='attack'?c.attackerFactionId:c.defenderFactionId)&&a.partnerFactionId!==a.factionId&&live(ctx.s,a.partnerFactionId)&&facRel(ctx.s,a.factionId,a.partnerFactionId)==='cooperative','Joint operation unavailable','CONFLICT');
  ctx.perform({type:'mission.publish',args:{missionId:a.missionId,templateId:a.templateId,target:{kind:'contest',contestId:a.contestId,side:a.side},factionIds:[a.factionId,a.partnerFactionId],ttl:a.ttl,maxCompletions:a.maxCompletions}});
  s.governance.jointOperations[a.missionId]={id:a.missionId,factionId:a.factionId,partnerFactionId:a.partnerFactionId,campId:s.factions[a.factionId].campId,partnerCampId:s.factions[a.partnerFactionId].campId,openedAt:s.tick,status:'open',closedAt:null,reason:null};
  ctx.emit('diplomacy.joint_opened',{missionId:a.missionId,factionId:a.factionId,partnerFactionId:a.partnerFactionId})
 }},
 'diplomacy.close_joint':{validate:a=>{shape(a,['missionId']);ident(a.missionId)},execute:(ctx,a)=>{
  requireModule(ctx);const g=get(ctx.s.governance.jointOperations,a.missionId,'Joint operation');check(g.status==='open','Joint operation closed','CONFLICT');closeJoint(ctx,g,'authorized')
 }}
};


function autonomousRecruitment(ctx){
 const {s,g,map}=ctx,p=g.recruitment;
 if(!p.modes.includes(s.mode)||!p.maxPerTick||s.status!=='active')return;
 const land=new Set(map.regions.filter(r=>r.domain==='land').map(r=>r.id));
 const candidates=()=>{
  const controlled=new Set();
  for(const [k,r] of Object.entries(s.regions))if(land.has(k)&&r.ownerFactionId!==null)controlled.add(r.ownerFactionId);
  return sorted(s.factions).filter(f=>{
   const k=office(s,f.id).representative;
   return f.status==='normal'&&controlled.has(f.id)&&k!==null&&s.actors[k]?.kind==='bot'&&representative(s,f.id,k)
  })
 };
 let issued=0;
 for(const h of sorted(s.actors)){
  if(issued>=p.maxPerTick||s.status!=='active')break;
  if(h.kind!=='human'||h.status!=='awaiting'&&!(p.offerCrisis&&h.status==='normal'&&h.factionId!==null&&s.factions[h.factionId].status==='crisis'))continue;
  if(Object.values(s.invitations).some(o=>o.actorId===h.id&&o.status==='open'))continue;
  const state=s.governance.recruitment,last=at(state.lastOffer,h.id,null);
  if(last!==null&&s.tick-last<p.cooldownTicks)continue;
  const origin=h.factionId??h.formerFactionId,originCamp=s.factions[origin]?.campId;
  if(!originCamp)continue;
  const suitable=candidates().filter(f=>f.id!==origin&&rel(s,originCamp,f.campId)!=='hostile');
  const score=f=>(h.status==='awaiting'&&p.recoveryPreference?.includes(f.id)?100-p.recoveryPreference.indexOf(f.id):0)+(f.campId===originCamp?4:rel(s,originCamp,f.campId)==='cooperative'?2:0)+(at(s.governance.relations,pair(origin,f.id),'normal')==='close'?1:0);
  suitable.sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id));
  const dest=suitable[0];if(!dest)continue;
  let invitationId;
  do{state.nextId++;invitationId='auto-recruit-'+state.nextId}while(own(s.invitations,invitationId));
  ctx.perform({type:'invitation.issue',args:{invitationId,actorId:h.id,factionId:dest.id,requiresRescue:false}});
  state.lastOffer[h.id]=s.tick;issued++;ctx.drain()
 }
}
export function runGovernance(ctx){
 if(!ctx.g||ctx.s.status!=='active')return;
 // Autonomous officials vote deterministically, once, in a cycle; proxies
 // never vote. Following applies only to a same-faction human ballot.
 let votes=0,executions=0;
 for(const key of sorted(ctx.s.governance.proposals).filter(open).sort((a,b)=>a.openedAt-b.openedAt||a.id.localeCompare(b.id)).map(p=>p.id)){
  let p=ctx.s.governance.proposals[key];if(!open(p))continue;
  for(const ch of p.chambers)for(const v of ch.seats){
   if(votes>=ctx.g.votesPerTick||p.status!=='open'||v.vote!==null||v.revoked||ctx.s.actors[v.actorId]?.kind!=='bot'||!seatCurrent(ctx.s,ch,v))continue;
   const roll=(tag)=>parseInt(digest([ctx.s.campaignId,p.id,ch.kind,ch.id,v.id,tag]).slice(0,8),16)%10000;
   const human=ch.seats.find(x=>x.factionId===v.factionId&&x.vote!==null&&ctx.s.actors[x.actorId]?.kind==='human');
   const follow=ctx.s.mode==='solo'&&human&&roll('follow')<ctx.g.botFollowBps;
   const other=p.chambers.find(c=>c.kind==='faction'&&c.id!==v.factionId);
   const level=other?at(ctx.s.governance.relations,pair(v.factionId,other.id),'normal'):'normal';
   const bias=level==='close'?ctx.g.relationBiasBps:level==='distant'?-ctx.g.relationBiasBps:0;
   const probability=Math.max(0,Math.min(10000,ctx.g.botYesBps+bias));
   vote(ctx,p,ch,v,follow?human.vote:roll('yes')<probability?'yes':'no');votes++;ctx.drain()
  }
  if(p.status==='approved'&&executions<ctx.g.executionsPerTick){const result=runApproved(ctx,p);if(result.status!=='approved')executions++}
  ctx.drain();if(ctx.s.status!=='active')break
 }
 autonomousRecruitment(ctx)
}
// Only the member's own faction projects and own private contribution are exposed.
export function publicProjectView(s,f,actorId){
 const a=s.actors[actorId];
 if(!f?.publicProjects||!a||a.status!=='normal'||!live(s,a.factionId))return [];
 const ownContributions=new Map();
 for(const r of s.economy.ledger)if(r.reason==='project_contribution'&&r.from==='actor:'+actorId)ownContributions.set(r.ref,(ownContributions.get(r.ref)??0)+r.amount);
 return sorted(s.governance.proposals).filter(p=>p.originFactionId===a.factionId&&p.action.type==='facility.build').map(p=>{
  const t=f.templates.find(t=>t.id===p.action.args.templateId),held=projectHeld(s,p),treasury=s.factions[a.factionId].funds,facility=p.status==='executed'?s.facilities.instances[p.action.args.facilityId]:null;
  return {proposalId:p.id,facilityId:p.action.args.facilityId,regionId:p.action.args.regionId,templateId:t.id,budget:t.buildCost,held,treasuryAvailable:open(p)?Math.min(t.buildCost-held,treasury):null,fundingGap:open(p)?Math.max(0,t.buildCost-held-treasury):null,ownContribution:ownContributions.get(p.id)??0,status:p.status,expiresAt:p.expiresAt,facilityStatus:facility?.status??null,remaining:facility?.remaining??null}
 })
}
export function governanceView(s,actorId){
 const a=s.actors[actorId],f=a?.factionId,x=s.governance;
 if(!live(s,f))return {office:null,proposals:[],intelShares:[],jointOperations:[],relations:{},directory:[]};
 const c=s.factions[f].campId;
 const directory=sorted(s.factions).filter(x=>x.status!=='terminated').filter(x=>!isPuppetSlot(s,x.id)||Object.values(s.regions).some(r=>r.ownerFactionId===x.id)).map(x=>({id:x.id,name:x.name,campId:x.campId,campName:s.camps[x.campId].name,campColor:s.camps[x.campId].color,...(x.identity?{identity:clone(x.identity)}:{}),campRelation:rel(s,c,x.campId),factionRelation:x.id===f?'close':at(s.governance.relations,pair(f,x.id),'normal')}));
 return {directory,office:clone(office(s,f)),proposals:sorted(x.proposals).filter(p=>p.originFactionId===f||p.chambers.some(ch=>ch.kind==='faction'?ch.id===f:ch.id===c)),intelShares:sorted(x.intelShares).filter(g=>g.fromFactionId===f||g.toFactionId===f),jointOperations:sorted(x.jointOperations).filter(g=>g.factionId===f||g.partnerFactionId===f),relations:Object.fromEntries(Object.entries(x.relations).filter(([k])=>k.split(':').includes(f)))}
}

export function assertGovernance(s,def,validateAction){
 const g=def.governance;
 if(!g){check(!own(s,'governance'),'Unexpected governance state','INVALID_STATE');return}
 const x=s.governance,ctx={s,g,c:def.config,validateAction};
 shape(x,['offices','relations','proposals','intelShares','jointOperations','ceasefires','daily','recruitment']);
 for(const k of Object.keys(x))check(record(x[k]),'Invalid governance records','INVALID_STATE');
 check(Object.keys(x.proposals).length<=g.maxProposals&&Object.values(x.proposals).filter(open).length<=g.maxOpenProposals&&Object.keys(x.intelShares).length<=g.maxAgreements&&Object.keys(x.jointOperations).length<=g.maxAgreements,'Governance capacity exceeded','INVALID_STATE');
 for(const [k,o] of Object.entries(x.offices)){
  shape(o,['representative','officers']);check(own(s.factions,k)&&Array.isArray(o.officers)&&new Set(o.officers).size===o.officers.length&&[...o.officers,...(o.representative===null?[]:[o.representative])].every(a=>official(ctx,a,k)),'Invalid saved official','INVALID_STATE')
 }
 for(const [k,v] of Object.entries(x.relations)){
  const ids=k.split(':');check(ids.length===2&&ids[0]<ids[1]&&ids.every(k=>own(s.factions,k))&&levels.includes(v),'Invalid faction relation','INVALID_STATE')
 }
 for(const [k,p] of Object.entries(x.proposals)){
  shape(p,['id','actorId','originFactionId','originCampId','action','chambers','openedAt','expiresAt','status','approvedAt','closedAt','reason']);
  check(id(k)&&p.id===k&&(s.actors[p.actorId]?.kind==='human'||g.autonomy&&s.actors[p.actorId]?.kind==='bot'&&autonomousPolicyAllows(g,p.action))&&own(s.factions,p.originFactionId)&&own(s.camps,p.originCampId)&&int(p.openedAt,0,s.tick)&&p.expiresAt===p.openedAt+g.proposalTicks&&['open','approved','executed','canceled','rejected','expired'].includes(p.status)&&Array.isArray(p.chambers)&&p.chambers.length>=1&&p.chambers.length<=2&&permittedActions.has(p.action.type),'Invalid saved proposal','INVALID_STATE');
  validateAction(p.action);
  if(autoProposal(s,p)){
   if(own(p.action.args,'factionId'))check(p.action.args.factionId===p.originFactionId,'Autonomous proposal scope mismatch','INVALID_STATE');
   check(p.chambers.length===1&&p.chambers[0].kind==='faction'&&p.chambers[0].id===p.originFactionId&&p.chambers[0].seats.some(v=>v.actorId===p.actorId),'Invalid autonomous electorate','INVALID_STATE');
   if(open(p))check(eligibleRepresentative(ctx,p.actorId,p.originFactionId),'Invalid autonomous representative','INVALID_STATE');
  }
  const seen=new Set();
  for(const ch of p.chambers){
   shape(ch,['kind','id','campId','seats']);
   const key=ch.kind+':'+ch.id;check(!seen.has(key)&&['faction','camp'].includes(ch.kind)&&(ch.kind==='faction'?own(s.factions,ch.id)&&own(s.camps,ch.campId):own(s.camps,ch.id)&&ch.campId===null)&&Array.isArray(ch.seats)&&ch.seats.length>0&&ch.seats.length<=def.config.limits.actors+def.config.limits.factions,'Invalid proposal chamber','INVALID_STATE');seen.add(key);
   const ids=new Set();
   for(const v of ch.seats){
    shape(v,['id','actorId','factionId','weight','revoked','vote']);
    check(id(v.id)&&!ids.has(v.id)&&own(s.factions,v.factionId)&&(v.actorId===null||own(s.actors,v.actorId))&&typeof v.revoked==='boolean'&&(v.vote===null||choices.includes(v.vote))&&(!v.revoked||v.vote===null)&&(v.actorId!==null||v.vote===null)&&
     (ch.kind==='faction'?v.actorId===v.id&&v.factionId===ch.id&&def.config.ranks.some(r=>r.voteWeight===v.weight):v.id===v.factionId&&v.weight===1),'Invalid frozen voting seat','INVALID_STATE');ids.add(v.id);
    if(open(p)&&!v.revoked&&v.vote===null)check(seatCurrent(s,ch,v),'Ineligible live voting seat','INVALID_STATE')
   }
  }
  const majority=p.chambers.every(ch=>{const t=totals(ch);return t.yes*2>t.total});
  check(p.approvedAt===null||int(p.approvedAt,p.openedAt,s.tick)&&majority,'Invalid approval','INVALID_STATE');
  if(open(p)){
   check(s.status==='active'&&p.expiresAt>s.tick&&live(s,p.originFactionId)&&s.factions[p.originFactionId].campId===p.originCampId&&p.chambers.every(ch=>chamberCurrent(s,ch))&&p.closedAt===null&&p.reason===null,'Invalid open proposal','INVALID_STATE');
   check(p.status==='approved'?majority&&p.approvedAt!==null:!majority&&p.approvedAt===null&&p.chambers.every(ch=>{const t=totals(ch);return t.possible*2>t.total}),'Invalid vote result','INVALID_STATE')
  }else check(int(p.closedAt,p.openedAt,s.tick)&&typeof p.reason==='string'&&(p.status!=='executed'||majority&&p.approvedAt!==null),'Invalid proposal closure','INVALID_STATE')
 }
 if(g.autonomy){
  const cycles=new Map(),last=new Map();
  for(const p of Object.values(x.proposals).filter(p=>autoProposal(s,p)).sort((a,b)=>a.openedAt-b.openedAt||a.id.localeCompare(b.id))){
   const n=(cycles.get(p.openedAt)??0)+1,prior=last.get(p.originFactionId);
   check(p.openedAt>0&&n<=g.autonomy.maxProposalsPerTick&&(prior===undefined||p.openedAt-prior>=g.autonomy.cooldownTicks),'Invalid autonomous proposal cadence','INVALID_STATE');
   cycles.set(p.openedAt,n);last.set(p.originFactionId,p.openedAt)
  }
 }
 for(const [k,r] of Object.entries(x.intelShares)){
  shape(r,['id','fromFactionId','toFactionId','fromCampId','toCampId','regionIds','openedAt','expiresAt','status','closedAt','reason']);
  check(id(k)&&r.id===k&&r.fromFactionId!==r.toFactionId&&[r.fromFactionId,r.toFactionId].every(f=>own(s.factions,f))&&[r.fromCampId,r.toCampId].every(c=>own(s.camps,c))&&Array.isArray(r.regionIds)&&r.regionIds.length&&new Set(r.regionIds).size===r.regionIds.length&&r.regionIds.every(k=>own(s.regions,k))&&int(r.openedAt,0,s.tick)&&int(r.expiresAt,r.openedAt+1)&&['open','closed'].includes(r.status),'Invalid intelligence agreement','INVALID_STATE');
  check(r.status==='open'?shareCurrent(s,r)&&r.closedAt===null&&r.reason===null:int(r.closedAt,r.openedAt,s.tick)&&typeof r.reason==='string','Invalid intelligence agreement lifecycle','INVALID_STATE')
 }
 for(const [k,r] of Object.entries(x.jointOperations)){
  shape(r,['id','factionId','partnerFactionId','campId','partnerCampId','openedAt','status','closedAt','reason']);
  const m=s.war.missions[k];
  check(id(k)&&r.id===k&&m&&m.beneficiaryFactionId===r.factionId&&m.factionIds.includes(r.partnerFactionId)&&r.factionId!==r.partnerFactionId&&[r.factionId,r.partnerFactionId].every(f=>own(s.factions,f))&&[r.campId,r.partnerCampId].every(c=>own(s.camps,c))&&int(r.openedAt,0,s.tick)&&['open','closed'].includes(r.status),'Invalid joint agreement','INVALID_STATE');
  check(r.status==='open'?jointCurrent(s,r)&&r.closedAt===null&&r.reason===null:int(r.closedAt,r.openedAt,s.tick)&&typeof r.reason==='string'&&m.status!=='open','Invalid joint agreement lifecycle','INVALID_STATE')
 }
 for(const [k,r] of Object.entries(x.ceasefires)){
  shape(r,['a','b','expiresAt']);check(r.a!==r.b&&k===pair(r.a,r.b)&&camp(s,r.a)&&camp(s,r.b)&&rel(s,r.a,r.b)==='ceasefire'&&int(r.expiresAt,s.tick+1),'Invalid ceasefire','INVALID_STATE')
 }
 shape(x.recruitment,['nextId','lastOffer']);check(int(x.recruitment.nextId)&&record(x.recruitment.lastOffer)&&Object.entries(x.recruitment.lastOffer).every(([k,v])=>s.actors[k]?.kind==='human'&&int(v,0,s.tick)),'Invalid recruitment state','INVALID_STATE');
 for(const [k,r] of Object.entries(x.daily)){
  shape(r,['tick','spent']);check(own(s.factions,k)&&int(r.tick,0,s.tick)&&int(r.spent,0,g.dailyBudget),'Invalid daily authorization','INVALID_STATE')
 }
}
