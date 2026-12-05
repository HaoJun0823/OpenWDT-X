// Data-driven research domain. No dependency on a tactical backend or the world UI.
// Host supplies authenticated actors, faction membership, approvals and reward events.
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
export function validateCatalog(input){
  fields(input,['schemaVersion','id','version','trees']);check(input.schemaVersion===1&&id(input.id)&&id(input.version)&&Array.isArray(input.trees)&&input.trees.length>0&&input.trees.length<=80,'Invalid talent catalog');
  const trees=new Map(),nodes=new Map();
  for(const t of input.trees){
    fields(t,['id','scope','name','nodes'],['arsenal']);check(id(t.id)&&!trees.has(t.id)&&scopes.includes(t.scope)&&labels(t.name)&&Array.isArray(t.nodes)&&t.nodes.length>0&&t.nodes.length<=200,'Invalid talent tree');
    check(t.scope==='arsenal'?id(t.arsenal):t.arsenal===undefined,'Invalid arsenal scope');trees.set(t.id,t);
    for(const n of t.nodes){
      fields(n,['id','name','description','cost','requires','effects']);check(id(n.id)&&!nodes.has(n.id)&&labels(n.name)&&labels(n.description)&&integer(n.cost,1,1000)&&Array.isArray(n.requires)&&n.requires.length<=32&&new Set(n.requires).size===n.requires.length&&n.requires.every(id)&&Array.isArray(n.effects)&&n.effects.length>0&&n.effects.length<=16,'Invalid talent node');
      for(const e of n.effects){fields(e,['type','value']);const spec=own(types,e.type)&&types[e.type];check(spec&&spec.scopes.includes(t.scope)&&integer(e.value,1,spec.max),'Invalid effect or scope');}
      nodes.set(n.id,{...n,treeId:t.id,scope:t.scope,arsenal:t.arsenal});
    }
  }
  const seen=new Set(),visiting=new Set();
  function visit(n){if(seen.has(n.id))return;check(!visiting.has(n.id),'Cyclic talent prerequisites');visiting.add(n.id);for(const r of n.requires){const p=nodes.get(r);check(p&&p.scope===n.scope&&(n.scope!=='arsenal'||p.arsenal===n.arsenal||p.arsenal==='general'),'Invalid prerequisite scope');visit(p);}visiting.delete(n.id);seen.add(n.id);}
  for(const n of nodes.values())visit(n);
  return {catalog:copy(input),nodes,trees};
}
export function newResearchState(catalog){const c=validateCatalog(catalog).catalog;return {schemaVersion:1,catalogId:c.id,catalogVersion:c.version,revision:0,actors:{},factions:{},receipts:{}};}
const bucketFor=(scope)=>scope==='faction'?'factions':'actors';
const entry=(s,scope,ownerId)=>s[bucketFor(scope)][ownerId]??{points:0,unlocked:[]};
export function validateState(catalog,state){
  const c=validateCatalog(catalog);fields(state,['schemaVersion','catalogId','catalogVersion','revision','actors','factions','receipts']);check(state.schemaVersion===1&&state.catalogId===c.catalog.id&&state.catalogVersion===c.catalog.version&&integer(state.revision,0,1e9),'Talent state/catalog mismatch');
  for(const [bucket,kind] of [['actors','actor'],['factions','faction']]){check(rec(state[bucket]),'Invalid research owner bucket');for(const [key,a] of Object.entries(state[bucket])){check(id(key),'Invalid owner');fields(a,['points','unlocked']);check(integer(a.points,0,1e9)&&Array.isArray(a.unlocked)&&a.unlocked.length===new Set(a.unlocked).size,'Invalid owner research');for(const nid of a.unlocked){const n=c.nodes.get(nid);check(n&&(kind==='faction'?n.scope==='faction':n.scope!=='faction')&&n.requires.every(r=>a.unlocked.includes(r)),'Invalid saved unlock');}}}
  check(rec(state.receipts),'Invalid receipts');for(const [key,v] of Object.entries(state.receipts)){check(id(key)&&typeof v==='string'&&v.length<=350,'Invalid receipt');}return c;
}
function transact(catalog,state,receiptId,receipt,change){validateState(catalog,state);check(id(receiptId),'Invalid receipt ID');const signature=JSON.stringify(receipt);if(own(state.receipts,receiptId)){check(state.receipts[receiptId]===signature,'Conflicting receipt');return state;}const next=copy(state);change(next);next.receipts[receiptId]=signature;next.revision++;validateState(catalog,next);return next;}
export function grantResearch(catalog,state,{ownerType,ownerId,points,eventId}){
  // Only trusted settlement/milestone event handlers may call this, never raw UI requests.
  check(['actor','faction'].includes(ownerType)&&id(ownerId)&&integer(points,1,100000),'Invalid research award');const bucket=ownerType==='actor'?'actors':'factions';
  return transact(catalog,state,eventId,['grant',ownerType,ownerId,points],s=>{const a=s[bucket][ownerId]??{points:0,unlocked:[]};a.points+=points;s[bucket][ownerId]=a;});
}
export function availableNode(catalog,state,{actorId,factionId,nodeId,capabilities=[]}){
  const c=validateState(catalog,state),n=c.nodes.get(nodeId);check(n&&id(actorId)&&id(factionId),'Unknown research owner/node');const e=entry(state,n.scope,n.scope==='faction'?factionId:actorId);
  if(e.unlocked.includes(n.id))return {status:'unlocked',points:e.points};
  if(n.effects.some(x=>types[x.type].cap&&!capabilities.includes(types[x.type].cap)))return {status:'unsupported',points:e.points};
  if(!n.requires.every(r=>e.unlocked.includes(r)))return {status:'prerequisite',points:e.points};
  if(e.points<n.cost)return {status:'insufficient',points:e.points};return {status:'available',points:e.points};
}
export function research(catalog,state,{actorId,factionId,nodeId,requestId},authority){
  const c=validateState(catalog,state),n=c.nodes.get(nodeId);check(n&&id(actorId)&&id(factionId)&&authority?.actorId===actorId&&authority?.factionId===factionId,'Research owner not authorized');
  if(n.scope==='faction')check(typeof authority.approvalId==='string'&&id(authority.approvalId)&&authority.approvedNodeId===nodeId,'Faction research requires an approved collective decision');
  // An approval is a single-use, node-specific decision; a faction research receipt is keyed by it.
  const rid=n.scope==='faction'?authority.approvalId:requestId;
  return transact(catalog,state,rid,['research',n.scope==='faction'?factionId:actorId,nodeId],s=>{
    check(availableNode(catalog,s,{actorId,factionId,nodeId,capabilities:authority.capabilities??[]}).status==='available','Research not available');const ownerId=n.scope==='faction'?factionId:actorId;const a=entry(s,n.scope,ownerId);a.points-=n.cost;a.unlocked.push(nodeId);a.unlocked.sort();s[bucketFor(n.scope)][ownerId]=a;
  });
}
export function resolveTalents(catalog,state,{actorId,factionId,arsenal,capabilities=[]}){
  const c=validateState(catalog,state);check(id(actorId)&&id(factionId)&&id(arsenal),'Invalid battle context');const selected=[],inactive=[],effects={};
  for(const nid of [...(state.actors[actorId]?.unlocked??[]),...(state.factions[factionId]?.unlocked??[])]){
    const n=c.nodes.get(nid);if(n.scope==='arsenal'&&n.arsenal!=='general'&&n.arsenal!==arsenal)continue;
    if(n.effects.some(e=>types[e.type].cap&&!capabilities.includes(types[e.type].cap))){inactive.push(nid);continue;}
    selected.push(nid);for(const e of n.effects)effects[e.type]=Math.min(types[e.type].max,(effects[e.type]??0)+e.value);
  }
  return {active:selected.sort(),inactive:inactive.sort(),effects:Object.fromEntries(Object.entries(effects).sort(([a],[b])=>a.localeCompare(b)))};
}
