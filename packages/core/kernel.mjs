import {personageEvents,validatePersonages,initializePersonages,assertPersonages,reconcilePersonages} from './personages.mjs';
import {strategicEvents,validateStrategic,initialStrategic,assertStrategic,activateStrategic,recordAudience,playerHistory,projectedEvent} from './strategic.mjs';
import {governanceEvents,validateGovernance,initialGovernance,assertGovernance,governanceView} from './governance.mjs';
import {intelligenceEvents,initialIntelligence,refreshIntelligence,assertIntelligence,playerProjection} from './intelligence.mjs';
import {facilityEvents,validateFacilities,initialFacilities,assertFacilities,facilityView,strategicFacilityEffects} from './facilities.mjs';
import {economyEvents,validateEconomy,initialEconomy,assertEconomy,economyView,ledgerPage} from './economy.mjs';
import {directorEvents,validateDirector,initialDirector,initializeDirector,assertDirector,directorView,notePlayerIntent} from './director.mjs';
import {warEvents,validateWar,initialWar,assertWar,warView,factionEligible} from './war.mjs';
import {randomUUID} from 'node:crypto';
import {deploymentQuote} from './regional.mjs';
import {validateTactical,tacticalPreview} from './tactical.mjs';
import {validateCities,initializeCities,assertCities,cityEvents} from './cities.mjs';
import {authorizationEvents,assertAuthorizations} from './authorizations.mjs';
import {requireThat as check,shape,id,int,text,record,scalar,own,clone,digest,canonical,rankFor,topology,validateConfig,initialState,assertState} from './model.mjs';
import {validateAction,execute,campRelation,advance} from './commands.mjs';

const eventTypes=new Set([...personageEvents,...warEvents,...directorEvents,...economyEvents,...facilityEvents,...governanceEvents,...intelligenceEvents,...strategicEvents,...cityEvents,...authorizationEvents,'campaign.started','campaign.finished','world.ticked','camp.created','camp.relation_changed','faction.created','faction.identity_changed','faction.camp_changed','faction.status_changed','faction.terminated','region.owner_changed','region.renamed','region.ownership_batch_changed','actor.joined','actor.left','actor.unassigned','actor.renamed','actor.experience_awarded','actor.promoted','actor.recovery_started','actor.recovered','actor.out','squad.recruited','squad.released','invitation.issued','invitation.unlocked','invitation.closed','invitation.expired','invitation.accepted','flag.changed']);
const ops=['eq','neq','gt','gte','lt','lte','in','exists'];
const pathOk=p=>typeof p==='string'&&p.length<=240&&/^(state|event)(\.[A-Za-z0-9_-]+)+$/.test(p)&&!p.split('.').some(k=>['__proto__','prototype','constructor'].includes(k));
function validateRules(rules){
 check(Array.isArray(rules)&&rules.length<=1000,'Invalid rule list');
 const ids=new Set();
 for(const r of rules){
  shape(r,['id','trigger','policy','priority','when','commands']);
  check(id(r.id)&&!ids.has(r.id)&&['once','per_event'].includes(r.policy)&&int(r.priority,-1000,1000),'Invalid rule identity/policy');ids.add(r.id);
  shape(r.trigger,['event'],['everyTicks']);
  check(eventTypes.has(r.trigger.event)&&(r.trigger.everyTicks===undefined||r.trigger.event==='world.ticked'&&int(r.trigger.everyTicks,1,1000000)),'Invalid event trigger');
  shape(r.when,['all']);check(Array.isArray(r.when.all)&&r.when.all.length<=32,'Invalid rule conditions');
  for(const c of r.when.all){
   shape(c,['path','op','value']);check(pathOk(c.path)&&ops.includes(c.op),'Invalid rule condition');
   if(c.op==='in')check(Array.isArray(c.value)&&c.value.length<=100&&c.value.every(scalar),'Invalid in operand');
   else if(c.op==='exists')check(typeof c.value==='boolean','Invalid exists operand');
   else if(['gt','gte','lt','lte'].includes(c.op))check(Number.isSafeInteger(c.value),'Numeric condition required');
   else check(scalar(c.value),'Invalid comparison operand')
  }
  check(Array.isArray(r.commands)&&r.commands.length>0&&r.commands.length<=16,'Invalid rule command list');
  for(const c of r.commands)validateAction(c,{rule:true})
 }
}
function condition(c,s,e){
 let v={state:s,event:e};
 for(const p of c.path.split('.')){if(v===null||typeof v!=='object'||!own(v,p)){v=undefined;break}v=v[p]}
 switch(c.op){
  case 'exists':return (v!==undefined)===c.value;
  case 'eq':return v===c.value;
  case 'neq':return v!==undefined&&v!==c.value;
  case 'in':return c.value.includes(v);
  case 'gt':return Number.isSafeInteger(v)&&v>c.value;
  case 'gte':return Number.isSafeInteger(v)&&v>=c.value;
  case 'lt':return Number.isSafeInteger(v)&&v<c.value;
  case 'lte':return Number.isSafeInteger(v)&&v<=c.value;
 }
}
// All state is private. Caller receives copies, not mutable references.
// The persist callback must synchronously and atomically save the supplied snapshot.
export class WorldKernel{
 #s;#def;#map;#rules;#persist;#clock;#busy=false;
 constructor({definition,map,saved=null,persist=()=>{},clock=()=>Date.now(),campaignId=randomUUID()}){
  this.#def=clone(definition);this.#map=topology(map);this.#persist=persist;this.#clock=clock;
  shape(this.#def,['config','initial','rules'],['war','director','economy','facilities','governance','strategic','personages']);validateConfig(this.#def.config);validateRules(this.#def.rules);
  if(own(this.#def,'war'))validateWar(this.#def.war,this.#map);
  if(own(this.#def,'economy'))validateEconomy(this.#def.economy,this.#def.war,this.#def.config,this.#def.initial);
  if(own(this.#def,'director'))validateDirector(this.#def.director,this.#def.war,this.#def.initial);
  if(own(this.#def,'facilities'))validateFacilities(this.#def.facilities,this.#def.economy,this.#def.war,this.#def.config,this.#def.initial,this.#map);
  if(own(this.#def,'governance'))validateGovernance(this.#def.governance,this.#def,this.#map);
   check(!this.#def.facilities?.publicProjects||this.#def.governance,'Public projects require governance');
  validateTactical(this.#def);validateCities(this.#def,this.#map);
  if(own(this.#def,'strategic'))validateStrategic(this.#def.strategic,this.#def,this.#map);
  validatePersonages(this.#def,this.#map);
  this.#rules=[...this.#def.rules].sort((a,b)=>b.priority-a.priority||(a.id<b.id?-1:a.id>b.id?1:0));
  // Validate the authored initial state even when loading a save.
  check(id(campaignId),'Invalid campaign ID');const initial=initialState(this.#def,this.#map,campaignId);
  if(this.#def.war)initial.war=initialWar(initial);
  initializeCities(initial,this.#def);
  if(this.#def.director)initial.director=initialDirector(this.#def.director);
  if(this.#def.economy)initial.economy=initialEconomy(this.#def.economy);
  if(this.#def.facilities)initialFacilities(this.#def.facilities,initial);
  if(this.#def.governance){initial.governance=initialGovernance(this.#def.governance);initial.intelligence=initialIntelligence()}
  if(this.#def.strategic)initial.strategic=initialStrategic(this.#def.strategic,initial);
  initializePersonages(initial,this.#def);
  if(saved!==null){assertPersonages(saved,this.#def);assertState(saved,this.#def,this.#map);assertWar(saved,this.#def.war,this.#map);assertDirector(saved,this.#def.director,this.#def.war,this.#map);assertEconomy(saved,this.#def,this.#map,factionEligible);assertFacilities(saved,this.#def,this.#map);assertGovernance(saved,this.#def,validateAction);assertCities(saved,this.#def);assertAuthorizations(saved,this.#def);assertIntelligence(saved,this.#def,this.#map);assertStrategic(saved,this.#def,this.#map);this.#s=clone(saved)}
  else{this.#s=initial;this.#transaction(ctx=>{ctx.emit('campaign.started',{campaignId});ctx.drain();initializeDirector(ctx)})}
 }
 snapshot(){return clone(this.#s)}
 // Trusted local preview, not an eligibility check or public fog-of-war API.
 quoteDeployment(actorId,missionId){const s=this.#s;check(own(s.actors,actorId)&&s.war&&own(s.war.missions,missionId),'Unknown actor or mission','NOT_FOUND');const ctx={s,e:this.#def.economy,f:this.#def.facilities,w:this.#def.war,map:this.#map},a=s.actors[actorId],m=s.war.missions[missionId],t=tacticalPreview(ctx,a,m);return clone({...deploymentQuote(ctx,a,m),...(t?{tactical:t}:{})})}
 #transaction(fn,receipt=null){
  check(!this.#busy,'Reentrant transaction','CONFLICT');this.#busy=true;
  try{
   const s=clone(this.#s),c=this.#def.config,queue=[];let eventCount=0,ruleCount=0,cursor=0;
   const ctx={s,c,w:this.#def.war,d:this.#def.director,e:this.#def.economy,f:this.#def.facilities,g:this.#def.governance,x:this.#def.strategic,p:this.#def.personages,activateStrategic:(facility,effect,target)=>activateStrategic(ctx,this.#def.strategic,facility,effect,target),map:this.#map,factionEligible:(m,f)=>factionEligible(ctx,m,f),advance:n=>advance(ctx,n),perform:action=>execute(ctx,action,{kind:'operator'}),validateAction:action=>validateAction(action),observeCycle:()=>refreshIntelligence(s,this.#def,this.#map),
    // Savepoint only for bounded approved commands (no time advance/drain).
    // Domain rejection closes the proposal; unexpected faults and budget
    // exhaustion abort the entire world transaction.
    tryPerform:fn=>{
     const before=clone(s),length=queue.length,events=eventCount,rules=ruleCount,pos=cursor;
     try{fn();check(cursor===pos,'Unexpected proposal rule drain','INVALID_STATE');return {ok:true}}
     catch(err){
      if(err?.name!=='KernelError'||!['INVALID_ARGUMENT','FORBIDDEN','CONFLICT','NOT_FOUND'].includes(err.code))throw err;
      for(const k of Object.keys(s))delete s[k];Object.assign(s,before);
      queue.length=length;eventCount=events;ruleCount=rules;cursor=pos;
      return {ok:false,code:err.code}
     }
    },notePlayerIntent:(a,m)=>notePlayerIntent(ctx,a,m),emit:(type,payload)=>{
    check(eventTypes.has(type)&&++eventCount<=c.limits.eventsPerTransaction,'Event budget exceeded','BUDGET_EXCEEDED');
    const event={sequence:++s.sequence,tick:s.tick,...(this.#def.config.calendar?{campaignHour:s.calendarHour}:{}),occurredAt:new Date(this.#clock()).toISOString(),type,payload:clone(payload)};
    s.history.push(event);recordAudience(s,event,{alliedVision:this.#def.governance?.intel.alliedVision===true});queue.push(event)
   },drain:()=>{
    while(cursor<queue.length){
     const e=queue[cursor++];
     reconcilePersonages(ctx,e);
     if(s.status!=='active')continue;
     for(const r of this.#rules){
      if(s.status!=='active')break;
      if(r.trigger.event!==e.type||r.trigger.everyTicks!==undefined&&e.tick%r.trigger.everyTicks!==0||r.policy==='once'&&own(s.ruleRuns,r.id)||!r.when.all.every(x=>condition(x,s,e)))continue;
      check(++ruleCount<=c.limits.rulesPerTransaction,'Rule budget exceeded','BUDGET_EXCEEDED');
      s.ruleRuns[r.id]=(own(s.ruleRuns,r.id)?s.ruleRuns[r.id]:0)+1;
      for(const action of r.commands){if(s.status!=='active')break;execute(ctx,action,{kind:'rule'})}
     }
    }
   }};
   const value=fn(ctx);ctx.drain();s.revision++;refreshIntelligence(s,this.#def,this.#map);
   const result={revision:s.revision,tick:s.tick,status:s.status,events:clone(queue),...(value===undefined?{}:{value:clone(value)})};
   if(receipt)s.receipts[receipt.id]={fingerprint:receipt.fingerprint,result:clone(result)};
   assertState(s,this.#def,this.#map);assertWar(s,this.#def.war,this.#map);assertDirector(s,this.#def.director,this.#def.war,this.#map);assertEconomy(s,this.#def,this.#map,factionEligible);assertFacilities(s,this.#def,this.#map);assertGovernance(s,this.#def,validateAction);assertCities(s,this.#def);assertAuthorizations(s,this.#def);assertIntelligence(s,this.#def,this.#map);assertStrategic(s,this.#def,this.#map);assertPersonages(s,this.#def);
   const persisted=this.#persist(clone(s));
   check(!persisted||typeof persisted.then!=='function','Persistence must be synchronous','INVALID_STATE');
   this.#s=s;return result
  }finally{this.#busy=false}
 }
 dispatch(command,principal){
  shape(command,['id','type','args']);check(id(command.id),'Invalid command ID');
  check(record(principal),'Principal required','FORBIDDEN');
  if(principal.kind==='actor')shape(principal,['kind','actorId']);
  else {shape(principal,['kind']);check(principal.kind==='operator','Only trusted operator or authenticated actor principals allowed','FORBIDDEN')}
  const action={type:command.type,args:clone(command.args)},d=validateAction(action);
  if(principal.kind==='actor')check(id(principal.actorId)&&own(this.#s.actors,principal.actorId)&&this.#s.actors[principal.actorId].kind==='human'&&d.actor&&principal.actorId===action.args.actorId,'Command forbidden for actor','FORBIDDEN');
  const fingerprint=digest({action,principal});
  if(own(this.#s.receipts,command.id)){
   const r=this.#s.receipts[command.id];check(r.fingerprint===fingerprint,'Command ID conflict','CONFLICT');return clone(r.result)
  }
  return this.#transaction(ctx=>execute(ctx,action,principal),{id:command.id,fingerprint})
 }
 // Trusted local developer projection. Not an online/fog-of-war API.
 overview(actorId=null){
  const s=this.#s,config=this.#def.config;
  const factions=Object.values(s.factions).map(f=>({...f,regions:0,members:0}));
  const camps=Object.values(s.camps).map(c=>({...c,regions:0,factionIds:[]}));
  const fm=new Map(factions.map(f=>[f.id,f])),cm=new Map(camps.map(c=>[c.id,c]));
  for(const f of factions)if(f.status!=='terminated')cm.get(f.campId).factionIds.push(f.id);
  let unowned=0;
  for(const r of Object.values(s.regions)){
   if(r.ownerFactionId===null){unowned++;continue}
   const f=fm.get(r.ownerFactionId);f.regions++;cm.get(f.campId).regions++
  }
  for(const a of Object.values(s.actors))if(a.factionId!==null)fm.get(a.factionId).members++;
  let commander=null;
  if(actorId!==null){
   check(id(actorId)&&own(s.actors,actorId),'Actor not found','NOT_FOUND');const a=s.actors[actorId];
   const rank=rankFor(config,a.experience);
   commander={...a,rankId:rank.id,proxyCapacity:a.kind==='human'?rank.proxySlots:0,proxies:Object.values(s.actors).filter(b=>b.proxyOf===actorId),invitations:Object.values(s.invitations).filter(o=>o.actorId===actorId&&o.status==='open')}
  }
  return clone({campaignId:s.campaignId,tick:s.tick,revision:s.revision,status:s.status,outcome:s.outcome,camps,factions,unowned,commander,relations:s.relations,...(this.#def.war?{war:warView({s,w:this.#def.war,map:this.#map},actorId)}:{}),...(this.#def.director?{director:directorView(s,actorId)}:{}),...(this.#def.economy?{economy:economyView(s,actorId)}:{}),...(this.#def.facilities?{facilities:facilityView(s,this.#def.facilities,this.#map,actorId)}:{}),...(this.#def.governance?{governance:actorId===null?s.governance:governanceView(s,actorId)}:{})})
 }
 // The caller must establish the authenticated local Actor. This is a
 // restricted facade, not an account/authentication implementation.
 playerDispatch(command,actorId){
  check(this.#def.strategic,'Restricted dispatch not enabled','CONFLICT');
  try{
   const r=this.dispatch(command,{kind:'actor',actorId});
   return clone({revision:r.revision,tick:r.tick,status:r.status,
    events:r.events.map(e=>projectedEvent(this.#s,actorId,e)).filter(Boolean),
    ...(command.type==='battle.claim'?{value:r.value}:{})})
  }catch(err){
   if(err?.name==='KernelError')throw Object.assign(new Error('Player action unavailable'),{name:'KernelError',code:err.code});
   throw err
  }
 }
 playerHistory(actorId,query={}){
  check(this.#def.strategic,'Restricted journal not enabled','CONFLICT');
  return clone(playerHistory(this.#s,actorId,query))
 }
 playerView(actorId){
  check(this.#def.governance,'Intelligence not enabled','CONFLICT');return playerProjection(this.#s,this.#def,this.#map,actorId)
 }
 facilityEffects(factionId){
  check(this.#def.facilities&&id(factionId)&&own(this.#s.factions,factionId),'Facility effects unavailable','NOT_FOUND');
  return clone(strategicFacilityEffects(this.#s,this.#def.facilities,this.#map,factionId))
 }
 ledger(query={}){check(this.#def.economy,'Economy not enabled','CONFLICT');return clone(ledgerPage(this.#s,query))}
 battle(battleId){
  check(this.#def.war&&id(battleId)&&own(this.#s.war.battles,battleId),'Battle not found','NOT_FOUND');
  return clone(this.#s.war.battles[battleId])
 }
 relation(a,b){
  check(id(a)&&id(b)&&own(this.#s.camps,a)&&own(this.#s.camps,b),'Unknown camp','NOT_FOUND');
  return campRelation(this.#s,a,b)
 }
 history({after=0,limit=100,type=null}={}){
  check(int(after)&&int(limit,1,500)&&(type===null||eventTypes.has(type)),'Invalid history query');
  const rows=this.#s.history.filter(e=>e.sequence>after&&(type===null||e.type===type)).slice(0,limit+1);
  return {items:clone(rows.slice(0,limit)),next:rows.length>limit?rows[limit-1].sequence:null}
 }
}
