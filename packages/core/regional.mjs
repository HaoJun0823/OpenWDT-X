// Regional service coverage, not a logistics simulation or authorization.
import {requireThat as check,shape,id,int,record,own,pair} from './model.mjs';
import {cityHealth} from './cities.mjs';
const graphs=new WeakMap();
function graph(map){
 let g=graphs.get(map);
 if(!g){g=new Map(map.regions.map(r=>[r.id,r.neighbors]));graphs.set(map,g)}
 return g;
}
function distances(map,target,limit){
 const g=graph(map),seen=new Map([[target,0]]),q=[target];
 for(let i=0;i<q.length;i++){
  const v=q[i],n=seen.get(v);
  if(n===limit)continue;
  for(const k of g.get(v)??[])if(!seen.has(k)){seen.set(k,n+1);q.push(k)}
 }
 return seen;
}
export function validateRegional(p,f,e,w){
 shape(p,['hubs','fees']);
 check(e.cardRules&&record(p.hubs)&&record(p.fees),'Regional support requires card rules');
 check(Object.entries(p.hubs).every(([k,v])=>f.templates.some(t=>t.id===k)&&int(v,0,6)),'Invalid regional hub');
 for(const [k,v] of Object.entries(p.fees)){
  check(w.templates.some(t=>t.id===k),'Unknown regional mission');
  shape(v,['base','normal','remote']);
  check(int(v.base,0,1e6)&&int(v.normal,v.base,1e6)&&int(v.remote,v.normal,1e6),'Invalid regional fee tiers');
 }
}
const active=(s,x)=>cityHealth(s,x.regionId)>=80&&x.status==='active'&&s.regions[x.regionId]?.ownerFactionId===x.ownerFactionId&&s.factions[x.ownerFactionId]?.status!=='terminated';
function friendly(s,f,other){
 if(!other||!f||!s.factions[other]||s.factions[other].status==='terminated')return false;
 const a=s.factions[f]?.campId,b=s.factions[other]?.campId;
 return a===b||s.relations[pair(a,b)]==='cooperative';
}
export function coveringHubs(ctx,f,target,templates){
 const p=ctx.f?.regionalSupport;if(!p)return [];
 const ds=distances(ctx.map,target,Math.max(0,...Object.values(p.hubs)));
 return Object.values(ctx.s.facilities.instances).filter(x=>x.ownerFactionId===f&&active(ctx.s,x)&&templates.includes(x.templateId)&&own(p.hubs,x.templateId)&&ds.has(x.regionId)&&ds.get(x.regionId)<=p.hubs[x.templateId]).map(x=>({...x,distance:ds.get(x.regionId)})).sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id))
}
export function historicHub(def,map,s,b,r,templates){
 const p=def.facilities?.regionalSupport,hub=s.facilities?.instances[r.hubId];
 return !!(p&&id(r.hubId)&&hub&&templates.includes(hub.templateId)&&own(p.hubs,hub.templateId)&&int(r.distance,0,p.hubs[hub.templateId])&&hub.createdAt<=b.issuedTick&&distances(map,b.request.regionId,p.hubs[hub.templateId]).get(hub.regionId)===r.distance)
}
export function deploymentQuote(ctx,a,m){
 const policy=ctx.f?.regionalSupport,prices=policy?.fees[m.templateId],fallback=ctx.e?.cardRules?.deploymentFees[m.templateId]??0;
 if(!prices)return {fee:fallback};
 const s=ctx.s,f=a.factionId??m.beneficiaryFactionId;
 const ds=distances(ctx.map,m.regionId,Math.max(1,...Object.values(policy.hubs)));
 const hubs=Object.values(s.facilities.instances).filter(x=>x.ownerFactionId===f&&active(s,x)&&own(policy.hubs,x.templateId)&&ds.has(x.regionId)&&ds.get(x.regionId)<=policy.hubs[x.templateId]).sort((a,b)=>ds.get(a.regionId)-ds.get(b.regionId)||a.id.localeCompare(b.id));
 const hub=hubs[0];
 const tier=hub?'base':[...ds].some(([k,d])=>d<=1&&friendly(s,f,s.regions[k]?.ownerFactionId))?'normal':'remote';
 return {fee:prices[tier],regional:{tier,hubId:hub?.id??null,distance:hub?ds.get(hub.regionId):null}};
}
// Historic snapshots are deliberately not repriced when control changes.
export function assertRegionalQuote(def,map,s,b,c){
 const p=def.facilities?.regionalSupport,prices=p?.fees[b.request.templateId],r=c.regional;
 check(own(c,'regional')===!!prices,'Regional quote policy mismatch','INVALID_STATE');
 if(!prices)return def.economy.cardRules.deploymentFees[b.request.templateId]??0;
 shape(r,['tier','hubId','distance']);
 check(['base','normal','remote'].includes(r.tier),'Invalid regional tier','INVALID_STATE');
 if(r.tier==='base'){
  const hub=s.facilities.instances[r.hubId];
  check(id(r.hubId)&&hub&&own(p.hubs,hub.templateId)&&int(r.distance,0,p.hubs[hub.templateId])&&hub.createdAt<=b.issuedTick&&distances(map,b.request.regionId,p.hubs[hub.templateId]).get(hub.regionId)===r.distance,'Invalid historic hub quote','INVALID_STATE');
 }else check(r.hubId===null&&r.distance===null,'Unexpected regional hub','INVALID_STATE');
 return prices[r.tier];
}
