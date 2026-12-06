import {personageIncomeBps} from './personages.mjs';
// JSON-defined strategic facilities; no tactical backend or scenario lore.
import {requireThat as check,shape,id,int,record,own,get,unique,clone,pair,digest} from './model.mjs';
import {transferAsset,spendFunds} from './economy.mjs';
import {validateRegional} from './regional.mjs';
import {cityHealth} from './cities.mjs';
import {authorizationEffect,validateAuthorization} from './authorizations.mjs';

export const facilityEvents=['facility.built','facility.accelerated','facility.completed','facility.disabled','facility.restored','facility.destroyed','facility.control_changed','facility.permit_granted','facility.permit_revoked','facility.share_granted','facility.share_revoked','facility.activated','facility.cycle'];
const identifier=v=>check(id(v),'Invalid ID');
const positive=v=>check(int(v,1,1e9),'Invalid positive amount');
const nonnegative=v=>check(int(v,0,1e9),'Invalid amount');
const bool=v=>check(typeof v==='boolean','Invalid boolean');
const list=(v,fn,max=128)=>check(Array.isArray(v)&&v.length<=max&&new Set(v).size===v.length&&v.every(fn),'Invalid list');
const sorted=rows=>Object.values(rows).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const at=(o,k,v)=>own(o,k)?o[k]:v;
const live=(s,k)=>id(k)&&own(s.factions,k)&&s.factions[k].status!=='terminated';
const cooperative=(s,a,b)=>live(s,a)&&live(s,b)&&(s.factions[a].campId===s.factions[b].campId||s.relations[pair(s.factions[a].campId,s.factions[b].campId)]==='cooperative');
const F=k=>'faction:'+k,P=k=>'pool:'+k;
const tpl=(d,k)=>d.templates.find(t=>t.id===k);
const permitted=(s,f,t)=>at(s.facilities.permits,f,[]).includes(t);
const occupies=x=>x.status!=='destroyed';
const operational=(s,x)=>x.status==='active'&&live(s,x.ownerFactionId)&&s.regions[x.regionId]?.ownerFactionId===x.ownerFactionId;
const policy=ctx=>{check(ctx.f,'Facilities not enabled','CONFLICT');return ctx.f};

export function validateFacilities(d,e,w,c,initial,map){
 check(e&&w,'Facilities require economy and war');
 shape(d,['maxActive','maxRecords','maxShares','templates','placements','permits'],['regionalSupport','publicProjects']);
 if(own(d,'publicProjects')){shape(d.publicProjects,['maxConcurrent']);check(int(d.publicProjects.maxConcurrent,1,16),'Invalid public project limit');}
 check(int(d.maxActive,1,512)&&int(d.maxRecords,d.maxActive,100000)&&int(d.maxShares,1,100000),'Invalid facility capacity');
 const ts=unique(d.templates,'facility template',128),ps=unique(d.placements,'facility placement',d.maxActive);
 const factions=new Set(initial.factions.map(f=>f.id)),regions=new Map(map.regions.map(r=>[r.id,r]));
 const pools=new Set(e.pools.map(p=>p.id)),stock=new Set(e.items.map(i=>i.id)),profiles=new Set(w.profiles.map(p=>p.id));
 const abilityIds=new Set();
 for(const t of Object.values(ts)){
  shape(t,['id','domains','buildArsenalIds','requiresPermit','buildCost','buildTicks','maintenance','restoreCost','acceleration','capture','effects']);
  list(t.domains,v=>['land','water'].includes(v),2);check(t.domains.length,'Missing facility domain');
  list(t.buildArsenalIds,v=>c.arsenals.includes(v),64);bool(t.requiresPermit);
  for(const k of ['buildCost','maintenance','restoreCost'])nonnegative(t[k]);
  check(int(t.buildTicks,1,100000),'Invalid construction duration');
  shape(t.acceleration,['costPerTick','maxTicks']);
  check(int(t.acceleration.costPerTick,0,1e9)&&int(t.acceleration.maxTicks,0,t.buildTicks-1)&&(!t.acceleration.maxTicks||t.acceleration.costPerTick>0),'Invalid acceleration');
  check(['disable','destroy'].includes(t.capture),'Invalid capture policy');
  check(Array.isArray(t.effects)&&t.effects.length>0&&t.effects.length<=12,'Invalid facility effects');
  const seen=new Set();
  for(const x of t.effects){
   check(record(x),'Invalid effect');
   let key=x.type;
   if(x.type==='income'){
    shape(x,['type','poolId','amount']);check(pools.has(x.poolId),'Unknown income pool');positive(x.amount)
   }else if(x.type==='stock'){
    shape(x,['type','poolId','itemId','amount']);check(pools.has(x.poolId)&&stock.has(x.itemId),'Unknown production source/item');positive(x.amount);key+=':'+x.itemId
   }else if(x.type==='unlock'){
    shape(x,['type','capabilityId','profileIds','arsenalIds']);identifier(x.capabilityId);
    list(x.profileIds,v=>profiles.has(v));list(x.arsenalIds,v=>c.arsenals.includes(v),64);
    check(x.profileIds.length&&x.arsenalIds.length,'Missing unlock compatibility');key+=':'+x.capabilityId
   }else if(x.type==='radar'){
    shape(x,['type','radius','bonus']);check(int(x.radius,0,3)&&int(x.bonus,1,100),'Invalid radar effect')
   }else if(x.type==='command'){
    shape(x,['type','capacity']);check(int(x.capacity,1,128),'Invalid command capacity')
   }else if(x.type==='relay'){
    shape(x,['type','capabilityId']);identifier(x.capabilityId);key+=':'+x.capabilityId
   }else if(x.type==='authorization'){
     validateAuthorization(x,e);check(!t.effects.some(e=>e.type==='ability'),'Authorization and ability cannot share charge');
    }else if(x.type==='ability'){
    shape(x,['type','abilityId','chargeTicks','radius','target']);
    identifier(x.abilityId);check(int(x.chargeTicks,1,100000)&&int(x.radius,0,12)&&['any','friendly','hostile','unowned'].includes(x.target),'Invalid strategic ability');
    check(!abilityIds.has(x.abilityId),'Duplicate ability definition');abilityIds.add(x.abilityId)
   }else check(false,'Unknown facility effect');
   check(!seen.has(key),'Duplicate facility effect');seen.add(key)
  }
 }
 if(own(d,'regionalSupport'))validateRegional(d.regionalSupport,d,e,w);
 const occupied=new Set();
 for(const p of Object.values(ps)){
  shape(p,['id','templateId','regionId','status','grantPermitOnControl']);
  const t=at(ts,p.templateId,null),r=regions.get(p.regionId);
  check(t&&r&&t.domains.includes(r.domain)&&!occupied.has(p.regionId)&&['active','disabled'].includes(p.status),'Invalid initial facility');
  bool(p.grantPermitOnControl);
  check(p.status!=='active'||factions.has(initial.owners[p.regionId]),'Unowned facility cannot operate');
  occupied.add(p.regionId)
 }
 check(record(d.permits),'Invalid initial permits');
 for(const [k,rows] of Object.entries(d.permits))check(factions.has(k)&&Array.isArray(rows)&&new Set(rows).size===rows.length&&rows.every(t=>id(t)&&own(ts,t)),'Invalid initial permit')
}
function newInstance(p,owner,tick,remaining=0){
 return {id:p.id,templateId:p.templateId,regionId:p.regionId,ownerFactionId:owner,status:p.status,remaining,accelerated:0,charge:0,grantPermitOnControl:p.grantPermitOnControl,createdAt:tick,changedAt:tick,reason:null}
}
function addPermit(s,f,t){
 const rows=s.facilities.permits;
 if(!own(rows,f))rows[f]=[];
 if(rows[f].includes(t))return false;
 rows[f].push(t);rows[f].sort();return true
}
export function initialFacilities(d,s){
 // Public inventories are optional in facility-enabled worlds. Older
 // economy saves retain their original faction schema.
 for(const f of Object.values(s.factions))f.stock={};
 s.facilities={instances:{},permits:clone(d.permits),shares:{},lastCycle:0,lastSummary:null};
 for(const p of d.placements){
  const owner=s.regions[p.regionId].ownerFactionId;
  s.facilities.instances[p.id]=newInstance(p,owner,0);
  if(p.grantPermitOnControl&&owner!==null)addPermit(s,owner,p.templateId)
 }
 return s.facilities
}
function permit(ctx,f,t){
 if(addPermit(ctx.s,f,t))ctx.emit('facility.permit_granted',{factionId:f,templateId:t})
}
function stop(ctx,x,status,reason){
 x.status=status;x.remaining=0;x.charge=0;x.changedAt=ctx.s.tick;x.reason=reason;
 ctx.emit(status==='destroyed'?'facility.destroyed':'facility.disabled',{facilityId:x.id,regionId:x.regionId,factionId:x.ownerFactionId,reason})
}
function shareValid(s,g){
 const x=at(s.facilities.instances,g.facilityId,null);
 return s.status==='active'&&x&&occupies(x)&&x.ownerFactionId===g.ownerFactionId&&s.regions[x.regionId].ownerFactionId===g.ownerFactionId&&cooperative(s,g.ownerFactionId,g.recipientFactionId)&&s.factions[g.ownerFactionId].campId===g.ownerCampId&&s.factions[g.recipientFactionId].campId===g.recipientCampId&&g.expiresAt>s.tick
}
function revoke(ctx,g,reason){
 g.status='closed';g.closedAt=ctx.s.tick;g.reason=reason;
 ctx.emit('facility.share_revoked',{shareId:g.id,facilityId:g.facilityId,recipientFactionId:g.recipientFactionId,reason})
}
// Called before war eligibility reconciliation, including after capture,
// occupation and dissolution. No new owner inherits an active installation.
export function reconcileFacilities(ctx){
 if(!ctx.f)return;
 const {s,f}=ctx;
 for(const x of sorted(s.facilities.instances))if(occupies(x)){
  const owner=s.regions[x.regionId].ownerFactionId;
  if(owner!==x.ownerFactionId){
   const previous=x.ownerFactionId;
   const t=tpl(f,x.templateId);
   // Captured unfinished construction is lost. Completed installations
   // follow the data-defined capture policy.
   const destroyed=x.status==='building'||t.capture==='destroy';
   x.ownerFactionId=owner;
   ctx.emit('facility.control_changed',{facilityId:x.id,regionId:x.regionId,fromFactionId:previous,factionId:owner});
   stop(ctx,x,destroyed?'destroyed':'disabled','ownership_changed');
   if(!destroyed&&owner!==null&&x.grantPermitOnControl)permit(ctx,owner,x.templateId)
  }
 }
 for(const g of sorted(s.facilities.shares))if(g.status==='open'&&!shareValid(s,g))revoke(ctx,g,'authorization_or_expiry')
}
function owned(ctx,facilityId){
 policy(ctx);const x=get(ctx.s.facilities.instances,facilityId,'Facility');
 check(occupies(x)&&live(ctx.s,x.ownerFactionId)&&ctx.s.regions[x.regionId].ownerFactionId===x.ownerFactionId,'Facility not controlled','CONFLICT');
 return x
}
function neighborsWithin(map,from,radius,adjacency=new Map(map.regions.map(r=>[r.id,r.neighbors]))){
 const seen=new Set([from]);
 let ring=[from];
 for(let d=0;d<radius&&ring.length;d++){
  const next=[];for(const k of ring)for(const n of adjacency.get(k)??[])if(!seen.has(n)){seen.add(n);next.push(n)}
  ring=next
 }
 return seen
}
function canTarget(s,factionId,targetFactionId,kind){
 if(kind==='any')return true;
 if(kind==='unowned')return targetFactionId===null;
 if(!live(s,targetFactionId))return false;
 if(kind==='friendly')return cooperative(s,factionId,targetFactionId);
 const a=s.factions[factionId].campId,b=s.factions[targetFactionId].campId;
 return a!==b&&s.relations[pair(a,b)]==='hostile'
}
export function constructionPlan(ctx,a){
  const f=policy(ctx),{s,map}=ctx,t=tpl(f,a.templateId),r=get(s.regions,a.regionId,'Region');
  check(t&&live(s,a.factionId)&&r.ownerFactionId===a.factionId,'Construction requires controlled region','FORBIDDEN');
  const faction=s.factions[a.factionId],rows=s.facilities.instances;
  check(!own(rows,a.facilityId)&&Object.keys(rows).length<f.maxRecords&&Object.values(rows).filter(occupies).length<f.maxActive&&!Object.values(rows).some(x=>occupies(x)&&x.regionId===a.regionId),'Facility slot/capacity conflict','CONFLICT');
  if(f.publicProjects)check(Object.values(rows).filter(x=>x.status==='building'&&x.ownerFactionId===faction.id).length<f.publicProjects.maxConcurrent,'Concurrent construction limit','CONFLICT');
  check(t.domains.includes(map.regions.find(r=>r.id===a.regionId).domain)&&(!t.buildArsenalIds.length||t.buildArsenalIds.includes(faction.arsenalId))&&(!t.requiresPermit||permitted(s,faction.id,t.id)),'Construction requirements not met','FORBIDDEN');
 return {s,t,faction,rows}
}
export const facilityCommands={
 'facility.build':{validate:a=>{shape(a,['facilityId','regionId','templateId','factionId']);for(const v of Object.values(a))identifier(v)},execute:(ctx,a)=>{
  const {s,t,faction,rows}=constructionPlan(ctx,a);
  spendFunds(ctx,'faction',faction.id,t.buildCost,'facility_construction',a.facilityId);
  const x=newInstance({id:a.facilityId,templateId:t.id,regionId:a.regionId,status:'building',grantPermitOnControl:false},faction.id,s.tick,t.buildTicks);
  rows[x.id]=x;ctx.emit('facility.built',{facilityId:x.id,regionId:x.regionId,factionId:faction.id,templateId:t.id,cost:t.buildCost});
  return clone(x)
 }},
 'facility.accelerate':{validate:a=>{shape(a,['facilityId','ticks']);identifier(a.facilityId);positive(a.ticks)},execute:(ctx,a)=>{
  const x=owned(ctx,a.facilityId),t=tpl(ctx.f,x.templateId);
  check(x.status==='building'&&a.ticks<x.remaining&&x.accelerated+a.ticks<=t.acceleration.maxTicks,'Acceleration limit exceeded','CONFLICT');
  const cost=a.ticks*t.acceleration.costPerTick;check(int(cost),'Acceleration overflow');
  spendFunds(ctx,'faction',x.ownerFactionId,cost,'facility_acceleration',x.id);
  x.remaining-=a.ticks;x.accelerated+=a.ticks;
  ctx.emit('facility.accelerated',{facilityId:x.id,ticks:a.ticks,cost,remaining:x.remaining})
 }},
 'facility.disable':{validate:a=>{shape(a,['facilityId']);identifier(a.facilityId)},execute:(ctx,a)=>{
  const x=owned(ctx,a.facilityId);check(x.status==='active','Facility not active','CONFLICT');stop(ctx,x,'disabled','authorized')
 }},
 'facility.restore':{validate:a=>{shape(a,['facilityId']);identifier(a.facilityId)},execute:(ctx,a)=>{
  const x=owned(ctx,a.facilityId),t=tpl(ctx.f,x.templateId);
  check(x.status==='disabled','Facility not disabled','CONFLICT');
  // Do not allow an already insolvent treasury to repeatedly reactivate.
  check(ctx.s.factions[x.ownerFactionId].funds>=t.restoreCost+t.maintenance,'Insufficient restoration/maintenance funds','CONFLICT');
  spendFunds(ctx,'faction',x.ownerFactionId,t.restoreCost,'facility_restoration',x.id);
  x.status='active';x.changedAt=ctx.s.tick;x.reason=null;
  ctx.emit('facility.restored',{facilityId:x.id,regionId:x.regionId,factionId:x.ownerFactionId,cost:t.restoreCost})
 }},
 'facility.destroy':{validate:a=>{shape(a,['facilityId']);identifier(a.facilityId)},execute:(ctx,a)=>{
  policy(ctx);const x=get(ctx.s.facilities.instances,a.facilityId,'Facility');
  check(occupies(x),'Facility already destroyed','CONFLICT');stop(ctx,x,'destroyed','authorized')
 }},
 'facility.grant_permit':{validate:a=>{shape(a,['factionId','templateId']);for(const v of Object.values(a))identifier(v)},execute:(ctx,a)=>{
  check(tpl(policy(ctx),a.templateId)&&live(ctx.s,a.factionId),'Invalid construction permit','CONFLICT');permit(ctx,a.factionId,a.templateId)
 }},
 'facility.revoke_permit':{validate:a=>{shape(a,['factionId','templateId']);for(const v of Object.values(a))identifier(v)},execute:(ctx,a)=>{
  check(tpl(policy(ctx),a.templateId)&&live(ctx.s,a.factionId)&&permitted(ctx.s,a.factionId,a.templateId),'Permit not held','CONFLICT');
  ctx.s.facilities.permits[a.factionId]=ctx.s.facilities.permits[a.factionId].filter(k=>k!==a.templateId);
  ctx.emit('facility.permit_revoked',clone(a))
 }},
 'facility.share':{validate:a=>{shape(a,['shareId','facilityId','recipientFactionId','ttl']);for(const k of ['shareId','facilityId','recipientFactionId'])identifier(a[k]);positive(a.ttl)},execute:(ctx,a)=>{
  const x=owned(ctx,a.facilityId),t=tpl(ctx.f,x.templateId),{s}=ctx,rows=s.facilities.shares;
  check(operational(s,x)&&t.effects.some(e=>e.type==='unlock')&&x.ownerFactionId!==a.recipientFactionId&&cooperative(s,x.ownerFactionId,a.recipientFactionId),'Facility use sharing unavailable','FORBIDDEN');
  check(!own(rows,a.shareId)&&Object.keys(rows).length<ctx.f.maxShares&&!Object.values(rows).some(g=>g.status==='open'&&g.facilityId===x.id&&g.recipientFactionId===a.recipientFactionId),'Share ID/capacity conflict','CONFLICT');
  const g={id:a.shareId,facilityId:x.id,ownerFactionId:x.ownerFactionId,recipientFactionId:a.recipientFactionId,ownerCampId:s.factions[x.ownerFactionId].campId,recipientCampId:s.factions[a.recipientFactionId].campId,openedAt:s.tick,expiresAt:s.tick+a.ttl,status:'open',closedAt:null,reason:null};
  rows[g.id]=g;ctx.emit('facility.share_granted',g)
 }},
 'facility.revoke_share':{validate:a=>{shape(a,['shareId']);identifier(a.shareId)},execute:(ctx,a)=>{
  policy(ctx);const g=get(ctx.s.facilities.shares,a.shareId,'Facility share');check(g.status==='open','Share closed','CONFLICT');revoke(ctx,g,'authorized')
 }},
 'facility.activate':{validate:a=>{shape(a,['facilityId','targetRegionId']);identifier(a.facilityId);identifier(a.targetRegionId)},execute:(ctx,a)=>{
  const x=owned(ctx,a.facilityId),t=tpl(ctx.f,x.templateId),effect=t.effects.find(e=>e.type==='ability'),{s,map}=ctx;
  const target=get(s.regions,a.targetRegionId,'Target');
  check(operational(s,x)&&cityHealth(s,x.regionId)>=80&&effect&&x.charge===effect.chargeTicks,'Ability not charged','CONFLICT');
  check(neighborsWithin(map,x.regionId,effect.radius).has(a.targetRegionId)&&canTarget(s,x.ownerFactionId,target.ownerFactionId,effect.target),'Invalid ability target','FORBIDDEN');
  x.charge=0;
  ctx.activateStrategic?.(x,effect,a.targetRegionId);
  // Declarative rules may react to this event. There is no implicit
  // capture, teleport, diplomacy change or arbitrary executable payload.
  ctx.emit('facility.activated',{facilityId:x.id,abilityId:effect.abilityId,factionId:x.ownerFactionId,regionId:x.regionId,targetRegionId:a.targetRegionId})
 }}
};

export function runFacilities(ctx){
 if(!ctx.f||ctx.s.status!=='active')return;
 const {s,f}=ctx,x=s.facilities;
 check(x.lastCycle<s.tick,'Facility cycle already processed','CONFLICT');x.lastCycle=s.tick;
 const summary={tick:s.tick,maintained:0,maintenance:0,completed:0,disabled:0,income:0,stock:{}};
 const producing=[];
 const issuedThisTick=new Set();
 // Issuance during governance precedes maintenance. Never recharge in the same tick.
 if(f.templates.some(t=>authorizationEffect(t)))for(let i=s.history.length-1;i>=0&&s.history[i].tick===s.tick;i--){const e=s.history[i];if(e.type==='facility.card_authorized')issuedThisTick.add(e.payload.facilityId)}
 // Maintenance first: same-cycle refinery revenue cannot retroactively
 // finance a maintenance charge. Stable order resolves scarce funds.
 for(const row of sorted(x.instances)){
  if(!occupies(row)||!live(s,row.ownerFactionId))continue;
  const t=tpl(f,row.templateId),owner=s.factions[row.ownerFactionId];
  if(row.status==='building'){
   row.remaining--;
   if(row.remaining===0){
    row.changedAt=s.tick;summary.completed++;
    const funded=owner.funds>=t.maintenance;
    ctx.emit('facility.completed',{facilityId:row.id,regionId:row.regionId,factionId:owner.id,status:funded?'active':'disabled'});
    if(!funded){stop(ctx,row,'disabled','maintenance_unfunded');summary.disabled++}
    else {row.status='active';row.reason=null}
   }
   continue
  }
  if(!operational(s,row))continue;
  if(owner.funds<t.maintenance){stop(ctx,row,'disabled','maintenance_unfunded');summary.disabled++;continue}
  spendFunds(ctx,'faction',owner.id,t.maintenance,'facility_maintenance',row.id);
  summary.maintained++;summary.maintenance+=t.maintenance;producing.push({row,t,owner})
 }
 for(const {row,t,owner} of producing){
  const health=cityHealth(s,row.regionId),scale=health>=80?1:health>=50?.5:0;
  for(const effect of t.effects){
   if(effect.type==='income'){
    const n=Math.min(Math.floor(effect.amount*scale*(10000+personageIncomeBps(s,owner.id))/10000),s.economy.pools[effect.poolId].funds,Number.MAX_SAFE_INTEGER-owner.funds);
    transferAsset(ctx,P(effect.poolId),F(owner.id),'funds',n,'facility_income',row.id);summary.income+=n
   }else if(effect.type==='stock'){
    const n=Math.min(Math.floor(effect.amount*scale),at(s.economy.pools[effect.poolId].stock,effect.itemId,0),Number.MAX_SAFE_INTEGER-at(owner.stock,effect.itemId,0));
    transferAsset(ctx,P(effect.poolId),F(owner.id),effect.itemId,n,'facility_production',row.id);
    if(n)summary.stock[effect.itemId]=at(summary.stock,effect.itemId,0)+n
   }else if(health>=80&&(effect.type==='ability'||effect.type==='authorization'&&row.changedAt<s.tick&&!issuedThisTick.has(row.id)))row.charge=Math.min(effect.chargeTicks,row.charge+1)
  }
 }
 x.lastSummary=summary;ctx.emit('facility.cycle',summary)
}

// Tactical unlocks are source-derived, not permanent stock or construction
// permits. Mock/simulated profiles may freeze compatible IDs only.
function useFacilities(s,d,factionId){
 if(!d||!live(s,factionId))return [];
 const shared=new Set(Object.values(s.facilities.shares).filter(g=>g.status==='open'&&g.recipientFactionId===factionId&&shareValid(s,g)).map(g=>g.facilityId));
 return sorted(s.facilities.instances).filter(x=>operational(s,x)&&cityHealth(s,x.regionId)>=80&&(x.ownerFactionId===factionId||shared.has(x.id)))
}
export function availableCapabilities(s,d,factionId,profileId,arsenalId){
 return [...new Set(useFacilities(s,d,factionId).flatMap(x=>tpl(d,x.templateId).effects.filter(e=>e.type==='unlock'&&e.profileIds.includes(profileId)&&e.arsenalIds.includes(arsenalId)).map(e=>e.capabilityId)))].sort()
}
export function freezeFacilityLoadout(ctx,request,m){
 if(!ctx.f)return;
 request.facilityCapabilities=request.source==='external'?[]:availableCapabilities(ctx.s,ctx.f,request.factionId??m.beneficiaryFactionId,request.profile.id,request.arsenalId)
}
export function facilityLoadoutValid(ctx,b){
 if(!ctx.f||b.status!=='issued')return true;
 const r=b.request,m=ctx.s.war.missions[b.missionId];
 const allowed=availableCapabilities(ctx.s,ctx.f,b.factionId??m.beneficiaryFactionId,r.profile.id,r.arsenalId);
 return Array.isArray(r.facilityCapabilities)&&r.facilityCapabilities.every(k=>allowed.includes(k))
}
export function inheritFacilityStock(ctx,from,to){
 if(!ctx.f)return;
 for(const [k,n] of Object.entries(ctx.s.factions[from].stock))transferAsset(ctx,F(from),F(to),k,n,'faction_inheritance',from)
}
// Pure faction-level effects for the future intelligence and governance
// projections. Only current operational facilities contribute.
export function strategicFacilityEffects(s,d,map,factionId){
 const capabilities=new Set(),relays=new Set(),radar={};let commandCapacity=0;
 if(live(s,factionId)){
  const adjacency=new Map(map.regions.map(r=>[r.id,r.neighbors]));
  for(const x of useFacilities(s,d,factionId))for(const e of tpl(d,x.templateId).effects){
   if(e.type==='unlock')capabilities.add(e.capabilityId);
   if(x.ownerFactionId!==factionId)continue;
   if(e.type==='relay')relays.add(e.capabilityId);
   if(e.type==='command')commandCapacity+=e.capacity;
   if(e.type==='radar')for(const k of neighborsWithin(map,x.regionId,e.radius,adjacency))radar[k]=Math.min(100,at(radar,k,0)+e.bonus)
  }
 }
 return {capabilities:[...capabilities].sort(),relays:[...relays].sort(),radar,commandCapacity}
}
export function facilityView(s,d,map,actorId){
 const factionId=actorId===null?null:s.actors[actorId].factionId;
 return {instances:sorted(s.facilities.instances),templates:clone(d.templates),permits:actorId===null?s.facilities.permits:at(s.facilities.permits,factionId,[]),shares:sorted(s.facilities.shares),lastSummary:s.facilities.lastSummary,...strategicFacilityEffects(s,d,map,factionId)}
}
export function assertFacilities(s,def,map){
 const f=def.facilities;
 if(!f){check(!own(s,'facilities'),'Unexpected facility state','INVALID_STATE');return}
 const x=s.facilities;
 shape(x,['instances','permits','shares','lastCycle','lastSummary']);
 check(record(x.instances)&&record(x.permits)&&record(x.shares)&&Object.keys(x.instances).length<=f.maxRecords&&Object.keys(x.shares).length<=f.maxShares,'Facility capacity exceeded','INVALID_STATE');
 check(int(x.lastCycle,0,s.tick)&&(s.status!=='active'||x.lastCycle===s.tick),'Invalid facility cycle','INVALID_STATE');
 check((x.lastCycle===0)===(x.lastSummary===null),'Missing facility summary','INVALID_STATE');
 if(x.lastSummary!==null){
  const z=x.lastSummary;shape(z,['tick','maintained','maintenance','completed','disabled','income','stock']);
  check(z.tick===x.lastCycle&&int(z.maintained,0,f.maxActive)&&int(z.completed,0,f.maxActive)&&int(z.disabled,0,f.maxActive)&&int(z.maintenance)&&int(z.income)&&record(z.stock)&&Object.entries(z.stock).every(([k,n])=>def.economy.items.some(i=>i.id===k)&&int(n,1)),'Invalid facility summary','INVALID_STATE')
 }
 const regions=new Map(map.regions.map(r=>[r.id,r])),slots=new Set();
 const initialById=new Map(f.placements.map(p=>[p.id,p]));
 for(const faction of Object.values(s.factions))check(record(faction.stock)&&Object.entries(faction.stock).every(([k,n])=>def.economy.items.some(i=>i.id===k)&&int(n)),'Invalid public stock','INVALID_STATE');
 for(const [k,rows] of Object.entries(x.permits))check(own(s.factions,k)&&Array.isArray(rows)&&new Set(rows).size===rows.length&&rows.every(v=>!!tpl(f,v)),'Invalid saved permits','INVALID_STATE');
 for(const [k,row] of Object.entries(x.instances)){
  shape(row,['id','templateId','regionId','ownerFactionId','status','remaining','accelerated','charge','grantPermitOnControl','createdAt','changedAt','reason']);
  const t=tpl(f,row.templateId),r=regions.get(row.regionId),p=initialById.get(k);
  check(id(k)&&k===row.id&&t&&r&&t.domains.includes(r.domain)&&['building','active','disabled','destroyed'].includes(row.status)&&(row.ownerFactionId===null||own(s.factions,row.ownerFactionId))&&int(row.createdAt,0,s.tick)&&int(row.changedAt,row.createdAt,s.tick)&&typeof row.grantPermitOnControl==='boolean'&&row.grantPermitOnControl===(p?.grantPermitOnControl??false)&&(!p||p.templateId===row.templateId&&p.regionId===row.regionId&&row.createdAt===0),'Invalid saved facility','INVALID_STATE');
  const maxCharge=(authorizationEffect(t)??t.effects.find(e=>e.type==='ability'))?.chargeTicks??0;
  check(int(row.accelerated,0,t.acceleration.maxTicks)&&int(row.charge,0,row.status==='active'?maxCharge:0)&&int(row.remaining,row.status==='building'?1:0,row.status==='building'?t.buildTicks-row.accelerated:0),'Invalid construction or charge state','INVALID_STATE');
  check(row.status==='active'||row.status==='building'?row.reason===null:row.reason===null&&!!p&&p.status==='disabled'||typeof row.reason==='string','Invalid facility status reason','INVALID_STATE');
  if(occupies(row)){
   check(!slots.has(row.regionId)&&s.regions[row.regionId].ownerFactionId===row.ownerFactionId,'Facility ownership/slot mismatch','INVALID_STATE');slots.add(row.regionId);
   if(row.status!=='disabled')check(live(s,row.ownerFactionId),'Operational facility has no controller','INVALID_STATE');
  }
 }
 check(slots.size<=f.maxActive&&f.placements.every(p=>own(x.instances,p.id)),'Invalid facility slots','INVALID_STATE');
 const shareKeys=new Set();
 for(const [k,g] of Object.entries(x.shares)){
  shape(g,['id','facilityId','ownerFactionId','recipientFactionId','ownerCampId','recipientCampId','openedAt','expiresAt','status','closedAt','reason']);
  const row=x.instances[g.facilityId],key=g.facilityId+':'+g.recipientFactionId;
  check(id(k)&&g.id===k&&row&&tpl(f,row.templateId).effects.some(e=>e.type==='unlock')&&own(s.factions,g.ownerFactionId)&&own(s.factions,g.recipientFactionId)&&g.ownerFactionId!==g.recipientFactionId&&own(s.camps,g.ownerCampId)&&own(s.camps,g.recipientCampId)&&int(g.openedAt,0,s.tick)&&int(g.expiresAt,g.openedAt+1)&&['open','closed'].includes(g.status),'Invalid facility share','INVALID_STATE');
  if(g.status==='open'){check(!shareKeys.has(key)&&shareValid(s,g)&&g.closedAt===null&&g.reason===null,'Invalid open use authorization','INVALID_STATE');shareKeys.add(key)}
  else check(int(g.closedAt,g.openedAt,s.tick)&&typeof g.reason==='string','Invalid closed authorization','INVALID_STATE')
 }
 for(const b of Object.values(s.war.battles)){
  const r=b.request,cap=r.facilityCapabilities;
  check(Array.isArray(cap)&&new Set(cap).size===cap.length&&cap.every(k=>f.templates.some(t=>t.effects.some(e=>e.type==='unlock'&&e.capabilityId===k&&e.profileIds.includes(r.profile.id)&&e.arsenalIds.includes(r.arsenalId))))&&(r.source!=='external'||cap.length===0),'Invalid frozen facility capabilities','INVALID_STATE');
  if(b.status==='issued')check(facilityLoadoutValid({s,f},b),'Expired facility loadout authorization','INVALID_STATE')
 }
}
