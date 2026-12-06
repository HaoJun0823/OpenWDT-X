// Paid card issuance, not an independent currency or missile inventory.
// A facility shares its existing charge counter: ability OR authorization.
import {requireThat as check,shape,id,int,own,get,digest} from './model.mjs';
import {cityHealth} from './cities.mjs';
import {transferAsset} from './economy.mjs';
export const authorizationEvents=['facility.card_authorized'];
export const authorizationEffect=t=>t?.effects.find(e=>e.type==='authorization');
const live=(s,k)=>k!==null&&own(s.factions,k)&&s.factions[k].status!=='terminated';
const count=(a,k)=>own(a.stock,k)?a.stock[k]:0;
function operational(s,x){
 return x.status==='active'&&live(s,x.ownerFactionId)&&s.regions[x.regionId].ownerFactionId===x.ownerFactionId&&cityHealth(s,x.regionId)>=80
}
export function validateAuthorization(e,economy){
 shape(e,['type','itemId','poolId','cost','chargeTicks','holdLimit']);
 check(economy.cardRules&&economy.items.some(i=>i.id===e.itemId&&i.card?.kind==='strategic')&&economy.pools.some(p=>p.id===e.poolId)&&int(e.cost,1,1e9)&&int(e.chargeTicks,1,100000)&&int(e.holdLimit,1,10000),'Invalid card authorization effect')
}
export function authorizationStatus(ctx,x,payer){
 const {s,f}=ctx,e=authorizationEffect(f.templates.find(t=>t.id===x.templateId));
 if(!e)return null;
 const [kind,k]=payer.split(':'),row=kind==='actor'?s.actors[k]:s.factions[k];
 const factionId=kind==='actor'?row?.factionId:k;
 const ownFacility=!!row&&factionId===x.ownerFactionId&&live(s,factionId);
 const stocked=ownFacility&&count(row,e.itemId)<e.holdLimit;
 const ready=ownFacility&&operational(s,x)&&x.charge===e.chargeTicks;
 return {facilityId:x.id,itemId:e.itemId,cost:e.cost,charge:x.charge,chargeTicks:e.chargeTicks,holdLimit:e.holdLimit,held:ownFacility?count(row,e.itemId):0,ready:!!ready,available:!!(ready&&stocked&&row.funds>=e.cost&&count(s.economy.pools[e.poolId],e.itemId)>0)}
}
export function authorizationView(s,f,actorId){
 const a=s.actors[actorId];if(!f||!a||a.status!=='normal'||!live(s,a.factionId))return [];
 return Object.values(s.facilities.instances).filter(x=>x.ownerFactionId===a.factionId&&x.status!=='destroyed'&&authorizationEffect(f.templates.find(t=>t.id===x.templateId))).sort((a,b)=>a.id.localeCompare(b.id)).map(x=>({personal:authorizationStatus({s,f},x,'actor:'+actorId),public:authorizationStatus({s,f},x,'faction:'+a.factionId)}))
}
function issue(ctx,a,payer,factionId,actorId){
 const {s,f}=ctx;check(f&&s.war&&!s.war.paused,'Authorization unavailable','CONFLICT');
 const x=get(s.facilities.instances,a.facilityId,'Facility'),t=f.templates.find(t=>t.id===x.templateId),e=authorizationEffect(t);
 check(e&&x.ownerFactionId===factionId&&live(s,factionId),'Not a controlled authorization facility','FORBIDDEN');
 check(!s.history.some(h=>h.type==='facility.card_authorized'&&h.payload.actionId===a.actionId),'Authorization action ID already used','CONFLICT');
 check(authorizationStatus(ctx,x,payer)?.available,'Card not available, charged, affordable, or below holding limit','CONFLICT');
 // Atomic spend + finite asset transfer; failure rolls both back.
 transferAsset(ctx,payer,'sink','funds',e.cost,'card_authorization_fee',a.actionId);
 transferAsset(ctx,'pool:'+e.poolId,payer,e.itemId,1,'card_authorization_grant',a.actionId);
 x.charge=0;
 const result={actionId:a.actionId,actorId,factionId,facilityId:x.id,itemId:e.itemId,cost:e.cost,payer};
 ctx.emit('facility.card_authorized',result);return result
}
const fields=(a,owner)=>{shape(a,[owner,'facilityId','actionId']);check(Object.values(a).every(id),'Invalid authorization identifiers')};
export const authorizationCommands={
 'facility.authorize_card':{actor:true,rule:false,validate:a=>fields(a,'actorId'),execute:(ctx,a)=>{
  const h=get(ctx.s.actors,a.actorId,'Actor');
  check(h.kind==='human'&&h.status==='normal'&&live(ctx.s,h.factionId),'Member unavailable','FORBIDDEN');
  return issue(ctx,a,'actor:'+h.id,h.factionId,h.id)
 }},
 'facility.authorize_public_card':{rule:false,validate:a=>fields(a,'factionId'),execute:(ctx,a)=>{
  check(ctx.g,'Public authorization requires governance','CONFLICT');
  return issue(ctx,a,'faction:'+a.factionId,a.factionId,null)
 }}
};
// Check every issuance against its exact two ledger rows and historic cooldown.
// Ledger replay separately verifies acquisition-time hold limits.
export function assertAuthorizations(s,def){
 const events=s.history.filter(e=>e.type==='facility.card_authorized'),charges=s.economy?.ledger.filter(l=>['card_authorization_fee','card_authorization_grant'].includes(l.reason))??[];
 const byRef=new Map(),last=new Map(),refs=new Set();
 for(const l of charges){if(!byRef.has(l.ref))byRef.set(l.ref,[]);byRef.get(l.ref).push(l)}
 for(const e of events){
  const r=e.payload;shape(r,['actionId','actorId','factionId','facilityId','itemId','cost','payer']);
  const x=s.facilities?.instances[r.facilityId],effect=x&&authorizationEffect(def.facilities.templates.find(t=>t.id===x.templateId));
  const prior=last.get(r.facilityId)??x?.createdAt;
  check(id(r.actionId)&&!refs.has(r.actionId)&&effect&&own(s.factions,r.factionId)&&r.itemId===effect.itemId&&r.cost===effect.cost&&e.tick-prior>=effect.chargeTicks,'Invalid authorization history/cooldown','INVALID_STATE');
  check(r.actorId===null?!!def.governance&&r.payer==='faction:'+r.factionId:s.actors[r.actorId]?.kind==='human'&&r.payer==='actor:'+r.actorId,'Invalid authorization payer','INVALID_STATE');
  const rows=byRef.get(r.actionId);
  check(rows?.length===2&&rows.every(l=>l.tick===e.tick)&&rows[0].reason==='card_authorization_fee'&&rows[0].from===r.payer&&rows[0].to==='sink'&&rows[0].asset==='funds'&&rows[0].amount===r.cost&&rows[1].reason==='card_authorization_grant'&&rows[1].from==='pool:'+effect.poolId&&rows[1].to===r.payer&&rows[1].asset===r.itemId&&rows[1].amount===1,'Authorization ledger mismatch','INVALID_STATE');
  refs.add(r.actionId);last.set(r.facilityId,e.tick)
 }
 check(refs.size===byRef.size,'Unmatched authorization transfer','INVALID_STATE');
 for(const x of Object.values(s.facilities?.instances??{})){
  const e=authorizationEffect(def.facilities.templates.find(t=>t.id===x.templateId));if(!e)continue;
  check(x.charge<=Math.max(0,s.tick-Math.max(x.changedAt,last.get(x.id)??x.createdAt)),'Impossible saved authorization charge','INVALID_STATE')
 }
}
