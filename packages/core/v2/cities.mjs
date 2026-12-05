// Key-site integrity only; no population, extra currency or territory transfer.
import {requireThat as check,shape,id,int,record,own,get,pair,digest} from './model.mjs';
import {transferAsset} from './economy.mjs';
export const cityEvents=['city.integrity_changed'];
const policy=e=>e?.cardRules?.cities;
export function cityHealth(s,regionId){const rows=s.war?.cities;return rows&&own(rows,regionId)?rows[regionId].integrity:100}
export function validateCities(def,map){
 const p=policy(def.economy);if(p===undefined)return;
 shape(p,['sites','cards','repairCostPerPoint','maxRepairPerAction']);
 check(record(p.sites)&&Object.keys(p.sites).length>0&&record(p.cards)&&int(p.repairCostPerPoint,1,10000)&&int(p.maxRepairPerAction,1,100),'Invalid city policy');
 const regions=new Set();
 for(const [k,n] of Object.entries(p.sites)){
  const site=def.war.sites.find(x=>x.id===k);
  check(site&&map.regions.some(r=>r.id===site.regionId&&r.domain==='land')&&!regions.has(site.regionId)&&int(n,0,100),'Invalid city site/integrity');regions.add(site.regionId)
 }
 for(const [k,c] of Object.entries(p.cards)){
  const item=def.economy.items.find(x=>x.id===k);
  shape(c,['delta','target']);
  check(item?.card?.kind==='strategic'&&((int(c.delta,-100,-1)&&c.target==='hostile')||(int(c.delta,1,100)&&c.target==='owned')),'Invalid strategic city card')
 }
}
function opening(def){
 const p=policy(def.economy);
 return Object.fromEntries(Object.entries(p.sites).map(([siteId,integrity])=>[def.war.sites.find(x=>x.id===siteId).regionId,{siteId,integrity}]))
}
export function initializeCities(s,def){if(policy(def.economy))s.war.cities=opening(def)}
function context(ctx,a,publicAsset=false){
 const p=policy(ctx.e);check(p,'City integrity disabled','CONFLICT');
 let h,payer;
 if(publicAsset){
  const f=get(ctx.s.factions,a.factionId,'Faction');check(ctx.g&&f.status!=='terminated','Public faction unavailable','FORBIDDEN');
  h={id:null,factionId:f.id};payer='faction:'+f.id
 }else{
  h=get(ctx.s.actors,a.actorId,'Actor');check(h.kind==='human'&&h.status==='normal'&&h.factionId!==null,'Actor unavailable','FORBIDDEN');payer='actor:'+h.id
 }
 check(!ctx.s.war.paused,'World paused','CONFLICT');
 const entry=Object.entries(ctx.s.war.cities).find(([,x])=>x.siteId===a.siteId);
 check(entry,'Unknown key city','NOT_FOUND');
 const [regionId,city]=entry,factionId=ctx.s.regions[regionId].ownerFactionId;
 check(factionId!==null,'City has no owner','CONFLICT');
 check(!ctx.s.history.some(e=>e.type==='city.integrity_changed'&&e.payload.actionId===a.actionId),'City action ID already used','CONFLICT');
 return {p,h,payer,city,regionId,factionId}
}
function change(ctx,a,x,delta,cardId,cost){
 const before=x.city.integrity,after=Math.min(100,Math.max(0,before+delta));
 check(before!==after,'City integrity unchanged','CONFLICT');
 if(cardId!==null)transferAsset(ctx,x.payer,'sink',cardId,1,'city_card_used',a.actionId);
 if(cost)transferAsset(ctx,x.payer,'sink','funds',cost,'city_repair',a.actionId);
 x.city.integrity=after;
 const r={actionId:a.actionId,actorId:x.h.id,sourceFactionId:x.h.factionId,factionId:x.factionId,siteId:a.siteId,regionId:x.regionId,cardId,cost,before,after};
 ctx.emit('city.integrity_changed',r);return r
}
const validate=(a,extra,publicAsset=false)=>{
 const owner=publicAsset?'factionId':'actorId';
 shape(a,[owner,'siteId','actionId',...extra]);check(id(a[owner])&&id(a.siteId)&&id(a.actionId),'Invalid city action IDs')
};
function cardAction(ctx,a,publicAsset){
 const x=context(ctx,a,publicAsset),c=own(x.p.cards,a.cardId)?x.p.cards[a.cardId]:null;
 check(c,'Card has no city effect','CONFLICT');
 const s=ctx.s,ownCity=x.h.factionId===x.factionId,hostile=s.relations[pair(s.factions[x.h.factionId].campId,s.factions[x.factionId].campId)]==='hostile';
 check(c.target==='owned'?ownCity:!ownCity&&hostile,'Invalid city card target','FORBIDDEN');
 return change(ctx,a,x,c.delta,a.cardId,0)
}
function repairAction(ctx,a,publicAsset){
 const x=context(ctx,a,publicAsset);
 check(x.h.factionId===x.factionId,'Repair requires owned city','FORBIDDEN');
 check(a.points<=x.p.maxRepairPerAction&&a.points<=100-x.city.integrity,'Repair amount exceeds limits','CONFLICT');
 return change(ctx,a,x,a.points,null,a.points*x.p.repairCostPerPoint)
}
const cardCommand=publicAsset=>({...(publicAsset?{}:{actor:true}),rule:false,validate:a=>{validate(a,['cardId'],publicAsset);check(id(a.cardId),'Invalid city card')},execute:(ctx,a)=>cardAction(ctx,a,publicAsset)});
const repairCommand=publicAsset=>({...(publicAsset?{}:{actor:true}),rule:false,validate:a=>{validate(a,['points'],publicAsset);check(int(a.points,1,100),'Invalid repair amount')},execute:(ctx,a)=>repairAction(ctx,a,publicAsset)});
export const cityCommands={
 'city.use_card':cardCommand(false),
 'city.repair':repairCommand(false),
 'city.public_use_card':cardCommand(true),
 'city.public_repair':repairCommand(true)
};
export function cityView(s,regions){
 if(!s.war?.cities)return undefined;
 return Object.entries(s.war.cities).map(([regionId,c])=>{
  const r=regions.find(x=>x.regionId===regionId);
  return {siteId:c.siteId,regionId,integrity:r?.level===2?r.cityIntegrity:null,stale:r?.level===2?r.stale:null}
 })
}
// Replay the integrity journal and its exact card/fund ledger charges.
// This is consistency validation, not a cryptographic proof of historic diplomacy.
export function assertCities(s,def){
 const p=policy(def.economy),events=s.history.filter(e=>e.type==='city.integrity_changed'),charges=s.economy?.ledger.filter(r=>['city_card_used','city_repair'].includes(r.reason))??[];
 check(own(s.war??{},'cities')===!!p,'City policy/state mismatch','INVALID_STATE');
 if(!p){check(!events.length&&!charges.length,'Unexpected city activity','INVALID_STATE');return}
 const rows=opening(def),refs=new Set(),byRef=new Map();
 for(const l of charges){check(!byRef.has(l.ref),'Duplicate city payment','INVALID_STATE');byRef.set(l.ref,l)}
 for(const e of events){
  const r=e.payload;shape(r,['actionId','actorId','sourceFactionId','factionId','siteId','regionId','cardId','cost','before','after']);
  const x=own(rows,r.regionId)?rows[r.regionId]:null;
  check(id(r.actionId)&&!refs.has(r.actionId)&&x?.siteId===r.siteId&&(r.actorId===null?!!def.governance:s.actors[r.actorId]?.kind==='human')&&own(s.factions,r.sourceFactionId)&&own(s.factions,r.factionId)&&r.before===x.integrity&&int(r.after,0,100)&&r.after!==r.before,'Invalid city history','INVALID_STATE');
  refs.add(r.actionId);
  let asset,amount,reason;
  if(r.cardId!==null){
   const c=own(p.cards,r.cardId)?p.cards[r.cardId]:null;
   check(c&&r.cost===0&&r.after===Math.min(100,Math.max(0,r.before+c.delta))&&(c.target==='owned'?r.sourceFactionId===r.factionId:r.sourceFactionId!==r.factionId),'Invalid city card effect','INVALID_STATE');
   asset=r.cardId;amount=1;reason='city_card_used'
  }else{
   const n=r.after-r.before;
   check(r.sourceFactionId===r.factionId&&int(n,1,p.maxRepairPerAction)&&r.cost===n*p.repairCostPerPoint,'Invalid city repair','INVALID_STATE');
   asset='funds';amount=r.cost;reason='city_repair'
  }
  const l=byRef.get(r.actionId);
  check(l&&l.tick===e.tick&&l.from===(r.actorId===null?'faction:'+r.sourceFactionId:'actor:'+r.actorId)&&l.to==='sink'&&l.asset===asset&&l.amount===amount&&l.reason===reason,'City ledger mismatch','INVALID_STATE');
  x.integrity=r.after
 }
 check(refs.size===byRef.size&&digest(rows)===digest(s.war.cities),'City integrity audit mismatch','INVALID_STATE')
}
