// Card policy extends the existing asset ledger; no separate wallets or stock.
// Real backend effects remain gated until adapter integration is available.
import {requireThat as check,shape,id,int,record,own,digest,clone} from './model.mjs';
import {validateCatalog,newResearchState,grantResearch,validateState as validateResearchState} from '../talents/index.mjs';
const outcomes=['win','loss','draw'];
export const cardKind=i=>i?.card?.kind??'mcv';
export const definitionFor=(e,k)=>e.items.find(i=>i.id===k);
export function validateCardDefinition(i,e,w,c){
 const kind=cardKind(i);
 if(!own(i,'card')){check(c.arsenals.includes(i.arsenalId),'Unknown MCV arsenal');return;}
 check(e.cardRules,'Explicit cards require cardRules');
 if(kind==='mcv'){shape(i.card,['kind']);check(c.arsenals.includes(i.arsenalId),'Unknown MCV arsenal');}
 else if(kind==='support'){
  shape(i.card,['kind','startingCredits']);check(int(i.card.startingCredits,1,5000)&&i.profileIds.length>0&&(i.arsenalId===null||c.arsenals.includes(i.arsenalId)),'Invalid support card');
 }else if(kind==='strategic'){
  shape(i.card,['kind']);check(i.arsenalId===null&&i.profileIds.length===0,'Strategic cards cannot be tactical');
 }else check(false,'Unknown card kind');
}
export function validateCardRules(e,w){
 if(!own(e,'cardRules'))return;
 const p=e.cardRules;shape(p,['deploymentFees','maxSupportCards'],['research','tactical','cities']);
 check(record(p.deploymentFees)&&Object.entries(p.deploymentFees).every(([k,v])=>w.templates.some(t=>t.id===k)&&int(v,0,1e6))&&int(p.maxSupportCards,0,8),'Invalid card/deployment policy');
 if(own(p,'research')){
  shape(p.research,['catalog','rewards']);validateCatalog(p.research.catalog);
  check(record(p.research.rewards),'Invalid research reward map');
  for(const [k,r] of Object.entries(p.research.rewards)){
   check(w.templates.some(t=>t.id===k),'Unknown research reward template');shape(r,outcomes);check(outcomes.every(o=>int(r[o],0,100000)),'Invalid RP reward');
  }
 }
}
export function initialCardResearch(e){return e.cardRules?.research?{research:newResearchState(e.cardRules.research.catalog)}:{}}
import {deploymentQuote} from './regional.mjs';
export const deploymentFee=(ctx,a,m)=>deploymentQuote(ctx,a,m).fee;
export function deploymentPayer(a,m){return a.kind==='human'?'actor:'+a.id:a.proxyOf!==null?'actor:'+a.proxyOf:'faction:'+(a.factionId??m.beneficiaryFactionId);}
export function canAffordDeployment(ctx,a,m){const fee=deploymentFee(ctx,a,m);if(!fee)return true;const ref=deploymentPayer(a,m),[kind,k]=ref.split(':');return (kind==='actor'?ctx.s.actors[k]:ctx.s.factions[k])?.funds>=fee;}
export function validateCardSelection(e,request,ids){
 check(Array.isArray(ids)&&ids.length<=9&&ids.every(id)&&new Set(ids).size===ids.length,'Invalid card selection');
 const items=ids.map(k=>definitionFor(e,k));
 check(items.every(Boolean),'Unknown card','CONFLICT');
 check(!items.some(i=>cardKind(i)==='strategic'),'Strategic card cannot be deployed in battle','CONFLICT');
 check(request.source!=='external'||ids.length===0,'External card capabilities not verified','CONFLICT');
 const mcv=items.filter(i=>cardKind(i)==='mcv'),support=items.filter(i=>cardKind(i)==='support');
 check(mcv.length<=1&&support.length<=e.cardRules.maxSupportCards,'Too many selected cards','CONFLICT');
 const arsenal=mcv[0]?.arsenalId??request.arsenalId;
 check(support.every(i=>i.profileIds.includes(request.profile.id)&&(i.arsenalId===null||i.arsenalId===arsenal)),'Support card incompatible with profile or arsenal','CONFLICT');
 const startingCredits=support.reduce((sum,i)=>sum+i.card.startingCredits,0);check(startingCredits<=5000,'Support card bonus exceeds limit','CONFLICT');
 return {mcvId:mcv[0]?.id,supportIds:support.map(i=>i.id).sort(),startingCredits};
}
function rpFor(e,b,a,outcome,effective){return a.kind==='human'&&effective?(e.cardRules?.research?.rewards[b.request.templateId]?.[outcome]??0):0;}
function eventFor(b){return 'rp-'+digest(b.id)}
export function awardCardResearch(ctx,b,outcome,effective){
 const r=ctx.e.cardRules?.research;if(!r)return {};
 const a=ctx.s.actors[b.actorId],points=rpFor(ctx.e,b,a,outcome,effective);
 if(points)ctx.s.economy.research=grantResearch(r.catalog,ctx.s.economy.research,{ownerType:'actor',ownerId:a.id,points,eventId:eventFor(b)});
 return {researchPoints:points};
}
export function assertCardResearch(s,e){
 const r=e.cardRules?.research;check(own(s.economy,'research')===!!r,'Research policy/state mismatch','INVALID_STATE');if(!r)return;
 validateResearchState(r.catalog,s.economy.research);
 // This phase grants RP only. Later research commands must extend this audit
 // to include purchases/resets; do not create a second mutable research file.
 const expected=newResearchState(r.catalog);
 for(const b of Object.values(s.war.battles))if(b.status==='settled'){
  const points=rpFor(e,b,s.actors[b.actorId],b.result.outcome,b.settlement.worldApplied);
  check(b.settlement.researchPoints===points,'Research settlement mismatch','INVALID_STATE');
  if(points){const account=expected.actors[b.actorId]??={points:0,ranks:{}};account.points+=points;expected.receipts[eventFor(b)]=JSON.stringify(['grant','actor',b.actorId,points]);expected.revision++;}
 }
 check(digest(expected)===digest(s.economy.research),'Research award audit mismatch','INVALID_STATE');
}
