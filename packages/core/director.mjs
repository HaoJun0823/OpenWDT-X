import {reserveOrderGear,releaseOrderGear} from './economy.mjs';
// Optional, bounded, deterministic world director. All authored policy is
// JSON data; the director uses the same trusted command/settlement pipeline.
import {requireThat as check,shape,id,int,record,own,get,pair,digest,unique,clone} from './model.mjs';
import {missionEligible,simulationAvailable,simulationIndex,missionCategory} from './war.mjs';

export const directorEvents=['director.cycle','proxy.queued','proxy.canceled','proxy.completed','actor.intent_changed'];
const categories=['attack','defense','site','recovery'];
const intents=['balanced',...categories];
const sorted=x=>Object.values(x).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const at=(obj,k,fallback)=>own(obj,k)?obj[k]:fallback;
const identifier=x=>check(id(x),'Invalid ID');
const validFaction=(s,k)=>k!==null&&own(s.factions,k)&&s.factions[k].status!=='terminated';
const rel=(s,a,b)=>a===b?'cooperative':s.relations[pair(a,b)]??'neutral';
const n=(v,min,max)=>check(int(v,min,max),'Invalid director numeric policy');
function weights(v){shape(v,categories);for(const x of Object.values(v))n(x,0,1000)}
function tuning(v,initial,kind,fn){
 check(record(v),'Invalid director overrides');
 for(const [k,x] of Object.entries(v)){check(id(k)&&initial.some(a=>a.id===k&&(kind===null||a.kind===kind)),'Unknown override ID');fn(x)}
}
export function validateDirector(d,w,initial){
 check(w,'Director requires war definition');
 shape(d,['seed','autonomousMin','maxOrders','fronts','simulation'],['routine']);
 if(d.routine){shape(d.routine,['reconBps','patrolBps','maxReconPerFaction']);n(d.routine.reconBps,0,10000);n(d.routine.patrolBps,0,10000);n(d.routine.maxReconPerFaction,0,16);check(d.routine.reconBps+d.routine.patrolBps<=10000,'Invalid routine probabilities')}
 identifier(d.seed);n(d.autonomousMin,1,w.limits.simulationsPerTick);n(d.maxOrders,1,100000);
 shape(d.fronts,['maxNewPerTick','maxPerAttacker','cooldownTicks','policies','enabledFlag']);
 n(d.fronts.maxNewPerTick,0,w.limits.activeContests);n(d.fronts.maxPerAttacker,1,w.limits.activeContests);n(d.fronts.cooldownTicks,0,100000);
 check(d.fronts.enabledFlag===null||id(d.fronts.enabledFlag),'Invalid front gate flag');
 const seen=new Set();
 check(Array.isArray(d.fronts.policies)&&d.fronts.policies.length<=2,'Invalid domain policies');
 for(const p of d.fronts.policies){
  shape(p,['domain','targetWP','ttl','attackTemplateId','defenseTemplateId']);
  check(['land','water'].includes(p.domain)&&!seen.has(p.domain),'Duplicate/invalid domain policy');seen.add(p.domain);
  n(p.targetWP,1,1e6);n(p.ttl,1,1e6);
  for(const key of ['attackTemplateId','defenseTemplateId']){
   const t=w.templates.find(t=>t.id===p[key]),profile=t&&w.profiles.find(x=>x.id===t.profileId);
   check(profile?.domains.includes(p.domain)&&profile.mapSource.kind==='generated'&&t.contribution.win>0,'Invalid generated front template')
  }
 }
 shape(d.simulation,['drawBps','defaultStrength','defaultSkill','defaultWeights','followBps','followBonus','urgencyBonus','factionStrength','botPolicies']);
 const x=d.simulation;n(x.drawBps,0,10000);n(x.defaultStrength,1,1000);n(x.defaultSkill,1,1000);
 n(x.followBps,0,10000);n(x.followBonus,0,1000);n(x.urgencyBonus,0,1000);weights(x.defaultWeights);
 tuning(x.factionStrength,initial.factions,null,v=>n(v,1,1000));
 tuning(x.botPolicies,initial.actors,'bot',v=>{
  shape(v,['enabled','skill','followBps','weights']);check(typeof v.enabled==='boolean','Invalid BOT policy');n(v.skill,1,1000);n(v.followBps,0,10000);weights(v.weights)
 });
}
export function initialDirector(d){
 return {lastCycle:0,nextId:0,orders:{},intents:{},lastAction:{},lastFront:{},lastSummary:null,...(d?.routine?{activities:{}}:{})}
}
function policy(ctx){check(ctx.d,'Director not enabled','CONFLICT');return ctx.d}
function actorIntent(ctx,a,kind){
 if(!ctx.d||a.kind!=='human'||a.status==='out')return;
 const row={kind,tick:ctx.s.tick};
 const old=ctx.s.director.intents[a.id];
 if(old?.kind===kind&&old.tick===row.tick)return;
 ctx.s.director.intents[a.id]=row;
 ctx.emit('actor.intent_changed',{actorId:a.id,kind})
}
export function notePlayerIntent(ctx,actorId,missionId){
 if(ctx.d){const a=ctx.s.actors[actorId],m=ctx.s.war.missions[missionId];actorIntent(ctx,a,missionCategory(m))}
}
function validOrder(ctx,o){
 const {s}=ctx,h=s.actors[o.actorId],b=s.actors[o.botId];
 return s.status==='active'&&h?.kind==='human'&&h.status!=='out'&&b?.kind==='bot'&&b.proxyOf===h.id&&h.factionId===o.factionId&&h.status===o.actorStatus&&(h.factionId===null?null:s.factions[h.factionId].campId)===o.campId&&missionEligible(ctx,o.missionId,b.id)
}
function cancelOrder(ctx,o,reason){
 releaseOrderGear(ctx,o);
 o.status='canceled';o.reason=reason;o.completedAt=ctx.s.tick;
 ctx.emit('proxy.canceled',{orderId:o.id,actorId:o.actorId,botId:o.botId,missionId:o.missionId,reason})
}
export function reconcileDirector(ctx){
 if(!ctx.d)return;
 for(const o of sorted(ctx.s.director.orders))if(o.status==='queued'&&!validOrder(ctx,o))cancelOrder(ctx,o,'authorization_or_target_changed')
}
export const directorCommands={
 'proxy.enqueue':{actor:true,rule:false,validate:a=>{shape(a,['actorId','botId','missionId','orderId'],['mcvId']);for(const v of Object.values(a))identifier(v)},execute:(ctx,a)=>{
  const d=policy(ctx),{s}=ctx,h=get(s.actors,a.actorId,'Actor'),b=get(s.actors,a.botId,'BOT');
  check(h.kind==='human'&&h.status!=='out'&&b.kind==='bot'&&b.proxyOf===h.id,'Not your proxy','FORBIDDEN');
  check(!s.war.paused&&!s.war.pendingAdvance,'World paused','CONFLICT');
  check(!own(s.director.orders,a.orderId)&&Object.keys(s.director.orders).length<d.maxOrders&&!Object.values(s.director.orders).some(o=>o.status==='queued'&&o.botId===b.id),'Order ID/capacity conflict','CONFLICT');
  const o={id:a.orderId,actorId:h.id,botId:b.id,missionId:a.missionId,factionId:h.factionId,campId:h.factionId===null?null:s.factions[h.factionId].campId,actorStatus:h.status,createdAt:s.tick,status:'queued',battleId:null,completedAt:null,reason:null};
  check(validOrder(ctx,o),'Proxy mission unavailable','CONFLICT');
  reserveOrderGear(ctx,o,a.mcvId);
  s.director.orders[o.id]=o;ctx.emit('proxy.queued',{orderId:o.id,actorId:h.id,botId:b.id,missionId:o.missionId});
  return clone(o)
 }},
 'proxy.cancel':{actor:true,rule:false,validate:a=>{shape(a,['actorId','orderId']);identifier(a.actorId);identifier(a.orderId)},execute:(ctx,a)=>{
  policy(ctx);const o=get(ctx.s.director.orders,a.orderId,'Order');
  check(o.actorId===a.actorId&&o.status==='queued','Order unavailable','FORBIDDEN');cancelOrder(ctx,o,'player_canceled')
 }},
 'actor.set_intent':{actor:true,rule:false,validate:a=>{shape(a,['actorId','kind']);identifier(a.actorId);check(intents.includes(a.kind),'Invalid strategic intent')},execute:(ctx,a)=>{
  policy(ctx);const h=get(ctx.s.actors,a.actorId,'Actor');check(h.kind==='human'&&h.status==='normal'&&validFaction(ctx.s,h.factionId),'Actor unavailable','FORBIDDEN');actorIntent(ctx,h,a.kind)
 }}
};
// Deterministic unique IDs (one namespace) independent of the caller's
// command IDs; explicit authored IDs cannot collide with generated IDs.
function nextId(ctx,kind){
 const x=ctx.s.director;
 for(let i=0;i<1024;i++){
  const k=`auto-${kind}-${++x.nextId}`;
  if(!own(ctx.s.war.contests,k)&&!own(ctx.s.war.missions,k)&&!own(ctx.s.war.battles,k))return k
 }
 check(false,'Generated ID space exhausted','BUDGET_EXCEEDED')
}
function execute(ctx,type,args){return ctx.perform({type,args})}
function frontierCandidates(ctx){
 const {s,d,map}=ctx,rows=s.war.contests,blocked=new Set(),lastClose=new Map(),activeBy=new Map();
 for(const c of Object.values(rows)){
  if(c.status==='open'){blocked.add(c.regionId);activeBy.set(c.attackerFactionId,(activeBy.get(c.attackerFactionId)??0)+1)}
  else lastClose.set(c.regionId,Math.max(lastClose.get(c.regionId)??-1,c.closedAt??c.expiresAt))
 }
 const choices=new Map(),policies=new Map(d.fronts.policies.map(p=>[p.domain,p]));
 const participants=new Set(),humans=new Set();
 for(const a of Object.values(s.actors))if(a.status==='normal'&&a.factionId!==null){
  if(a.kind==='human'){humans.add(a.factionId);participants.add(a.factionId)}
  else if(a.proxyOf!==null||botPolicy(ctx,a).enabled)participants.add(a.factionId)
 }
 const botAttack=new Map(ctx.w.templates.map(t=>[t.id,t.allowBot]));
 // Linear scan of physical adjacency. No all-pairs region comparison.
 for(const r of map.regions){
  const p=policies.get(r.domain),defender=s.regions[r.id].ownerFactionId;
  if(!p||!validFaction(s,defender)||blocked.has(r.id)||(lastClose.has(r.id)&&s.tick-lastClose.get(r.id)<d.fronts.cooldownTicks))continue;
  const df=s.factions[defender];
  for(const near of r.neighbors){
   const attacker=s.regions[near].ownerFactionId;
   if(!validFaction(s,attacker)||!participants.has(attacker)||!botAttack.get(p.attackTemplateId)&&!humans.has(attacker)||attacker===defender||rel(s,s.factions[attacker].campId,df.campId)!=='hostile'||(activeBy.get(attacker)??0)>=d.fronts.maxPerAttacker)continue;
   const key=attacker+':'+r.id;
   if(!choices.has(key))choices.set(key,{attacker,regionId:r.id,p})
  }
 }
 return [...choices.values()].sort((a,b)=>at(s.director.lastFront,a.attacker,-1)-at(s.director.lastFront,b.attacker,-1)||cmp(a.attacker,b.attacker)||cmp(a.regionId,b.regionId))
}
function generateFronts(ctx){
 const {s,d,w}=ctx;let opened=0;
 if(!d.fronts.maxNewPerTick||(d.fronts.enabledFlag!==null&&s.flags[d.fronts.enabledFlag]!==true))return opened;
 while(s.status==='active'&&opened<d.fronts.maxNewPerTick){
  const contests=Object.values(s.war.contests),missions=Object.values(s.war.missions);
  if(contests.filter(c=>c.status==='open').length>=w.limits.activeContests||missions.filter(m=>m.status==='open').length+2>w.limits.activeMissions||contests.length>=w.limits.records||missions.length+2>w.limits.records)break;
  const candidate=frontierCandidates(ctx)[0];if(!candidate)break;
  const {attacker,regionId,p}=candidate,defender=s.regions[regionId].ownerFactionId,contestId=nextId(ctx,'front');
  execute(ctx,'contest.open',{contestId,regionId,attackerFactionId:attacker,target:p.targetWP,progress:0,ttl:p.ttl});
  // The pair is issued in the same phase; drain authored reactions only
  // after the complete offer set exists. A reaction may then close it.
  for(const [side,templateId,factionId] of [['attack',p.attackTemplateId,attacker],['defense',p.defenseTemplateId,defender]]){
   execute(ctx,'mission.publish',{missionId:nextId(ctx,'mission'),templateId,target:{kind:'contest',contestId,side},factionIds:[factionId],ttl:p.ttl,maxCompletions:1000000})
  }
  s.director.lastFront[attacker]=s.tick;opened++;ctx.drain()
 }
 return opened
}
function draw(ctx,...parts){
 return parseInt(digest([ctx.d.seed,ctx.s.campaignId,ctx.s.tick,...parts]).slice(0,8),16)%10000
}
function strength(ctx,k){return k===null?ctx.d.simulation.defaultStrength:at(ctx.d.simulation.factionStrength,k,ctx.d.simulation.defaultStrength)}
function botPolicy(ctx,b){
 const x=ctx.d.simulation;return at(x.botPolicies,b.id,{enabled:true,skill:x.defaultSkill,followBps:x.followBps,weights:x.defaultWeights})
}
function outcome(ctx,b,m){
 const x=ctx.d.simulation,skill=botPolicy(ctx,b).skill;
 let enemy=ctx.s.regions[m.regionId].ownerFactionId;
 if(m.target.kind==='contest'){const c=ctx.s.war.contests[m.target.contestId];enemy=m.target.side==='attack'?c.defenderFactionId:c.attackerFactionId}
 const ownFaction=b.factionId??m.beneficiaryFactionId;
 if(enemy===ownFaction)enemy=null;
 const a=strength(ctx,ownFaction)*skill,opponent=strength(ctx,enemy)*100;
 const win=Math.floor((10000-x.drawBps)*a/(a+opponent));
 const roll=draw(ctx,'result',b.id,m.id);
 return roll<x.drawBps?'draw':roll<x.drawBps+win?'win':'loss'
}
function preferredIntent(ctx,b,p){
 if(ctx.s.mode!=='solo'||!p.followBps||draw(ctx,'follow',b.id)>=p.followBps)return 'balanced';
 const {s}=ctx;
 const humans=Object.entries(s.director.intents).filter(([k,v])=>s.actors[k]?.status==='normal'&&s.actors[k].factionId===b.factionId&&b.factionId!==null).sort((a,z)=>z[1].tick-a[1].tick||cmp(a[0],z[0]));
 return humans[0]?.[1].kind??'balanced'
}
function chooseMission(ctx,b,index,missions){
 const p=botPolicy(ctx,b),intent=preferredIntent(ctx,b,p),x=ctx.d.simulation;
 const choices=[];
 for(const m of missions){
  const kind=missionCategory(m),weight=p.weights[kind];if(!weight||!simulationAvailable(ctx,b.id,m.id,index))continue;
  const score=weight+(intent===kind?x.followBonus:0)+Math.floor(x.urgencyBonus/Math.max(1,m.expiresAt-ctx.s.tick));
  choices.push({m,score,tie:draw(ctx,'choice',b.id,m.id)})
 }
 choices.sort((a,b)=>b.score-a.score||a.tie-b.tie||cmp(a.m.id,b.m.id));
 return choices[0]?.m??null
}
function runBattle(ctx,b,m,orderId){
 const battleId=nextId(ctx,'battle'),factionId=b.factionId,independent=b.proxyOf===null;
 const result=execute(ctx,'battle.simulate',{battleId,actorId:b.id,missionId:m.id,outcome:outcome(ctx,b,m),...(ctx.e&&orderId!==undefined?{orderId}:{})});
 ctx.s.director.lastAction[b.id]=ctx.s.tick;
 if(ctx.d.routine&&independent)ctx.s.director.activities[b.id]={actorId:b.id,factionId,kind:'battle',regionId:m.regionId,tick:ctx.s.tick,missionId:m.id,battleId,outcome:result.outcome};
 return {battleId,result}
}
function autoOne(ctx){
 const {s}=ctx,index=simulationIndex(ctx),missions=sorted(s.war.missions).filter(m=>m.status==='open');
 if(index.blocked||!missions.length)return false;
 const candidates=sorted(s.actors).filter(b=>b.kind==='bot'&&b.proxyOf===null&&b.status==='normal'&&validFaction(s,b.factionId)&&botPolicy(ctx,b).enabled).sort((a,b)=>at(s.director.lastAction,a.id,-1)-at(s.director.lastAction,b.id,-1)||cmp(a.id,b.id));
 // Additional routine contracts are lower priority than actual fronts and
 // authored objectives. Only lend spare capacity to these contracts.
 const supportTemplates=new Set(ctx.w.templates.filter(t=>t.autonomousOnly).map(t=>t.id));
 const primary=missions.filter(m=>!supportTemplates.has(m.templateId));
 const support=missions.filter(m=>supportTemplates.has(m.templateId));
 for(const b of candidates){const m=chooseMission(ctx,b,index,primary);if(m){runBattle(ctx,b,m);ctx.drain();return true}}
 if(support.length){
  const order=[...candidates].sort((a,b)=>(index.byFaction.get(a.factionId)??0)-(index.byFaction.get(b.factionId)??0)||at(s.director.lastAction,a.id,-1)-at(s.director.lastAction,b.id,-1)||draw(ctx,'initiative',a.id)-draw(ctx,'initiative',b.id)||cmp(a.id,b.id));
  for(const b of order){const m=chooseMission(ctx,b,index,support);if(m){runBattle(ctx,b,m);ctx.drain();return true}}
 }
 return false
}
function proxyOne(ctx){
 const {s}=ctx,index=simulationIndex(ctx);
 if(index.blocked)return false;
 const orders=sorted(s.director.orders).filter(o=>o.status==='queued').sort((a,b)=>a.createdAt-b.createdAt||cmp(a.id,b.id));
 for(const o of orders){
  if(!validOrder(ctx,o)){cancelOrder(ctx,o,'authorization_or_target_changed');continue}
  if(!simulationAvailable(ctx,o.botId,o.missionId,index))continue;
  // Mark this order in flight during its atomic settlement so target
  // completion doesn't cancel the very order which completed it.
  o.status='executing';
  const {battleId,result}=runBattle(ctx,s.actors[o.botId],s.war.missions[o.missionId],o.id);
  o.status='completed';o.battleId=battleId;o.completedAt=s.tick;
  ctx.emit('proxy.completed',{orderId:o.id,actorId:o.actorId,botId:o.botId,missionId:o.missionId,battleId,outcome:result.outcome});
  ctx.drain();return true
 }
 return false
}
// Every available independent commander receives one seeded routine assignment.
// Scouting/patrols actually acquire reports through the trusted intelligence
// command. Training and logistics are explicitly noncombat status, not rewards.
// The next combat settlement replaces the routine status for that cycle.
function runRoutines(ctx){
 const {s,d,map,g}=ctx;if(!d.routine)return;
 const activities=s.director.activities={};
 if(s.status!=='active'||s.war.paused)return;
 const byFaction=new Map(),border=new Map(),reports=new Map(),busy=simulationIndex(ctx).busy;
 for(const r of map.regions){
  const f=s.regions[r.id].ownerFactionId;
  if(!validFaction(s,f)||r.domain!=='land')continue;
  if(!byFaction.has(f))byFaction.set(f,[]);byFaction.get(f).push(r.id);
  if(!border.has(f))border.set(f,new Set());
  for(const k of r.neighbors)if(s.regions[k].ownerFactionId!==f)border.get(f).add(k)
 }
 for(const b of sorted(s.actors).filter(b=>b.kind==='bot'&&b.proxyOf===null&&b.status==='normal'&&validFaction(s,b.factionId)&&botPolicy(ctx,b).enabled&&!busy.has(b.id)&&!(own(s.war.botUsedThrough,b.id)&&s.war.botUsedThrough[b.id]>=s.tick)).sort((a,b)=>draw(ctx,'routine-order',a.id)-draw(ctx,'routine-order',b.id)||cmp(a.id,b.id))){
  const f=b.factionId,home=byFaction.get(f)??[];
  if(!home.length)continue;
  const roll=draw(ctx,'routine-kind',b.id),neighbors=[...(border.get(f)??[])].sort();
  let kind=roll<d.routine.reconBps?'recon':roll<d.routine.reconBps+d.routine.patrolBps?'patrol':draw(ctx,'routine-support',b.id)<5000?'logistics':'training';
  let regionId=home[draw(ctx,'routine-home',b.id)%home.length];
  if(g&&['recon','patrol'].includes(kind)&&neighbors.length&&(reports.get(f)??0)<d.routine.maxReconPerFaction){
   const existing=s.intelligence.reports[f]??{};
   const candidates=neighbors.filter(k=>!own(existing,k)||existing[k].observedAt!==s.tick);
   if(candidates.length){
    const k=candidates[draw(ctx,'routine-target',b.id)%candidates.length];
    if(own(existing,k)||Object.keys(existing).length<g.intel.maxObservations){
     execute(ctx,'intelligence.observe',{factionId:f,regionId:k,level:kind==='recon'?2:1});
     reports.set(f,(reports.get(f)??0)+1);regionId=k
    }else kind='logistics'
   }else kind='training'
  }else if(kind==='recon'||kind==='patrol')kind='training';
  activities[b.id]={actorId:b.id,factionId:f,kind,regionId,tick:s.tick}
 }
}
export function initializeDirector(ctx){
 if(ctx.d&&ctx.s.status==='active')generateFronts(ctx)
}
export function runDirector(ctx){
 if(!ctx.d||ctx.s.status!=='active')return;
 const {s,d,w}=ctx,x=s.director;
 check(!ctx.directing&&x.lastCycle<s.tick,'Director cycle already processed','CONFLICT');
 ctx.directing=true;
 try{
  x.lastCycle=s.tick;
  const opened=generateFronts(ctx);
  runRoutines(ctx);
  if(s.war.realtime){
   // Economy/front cycle remains atomic. Actual BOT results are emitted by
   // independent clock pulses, using the same per-cycle simulation limits.
   x.lastSummary={tick:s.tick,opened,autonomous:0,proxy:0};
   reconcileDirector(ctx);ctx.emit('director.cycle',x.lastSummary);ctx.drain();return
  }
  let autonomous=0,proxy=0;
  const limit=w.limits.simulationsPerTick,available=()=>s.status==='active'&&!s.war.paused&&autonomous+proxy<limit;
  // Reserve a minimum number of opportunities for autonomous BOTs.
  // If no eligible action exists, the unused share is available to proxies.

  const proxyShare=limit-d.autonomousMin;
  // Interleave the reserved shares. If a single contest slot is contested
  // by both groups, alternating first access by cycle prevents permanent
  // starvation; the global reservation cannot override per-contest limits.
  while(available()){
   let changed=false;
   for(const group of s.tick%2===1?['auto','proxy']:['proxy','auto']){
    if(!available())break;
    if(group==='auto'&&autonomous<d.autonomousMin&&autoOne(ctx)){autonomous++;changed=true}
    if(group==='proxy'&&proxy<proxyShare&&proxyOne(ctx)){proxy++;changed=true}
   }
   if(!changed)break
  }
  while(available()&&proxyOne(ctx))proxy++;
  while(available()&&autoOne(ctx))autonomous++;
  reconcileDirector(ctx);
  x.lastSummary={tick:s.tick,opened,autonomous,proxy};
  ctx.emit('director.cycle',x.lastSummary);ctx.drain()
 }finally{ctx.directing=false}
}
export function pulseDirector(ctx){
 const {s,d,w}=ctx,x=s.director;
 if(!d||!x?.lastSummary||s.status!=='active'||s.war.paused||!s.war.realtime)return false;
 const sum=x.lastSummary;
 if(sum.autonomous+sum.proxy>=w.limits.simulationsPerTick||simulationIndex(ctx).blocked)return false;
 check(!ctx.directing,'Director reentry','CONFLICT');ctx.directing=true;
 try{
  // Respect the existing autonomous reserve and proxy share, then lend idle capacity.
  const preferAuto=sum.autonomous<d.autonomousMin;
  const groups=preferAuto?['auto','proxy']:['proxy','auto'];
  for(const group of groups){
   if(group==='auto'?autoOne(ctx):proxyOne(ctx)){
    if(group==='auto')sum.autonomous++;else sum.proxy++;
    reconcileDirector(ctx);return true
   }
  }
  return false
 }finally{ctx.directing=false}
}
export function assertDirector(s,d,w,map){
 if(!d){check(!own(s,'director'),'Unexpected director state','INVALID_STATE');return}
 const x=s.director;shape(x,['lastCycle','nextId','orders','intents','lastAction','lastFront','lastSummary'],d.routine?['activities']:[]);
 if(d.routine){check(record(x.activities)&&Object.keys(x.activities).length<=Object.keys(s.actors).length,'Invalid routine state','INVALID_STATE');for(const [k,a] of Object.entries(x.activities)){shape(a,['actorId','factionId','kind','regionId','tick'],a.kind==='battle'?['missionId','battleId','outcome']:[]);check(a.actorId===k&&s.actors[k]?.kind==='bot'&&own(s.factions,a.factionId)&&own(s.regions,a.regionId)&&a.tick===x.lastCycle&&['recon','patrol','logistics','training','battle'].includes(a.kind),'Invalid routine activity','INVALID_STATE');if(a.kind==='battle'){const b=s.war.battles[a.battleId];check(b?.actorId===k&&b.missionId===a.missionId&&b.request.regionId===a.regionId&&b.settlement?.outcome===a.outcome&&b.startedTick===a.tick,'Invalid routine battle reference','INVALID_STATE')}}}
 check(int(x.lastCycle,0,s.tick)&&(s.status!=='active'||x.lastCycle===s.tick)&&int(x.nextId),'Invalid director counters','INVALID_STATE');
 for(const k of ['orders','intents','lastAction','lastFront'])check(record(x[k]),'Invalid director records','INVALID_STATE');
 check(Object.keys(x.orders).length<=d.maxOrders,'Too many orders','INVALID_STATE');
 const pending=new Set();
 for(const [k,o] of Object.entries(x.orders)){
  check(id(k)&&k===o.id&&s.actors[o.actorId]?.kind==='human'&&s.actors[o.botId]?.kind==='bot'&&own(s.war.missions,o.missionId)&&['queued','completed','canceled'].includes(o.status)&&int(o.createdAt,0,s.tick)&&(o.factionId===null||own(s.factions,o.factionId))&&(o.campId===null||own(s.camps,o.campId))&&['normal','awaiting'].includes(o.actorStatus),'Invalid proxy order','INVALID_STATE');
  if(o.status==='queued'){
   check(o.completedAt===null&&o.battleId===null&&o.reason===null&&!pending.has(o.botId)&&validOrder({s,d,w,map},o),'Invalid queued order','INVALID_STATE');pending.add(o.botId)
  }else{
   check(int(o.completedAt,o.createdAt,s.tick),'Invalid order completion','INVALID_STATE');
   if(o.status==='completed'){
    const b=s.war.battles[o.battleId];check(b?.status==='settled'&&b.actorId===o.botId&&b.proxyOf===o.actorId&&b.missionId===o.missionId&&b.source==='simulated'&&b.settlement.tick===o.completedAt&&o.reason===null,'Invalid proxy battle reference','INVALID_STATE')
   }else check(o.battleId===null&&typeof o.reason==='string','Invalid canceled order','INVALID_STATE')
  }
 }
 for(const [k,v] of Object.entries(x.intents)){check(s.actors[k]?.kind==='human'&&record(v)&&intents.includes(v.kind)&&int(v.tick,0,s.tick),'Invalid strategic intent','INVALID_STATE')}
 for(const [k,v] of Object.entries(x.lastAction))check(s.actors[k]?.kind==='bot'&&int(v,0,s.tick),'Invalid last action','INVALID_STATE');
 for(const [k,v] of Object.entries(x.lastFront))check(own(s.factions,k)&&int(v,0,s.tick),'Invalid last front','INVALID_STATE');
 check((x.lastCycle===0)===(x.lastSummary===null),'Missing director cycle summary','INVALID_STATE');
 if(x.lastSummary!==null){const v=x.lastSummary;shape(v,['tick','opened','autonomous','proxy']);check(v.tick===x.lastCycle&&int(v.opened,0,d.fronts.maxNewPerTick)&&int(v.autonomous,0,w.limits.simulationsPerTick)&&int(v.proxy,0,w.limits.simulationsPerTick)&&v.autonomous+v.proxy<=w.limits.simulationsPerTick,'Invalid cycle summary','INVALID_STATE')}
}
export function directorView(s,actorId){
 return {lastCycle:s.director.lastCycle,lastSummary:s.director.lastSummary,intent:actorId===null?null:s.director.intents[actorId]??null,orders:sorted(s.director.orders).filter(o=>actorId===null||o.actorId===actorId)}
}
