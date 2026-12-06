// Optional, deterministic faction planning. Decisions are proposals, never votes
// on behalf of human seats or direct purchases from a private wallet.
import {requireThat as check,shape,id,int,record,own,pair,digest,isPuppetSlot} from './model.mjs';
import {constructionPlan} from './facilities.mjs';
import {cityHealth} from './cities.mjs';
import {authorizationEffect,authorizationStatus} from './authorizations.mjs';
import {createProposal} from './governance.mjs';
export const autonomousActions=new Set(['facility.build','facility.restore','facility.authorize_public_card','city.public_repair','city.public_use_card']);
const sorted=rows=>Object.values(rows).sort((a,b)=>a.id.localeCompare(b.id));
const open=p=>['open','approved'].includes(p.status);
const live=(s,k)=>k!==null&&own(s.factions,k)&&s.factions[k].status!=='terminated';
const stock=(f,k)=>own(f.stock,k)?f.stock[k]:0;
export function validateAutonomy(g,def){
 if(!own(g,'autonomy'))return;
 const a=g.autonomy;
 shape(a,['maxProposalsPerTick','cooldownTicks','reserveFunds','repairBelow','buildTemplates','allowCardAuthorization','allowCardUse']);
 check(int(a.maxProposalsPerTick,1,16)&&int(a.cooldownTicks,1,100000)&&int(a.reserveFunds,0,1e9)&&int(a.repairBelow,1,100)&&typeof a.allowCardAuthorization==='boolean'&&typeof a.allowCardUse==='boolean','Invalid autonomous planning policy');
 check(record(a.buildTemplates)&&Object.keys(a.buildTemplates).length<=32&&Object.entries(a.buildTemplates).every(([k,n])=>id(k)&&int(n,1,100)&&def.facilities.templates.some(t=>t.id===k)),'Invalid autonomous construction priorities');
 check(!Object.keys(a.buildTemplates).length||def.facilities.publicProjects,'Autonomous construction requires public projects')
}
export function eligibleRepresentative(ctx,actorId,factionId){
 const {s,g}=ctx,h=s.actors[actorId],f=s.factions[factionId];
 return !!(g?.autonomy&&h?.kind==='bot'&&h.status==='normal'&&h.proxyOf===null&&h.factionId===factionId&&f?.status==='normal'&&!isPuppetSlot(s,factionId)&&h.experience>=g.officerMinExperience&&s.governance.offices[factionId]?.representative===actorId)
}
export function autoProposal(s,p){return s.actors[p.actorId]?.kind==='bot'}
export function autonomousPolicyAllows(g,action){
 const a=g?.autonomy;if(!a||!autonomousActions.has(action.type))return false;
 if(action.type==='facility.build')return own(a.buildTemplates,action.args.templateId);
 if(action.type==='facility.authorize_public_card')return a.allowCardAuthorization;
 if(action.type==='city.public_use_card')return a.allowCardUse;
 return true
}
function cost(ctx,action){
 const a=action.args;
 switch(action.type){
 case 'facility.build':return ctx.f.templates.find(t=>t.id===a.templateId)?.buildCost;
 case 'facility.restore':return ctx.f.templates.find(t=>t.id===ctx.s.facilities.instances[a.facilityId]?.templateId)?.restoreCost;
 case 'facility.authorize_public_card':return authorizationEffect(ctx.f.templates.find(t=>t.id===ctx.s.facilities.instances[a.facilityId]?.templateId))?.cost;
 case 'city.public_repair':return ctx.e.cardRules?.cities?a.points*ctx.e.cardRules.cities.repairCostPerPoint:undefined;
 case 'city.public_use_card':return 0;
 }
}
export function autoExecutionAllowed(ctx,p,held=0){
 const n=cost(ctx,p.action);
 return eligibleRepresentative(ctx,p.actorId,p.originFactionId)&&autonomousPolicyAllows(ctx.g,p.action)&&int(n)&&
  (n===0||ctx.s.factions[p.originFactionId].funds-Math.max(0,n-held)>=ctx.g.autonomy.reserveFunds)
}
function candidates(ctx,f){
 const {s,g,map}=ctx,a=g.autonomy,choices=[],instances=sorted(s.facilities.instances).filter(x=>x.ownerFactionId===f.id&&x.status!=='destroyed');
 const templates=new Map(ctx.f.templates.map(t=>[t.id,t]));
 const ownRegions=new Set(Object.entries(s.regions).filter(([,r])=>r.ownerFactionId===f.id).map(([k])=>k));
 const rooms=new Map(instances.map(x=>[x.regionId,x]));
 const observations=s.intelligence?.observations[f.id]??{};
 const knownHostile=k=>{
  const o=observations[k];return o&&s.tick-o.observedAt<=1&&live(s,o.ownerFactionId)&&s.relations[pair(f.campId,s.factions[o.ownerFactionId].campId)]==='hostile'
 };
 const add=(type,args,score)=>{
  const action={type,args},n=cost(ctx,action);
  if(int(n)&&(n===0||f.funds-n>=a.reserveFunds))choices.push({action,score,key:digest(action)})
 };
 const key='auto-'+digest([s.campaignId,s.tick,f.id]).slice(0,24);
 const cities=ctx.e.cardRules?.cities;
 if(cities){
  for(const [regionId,c] of Object.entries(s.war.cities)){
   // Own facilities and cities are known; enemy integrity only comes
   // from direct, recently confirmed intelligence, never live hidden values.
   if(!ownRegions.has(regionId)||c.integrity>=a.repairBelow||!['active','disabled'].includes(rooms.get(regionId)?.status))continue;
   const points=Math.min(cities.maxRepairPerAction,a.repairBelow-c.integrity);
   add('city.public_repair',{factionId:f.id,siteId:c.siteId,points,actionId:key},300+a.repairBelow-c.integrity);
   if(a.allowCardUse)for(const [cardId,e] of Object.entries(cities.cards)){
    if(e.target==='owned'&&stock(f,cardId)>0)add('city.public_use_card',{factionId:f.id,siteId:c.siteId,cardId,actionId:key},330+a.repairBelow-c.integrity)
   }
  }
  if(a.allowCardUse)for(const [regionId,o] of Object.entries(observations)){
   const c=s.war.cities[regionId];
   if(!c||!knownHostile(regionId)||o.level!==2||!int(o.cityIntegrity,1,100))continue;
   for(const [cardId,e] of Object.entries(cities.cards))if(e.target==='hostile'&&stock(f,cardId)>0){
    const after=Math.max(0,o.cityIntegrity+e.delta);
    const threshold=(o.cityIntegrity>=80&&after<80?35:0)+(o.cityIntegrity>=50&&after<50?20:0);
    add('city.public_use_card',{factionId:f.id,siteId:c.siteId,cardId,actionId:key},180+threshold+Math.min(o.cityIntegrity,-e.delta))
   }
  }
 }
 for(const x of instances){
  const t=templates.get(x.templateId);
  if(x.status==='disabled'&&cityHealth(s,x.regionId)>=80&&f.funds>=t.restoreCost+t.maintenance)
   add('facility.restore',{facilityId:x.id},260+Math.min(100,a.buildTemplates[t.id]??0));
  const e=authorizationEffect(t);
  if(a.allowCardAuthorization&&e&&authorizationStatus(ctx,x,'faction:'+f.id)?.available)
   add('facility.authorize_public_card',{factionId:f.id,facilityId:x.id,actionId:key},140)
 }
 // Only one copy of each planned facility template in this reference
 // heuristic. Public-project constraints and actual legality are rechecked.
 if(ctx.f.publicProjects&&Object.keys(a.buildTemplates).length){
  const occupied=new Set(Object.values(s.facilities.instances).filter(x=>x.status!=='destroyed').map(x=>x.regionId));
  const regions=map.regions.filter(r=>ownRegions.has(r.id)&&!occupied.has(r.id)&&cityHealth(s,r.id)>=80);
  for(const [templateId,priority] of Object.entries(a.buildTemplates)){
   if(instances.some(x=>x.templateId===templateId))continue;
   const t=templates.get(templateId);
   if(f.funds-t.buildCost<a.reserveFunds||t.buildArsenalIds.length&&!t.buildArsenalIds.includes(f.arsenalId)||t.requiresPermit&&!(s.facilities.permits[f.id]??[]).includes(t.id))continue;
   const sites=regions.filter(r=>t.domains.includes(r.domain)).map(r=>({r,score:r.neighbors.filter(knownHostile).length*5+Math.min(4,r.neighbors.length)})).sort((x,y)=>y.score-x.score||x.r.id.localeCompare(y.r.id));
   for(const {r,score} of sites){
    const args={factionId:f.id,regionId:r.id,templateId,facilityId:'auto-fac-'+digest([key,templateId,r.id]).slice(0,24)};
    try{constructionPlan(ctx,args)}catch(err){if(err?.name==='KernelError'&&['CONFLICT','FORBIDDEN','NOT_FOUND','INVALID_ARGUMENT'].includes(err.code))continue;throw err}
    add('facility.build',args,priority+score);break
   }
  }
 }
 return choices.sort((x,y)=>y.score-x.score||x.key.localeCompare(y.key))
}
export function runAutonomy(ctx){
 const {s,g}=ctx;if(!g?.autonomy||s.status!=='active'||s.war.paused)return;
 const a=g.autonomy,rows=Object.values(s.governance.proposals),last=new Map(),pending=new Set();
 for(const p of rows){
  if(open(p))pending.add(p.originFactionId);
  if(autoProposal(s,p))last.set(p.originFactionId,Math.max(last.get(p.originFactionId)??-a.cooldownTicks,p.openedAt));
 }
 const order=sorted(s.factions).filter(f=>eligibleRepresentative(ctx,s.governance.offices[f.id]?.representative,f.id)&&!pending.has(f.id)&&s.tick-(last.get(f.id)??-a.cooldownTicks)>=a.cooldownTicks)
 .sort((x,y)=>(last.get(x.id)??-a.cooldownTicks)-(last.get(y.id)??-a.cooldownTicks)||x.id.localeCompare(y.id));
 let n=0;
 for(const f of order){
  if(n>=a.maxProposalsPerTick||s.status!=='active'||Object.keys(s.governance.proposals).length>=g.maxProposals||Object.values(s.governance.proposals).filter(open).length>=g.maxOpenProposals)break;
  if(!eligibleRepresentative(ctx,s.governance.offices[f.id]?.representative,f.id)||Object.values(s.governance.proposals).some(p=>open(p)&&p.originFactionId===f.id))continue;
  for(const {action} of candidates(ctx,s.factions[f.id])){
   const actorId=s.governance.offices[f.id]?.representative,proposalId='auto-proposal-'+digest([s.campaignId,s.tick,f.id]).slice(0,24);
   // Same savepoint and proposal validator as all other authoritative work.
   const result=ctx.tryPerform(()=>createProposal(ctx,{actorId,proposalId,action},true));
   if(!result.ok)continue;
   n++;ctx.drain();break
  }
 }
}
