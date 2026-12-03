import {randomUUID} from 'node:crypto';
import {validateForces,initialForces,assertForceState,relation,setRelation,virtualOutcome,forceView} from './forces.mjs';

export class DomainError extends Error {
  constructor(code,message){super(message);this.code=code;}
}
const fail=(code,message)=>{throw new DomainError(code,message)};
const ensure=(value,message,code='INVALID_ARGUMENT')=>{if(!value) fail(code,message)};
const own=(obj,key)=>Object.hasOwn(obj,key);
const clone=structuredClone;
const validId=v=>typeof v==='string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(v) && !['constructor','prototype'].includes(v);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const lookup=(obj,id,label)=>{ensure(validId(id)&&own(obj,id),`${label} not found: ${id}`,'NOT_FOUND');return obj[id]};
const text=(v,max=400)=>typeof v==='string'&&v.length>0&&v.length<=max;
const messageKey=v=>typeof v==='string'&&v.length<=180&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(v);
const canonical=v=>Array.isArray(v)?`[${v.map(canonical).join(',')}]`:v&&typeof v==='object'?`{${Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')}}`:JSON.stringify(v);
const iso=()=>new Date().toISOString();
const terminal=new Set(['settled','aborted','expired','rejected']);
const operators=new Set(['world.pause','world.resume','world.advance','contest.open','contest.adjust','contest.close','region.set_owner','mission.publish','mission.expire','order.publish','order.expire','news.publish','flag.set','campaign.finish','faction.set_relation']);
export function validateContent(map,scenario){
  ensure(map?.schemaVersion===1&&scenario?.schemaVersion===1,'Unsupported schema');
  ensure(validId(map.id)&&validId(scenario.id)&&map.id===scenario.mapId,'Map reference mismatch');
  const sphere=map.type==='sphere';
  const unit=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&Math.abs(Math.hypot(...v)-1)<0.001;
  if(sphere){
    ensure(Array.isArray(map.vertices)&&map.vertices.length<=20000&&map.vertices.every(unit),'Invalid spherical vertices');
    ensure(map.initialView&&Number.isFinite(map.initialView.lat)&&Math.abs(map.initialView.lat)<=90&&Number.isFinite(map.initialView.lon),'Invalid initial view');
    ensure(integer(map.surface?.width,1,4096)&&integer(map.surface?.height,1,2048)&&map.surface?.encoding==='base64-u8'&&typeof map.surface.data==='string'&&Buffer.from(map.surface.data,'base64').length===map.surface.width*map.surface.height,'Invalid surface');
    if(map.vectorLand!==undefined){
      ensure(map.vectorLand&&Object.keys(map.vectorLand).length===2,'Invalid vector land levels');
      for(const key of ['overview','detail']){
        const rings=map.vectorLand[key];
        ensure(Array.isArray(rings)&&rings.length<=20000,'Invalid vector land rings');
        let size=0;
        for(const ring of rings){
          ensure(Array.isArray(ring)&&ring.length>=6&&ring.length%2===0&&ring.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=(i%2?90:180)),'Invalid vector land coordinates');
          size+=ring.length;
        }
        ensure(size<=1200000,'Vector land exceeds content limit');
      }
    }
  }else ensure(Array.isArray(map.viewBox)&&map.viewBox.length===4&&map.viewBox.every(Number.isFinite)&&map.viewBox[2]>0&&map.viewBox[3]>0,'Invalid viewBox');
  const ids=new Set(), factions=new Set(), templates=new Set(), players=new Set(), ruleIds=new Set();
  ensure(Array.isArray(map.regions)&&map.regions.length>0&&map.regions.length<=5000,'Invalid regions');
  for(const r of map.regions){
    ensure(validId(r.id)&&!ids.has(r.id),'Duplicate/invalid region ID');ids.add(r.id);
    ensure(text(r.name,100),'Invalid region name');
    if(sphere){
      ensure(unit(r.center)&&Array.isArray(r.boundary)&&r.boundary.length>=3&&r.boundary.length<=24&&new Set(r.boundary).size===r.boundary.length&&r.boundary.every(i=>integer(i,0,map.vertices.length-1)),'Invalid sphere region');
      ensure(Number.isFinite(r.areaSteradians)&&r.areaSteradians>0&&Number.isFinite(r.lat)&&Math.abs(r.lat)<=90&&Number.isFinite(r.lon),'Invalid area/coordinates');
    }else{
      ensure(typeof r.path==='string'&&r.path.length<=1e6&&/^[MLZ0-9.,\s-]+$/.test(r.path),'Invalid region geometry');
      ensure(Array.isArray(r.labelPoint)&&r.labelPoint.length===2&&r.labelPoint.every(Number.isFinite),'Invalid label point');
    }
    ensure(Array.isArray(r.neighbors),'Missing neighbors');
  }
  if(map.type==='geographic-planar'){
    const safePath=d=>typeof d==='string'&&d.length>0&&/^[MLZ0-9.,\s-]+$/.test(d);
    ensure(map.partition==='physical-coast-grid-v1'&&map.surface===undefined&&map.vectorLand===undefined&&safePath(map.coastPath)&&map.coastPath.length<=8e6,'Invalid physical vector atlas');
    for(const r of map.regions){
      ensure(['land','water'].includes(r.domain)&&/^geo-[a-z0-9-]+$/.test(r.id),'Invalid geographic sector');
      ensure(Number.isFinite(r.lat)&&Math.abs(r.lat)<=90&&Number.isFinite(r.lon)&&Math.abs(r.lon)<=180&&Number.isFinite(r.areaSteradians)&&r.areaSteradians>0,'Invalid geographical area/coordinates');
      ensure(r.labelPoint[0]>=0&&r.labelPoint[0]<=map.viewBox[2]&&r.labelPoint[1]>=0&&r.labelPoint[1]<=map.viewBox[3],'Invalid geographic label point');
      ensure(!['country','countryId','sovereignty','province','stateId','administrativeId'].some(k=>own(r,k)),'Political metadata not allowed in physical atlas');
    }
    ensure(Array.isArray(map.edges)&&map.edges.length<=50000,'Invalid geographical edges');
    for(const e of map.edges)ensure(ids.has(e.a)&&ids.has(e.b)&&e.a!==e.b&&safePath(e.path)&&e.path.length<=1e6,'Invalid geographical edge');
  }
  const siteIds=new Set();
  for(const site of map.sites??[]){
    ensure(validId(site.id)&&!siteIds.has(site.id)&&ids.has(site.regionId)&&text(site.name,100),'Invalid site');
    ensure(Number.isFinite(site.lat)&&Math.abs(site.lat)<=90&&Number.isFinite(site.lon)&&Math.abs(site.lon)<=180,'Invalid site coordinates');
    siteIds.add(site.id);
    if(map.type==='geographic-planar')ensure(map.regions.find(r=>r.id===site.regionId).domain==='land','City must bind to a land sector');
  }
  ensure(scenario.siteBonuses===undefined||scenario.siteBonuses&&typeof scenario.siteBonuses==='object'&&!Array.isArray(scenario.siteBonuses),'Invalid site bonuses');
  for(const [id,effects] of Object.entries(scenario.siteBonuses??{})){
    ensure(siteIds.has(id)&&Array.isArray(effects)&&effects.length<=8,'Invalid site bonus reference');
    ensure(new Set(effects.map(x=>x.type)).size===effects.length,'Duplicate site effect');
    for(const x of effects)ensure(['strategic.capacity','battle.rewardFlat'].includes(x.type)&&integer(x.value,0,10000),'Invalid site effect');
  }
  const regionById=new Map(map.regions.map(r=>[r.id,r]));
  for(const r of map.regions) for(const n of r.neighbors) ensure(n!==r.id&&ids.has(n)&&regionById.get(n).neighbors.includes(r.id),'Invalid neighbor');
  for(const f of scenario.factions??[]){ensure(validId(f.id)&&!factions.has(f.id)&&/^#[0-9a-fA-F]{6}$/.test(f.color),'Invalid faction');factions.add(f.id)}
  ensure(factions.size>=2,'Need at least two factions');
  if(scenario.factionStrengths!==undefined){
    const strengths=scenario.factionStrengths;
    ensure(scenario.campaignMode==='solo'&&strengths&&typeof strengths==='object'&&!Array.isArray(strengths)&&Object.keys(strengths).length===factions.size&&[...factions].every(id=>own(strengths,id)&&integer(strengths[id],50,200)),'Invalid solo faction strengths');
  }
  ensure(Object.keys(scenario.initialOwners??{}).length===ids.size,'Initial owners incomplete');
  for(const id of ids) ensure(factions.has(scenario.initialOwners[id]),`Invalid owner ${id}`);
  for(const t of scenario.templates??[]){
    ensure(validId(t.id)&&!templates.has(t.id)&&validId(t.adapterId),'Invalid template');templates.add(t.id);
    for(const o of ['win','loss','draw']){
      ensure(integer(t.reward?.[o],0,1e6)&&integer(t.contribution?.[o],0,1e6),'Invalid reward/contribution');
    }
  }
  ensure(templates.size>0,'Missing mission template');
  for(const p of scenario.players??[]){ensure(validId(p.id)&&!players.has(p.id)&&factions.has(p.factionId),'Invalid player');players.add(p.id)}
  validateForces(scenario,ensure);
  ensure(players.size>0,'No demo players');
  ensure(scenario.players.some(p=>(p.actorKind??'human')==='human'),'No human commander');
  for(const p of scenario.players)ensure(['human','virtual'].includes(p.actorKind??'human'),'Invalid actor kind');
  ensure(['interval','action-driven','manual-window'].includes(scenario.clock?.mode??'interval'),'Invalid clock mode');
  ensure(['solo','coop','pvp'].includes(scenario.campaignMode??'coop'),'Invalid campaign mode');
  ensure(integer(scenario.soloContributionMultiplier??10,1,100),'Invalid solo contribution multiplier');
  ensure(integer(scenario.clock?.tickSeconds,1,3600)&&integer(scenario.leaseSeconds,1,86400),'Invalid clock');
  for(const [k,v] of Object.entries(scenario.initialFlags??{})) ensure(validId(k)&&['boolean','number','string'].includes(typeof v),'Invalid flag');
  ensure(Array.isArray(scenario.rules)&&scenario.rules.length<=1000,'Invalid rules');
  for(const r of scenario.rules){
    ensure(validId(r.id)&&!ruleIds.has(r.id),'Invalid rule ID');ruleIds.add(r.id);
    ensure(typeof r.trigger?.event==='string'&&['once','per_event'].includes(r.policy),'Invalid trigger/policy');
    if(r.trigger.everyTicks!==undefined)ensure(r.trigger.event==='world.ticked'&&integer(r.trigger.everyTicks,1,1e6),'Invalid periodic trigger');
    ensure(Array.isArray(r.when?.all)&&r.when.all.length<=32,'Invalid conditions');
    for(const c of r.when.all)ensure(typeof c.path==='string'&&/^(state|event)(\.[A-Za-z0-9_-]+)+$/.test(c.path)&&!c.path.split('.').some(k=>['__proto__','constructor','prototype'].includes(k))&&['eq','neq','gt','gte','lt','lte','in','exists'].includes(c.op),'Invalid condition');
    ensure(Array.isArray(r.commands)&&r.commands.length>0&&r.commands.length<=16,'Invalid command group');
    for(const c of r.commands)ensure(operators.has(c.type)&&c.args&&typeof c.args==='object'&&!Array.isArray(c.args),'Unknown rule command');
  }
  return true;
}

export class CampaignEngine{
  constructor({map,scenario,saved=null,persist=()=>{},clock=()=>Date.now()}){
    validateContent(map,scenario);
    this.map=map;this.scenario=scenario;this.persist=persist;this.clock=clock;this.clockMode=scenario.clock.mode??'interval';this.campaignMode=scenario.campaignMode??'coop';this.humanContributionMultiplier=this.campaignMode==='solo'?(scenario.soloContributionMultiplier??10):1;
    this.factions=Object.fromEntries(scenario.factions.map(f=>[f.id,f]));
    this.templates=Object.fromEntries(scenario.templates.map(t=>[t.id,t]));
    this.rules=[...scenario.rules].sort((a,b)=>(b.priority??0)-(a.priority??0)||a.id.localeCompare(b.id));
    if(saved){
      ensure(saved.schemaVersion===1&&saved.scenarioId===scenario.id&&saved.scenarioVersion===scenario.version&&saved.mapVersion===map.version,'Save version mismatch');
      ensure((saved.campaignMode??'coop')===this.campaignMode&&(saved.humanContributionMultiplier??1)===this.humanContributionMultiplier,'Save contribution policy mismatch','INVALID_STATE');
      ensure(canonical(saved.factionStrengths??null)===canonical(scenario.factionStrengths??null),'Save faction strength policy mismatch','INVALID_STATE');
      this.state=saved;
      this.assertInvariants(saved);
    } else {
      this.state={
        schemaVersion:1,campaignId:randomUUID(),scenarioId:scenario.id,scenarioVersion:scenario.version,mapVersion:map.version,
        campaignMode:this.campaignMode,humanContributionMultiplier:this.humanContributionMultiplier,...(scenario.factionStrengths?{factionStrengths:clone(scenario.factionStrengths)}:{}),status:'active',paused:false,tick:0,revision:0,sequence:0,flags:clone(scenario.initialFlags??{}),
        regions:Object.fromEntries(map.regions.map(r=>[r.id,{regionId:r.id,ownerFactionId:scenario.initialOwners[r.id],contest:null}])),
        players:Object.fromEntries(scenario.players.map(p=>[p.id,{...p,actorKind:p.actorKind??'human',actionCycle:0,supply:0,stats:{wins:0,losses:0,draws:0}}])),
        offers:{},battles:{},orders:{},contestIds:{},ruleRuns:{},commands:{},claimKeys:{},events:[],ledger:[],outcome:null,...(scenario.forces?{forces:initialForces(scenario.forces)}:{})
      };
      this.tx(ctx=>ctx.emit('campaign.started',{campaignId:ctx.s.campaignId}));
    }
  }
  snapshot(){return clone(this.state)}
  tx(fn){
    const s=clone(this.state),queue=[];
    let processed=0,executions=0;
    const ctx={s,queue,
      emit:(type,payload)=>{
        const event={id:`E${++s.sequence}`,sequence:s.sequence,tick:s.tick,occurredAt:new Date(this.clock()).toISOString(),type,payload:clone(payload)};
        s.events.push(event);queue.push(event);return event;
      }};
    ctx.drain=()=>{
      while(queue.length){
        ensure(++processed<=1024,'Rule cascade event limit exceeded','RULE_LIMIT');
        const e=queue.shift();
        for(const r of this.rules){
          if(r.trigger.event!==e.type||s.status==='finished')continue;
          if(r.trigger.everyTicks&&e.tick%r.trigger.everyTicks!==0)continue;
          const runKey=r.policy==='once'?r.id:`${r.id}:${e.id}`;
          if(own(s.ruleRuns,runKey)||!this.matches(r.when.all,s,e))continue;
          ensure(++executions<=128,'Rule cascade execution limit exceeded','RULE_LIMIT');
          for(const c of r.commands)this.apply(ctx,c.type,c.args,'rule:'+r.id);
          s.ruleRuns[runKey]=e.id;
        }
      }
    };
    const result=fn(ctx);
    ctx.drain();
    this.assertInvariants(s);
    s.revision++;
    this.persist(s); // save before publishing state; failure leaves old state intact
    this.state=s;
    return clone(result);
  }
  matches(conditions,s,e){
    const get=(path)=>{
      const parts=path.split('.');
      let v=parts.shift()==='state'?s:e.payload;
      for(const key of parts){if(v===null||typeof v!=='object'||!own(v,key))return undefined;v=v[key]}
      return v;
    };
    return conditions.every(c=>{
      const v=get(c.path);
      if(c.op==='exists')return (v!==undefined)===(c.value??true);
      if(v===undefined)return false;
      switch(c.op){
        case 'eq':return v===c.value;case 'neq':return v!==c.value;
        case 'gt':return typeof v==='number'&&typeof c.value==='number'&&v>c.value;
        case 'gte':return typeof v==='number'&&typeof c.value==='number'&&v>=c.value;
        case 'lt':return typeof v==='number'&&typeof c.value==='number'&&v<c.value;
        case 'lte':return typeof v==='number'&&typeof c.value==='number'&&v<=c.value;
        case 'in':return Array.isArray(c.value)&&c.value.includes(v);
        default:return false;
      }
    });
  }
  assertInvariants(s){
    ensure(Number.isSafeInteger(s.tick)&&s.tick>=0&&['active','finished'].includes(s.status),'Invalid campaign state','INVALID_STATE');
    ensure(Object.keys(s.regions).length===this.map.regions.length&&this.map.regions.every(r=>own(s.regions,r.id)),'Invalid region state','INVALID_STATE');
    for(const r of Object.values(s.regions)){
      ensure(own(this.factions,r.ownerFactionId),'Invalid region owner','INVALID_STATE');
      if(r.contest)ensure(own(this.factions,r.contest.attackerFactionId)&&r.contest.attackerFactionId!==r.ownerFactionId&&integer(r.contest.progress,0,r.contest.target-1),'Invalid contest state','INVALID_STATE');
    }
    for(const p of Object.values(s.players)){ensure(integer(p.supply,0,Number.MAX_SAFE_INTEGER),'Invalid supply','INVALID_STATE');ensure(integer(p.actionCycle??0,0,Number.MAX_SAFE_INTEGER),'Invalid personal action cycle','INVALID_STATE');}
    for(const o of Object.values(s.orders))ensure(integer(o.progress,0,o.target),'Invalid order progress','INVALID_STATE');
    assertForceState(s,this.scenario,ensure);
  }
  command(command,role='operator'){
    ensure(role==='operator'||role==='local-owner','Command forbidden','FORBIDDEN');
    ensure(command&&validId(command.commandId)&&operators.has(command.type)&&command.args&&typeof command.args==='object'&&!Array.isArray(command.args),'Invalid command');
    const id=command.commandId,fp=canonical([role,command.type,command.args]);
    if(own(this.state.commands,id)){
      const old=this.state.commands[id];ensure(old.fingerprint===fp,'Command ID reused','CONFLICT');return clone(old.result);
    }
    if(role==='operator')ensure(!['world.advance','world.pause','world.resume','region.set_owner','campaign.finish'].includes(command.type),'Restricted command','FORBIDDEN');
    return this.tx(ctx=>{
      this.apply(ctx,command.type,command.args,role);
      const result={ok:true,commandId:id,revision:ctx.s.revision+1};
      ctx.s.commands[id]={fingerprint:fp,result,at:iso()};return result;
    });
  }
  tick(){
    if(this.clockMode!=='interval'||this.state.status!=='active'||this.state.paused)return false;
    return this.tx(ctx=>{this.advanceOne(ctx);return true});
  }
  advanceOne(ctx){
    const {s,emit}=ctx;
    if(s.status!=='active')return;
    s.tick++;
    for(const o of Object.values(s.offers))if(o.status==='open'&&o.expiresAtTick<=s.tick){o.status='expired';emit('mission.expired',{offerId:o.id,regionId:o.regionId})}
    for(const o of Object.values(s.orders))if(o.status==='active'&&o.expiresAtTick<=s.tick){o.status='expired';emit('order.expired',{orderId:o.id,regionId:o.criteria.regionIds?.[0]})}
    for(const b of Object.values(s.battles))if(b.status==='issued'&&b.leaseExpiresAt<=this.clock()){b.status='expired';emit('battle.expired',{battleId:b.id,playerId:b.playerId})}
    emit('world.ticked',{tick:s.tick});
    // Drain rule-generated changes before choosing virtual operations. Their
    // issued battles and settlements share this same persisted transaction.
    if(this.campaignMode==='solo'&&this.scenario.forces?.simulation){
      ctx.drain();
      this.simulateVirtualCycle(ctx);
    }
  }
  simulateVirtualCycle(ctx){
    const {s}=ctx,sim=this.scenario.forces.simulation;
    if(s.status!=='active'||s.tick%sim.everyTicks!==0||s.forces.lastSimulationTick>=s.tick)return;
    s.forces.lastSimulationTick=s.tick;
    const list=sim.assignments,n=list.length,start=s.forces.cursor;
    let acted=0,visited=0;
    while(visited<n&&acted<sim.maxActionsPerTick&&s.status==='active'){
      const a=list[(start+visited++)%n],p=s.players[a.actorId];
      if(!p||p.actorKind!=='virtual'||Object.values(s.battles).some(b=>b.playerId===p.id&&b.status==='issued'))continue;
      const m=a.offerIds.map(id=>s.offers[id]).find(m=>m?.status==='open'&&m.expiresAtTick>s.tick&&m.factionId===p.factionId&&s.regions[m.regionId]?.contest?.id===m.contestId);
      if(!m)continue;
      const r=s.regions[m.regionId],opponent=p.factionId===r.ownerFactionId?r.contest.attackerFactionId:r.ownerFactionId;
      if(relation(s,p.factionId,opponent)!=='hostile')continue;
      const outcome=virtualOutcome(s.campaignId,s.tick,p.id,m.id,this.strength(p.factionId),this.strength(opponent));
      const b=this.issueBattle(ctx,p.id,m.id,`virtual-${s.tick}`,null);
      const result={battleId:b.id,outcome,trustClass:'simulated'};
      this.settleBattle(ctx,p.id,b.id,result,canonical(result));
      acted++;ctx.drain();
    }
    s.forces.cursor=(start+(visited===n?1:Math.max(1,visited)))%n;
  }
  activeContest(s,regionId,contestId){
    const r=lookup(s.regions,regionId,'Region');
    ensure(r.contest&&validId(contestId)&&r.contest.id===contestId,'Contest no longer active','INVALID_STATE');return r;
  }
  closeContest(ctx,r,reason){
    const {s,emit}=ctx,c=r.contest;if(!c)return;
    r.contest=null;
    for(const m of Object.values(s.offers))if(m.contestId===c.id&&m.status==='open'){m.status='closed';emit('mission.closed',{offerId:m.id,regionId:m.regionId})}
    for(const o of Object.values(s.orders))if(o.contestId===c.id&&o.status==='active'){o.status='expired';emit('order.expired',{orderId:o.id,regionId:r.regionId})}
    emit('contest.closed',{regionId:r.regionId,contestId:c.id,reason});
  }
  strength(id){return this.scenario.factionStrengths?.[id]??100}
  contributionFor(player,region){
    const base=player.actorKind==='human'?this.humanContributionMultiplier:1;
    if(!this.scenario.factionStrengths||!region?.contest)return base;
    const opponent=player.factionId===region.ownerFactionId?region.contest.attackerFactionId:region.ownerFactionId;
    return Math.max(1,Math.round(base*this.strength(player.factionId)/this.strength(opponent)));
  }
  rulePressure(region,delta,source){
    if(!this.scenario.factionStrengths||!source.startsWith('rule:')||delta===0)return delta;
    const attacker=this.strength(region.contest.attackerFactionId),defender=this.strength(region.ownerFactionId);
    return Math.sign(delta)*Math.min(1000000,Math.max(1,Math.round(Math.abs(delta)*(delta>0?attacker/defender:defender/attacker))));
  }
  adjust(ctx,r,delta){
    const c=r.contest,old=c.progress;
    c.progress=Math.max(0,Math.min(c.target,c.progress+delta));
    const applied=c.progress-old;
    ctx.emit('contest.adjusted',{regionId:r.regionId,contestId:c.id,progress:c.progress,delta:applied,target:c.target});
    if(c.progress===c.target){
      const oldOwner=r.ownerFactionId;r.ownerFactionId=c.attackerFactionId;
      ctx.emit('region.captured',{regionId:r.regionId,contestId:c.id,oldOwner,newOwner:r.ownerFactionId});
      this.emitSiteTransfers(ctx,r,oldOwner);
      this.closeContest(ctx,r,'captured');
    }
    return applied;
  }
  apply(ctx,type,a,source){
    const {s,emit}=ctx;
    ensure(operators.has(type),'Unknown command');
    ensure(s.status==='active'||type==='news.publish','Campaign finished','INVALID_STATE');
    switch(type){
      case 'world.pause':if(!s.paused){s.paused=true;emit('world.paused',{})}break;
      case 'world.resume':if(s.paused){s.paused=false;emit('world.resumed',{})}break;
      case 'world.advance':
        ensure(source==='local-owner'&&s.paused,'Manual advance requires paused local campaign','FORBIDDEN');
        ensure(integer(a.ticks,1,10),'Invalid tick count');for(let i=0;i<a.ticks;i++){this.advanceOne(ctx);ctx.drain()}break;
      case 'contest.open':{
        const r=lookup(s.regions,a.regionId,'Region');lookup(this.factions,a.attackerFactionId,'Faction');
        ensure(!r.contest&&validId(a.contestId)&&!own(s.contestIds,a.contestId),'Contest already active or ID reused','CONFLICT');
        ensure(relation(s,r.ownerFactionId,a.attackerFactionId)==='hostile'&&r.ownerFactionId!==a.attackerFactionId&&integer(a.target,1,1e6)&&integer(a.initialProgress??0,0,a.target-1),'Invalid contest');
        r.contest={id:a.contestId,attackerFactionId:a.attackerFactionId,progress:a.initialProgress??0,target:a.target};
        s.contestIds[a.contestId]=true;emit('contest.opened',{regionId:r.regionId,contestId:a.contestId});break;
      }
      case 'contest.adjust':{ensure(integer(a.delta,-1e6,1e6),'Invalid delta');const r=this.activeContest(s,a.regionId,a.contestId);this.adjust(ctx,r,this.rulePressure(r,a.delta,source));break;}
      case 'contest.close':ensure(text(a.reason??'closed',100),'Invalid reason');this.closeContest(ctx,this.activeContest(s,a.regionId,a.contestId),a.reason??'closed');break;
      case 'region.set_owner':{
        const r=lookup(s.regions,a.regionId,'Region');lookup(this.factions,a.factionId,'Faction');ensure(text(a.reason,100),'Reason required');
        if(r.ownerFactionId!==a.factionId){this.closeContest(ctx,r,'administrative-change');const oldOwner=r.ownerFactionId;r.ownerFactionId=a.factionId;emit('region.owner_changed',{regionId:r.regionId,oldOwner,newOwner:a.factionId,reason:a.reason});this.emitSiteTransfers(ctx,r,oldOwner)}break;
      }
      case 'mission.publish':{
        const r=this.activeContest(s,a.regionId,a.contestId),t=lookup(this.templates,a.templateId,'Template');
        ensure(t.adapterId===this.scenario.adapterId,'Unsupported adapter');
        ensure([r.ownerFactionId,r.contest.attackerFactionId].includes(a.factionId)&&integer(a.expiresAtTick,s.tick+1,1e9),'Invalid offer scope or deadline');
        const id=a.offerId??randomUUID();ensure(validId(id)&&!own(s.offers,id),'Offer ID reused','CONFLICT');
        ensure(text(a.name??t.id,100)&&text(a.nameZh??a.name??t.id,100),'Invalid mission name');
        s.offers[id]={id,templateId:t.id,regionId:r.regionId,contestId:a.contestId,factionId:a.factionId,expiresAtTick:a.expiresAtTick,name:a.name??t.id,nameZh:a.nameZh??a.name??t.id,...(messageKey(a.nameKey)?{nameKey:a.nameKey}:{}),status:'open'};
        emit('mission.published',{offerId:id,regionId:r.regionId,name:s.offers[id].name,nameZh:s.offers[id].nameZh,...(s.offers[id].nameKey?{nameKey:s.offers[id].nameKey}:{})});break;
      }
      case 'mission.expire':{
        const m=lookup(s.offers,a.offerId,'Offer');if(m.status==='open'){m.status='expired';emit('mission.expired',{offerId:m.id,regionId:m.regionId})}break;
      }
      case 'order.publish':{
        ensure(validId(a.orderId)&&!own(s.orders,a.orderId),'Order ID reused','CONFLICT');
        const criteria=a.criteria??{},scope=a.scope??{};
        if(scope.factionId!==undefined)lookup(this.factions,scope.factionId,'Faction');
        ensure(criteria.metric==='wins'&&integer(a.target,1,1e6)&&integer(a.expiresAtTick,s.tick+1,1e9)&&integer(a.priority??0,-1000,1000),'Invalid order');
        for(const id of criteria.regionIds??[])lookup(s.regions,id,'Region');
        for(const id of criteria.templateIds??[])lookup(this.templates,id,'Template');
        ensure((criteria.regionIds===undefined||Array.isArray(criteria.regionIds))&&(criteria.templateIds===undefined||Array.isArray(criteria.templateIds)),'Invalid order filters');
        if(a.contestId!==undefined)ensure(Object.values(s.regions).some(r=>r.contest?.id===a.contestId),'Order contest inactive');
        ensure(text(a.name??a.orderId,100)&&text(a.nameZh??a.name??a.orderId,100),'Invalid order name');
        s.orders[a.orderId]={id:a.orderId,scope:clone(scope),criteria:clone(criteria),contestId:a.contestId??null,progress:0,target:a.target,expiresAtTick:a.expiresAtTick,priority:a.priority??0,name:a.name??a.orderId,nameZh:a.nameZh??a.name??a.orderId,...(messageKey(a.nameKey)?{nameKey:a.nameKey}:{}),status:'active'};
        emit('order.published',{orderId:a.orderId,regionId:criteria.regionIds?.[0],name:s.orders[a.orderId].name,nameZh:s.orders[a.orderId].nameZh,...(s.orders[a.orderId].nameKey?{nameKey:s.orders[a.orderId].nameKey}:{})});break;
      }
      case 'order.expire':{
        const o=lookup(s.orders,a.orderId,'Order');if(o.status==='active'){o.status='expired';emit('order.expired',{orderId:o.id,regionId:o.criteria.regionIds?.[0]})}break;
      }
      case 'news.publish':
        ensure(text(a.text,500)&&text(a.textZh??a.text,500)&&['normal','high'].includes(a.priority??'normal'),'Invalid news');
        if(a.regionId!==undefined)lookup(s.regions,a.regionId,'Region');
        if(a.messageKey!==undefined)ensure(messageKey(a.messageKey),'Invalid news message key');
        if(a.params!==undefined)ensure(a.params&&typeof a.params==='object'&&!Array.isArray(a.params)&&Object.entries(a.params).length<=16&&Object.entries(a.params).every(([k,v])=>/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(k)&&(typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=200)),'Invalid message parameters');
        emit('news.published',{text:a.text,textZh:a.textZh??a.text,...(a.messageKey?{messageKey:a.messageKey}:{}),params:clone(a.params??{}),regionId:a.regionId??null,priority:a.priority??'normal'});break;
      case 'faction.set_relation':setRelation(ctx,a.a,a.b,a.status,this.factions,ensure);break;
      case 'flag.set':
        ensure(validId(a.key)&&own(s.flags,a.key)&&typeof a.value===typeof s.flags[a.key]&&['boolean','number','string'].includes(typeof a.value),'Invalid flag');
        if(typeof a.value==='number')ensure(Number.isFinite(a.value),'Invalid number');
        if(typeof a.value==='string')ensure(a.value.length<=200,'Flag too long');
        if(s.flags[a.key]!==a.value){s.flags[a.key]=a.value;emit('flag.changed',{key:a.key,value:a.value})}break;
      case 'campaign.finish':
        ensure(['completed','victory','defeat','draw'].includes(a.outcome)&&text(a.reason,100),'Invalid campaign outcome');
        s.status='finished';s.paused=true;s.outcome=a.outcome;
        for(const r of Object.values(s.regions))this.closeContest(ctx,r,'campaign-finished');
        for(const o of Object.values(s.orders))if(o.status==='active'){o.status='expired';emit('order.expired',{orderId:o.id})}
        emit('campaign.finished',{outcome:a.outcome,reason:a.reason});break;
    }
  }
  claim(playerId,offerId,requestId,executionAdapter=null){
    ensure(validId(requestId),'Invalid request ID');
    const key=`${playerId}:${requestId}`;
    lookup(this.state.players,playerId,'Player');
    if(own(this.state.claimKeys,key)){
      const b=lookup(this.state.battles,this.state.claimKeys[key],'Battle');
      ensure(b.offerId===offerId,'Claim ID reused','CONFLICT');return clone(b);
    }
    return this.tx(ctx=>this.issueBattle(ctx,playerId,offerId,requestId,executionAdapter));
  }
  issueBattle(ctx,playerId,offerId,requestId,executionAdapter=null){
      const key=`${playerId}:${requestId}`;
      const {s,emit}=ctx,p=lookup(s.players,playerId,'Player'),m=lookup(s.offers,offerId,'Offer');
      ensure(s.status==='active'&&m.status==='open'&&m.expiresAtTick>s.tick&&p.factionId===m.factionId,'Offer unavailable','INVALID_STATE');
      const r=this.activeContest(s,m.regionId,m.contestId);
      for(const b of Object.values(s.battles)){
        if(b.playerId!==playerId||b.status!=='issued')continue;
        if(b.leaseExpiresAt<=this.clock()){b.status='expired';emit('battle.expired',{battleId:b.id,playerId})}
        else fail('CONFLICT','Player already has an active battle');
      }
      const t=lookup(this.templates,m.templateId,'Template'),id=randomUUID();
      ensure(executionAdapter===null||executionAdapter==='vera20k'&&p.actorKind==='human'&&this.campaignMode==='solo'&&this.map.planet==='earth'&&this.map.regions.find(x=>x.id===m.regionId)?.domain==='land','Execution backend unavailable');
      const orderIds=Object.values(s.orders).filter(o=>o.status==='active'&&(!o.scope.factionId||o.scope.factionId===p.factionId)&&(!o.contestId||o.contestId===m.contestId)&&(!o.criteria.regionIds||o.criteria.regionIds.includes(m.regionId))&&(!o.criteria.templateIds||o.criteria.templateIds.includes(m.templateId))).map(o=>o.id);
      const b={id,offerId,playerId,factionId:p.factionId,regionId:m.regionId,contestId:m.contestId,templateId:t.id,missionName:m.name,missionNameZh:m.nameZh,...(m.nameKey?{missionNameKey:m.nameKey}:{}),
        status:'issued',issuedAt:new Date(this.clock()).toISOString(),leaseExpiresAt:this.clock()+this.scenario.leaseSeconds*1000,
        seed:parseInt(id.slice(0,8),16),adapterId:executionAdapter??t.adapterId,orderIds,configSnapshot:{reward:clone(t.reward),siteRewardBonus:this.siteStatus(s).factionBonuses[p.factionId]['battle.rewardFlat'],contribution:clone(t.contribution),contributionMultiplier:this.contributionFor(p,r),direction:p.factionId===r.ownerFactionId?-1:1,scenarioVersion:this.scenario.version}};
      s.battles[id]=b;s.claimKeys[key]=id;emit('battle.issued',{battleId:id,playerId,regionId:m.regionId});return b;
  }
  settle(playerId,battleId,result){
    ensure(lookup(this.state.battles,battleId,'Battle').adapterId==='mock','Wrong battle adapter','FORBIDDEN');
    return this._settle(playerId,battleId,result,'mock-local','human');
  }
  settleVera(playerId,battleId,result){
    ensure(lookup(this.state.battles,battleId,'Battle').adapterId==='vera20k','Wrong battle adapter','FORBIDDEN');
    return this._settle(playerId,battleId,result,'vera20k-local','human');
  }
  // Trusted internal simulator only. No HTTP result endpoint exposes this method.
  settleSimulated(actorId,battleId,outcome){
    return this._settle(actorId,battleId,{battleId,outcome,trustClass:'simulated'},'simulated','virtual');
  }
  _settle(playerId,battleId,result,trustClass,actorKind){
    const b0=lookup(this.state.battles,battleId,'Battle');
    ensure(b0.playerId===playerId,'Battle owner mismatch','FORBIDDEN');
    ensure((lookup(this.state.players,playerId,'Actor').actorKind??'human')===actorKind,'Invalid result source for actor','FORBIDDEN');
    ensure(result&&result.battleId===battleId&&['win','loss','draw'].includes(result.outcome)&&result.trustClass===trustClass,'Unverified/invalid result');
    const fp=canonical(result);
    if(b0.status==='settled'){ensure(b0.resultFingerprint===fp,'Conflicting result','CONFLICT');return clone(b0.settlement)}
    ensure(b0.status==='issued'&&b0.leaseExpiresAt>this.clock(),'Battle no longer valid','INVALID_STATE');
    return this.tx(ctx=>{
      const settlement=this.settleBattle(ctx,playerId,battleId,result,fp);
      ctx.drain();
      if(actorKind==='human'&&this.clockMode==='action-driven'&&ctx.s.status==='active'&&!ctx.s.paused)this.advanceOne(ctx);
      return settlement;
    });
  }
  settleBattle(ctx,playerId,battleId,result,fp){
      const {s,emit}=ctx,b=s.battles[battleId],p=s.players[playerId],r=s.regions[b.regionId],outcome=result.outcome;
      ensure(b.status==='issued'&&b.leaseExpiresAt>this.clock(),'Battle no longer valid','INVALID_STATE');
      const siteRewardBonus=outcome==='win'?(b.configSnapshot.siteRewardBonus??0):0,reward=b.configSnapshot.reward[outcome]+siteRewardBonus,baseContribution=b.configSnapshot.contribution[outcome],contributionMultiplier=b.configSnapshot.contributionMultiplier??1,contribution=baseContribution*contributionMultiplier;
      p.actionCycle=(p.actionCycle??0)+1;p.supply+=reward;p.stats[{win:'wins',loss:'losses',draw:'draws'}[outcome]]++;
      s.ledger.push({battleId,playerId,delta:reward,tick:s.tick,at:new Date(this.clock()).toISOString()});
      let appliedContestDelta=0;
      const active=s.status==='active'&&r.contest?.id===b.contestId;
      if(active){
        appliedContestDelta=this.adjust(ctx,r,contribution*b.configSnapshot.direction);
        if(outcome==='win')for(const id of b.orderIds){
          const o=s.orders[id];if(!o||o.status!=='active'||o.expiresAtTick<=s.tick)continue;
          o.progress=Math.min(o.target,o.progress+1);
          if(o.progress===o.target){o.status='completed';emit('order.completed',{orderId:id,regionId:b.regionId,progress:o.progress,target:o.target,name:o.name,nameZh:o.nameZh,...(o.nameKey?{nameKey:o.nameKey}:{})})}
        }
      }
      b.status='settled';b.resultFingerprint=fp;
      b.settlement={battleId,outcome,reward,siteRewardBonus,baseContribution,contributionMultiplier,contribution,appliedContestDelta,actorKind:p.actorKind,actionCycle:p.actionCycle,trustClass:result.trustClass,settledAt:new Date(this.clock()).toISOString(),tick:s.tick};
      emit('battle.settled',{...b.settlement,playerId,playerName:p.name,playerNameZh:p.nameZh,...(p.nameKey?{playerNameKey:p.nameKey}:{}),factionId:p.factionId,regionId:b.regionId,templateId:b.templateId});
      return b.settlement;
  }
  abort(playerId,battleId){
    const b=lookup(this.state.battles,battleId,'Battle');ensure(b.playerId===playerId,'Battle owner mismatch','FORBIDDEN');
    if(b.status==='aborted')return clone(b);
    ensure(b.status==='issued','Battle cannot abort','INVALID_STATE');
    return this.tx(ctx=>{const item=ctx.s.battles[battleId];item.status='aborted';ctx.emit('battle.aborted',{battleId,playerId});return item});
  }
  emitSiteTransfers(ctx,region,oldOwner){
    for(const site of this.map.sites??[])if(site.regionId===region.regionId){
      ctx.emit('site.control_changed',{siteId:site.id,regionId:region.regionId,oldOwner,newOwner:region.ownerFactionId,effects:clone(this.scenario.siteBonuses?.[site.id]??[])});
    }
  }
  siteStatus(s=this.state){
    const siteControl=Object.create(null),factionBonuses=Object.fromEntries(this.scenario.factions.map(f=>[f.id,{'strategic.capacity':0,'battle.rewardFlat':0}]));
    for(const site of this.map.sites??[]){
      const owner=s.regions[site.regionId]?.ownerFactionId??null,effects=this.scenario.siteBonuses?.[site.id]??[];
      siteControl[site.id]={regionId:site.regionId,ownerFactionId:owner,effects:clone(effects)};
      if(owner&&own(factionBonuses,owner))for(const effect of effects)factionBonuses[owner][effect.type]+=effect.value;
    }
    return {siteControl,factionBonuses};
  }
  dashboard(playerId){
    const s=this.state,p=lookup(s.players,playerId,'Player');
    const visible=o=>!o.scope?.factionId||o.scope.factionId===p.factionId;
    const sites=this.siteStatus(s);
    return clone({campaignId:s.campaignId,mapId:this.map.id,revision:s.revision,status:s.status,paused:s.paused,tick:s.tick,clockMode:this.clockMode,campaignMode:this.campaignMode,contributionMultiplier:p.actorKind==='human'?this.humanContributionMultiplier:1,phase:s.flags.phase??1,outcome:s.outcome,
      scenario:{id:this.scenario.id,name:this.scenario.name,nameZh:this.scenario.nameZh,nameKey:this.scenario.nameKey,tickSeconds:this.scenario.clock.tickSeconds,regionAliases:this.scenario.regionAliases??{}},
      ...sites,factions:this.scenario.factions,...(this.scenario.forces?{forces:forceView(s,this.scenario)}:{}),regions:s.regions,player:p,players:Object.values(s.players).filter(p=>p.actorKind!=='virtual').map(({id,name,nameZh,nameKey,factionId})=>({id,name,nameZh,nameKey,factionId})),
      missions:Object.values(s.offers).filter(m=>m.factionId===p.factionId&&m.status==='open').map(m=>({...m,reward:this.templates[m.templateId].reward.win+sites.factionBonuses[p.factionId]['battle.rewardFlat'],baseContribution:this.templates[m.templateId].contribution.win,contributionMultiplier:this.contributionFor(p,s.regions[m.regionId]),contribution:this.templates[m.templateId].contribution.win*this.contributionFor(p,s.regions[m.regionId]),difficulty:this.templates[m.templateId].difficulty})),
      orders:Object.values(s.orders).filter(o=>o.status==='active'&&visible(o)).sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id)),
      news:s.events.filter(e=>e.type==='news.published').slice(-10).reverse(),
      activity:this.activity({limit:12}).items,
      history:Object.values(s.battles).filter(b=>b.playerId===playerId).reverse().slice(0,100),
      activeBattle:Object.values(s.battles).find(b=>b.playerId===playerId&&b.status==='issued'&&b.leaseExpiresAt>this.clock())??null,
      stats:{settled:Object.values(s.battles).filter(b=>b.status==='settled').length,contested:Object.values(s.regions).filter(r=>r.contest).length,onlineDemoPlayers:Object.keys(s.players).length}
    });
  }
  activity({before=Infinity,limit=50,regionId=null,type=null,playerId=null}={}){
    ensure(integer(limit,1,100),'Invalid page size');
    const allowed=new Set(['battle.settled','region.captured','region.owner_changed','site.control_changed','contest.opened','contest.closed','mission.published','order.published','order.completed','campaign.finished','faction.relation_changed']);
    const items=this.state.events.filter(e=>allowed.has(e.type)&&e.sequence<before&&(!regionId||e.payload.regionId===regionId)&&(!type||e.type===type)&&(!playerId||e.payload.playerId===playerId)).reverse().slice(0,limit+1);
    const more=items.length>limit;const page=items.slice(0,limit);
    return clone({items:page,next:more?page.at(-1).sequence:null});
  }
}
