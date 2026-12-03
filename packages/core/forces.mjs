
import {createHash} from 'node:crypto';

const own=(o,k)=>Object.hasOwn(o,k);
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(v)&&!['constructor','prototype'].includes(v);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
const exact=(obj,keys)=>record(obj)&&Object.keys(obj).every(k=>keys.includes(k));
const text=v=>typeof v==='string'&&v.length>=1&&v.length<=100;
export const RELATIONS=['hostile','ceasefire','cooperative'];
// Sorted keys use a delimiter not accepted in IDs; no directional ambiguity.
export const pairKey=(a,b)=>[a,b].sort().join(':');
export function validateForces(scenario,ensure){
 const f=scenario.forces;if(f===undefined)return;
 ensure(exact(f,['schemaVersion','relations','commands','simulation'])&&f.schemaVersion===1,'Invalid force module');
 const factions=new Set(scenario.factions.map(x=>x.id)),players=new Map(scenario.players.map(x=>[x.id,x]));
 ensure(Array.isArray(f.relations)&&f.relations.length===factions.size*(factions.size-1)/2,'Incomplete faction relations');
 const keys=new Set();
 for(const r of f.relations){
  ensure(exact(r,['a','b','status'])&&factions.has(r.a)&&factions.has(r.b)&&r.a!==r.b&&RELATIONS.includes(r.status),'Invalid faction relation');
  const key=pairKey(r.a,r.b);ensure(!keys.has(key),'Duplicate faction relation');keys.add(key);
 }
 ensure(Array.isArray(f.commands)&&f.commands.length<=128,'Invalid command groups');
 const ids=new Set(),members=new Set();
 for(const c of f.commands){
  ensure(exact(c,['id','factionId','name','nameZh','nameKey','memberIds'])&&validId(c.id)&&!ids.has(c.id)&&factions.has(c.factionId)&&text(c.name)&&text(c.nameZh),'Invalid command group');
  ids.add(c.id);
  ensure(Array.isArray(c.memberIds)&&c.memberIds.length<=256,'Invalid command members');
  for(const id of c.memberIds){
   ensure(players.has(id)&&players.get(id).factionId===c.factionId&&!members.has(id),'Invalid or duplicate command member');
   members.add(id);
  }
 }
 if(f.simulation===undefined)return;
 const sim=f.simulation;
 ensure(exact(sim,['everyTicks','maxActionsPerTick','assignments'])&&integer(sim.everyTicks,1,100)&&integer(sim.maxActionsPerTick,1,8),'Invalid virtual scheduler');
 ensure(Array.isArray(sim.assignments)&&sim.assignments.length>=1&&sim.assignments.length<=64,'Invalid virtual assignments');
 const assigned=new Set();
 // Assignments name explicit authored offers; do not invent fights.
 const offers=new Map(scenario.rules.flatMap(r=>r.commands).filter(c=>c.type==='mission.publish'&&typeof c.args.offerId==='string').map(c=>[c.args.offerId,c.args.factionId]));
 for(const a of sim.assignments){
  ensure(exact(a,['actorId','offerIds'])&&players.get(a.actorId)?.actorKind==='virtual'&&!assigned.has(a.actorId),'Invalid virtual actor assignment');
  assigned.add(a.actorId);
  ensure(Array.isArray(a.offerIds)&&a.offerIds.length>=1&&a.offerIds.length<=32&&new Set(a.offerIds).size===a.offerIds.length&&a.offerIds.every(id=>offers.get(id)===players.get(a.actorId).factionId),'Invalid virtual offer assignment');
 }
}
export function initialForces(module){
 return {schemaVersion:1,relations:Object.fromEntries(module.relations.map(r=>[pairKey(r.a,r.b),r.status])),cursor:0,lastSimulationTick:0};
}
// Legacy scenarios (without a relation module) retain unrestricted contests.
export function relation(state,a,b){
 if(a===b)return 'cooperative';
 return state.forces?.relations[pairKey(a,b)]??'hostile';
}
export function assertForceState(state,scenario,ensure){
 const f=scenario.forces;
 ensure(!!state.forces===!!f,'Save force module mismatch','INVALID_STATE');
 if(!f)return;
 const s=state.forces,expected=initialForces(f).relations;
 ensure(s.schemaVersion===1&&record(s.relations)&&Object.keys(s.relations).length===Object.keys(expected).length&&Object.keys(expected).every(k=>own(s.relations,k)&&RELATIONS.includes(s.relations[k])),'Invalid saved relations','INVALID_STATE');
 const n=f.simulation?.assignments.length??1;
 ensure(integer(s.cursor,0,n-1)&&integer(s.lastSimulationTick,0,state.tick),'Invalid virtual scheduler state','INVALID_STATE');
 for(const r of Object.values(state.regions))if(r.contest)ensure(relation(state,r.ownerFactionId,r.contest.attackerFactionId)==='hostile','Non-hostile active contest','INVALID_STATE');
 for(const c of f.commands)for(const id of c.memberIds)ensure(state.players[id]?.factionId===c.factionId,'Saved command membership mismatch','INVALID_STATE');
}
export function setRelation(ctx,a,b,status,factions,ensure){
 const {s,emit}=ctx;
 ensure(s.forces,'Faction relations are not enabled','INVALID_STATE');
 ensure(own(factions,a)&&own(factions,b)&&a!==b&&RELATIONS.includes(status),'Invalid faction relation');
 const key=pairKey(a,b),old=s.forces.relations[key];
 ensure(own(s.forces.relations,key),'Unknown relation');
 if(old===status)return;
 // A ceasefire is not a capture, surrender or automatic contest outcome.
 // Authors must explicitly resolve active fronts before changing relation.
 ensure(status==='hostile'||!Object.values(s.regions).some(r=>r.contest&&pairKey(r.ownerFactionId,r.contest.attackerFactionId)===key),'Resolve active contests before ending hostilities','CONFLICT');
 s.forces.relations[key]=status;
 emit('faction.relation_changed',{a:[a,b].sort()[0],b:[a,b].sort()[1],oldStatus:old,status});
}
// Deterministic local abstraction: fixed 10% draw; remaining 90% divided
// proportionally by relative strategic strength. No tactical AI execution.
export function virtualOutcome(campaignId,tick,actorId,offerId,ours,theirs){
 const value=createHash('sha256').update(JSON.stringify([campaignId,tick,actorId,offerId])).digest().readUInt32BE(0)/4294967296;
 if(value<.1)return 'draw';
 return value<.1+.9*ours/(ours+theirs)?'win':'loss';
}
export function forceView(state,scenario){
 if(!scenario.forces)return null;
 const {commands,relations,simulation}=scenario.forces;
 const stats=Object.fromEntries(scenario.factions.map(f=>[f.id,{humans:0,virtuals:0,wins:0,losses:0,draws:0,supply:0}]));
 for(const p of Object.values(state.players)){
  const f=stats[p.factionId];f[p.actorKind==='virtual'?'virtuals':'humans']++;
  for(const k of ['wins','losses','draws'])f[k]+=p.stats[k];
  f.supply+=p.supply;
 }
 const assigned=new Map((simulation?.assignments??[]).map(a=>[a.actorId,a.offerIds]));
 return {relations:relations.map(r=>({...r,status:relation(state,r.a,r.b)})),commands,stats,
  roster:Object.values(state.players).map(p=>({id:p.id,name:p.name,nameZh:p.nameZh,nameKey:p.nameKey,factionId:p.factionId,actorKind:p.actorKind,stats:p.stats,supply:p.supply,
    active:assigned.has(p.id)&&state.status==='active'&&assigned.get(p.id).some(id=>state.offers[id]?.status==='open'&&state.offers[id].expiresAtTick>state.tick),
    scheduled:assigned.has(p.id)})),
  simulation:simulation?{enabled:scenario.campaignMode==='solo',everyTicks:simulation.everyTicks,maxActionsPerTick:simulation.maxActionsPerTick,lastTick:state.forces.lastSimulationTick}:null};
}
