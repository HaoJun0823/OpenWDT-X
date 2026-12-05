// Optional package-defined tactical purchases. No real-backend claims.
import {requireThat as check,shape,id,int,record,own,digest} from './model.mjs';
import {deploymentQuote,coveringHubs,historicHub} from './regional.mjs';
const tiers=['base','normal','remote'];
const choices=ids=>Array.isArray(ids)&&ids.length<=8&&ids.every(id)&&new Set(ids).size===ids.length;
const cfg=(e,k)=>{const rows=e?.cardRules?.tactical?.profiles;return rows&&own(rows,k)?rows[k]:undefined};
const list=(a,max)=>Array.isArray(a)&&a.length<=max&&a.every(id)&&new Set(a).size===a.length;
export function validateTactical(def){
 const p=def.economy?.cardRules?.tactical;if(p===undefined)return;
 shape(p,['profiles','options']);
 check(record(p.profiles)&&Object.keys(p.profiles).length>0,'Invalid tactical profiles');
 for(const [k,r] of Object.entries(p.profiles)){
  check(def.war.profiles.some(v=>v.id===k),'Unknown tactical profile');
  shape(r,['startingCredits','techLevel','maxCredits','maxTech','maxUnits']);
  check(int(r.startingCredits,0,1e6)&&int(r.techLevel,0,100)&&int(r.maxCredits,r.startingCredits,1e6)&&int(r.maxTech,r.techLevel,100)&&int(r.maxUnits,0,128),'Invalid tactical limits');
 }
 check(Array.isArray(p.options)&&p.options.length<=128&&list(p.options.map(x=>x.id),128),'Invalid tactical options');
 for(const o of p.options){
  shape(o,['id','profileIds','arsenalIds','prices','hubTemplates','effect']);
  check(list(o.profileIds,128)&&o.profileIds.length>0&&o.profileIds.every(k=>own(p.profiles,k))&&list(o.arsenalIds,128)&&o.arsenalIds.every(k=>def.config.arsenals.includes(k)),'Invalid tactical compatibility');
  shape(o.prices,tiers);
  check(tiers.every(k=>o.prices[k]===null||int(o.prices[k],0,1e6))&&tiers.some(k=>o.prices[k]!==null),'Invalid tactical prices');
  check(list(o.hubTemplates,128)&&o.hubTemplates.every(k=>own(def.facilities?.regionalSupport?.hubs??{},k)),'Invalid tactical hub templates');
  const e=o.effect;
  if(e?.kind==='credits'){shape(e,['kind','amount']);check(int(e.amount,1,1e6),'Invalid credit purchase')}
  else if(e?.kind==='tech'){shape(e,['kind','level']);check(int(e.level,1,100),'Invalid technology purchase')}
  else if(e?.kind==='units'){shape(e,['kind','unitId','count']);check(id(e.unitId)&&int(e.count,1,128),'Invalid unit purchase')}
  else check(false,'Unknown tactical effect');
 }
}
const compatible=(o,r)=>o.profileIds.includes(r.profile.id)&&(!o.arsenalIds.length||o.arsenalIds.includes(r.arsenalId));
function optionRows(ctx,a,m,r,q){
 const tier=q.regional?.tier??'normal',f=a.factionId??m.beneficiaryFactionId;
 return ctx.e.cardRules.tactical.options.filter(o=>compatible(o,r)).map(o=>{
  const hub=o.hubTemplates.length?coveringHubs(ctx,f,m.regionId,o.hubTemplates)[0]:null;
  return {id:o.id,effect:o.effect,price:o.prices[tier],hubId:hub?.id??null,distance:hub?.distance??null,available:o.prices[tier]!==null&&(!o.hubTemplates.length||!!hub)};
 });
}
function compose(p,bonus,rows){
 let startingCredits=p.startingCredits+bonus,techLevel=p.techLevel,techCount=0,units={};
 for(const row of rows){
  const e=row.effect;
  if(e.kind==='credits')startingCredits+=e.amount;
  else if(e.kind==='tech'){techCount++;check(e.level>p.techLevel,'Technology must exceed baseline','CONFLICT');techLevel=e.level}
  else units[e.unitId]=(own(units,e.unitId)?units[e.unitId]:0)+e.count;
 }
 check(techCount<=1&&startingCredits<=p.maxCredits&&techLevel<=p.maxTech&&Object.values(units).reduce((a,b)=>a+b,0)<=p.maxUnits,'Tactical configuration exceeds limits','CONFLICT');
 return {startingCredits,techLevel,units,extraFee:rows.reduce((n,r)=>n+r.price,0),purchases:rows.map(({id,price,hubId,distance})=>({id,price,hubId,distance}))};
}
export function freezeTactical(ctx,a,m,r,q,bonus,optionIds){
 const p=cfg(ctx.e,r.profile.id),ids=optionIds??[];
 check(choices(ids),'Invalid tactical selection');
 if(!p||r.source==='external'){
  check(ids.length===0,'Tactical purchases unavailable for backend/profile','CONFLICT');return null
 }
 check(a.kind==='human'||!ids.length,'BOT cannot purchase extra tactical support','FORBIDDEN');
 const rows=optionRows(ctx,a,m,r,q);
 const picked=[...ids].sort().map(k=>rows.find(x=>x.id===k));
 check(picked.every(x=>x?.available),'Unavailable tactical option','CONFLICT');
 return compose(p,bonus,picked)
}
export function tacticalPreview(ctx,a,m){
 const t=ctx.w.templates.find(x=>x.id===m.templateId),p=ctx.w.profiles.find(x=>x.id===t.profileId),r=cfg(ctx.e,p.id);
 if(!r)return undefined;
 const q=deploymentQuote(ctx,a,m),f=ctx.s.factions[a.factionId??m.beneficiaryFactionId];
 const alternatives=ctx.e.items.filter(i=>(i.card?.kind??'mcv')==='mcv'&&i.arsenalId!==f.arsenalId&&i.profileIds.includes(p.id)&&own(a.stock,i.id)&&a.stock[i.id]>0).map(i=>({cardId:i.id,arsenalId:i.arsenalId,options:optionRows(ctx,a,m,{profile:p,arsenalId:i.arsenalId},q)}));
 return {source:'mock',baseline:r,arsenalId:f.arsenalId,options:optionRows(ctx,a,m,{profile:p,arsenalId:f.arsenalId},q),alternatives};
}
export function assertTactical(def,map,s,b,c){
 const r=b.request,p=cfg(def.economy,r.profile.id),enabled=!!p&&r.source!=='external';
 check(own(r,'tactical')===enabled,'Tactical snapshot policy mismatch','INVALID_STATE');
 if(!enabled)return 0;
 const x=r.tactical;
 shape(x,['startingCredits','techLevel','units','extraFee','purchases']);
 check(Array.isArray(x.purchases)&&choices(x.purchases.map(v=>v.id))&&(!x.purchases.length||s.actors[b.actorId].kind==='human'),'Invalid frozen purchases','INVALID_STATE');
 const tier=c.regional?.tier??'normal';
 const rows=x.purchases.map(v=>{
  shape(v,['id','price','hubId','distance']);
  const o=def.economy.cardRules.tactical.options.find(o=>o.id===v.id);
  check(o&&compatible(o,r)&&o.prices[tier]!==null&&v.price===o.prices[tier],'Invalid historic tactical option','INVALID_STATE');
  if(o.hubTemplates.length)check(historicHub(def,map,s,b,v,o.hubTemplates),'Invalid historic tactical hub','INVALID_STATE');
  else check(v.hubId===null&&v.distance===null,'Unexpected tactical hub','INVALID_STATE');
  return {...v,effect:o.effect}
 });
 check(digest(x)===digest(compose(p,c.startingCredits,[...rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0))),'Tactical snapshot mismatch','INVALID_STATE');
 return x.extraFee
}
