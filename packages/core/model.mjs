import {validIdentity,validParts,callsignText} from './identity.mjs';
import {createHash} from 'node:crypto';
export class KernelError extends Error {
 constructor(code,message){super(message);this.name='KernelError';this.code=code}
}
export function requireThat(ok,message,code='INVALID_ARGUMENT'){if(!ok)throw new KernelError(code,message)}
export const own=(o,k)=>Object.hasOwn(o,k);
export const record=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
export const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(x)&&!['constructor','prototype'].includes(x);
export const int=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export const text=(x,max=100)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
export const scalar=x=>x===null||typeof x==='boolean'||typeof x==='string'&&x.length<=1000||Number.isSafeInteger(x);
export const clone=structuredClone;
export const pair=(a,b)=>[a,b].sort().join(':');
export const RELATIONS=['neutral','hostile','ceasefire','cooperative'];
// Reserved puppet slots are ordinary faction records used as administrative
// territory holders, not independent political constituencies.
export const isPuppetSlot=(s,k)=>s.strategic?.puppetSlots.includes(k)??false;
export function activeCampIds(s){
 const occupied=new Set(Object.values(s.regions).map(r=>r.ownerFactionId));
 return new Set(Object.values(s.factions).filter(f=>f.status!=='terminated'&&(!isPuppetSlot(s,f.id)||occupied.has(f.id))).map(f=>f.campId))
}
export function refreshCampStatus(s){
 const active=activeCampIds(s);
 for(const c of Object.values(s.camps))c.status=active.has(c.id)?'active':'archived'
}
export const MODES=['solo','coop']; // PvP deliberately not implemented.
export function shape(obj,required,optional=[]){
 requireThat(record(obj)&&required.every(k=>own(obj,k))&&Object.keys(obj).every(k=>required.includes(k)||optional.includes(k)),'Unexpected or missing fields');
 return obj;
}
export function get(obj,key,label='Object'){
 requireThat(id(key)&&own(obj,key),`${label} not found: ${key}`,'NOT_FOUND');return obj[key];
}
export function unique(rows,label,max=1000){
 requireThat(Array.isArray(rows)&&rows.length<=max,`Invalid ${label} list`);
 const out={};
 for(const row of rows){requireThat(record(row)&&id(row.id)&&!own(out,row.id),`Invalid or duplicate ${label} ID`);out[row.id]=row}
 return out;
}
export function canonical(x){
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
 if(record(x))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
 return JSON.stringify(x)
}
export const digest=x=>createHash('sha256').update(canonical(x)).digest('hex');
export function rankFor(config,xp){return [...config.ranks].reverse().find(r=>xp>=r.minExperience)}
export function validateConfig(c){
 shape(c,['id','version','mode','limits','ranks','arsenals','creation','recoveryTicks','invitationTicks','clock'],['calendar','regionalActions']);
 requireThat(id(c.id)&&text(c.version,40)&&MODES.includes(c.mode),'Invalid world identity/mode');
 shape(c.clock,['mode']);requireThat(c.clock.mode===(c.mode==='solo'?'action-driven':'manual-window'),'Clock/mode mismatch');
 if(own(c,'calendar')){shape(c.calendar,['start','hoursPerCycle']);requireThat(typeof c.calendar.start==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/.test(c.calendar.start)&&Number.isFinite(Date.parse(c.calendar.start))&&c.calendar.hoursPerCycle===6,'Invalid campaign calendar')}
 if(own(c,'regionalActions')){const p=c.regionalActions;shape(p,['attackCost','scoutCost','templateId','targetWP','ttl']);requireThat(int(p.attackCost,1,100000)&&int(p.scoutCost,1,100000)&&id(p.templateId)&&int(p.targetWP,1,100000)&&int(p.ttl,1,1000),'Invalid regional action policy')}
 shape(c.limits,['camps','factions','actors','eventsPerTransaction','rulesPerTransaction','advanceTicks']);
 for(const k of ['camps','factions','actors'])requireThat(int(c.limits[k],1,k==='actors'?4096:128),'Invalid organization cap');
 for(const k of ['eventsPerTransaction','rulesPerTransaction'])requireThat(int(c.limits[k],1,2048),'Invalid rule budget');
 requireThat(int(c.limits.advanceTicks,1,100),'Invalid advance bound');
 shape(c.creation,['enabled','minExperience','cost']);
 requireThat(typeof c.creation.enabled==='boolean'&&int(c.creation.minExperience,0,1e9)&&int(c.creation.cost,0,1e9)&&int(c.recoveryTicks,1,10000)&&int(c.invitationTicks,1,10000),'Invalid economic/expiry policy');
 requireThat(Array.isArray(c.arsenals)&&c.arsenals.length>0&&c.arsenals.length<=64&&c.arsenals.every(id)&&new Set(c.arsenals).size===c.arsenals.length,'Invalid arsenal IDs');
 const ranks=unique(c.ranks,'rank',64);requireThat(Object.keys(ranks).length>0,'Missing ranks');
 let previous=-1,slots=0;
 for(const r of c.ranks){shape(r,['id','minExperience','proxySlots','voteWeight']);requireThat(int(r.minExperience,previous+1,1e9)&&int(r.proxySlots,slots,128)&&int(r.voteWeight,1,100),'Invalid rank policy');previous=r.minExperience;slots=r.proxySlots}
 requireThat(c.ranks[0].minExperience===0,'First rank must begin at zero');
 return true
}
export function topology(map){
 requireThat(record(map)&&id(map.id)&&text(map.version,80)&&Array.isArray(map.regions)&&map.regions.length>0&&map.regions.length<=5000,'Invalid map topology');
 const regions=unique(map.regions,'region',5000);
 for(const r of Object.values(regions)){
  requireThat(['land','water'].includes(r.domain)&&Array.isArray(r.neighbors)&&new Set(r.neighbors).size===r.neighbors.length,'Invalid region topology');
  for(const n of r.neighbors)requireThat(n!==r.id&&id(n)&&own(regions,n)&&Array.isArray(regions[n].neighbors)&&regions[n].neighbors.includes(r.id),'Invalid neighbor')
 }
 return {id:map.id,version:map.version,regions:Object.values(regions).map(r=>({id:r.id,domain:r.domain,neighbors:[...r.neighbors].sort()}))}
}
export function initialState(def,map,campaignId){
 const c=def.config,i=def.initial;
 shape(i,['camps','factions','actors','owners','relations','flags']);
 const camps=unique(i.camps,'camp',c.limits.camps),factions=unique(i.factions,'faction',c.limits.factions),actors=unique(i.actors,'actor',c.limits.actors);
 const s={schemaVersion:2,campaignId,scenarioId:c.id,scenarioVersion:c.version,mapId:map.id,mapVersion:map.version,
  contentDigest:digest(def),mapDigest:digest(map),mode:c.mode,tick:0,revision:0,sequence:0,status:'active',outcome:null,
  camps:{},factions:{},actors:{},regions:{},relations:{},flags:clone(i.flags),invitations:{},history:[],receipts:{},ruleRuns:{}};
 for(const x of Object.values(camps)){shape(x,['id','name','color']);s.camps[x.id]={...clone(x),status:'active'}}
 for(const x of Object.values(factions)){shape(x,['id','name','campId','arsenalId','funds'],['identity']);s.factions[x.id]={...clone(x),status:'normal'}}
 for(const x of Object.values(actors)){
  shape(x,['id','kind','name','callsign','factionId','experience','funds','stock'],['locked','proxyOf','callsignParts']);
  s.actors[x.id]={...clone(x),locked:x.locked??false,proxyOf:x.proxyOf??null,status:'normal',recoveryUntil:null,formerFactionId:null};
 }
 shape(i.owners,map.regions.map(r=>r.id));
 for(const r of map.regions)s.regions[r.id]={ownerFactionId:i.owners[r.id]};
 requireThat(Array.isArray(i.relations)&&i.relations.length<=c.limits.camps*(c.limits.camps-1)/2,'Invalid relations');
 for(const r of i.relations){
  shape(r,['a','b','status']);
  requireThat(id(r.a)&&id(r.b)&&r.a!==r.b&&own(camps,r.a)&&own(camps,r.b)&&RELATIONS.includes(r.status)&&!own(s.relations,pair(r.a,r.b)),'Invalid initial relation');
  s.relations[pair(r.a,r.b)]=r.status;
 }
 // Missing pairs are explicitly neutral; every pair exists in saved state.
 for(const a of Object.keys(camps))for(const b of Object.keys(camps))if(a<b&&!own(s.relations,pair(a,b)))s.relations[pair(a,b)]='neutral';
 if(c.calendar)s.calendarHour=0;
 refreshCampStatus(s);
 assertState(s,def,map);return s
}
export function assertState(s,def,map){
 const c=def.config;
 requireThat(s.schemaVersion===2&&s.scenarioId===c.id&&s.scenarioVersion===c.version&&s.mapId===map.id&&s.mapVersion===map.version&&s.mode===c.mode&&s.contentDigest===digest(def)&&s.mapDigest===digest(map),'Save/content mismatch','INVALID_STATE');
 requireThat(id(s.campaignId)&&int(s.tick)&&int(s.revision)&&int(s.sequence)&&['active','finished'].includes(s.status)&&(s.status==='active'?s.outcome===null:text(s.outcome)),'Invalid campaign state','INVALID_STATE');
 requireThat(c.calendar?int(s.calendarHour,s.tick*6,s.tick*6+5):!own(s,'calendarHour'),'Invalid campaign hour','INVALID_STATE');
 for(const k of ['camps','factions','actors','regions','relations','flags','invitations','receipts','ruleRuns'])requireThat(record(s[k]),`Invalid ${k}`,'INVALID_STATE');
 for(const k of ['camps','factions','actors'])requireThat(Object.keys(s[k]).length<=c.limits[k],`Exceeded ${k} cap`,'INVALID_STATE');
 const live=f=>f&&f.status!=='terminated';
 const validFaction=f=>id(f)&&own(s.factions,f)&&live(s.factions[f]);
 for(const [k,f] of Object.entries(s.factions)){
  requireThat(k===f.id&&id(k)&&text(f.name)&&id(f.campId)&&own(s.camps,f.campId)&&c.arsenals.includes(f.arsenalId)&&int(f.funds)&&['normal','crisis','terminated'].includes(f.status),'Invalid faction','INVALID_STATE');
  if(own(f,'identity'))requireThat(validIdentity(f.identity),'Invalid faction identity','INVALID_STATE');
 }
 const activeCamps=activeCampIds(s);
 for(const [k,g] of Object.entries(s.camps)){
  requireThat(k===g.id&&id(k)&&text(g.name)&&/^#[a-fA-F0-9]{6}$/.test(g.color)&&g.status===(activeCamps.has(k)?'active':'archived'),'Invalid camp','INVALID_STATE');
 }
 const camps=Object.keys(s.camps);
 requireThat(Object.keys(s.relations).length===camps.length*(camps.length-1)/2,'Invalid relation count','INVALID_STATE');
 for(const a of camps)for(const b of camps)if(a<b)requireThat(own(s.relations,pair(a,b))&&RELATIONS.includes(s.relations[pair(a,b)]),'Invalid relation','INVALID_STATE');
 const regionIds=map.regions.map(r=>r.id);
 requireThat(Object.keys(s.regions).length===regionIds.length&&regionIds.every(r=>own(s.regions,r)),'Invalid region coverage','INVALID_STATE');
 for(const r of Object.values(s.regions)){
  requireThat(record(r)&&(r.ownerFactionId===null||validFaction(r.ownerFactionId)),'Invalid region ownership','INVALID_STATE');
  if(own(r,'nicknames'))requireThat(record(r.nicknames)&&Object.keys(r.nicknames).length<=c.limits.factions&&Object.entries(r.nicknames).every(([k,v])=>id(k)&&own(s.factions,k)&&text(v,40)),'Invalid faction region nicknames','INVALID_STATE');
 }
 const counts=Object.create(null);
 for(const [k,a] of Object.entries(s.actors)){
  requireThat(k===a.id&&id(k)&&['human','bot'].includes(a.kind)&&text(a.name)&&text(a.callsign)&&int(a.experience,0,1e9)&&int(a.funds)&&typeof a.locked==='boolean'&&record(a.stock)&&['normal','awaiting','out'].includes(a.status),'Invalid actor','INVALID_STATE');
  if(own(a,'callsignParts'))requireThat(validParts(a.callsignParts)&&a.callsign===callsignText(a.callsignParts),'Invalid callsign keys','INVALID_STATE');
  requireThat(a.factionId===null||validFaction(a.factionId),'Invalid actor faction','INVALID_STATE');
  requireThat(a.formerFactionId===null||id(a.formerFactionId)&&own(s.factions,a.formerFactionId),'Invalid former faction','INVALID_STATE');
  requireThat(a.status==='awaiting'?a.factionId===null&&a.formerFactionId!==null&&int(a.recoveryUntil,s.tick+1):a.recoveryUntil===null,'Invalid recovery state','INVALID_STATE');
  requireThat(a.status!=='out'||a.factionId===null,'Out actor has faction','INVALID_STATE');
  requireThat(Object.entries(a.stock).every(([key,n])=>id(key)&&int(n,0,1e9)),'Invalid stock','INVALID_STATE');
  if(a.kind==='bot')requireThat(a.funds===0&&Object.keys(a.stock).length===0,'BOT cannot own personal assets','INVALID_STATE');
  if(a.proxyOf!==null){
   const h=get(s.actors,a.proxyOf,'Proxy owner');
   requireThat(a.kind==='bot'&&!a.locked&&h.kind==='human'&&a.factionId===h.factionId&&a.status===h.status&&a.recoveryUntil===h.recoveryUntil&&a.formerFactionId===h.formerFactionId,'Invalid proxy relationship','INVALID_STATE');
   counts[h.id]=(counts[h.id]??0)+1;
  }
 }
 for(const [k,n] of Object.entries(counts))requireThat(n<=rankFor(c,s.actors[k].experience).proxySlots,'Proxy capacity exceeded','INVALID_STATE');
 for(const [k,o] of Object.entries(s.invitations)){
  requireThat(id(k)&&o.id===k&&own(s.actors,o.actorId)&&s.actors[o.actorId].kind==='human'&&own(s.factions,o.factionId)&&['open','accepted','closed','expired'].includes(o.status)&&typeof o.ready==='boolean'&&int(o.expiresAt)&&['join','recovery'].includes(o.kind),'Invalid invitation','INVALID_STATE');
  if(o.status==='open')requireThat(validFaction(o.factionId)&&o.expiresAt>s.tick&&s.actors[o.actorId].status!=='out'&&s.actors[o.actorId].factionId!==o.factionId&&(o.kind==='recovery'?s.actors[o.actorId].status==='awaiting'&&o.expiresAt<=s.actors[o.actorId].recoveryUntil:s.actors[o.actorId].status==='normal'),'Invalid open invitation','INVALID_STATE');
 }
 requireThat(Object.entries(s.flags).every(([k,v])=>id(k)&&scalar(v)),'Invalid flags','INVALID_STATE');
 requireThat(Array.isArray(s.history)&&s.history.length===s.sequence&&s.history.every((e,i)=>e.sequence===i+1&&int(e.tick,0,s.tick)&&text(e.type)&&record(e.payload)),'Invalid history','INVALID_STATE');
 for(const [k,v] of Object.entries(s.receipts))requireThat(id(k)&&record(v)&&typeof v.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(v.fingerprint)&&record(v.result)&&int(v.result.revision,1,s.revision),'Invalid receipt','INVALID_STATE');
 for(const [k,v] of Object.entries(s.ruleRuns))requireThat(def.rules.some(r=>r.id===k)&&int(v,1),'Invalid rule run count','INVALID_STATE');
 return true
}
