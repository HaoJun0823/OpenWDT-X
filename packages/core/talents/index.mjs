// Data-driven research domain. No dependency on a tactical backend or the world UI.
// Host supplies authenticated actors, faction membership, approvals and reward events.
import {validateState as validateLegacyState} from "./legacy-v1.mjs";
const fail=(msg)=>{throw new Error(msg)};
const check=(ok,msg)=>{if(!ok)fail(msg)};
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const own=(x,k)=>Object.hasOwn(x,k);
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$/.test(x)&&!Object.hasOwn(Object.prototype,x)&&x!=='prototype';
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const fields=(x,required,optional=[])=>{check(rec(x)&&required.every(k=>own(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k)),'Invalid fields');};
const labels=x=>rec(x)&&Object.keys(x).length===2&&['en','zh-CN'].every(k=>typeof x[k]==='string'&&x[k].length>0&&x[k].length<=300);
const copy=x=>structuredClone(x);
const types={ 'strategic.deploymentDiscountBps':{max:2500,scopes:['commander']}, 'strategic.projectDiscountBps':{max:2000,scopes:['faction']}, 'battle.startingCredits':{max:5000,scopes:['arsenal','faction'],cap:'startingCredits'}, 'battle.commanderDeploy':{max:1,scopes:['arsenal'],cap:'commanderDeploy'} };
export const effectTypes=Object.freeze(Object.keys(types));
const scopes=['commander','arsenal','faction'];
const bucketFor=scope=>scope==='faction'?'factions':'actors';
const rankOf=(a,nid)=>a.ranks[nid]??0;
const blank=()=>({points:0,ranks:{}});
const entry=(s,scope,ownerId)=>s[bucketFor(scope)][ownerId]??blank();
const prerequisite=r=>typeof r==='string'?{id:r,rank:1}:r;
export function validateCatalog(input){
  fields(input,['schemaVersion','id','version','trees'],['choiceGroups']);check(input.schemaVersion===2&&id(input.id)&&id(input.version)&&Array.isArray(input.trees)&&input.trees.length>0&&input.trees.length<=80,'Invalid talent catalog');
  const trees=new Map(),nodes=new Map(),groups=new Map(),groupByNode=new Map();
  function addGroup(g){check(!groups.has(g.id),'Duplicate choice group');groups.set(g.id,g);for(const nid of g.members){const a=groupByNode.get(nid)??[];a.push(g);groupByNode.set(nid,a);}}
  for(const t of input.trees){
    fields(t,['id','scope','name','nodes'],['arsenal','layout','requiresPreviousTier']);check(id(t.id)&&!trees.has(t.id)&&scopes.includes(t.scope)&&labels(t.name)&&Array.isArray(t.nodes)&&t.nodes.length>0&&t.nodes.length<=200,'Invalid talent tree');
    check(t.scope==='arsenal'?id(t.arsenal):t.arsenal===undefined,'Invalid arsenal scope');const layout=t.layout??'tiered';check(['tiered','row-choice'].includes(layout)&&(t.requiresPreviousTier===undefined||typeof t.requiresPreviousTier==='boolean'),'Invalid tree layout');
    trees.set(t.id,{...t,layout});const cells=new Set(),rows=new Map();
    for(const n of t.nodes){
      fields(n,['id','name','description','cost','requires','effects'],['maxRank','tier','column','minTreePoints']);
      const maxRank=n.maxRank??1,tier=n.tier??0,column=n.column??0,minTreePoints=n.minTreePoints??0;
      check(id(n.id)&&!nodes.has(n.id)&&labels(n.name)&&labels(n.description)&&integer(n.cost,1,1000)&&integer(maxRank,1,20)&&integer(tier,0,99)&&integer(column,0,15)&&integer(minTreePoints,0,1000000)&&Array.isArray(n.requires)&&n.requires.length<=32&&Array.isArray(n.effects)&&n.effects.length>0&&n.effects.length<=16,'Invalid talent node');
      const req=n.requires.map(r=>{if(typeof r!=='string')fields(r,['id','rank']);const p=prerequisite(r);check(id(p.id)&&integer(p.rank,1,20),'Invalid prerequisite');return p;});check(new Set(req.map(r=>r.id)).size===req.length,'Duplicate prerequisite');
      const cell=tier+':'+column;check(!cells.has(cell),'Overlapping talent positions');cells.add(cell);
      for(const e of n.effects){fields(e,['type','value']);const spec=own(types,e.type)&&types[e.type];check(spec&&spec.scopes.includes(t.scope)&&integer(e.value,1,spec.max),'Invalid effect or scope');}
      nodes.set(n.id,{...n,maxRank,tier,column,minTreePoints,requires:req,treeId:t.id,scope:t.scope,arsenal:t.arsenal});const row=rows.get(tier)??[];row.push(n.id);rows.set(tier,row);
    }
    if(layout==='row-choice')for(const [tier,members] of rows)if(members.length>1)addGroup({id:`@row:${t.id}:${tier}`,members,kind:'row'});
  }
  const explicit=input.choiceGroups??[];check(Array.isArray(explicit)&&explicit.length<=400,'Invalid choice groups');
  for(const g of explicit){fields(g,['id','members']);check(id(g.id)&&Array.isArray(g.members)&&g.members.length>=2&&g.members.length<=200&&new Set(g.members).size===g.members.length&&g.members.every(k=>nodes.has(k)),'Invalid choice group');check(new Set(g.members.map(k=>bucketFor(nodes.get(k).scope))).size===1,'Choice group cannot cross research owners');addGroup({...g,kind:'explicit'});}
  const seen=new Set(),visiting=new Set(),ancestors=new Map();
  function visit(n){if(seen.has(n.id))return ancestors.get(n.id);check(!visiting.has(n.id),'Cyclic talent prerequisites');visiting.add(n.id);const inherited=new Set([n.id]);for(const r of n.requires){const p=nodes.get(r.id);check(p&&r.rank<=p.maxRank&&p.scope===n.scope&&(n.scope!=='arsenal'||p.arsenal===n.arsenal||p.arsenal==='general'),'Invalid prerequisite scope or rank');for(const a of visit(p))inherited.add(a);}visiting.delete(n.id);seen.add(n.id);ancestors.set(n.id,inherited);return inherited;}
  for(const n of nodes.values()){
    const inherited=visit(n);for(const g of groups.values())check(g.members.filter(x=>inherited.has(x)).length<=1,'Mutually exclusive prerequisites');
    const lower=[...nodes.values()].filter(x=>x.treeId===n.treeId&&x.tier<n.tier);check(n.minTreePoints<=lower.reduce((sum,x)=>sum+x.cost*x.maxRank,0),'Unreachable tier points');
  }
  return {catalog:copy(input),nodes,trees,groups,groupByNode};
}
export function newResearchState(catalog){const c=validateCatalog(catalog).catalog;return {schemaVersion:2,catalogId:c.id,catalogVersion:c.version,revision:0,actors:{},factions:{},receipts:{}};}
function structuralStatus(c,a,n){
  if(!n.requires.every(r=>rankOf(a,r.id)>=r.rank))return {status:'prerequisite'};
  const lower=[...c.nodes.values()].filter(x=>x.treeId===n.treeId&&x.tier<n.tier);
  const spent=lower.reduce((sum,x)=>sum+rankOf(a,x.id)*x.cost,0);
  if(spent<n.minTreePoints)return {status:'tier',spent,required:n.minTreePoints};
  if(c.trees.get(n.treeId).requiresPreviousTier&&lower.length){const prev=Math.max(...lower.map(x=>x.tier));if(!lower.some(x=>x.tier===prev&&rankOf(a,x.id)>0))return {status:'previous-tier'};}
  const blockers=[...new Set((c.groupByNode.get(n.id)??[]).flatMap(g=>g.members.filter(x=>x!==n.id&&rankOf(a,x)>0)))].sort();
  if(blockers.length)return {status:'exclusive',blockers};return {status:'available'};
}
export function validateState(catalog,state){
  const c=validateCatalog(catalog);fields(state,['schemaVersion','catalogId','catalogVersion','revision','actors','factions','receipts']);check(state.schemaVersion===2&&state.catalogId===c.catalog.id&&state.catalogVersion===c.catalog.version&&integer(state.revision,0,1e9),'Talent state/catalog mismatch');
  for(const bucket of ['actors','factions']){check(rec(state[bucket]),'Invalid research owner bucket');for(const [key,a] of Object.entries(state[bucket])){check(id(key),'Invalid owner');fields(a,['points','ranks']);check(integer(a.points,0,1e9)&&rec(a.ranks),'Invalid owner research');for(const [nid,rank] of Object.entries(a.ranks)){const n=c.nodes.get(nid);check(n&&bucketFor(n.scope)===bucket&&integer(rank,1,n.maxRank),'Invalid saved rank');check(structuralStatus(c,a,n).status==='available','Invalid saved prerequisites, tier or exclusivity');}}}
  check(rec(state.receipts),'Invalid receipts');for(const [key,v] of Object.entries(state.receipts)){check(id(key)&&typeof v==='string'&&v.length<=350,'Invalid receipt');}return c;
}
// Explicit v1->v2 migration. Only rank 1 of an existing node may be preserved;
// callers must pin the source catalog digest before invoking this function.
export function migrateV1Research(oldCatalog,catalog,state){
  const old=validateLegacyState(oldCatalog,state),c=validateCatalog(catalog);check(old.catalog.id===c.catalog.id,'Migration catalog mismatch');
  const next=copy(state);next.schemaVersion=2;next.catalogVersion=c.catalog.version;next.revision++;
  for(const bucket of ['actors','factions'])for(const a of Object.values(next[bucket])){a.ranks={};for(const nid of a.unlocked){const prior=old.nodes.get(nid),n=c.nodes.get(nid);check(n&&n.scope===prior.scope&&n.arsenal===prior.arsenal&&n.cost===prior.cost&&JSON.stringify(n.effects)===JSON.stringify(prior.effects),'Migration would alter existing research');a.ranks[nid]=1;}delete a.unlocked;}
  validateState(catalog,next);return next;
}
function transact(catalog,state,receiptId,receipt,change){validateState(catalog,state);check(id(receiptId),'Invalid receipt ID');const signature=JSON.stringify(receipt);if(own(state.receipts,receiptId)){check(state.receipts[receiptId]===signature,'Conflicting receipt');return state;}const next=copy(state);change(next);next.receipts[receiptId]=signature;next.revision++;validateState(catalog,next);return next;}
export function grantResearch(catalog,state,{ownerType,ownerId,points,eventId}){
  check(['actor','faction'].includes(ownerType)&&id(ownerId)&&integer(points,1,100000),'Invalid research award');const bucket=ownerType==='actor'?'actors':'factions';
  return transact(catalog,state,eventId,['grant',ownerType,ownerId,points],s=>{const a=s[bucket][ownerId]??blank();a.points+=points;s[bucket][ownerId]=a;});
}
export function availableNode(catalog,state,{actorId,factionId,nodeId,capabilities=[]}){
  const c=validateState(catalog,state),n=c.nodes.get(nodeId);check(n&&id(actorId)&&id(factionId),'Unknown research owner/node');const a=entry(state,n.scope,n.scope==='faction'?factionId:actorId),rank=rankOf(a,n.id),common={points:a.points,rank,maxRank:n.maxRank,cost:n.cost};
  if(rank>=n.maxRank)return {...common,status:'unlocked'};
  if(n.effects.some(x=>types[x.type].cap&&!capabilities.includes(types[x.type].cap)))return {...common,status:'unsupported'};
  const structural=structuralStatus(c,a,n);if(structural.status!=='available')return {...common,...structural};
  return {...common,status:a.points<n.cost?'insufficient':'available'};
}
export function research(catalog,state,{actorId,factionId,nodeId,requestId,targetRank,expectedRevision},authority){
  const c=validateState(catalog,state),n=c.nodes.get(nodeId);check(n&&id(actorId)&&id(factionId)&&authority?.actorId===actorId&&authority?.factionId===factionId,'Research owner not authorized');
  const requested=targetRank??(n.maxRank===1?1:null);check(integer(requested,1,n.maxRank),'Explicit targetRank required for multi-rank research');
  if(n.scope==='faction')check(id(authority.approvalId)&&authority.approvedNodeId===nodeId&&(authority.approvedRank??(n.maxRank===1?1:null))===requested,'Faction research requires an approved collective decision for this rank');
  const rid=n.scope==='faction'?authority.approvalId:requestId,ownerId=n.scope==='faction'?factionId:actorId;
  // Preserve legacy rank-1 receipts; each higher rank has its own signature.
  const receipt=['research',ownerId,nodeId,...(requested===1?[]:[requested])];
  return transact(catalog,state,rid,receipt,s=>{
    if(expectedRevision!==undefined)check(expectedRevision===s.revision,'Stale research revision');
    const availability=availableNode(catalog,s,{actorId,factionId,nodeId,capabilities:authority.capabilities??[]});check(availability.status==='available','Research not available: '+availability.status);check(availability.rank+1===requested,'Stale or skipped target rank');const a=entry(s,n.scope,ownerId);a.points-=n.cost;a.ranks[nodeId]=requested;s[bucketFor(n.scope)][ownerId]=a;
  });
}
// Full-account reset only. A faction reset must have a distinct collective
// approval bound to the target faction and the exact observed revision.
// No per-tree/node reset: personal dependency and exclusion graph stays atomic.
export function resetResearch(catalog,state,{actorId,factionId,ownerType,requestId,expectedRevision},authority){
  const c=validateState(catalog,state);
  check(id(actorId)&&id(factionId)&&authority?.actorId===actorId&&authority?.factionId===factionId,'Reset owner not authorized');
  check(['actor','faction'].includes(ownerType)&&id(requestId)&&integer(expectedRevision,0,1e9),'Invalid research reset');
  const faction=ownerType==='faction',ownerId=faction?factionId:actorId,bucket=faction?'factions':'actors';
  if(faction)check(id(authority.approvalId)&&authority.approvedAction==='resetResearch'&&authority.approvedOwnerId===ownerId&&authority.approvedRevision===expectedRevision,'Faction reset requires an approved collective decision for this revision');
  const rid=faction?authority.approvalId:requestId;
  return transact(catalog,state,rid,['resetResearch',ownerType,ownerId,expectedRevision],s=>{
    check(s.revision===expectedRevision,'Stale research revision');
    const a=s[bucket][ownerId];check(a&&Object.keys(a.ranks).length>0,'No research to reset');
    const refund=Object.entries(a.ranks).reduce((sum,[nid,rank])=>sum+c.nodes.get(nid).cost*rank,0);
    check(integer(a.points+refund,0,1e9),'Research refund exceeds point limit');
    a.points+=refund;a.ranks={};
    // Receipts, other owners and all previous battle snapshots remain intact.
  });
}
export function resolveTalents(catalog,state,{actorId,factionId,arsenal,capabilities=[]}){
  const c=validateState(catalog,state);check(id(actorId)&&id(factionId)&&id(arsenal),'Invalid battle context');const active=[],inactive=[],activeRanks={},inactiveRanks={},effects={};
  for(const [nid,rank] of Object.entries({...entry(state,'commander',actorId).ranks,...entry(state,'faction',factionId).ranks}).sort(([a],[b])=>a.localeCompare(b))){
    const n=c.nodes.get(nid);if(n.scope==='arsenal'&&n.arsenal!=='general'&&n.arsenal!==arsenal)continue;
    if(n.effects.some(e=>types[e.type].cap&&!capabilities.includes(types[e.type].cap))){inactive.push(nid);inactiveRanks[nid]=rank;continue;}
    active.push(nid);activeRanks[nid]=rank;for(const e of n.effects)effects[e.type]=Math.min(types[e.type].max,(effects[e.type]??0)+e.value*rank);
  }
  return {active,inactive,activeRanks,inactiveRanks,effects:Object.fromEntries(Object.entries(effects).sort(([a],[b])=>a.localeCompare(b)))};
}
