import {randomUUID} from 'node:crypto';
import {validParts,callsignText,isPaletteHex} from '../core/identity-catalog.mjs';
import {validateCommanders,visibleCommanders} from './commanders.mjs';
import {validateTacticalPolicy,routePlan} from '../runtime/policy.mjs';
import {dispatchFeed,visibleHistory,reviewPage,campaignReport} from './review.mjs';
import {validateExperience,launchOptions,normalizeLaunch,effectivePackage,newExperience,validateExperienceSave,narrativeView,updateNarrativeFlags} from './experience.mjs';
import {earthAtlas} from './atlas.mjs';
// Local-only campaign library. The transport never accepts an operator
// principal or a filesystem path. Saves are separate from V1.
import {readdirSync,existsSync,mkdirSync,readFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,join,relative} from 'node:path';
import {WorldKernel,loadKernelPackage,localSaveStore} from '../core/index.mjs';
import {requireThat as check,shape,id,text,int,record,digest,clone,own} from '../core/model.mjs';

const actors=new Set(['actor.rename','actor.leave','actor.set_intent','faction.create','faction.set_identity','squad.recruit','squad.release','proxy.enqueue','proxy.cancel','proposal.create','proposal.vote','proposal.execute','governance.daily','invitation.accept','invitation.decline','contract.fund','contract.cancel','region.occupy','region.nickname','project.contribute','region.attack','region.scout','world.wait','battle.claim','battle.abort']);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const goodName=x=>text(x,80);
const now=()=>new Date().toISOString();
const safeJson=(root,name)=>{
 const path=realpathSync(join(root,name)),rel=relative(root,path);
 check(!rel.startsWith('..')&&statSync(path).size<=16*1024*1024,'Invalid package metadata');
 return JSON.parse(readFileSync(path,'utf8'))
};
function readLocalPack(folder,packageId,atlasRoot){
   const presentation=safeJson(folder,'presentation.json');
   shape(presentation,['title','description','playerActorId','objectives','edition'],['layout','atlasId','focusRegionId','initialZoom','missionTitles','tutorial','regionNames','locations']);
   check(own(presentation,'layout')!==own(presentation,'atlasId'),'Choose a layout or shared atlas');
   const atlas=presentation.atlasId===undefined?null:(check(presentation.atlasId==='earth','Unknown shared atlas'),earthAtlas(atlasRoot));
   const pack=loadKernelPackage(folder,atlas?atlas.map:safeJson(folder,'map.json'));
   const d=pack.definition,regions=new Set(pack.map.regions.map(r=>r.id));
   check(pack.manifest.id===packageId&&d.strategic&&d.config.mode==='solo'&&d.initial.actors.filter(a=>a.kind==='human').length===1&&d.initial.actors.some(a=>a.id===presentation.playerActorId&&a.kind==='human'),'Requires one local human and strategic solo package');
   check(['development','official','community','tutorial'].includes(presentation.edition),'Invalid edition');
   for(const k of ['title','description']){shape(presentation[k],['zh-CN','en']);check(Object.values(presentation[k]).every(v=>text(v,k==='title'?100:500)),'Invalid presentation text')}
   if(own(presentation,'locations')){const seen=new Set();check(Array.isArray(presentation.locations)&&presentation.locations.length<=256,'Invalid strategic locations');for(const x of presentation.locations){shape(x,['id','regionId','name','kind']);check(id(x.id)&&!seen.has(x.id)&&regions.has(x.regionId)&&['city','site'].includes(x.kind),'Invalid strategic location');seen.add(x.id);shape(x.name,['zh-CN','en']);check(Object.values(x.name).every(v=>text(v,100)),'Invalid strategic location name')}}
   if(own(presentation,'regionNames')){
    const names=presentation.regionNames;
    check(record(names)&&Object.keys(names).length<=regions.size,'Invalid authored region names');
    for(const [k,v] of Object.entries(names)){check(regions.has(k),'Unknown authored region');shape(v,['zh-CN','en']);check(Object.values(v).every(t=>text(t,80)),'Invalid region name')}
   }
   if(own(presentation,'missionTitles')){
    const titles=presentation.missionTitles;
    check(record(titles)&&Object.keys(titles).length<=128,'Invalid public mission titles');
    for(const [k,v] of Object.entries(titles)){check(id(k),'Invalid mission title ID');shape(v,['zh-CN','en']);check(Object.values(v).every(t=>text(t,100)),'Invalid mission title text')}
   }
   check((presentation.edition==='tutorial')===own(presentation,'tutorial'),'Tutorial edition requires public lesson metadata');
   if(presentation.tutorial){
    const t=presentation.tutorial;shape(t,['steps']);
    check(Array.isArray(t.steps)&&t.steps.length>=1&&t.steps.length<=12&&int(d.initial.flags?.['tutorial-step'],1,t.steps.length),'Invalid tutorial steps');
    check(d.initial.camps.length===2,'Tutorial requires two initial camps');
    for(const lesson of t.steps){
     shape(lesson,['title','body','tab'],['regionId','missionId']);
     for(const k of ['title','body']){shape(lesson[k],['zh-CN','en']);check(Object.values(lesson[k]).every(v=>text(v,k==='title'?100:700)),'Invalid lesson text')}
     check(['world','squad','facilities','politics','history'].includes(lesson.tab),'Invalid lesson workspace');
     if(own(lesson,'regionId'))check(regions.has(lesson.regionId),'Invalid lesson region');
     if(own(lesson,'missionId'))check(id(lesson.missionId),'Invalid lesson mission');
    }
   }
   if(!atlas)check(record(presentation.layout)&&Object.keys(presentation.layout).length===regions.size&&Object.entries(presentation.layout).every(([k,v])=>regions.has(k)&&Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1000)),'Invalid map layout');
   if(own(presentation,'focusRegionId'))check(regions.has(presentation.focusRegionId),'Invalid initial map focus');
   if(own(presentation,'initialZoom'))check(typeof presentation.initialZoom==='number'&&presentation.initialZoom>=1&&presentation.initialZoom<=12,'Invalid initial zoom');
   check(Array.isArray(presentation.objectives)&&presentation.objectives.every(k=>regions.has(k)),'Invalid objectives');
   // Validate the full definition before advertising the package.
   new WorldKernel({...pack,campaignId:'catalog-check'});
   const entryPack={...pack,presentation,digest:digest(d),atlas};
   if(existsSync(join(folder,'commanders.json')))entryPack.commanders=validateCommanders(safeJson(folder,'commanders.json'),entryPack);
   if(existsSync(join(folder,'experience.json')))entryPack.experience=validateExperience(safeJson(folder,'experience.json'),entryPack);
   if(existsSync(join(folder,'tactical.json')))entryPack.tactical=validateTacticalPolicy(safeJson(folder,'tactical.json'),entryPack);
   return entryPack
}
export function readLocalCatalog(root,{atlasRoot}={}){
 const dir=realpathSync(root),result=new Map(),errors=[],revisions=new Map();
 for(const entry of readdirSync(dir,{withFileTypes:true})){
  if(!entry.isDirectory()||!id(entry.name))continue;
  try{
   const folder=realpathSync(join(dir,entry.name));
   const p=readLocalPack(folder,entry.name,atlasRoot);
   const versions=new Map([[p.manifest.packageVersion,p]]);
   const archiveDir=join(folder,'revisions');
   if(existsSync(archiveDir)){
    for(const item of readdirSync(archiveDir,{withFileTypes:true})){
     if(!item.isDirectory()||!/^\d+\.\d+\.\d+$/.test(item.name))continue;
     try{
      const archived=readLocalPack(realpathSync(join(archiveDir,item.name)),entry.name,atlasRoot);
      check(archived.manifest.packageVersion===item.name&&!versions.has(item.name),'Invalid archived package version');
      versions.set(item.name,archived)
     }catch(err){errors.push({id:entry.name+'@'+item.name,message:err.message})}
    }
   }
   result.set(entry.name,p);revisions.set(entry.name,versions);
  }catch(err){errors.push({id:entry.name,message:err.message})}
 }
 return {packages:result,revisions,errors}
}

function tutorialProgress(pack,state){
 const t=pack.presentation.tutorial;
 if(!t)return null;
 const step=state.flags['tutorial-step'];
 check(int(step,1,t.steps.length+1),'Invalid tutorial progress','INVALID_STATE');
 return {step,total:t.steps.length}
}

export class LocalSession{
 #root;#catalog;#profiles;#profileStore;#active=null;#clockMemo=null;
 constructor({dataDir,packageDir,atlasRoot}){
  this.#root=resolve(dataDir);mkdirSync(join(this.#root,'campaigns'),{recursive:true});
  this.#catalog=readLocalCatalog(packageDir,{atlasRoot});
  this.#profileStore=localSaveStore(join(this.#root,'users.json'),{maxBytes:1024*1024});
  this.#profiles=this.#profileStore.read()??{schemaVersion:1,users:[]};
  shape(this.#profiles,['schemaVersion','users']);
  check(this.#profiles.schemaVersion===1&&Array.isArray(this.#profiles.users)&&this.#profiles.users.length<=100&&new Set(this.#profiles.users.map(x=>x.id)).size===this.#profiles.users.length,'Invalid local user file','INVALID_STATE');
  for(const u of this.#profiles.users){shape(u,['id','accountId','name','callsign'],['callsignParts']);check(uuid(u.id)&&u.accountId===null&&goodName(u.name)&&goodName(u.callsign)&&(!own(u,'callsignParts')||validParts(u.callsignParts)&&u.callsign===callsignText(u.callsignParts)),'Invalid local user','INVALID_STATE')}
 }
 #user(k){const u=this.#profiles.users.find(u=>u.id===k);check(u,'Unknown user','NOT_FOUND');return u}
 #pack(k,version=null){const p=version===null?this.#catalog.packages.get(k):this.#catalog.revisions.get(k)?.get(version);check(p,'Package unavailable','NOT_FOUND');return p}
 #store(k){check(uuid(k),'Invalid save ID');return localSaveStore(join(this.#root,'campaigns',k+'.json'))}
 #read(k){
  const e=this.#store(k).read();check(e,'Save not found','NOT_FOUND');
  shape(e,['schemaVersion','id','name','packageId','packageVersion','userId','actorId','createdAt','updatedAt','state'],['experience']);
  check(e.schemaVersion===1&&e.id===k&&goodName(e.name)&&id(e.packageId)&&uuid(e.userId)&&id(e.actorId)&&text(e.packageVersion,40)&&typeof e.createdAt==='string'&&typeof e.updatedAt==='string'&&record(e.state)&&e.state.campaignId===k,'Invalid save envelope','INVALID_STATE');
  return e
 }
 #effective(e){
  const p=this.#pack(e.packageId,e.packageVersion);
  if(own(e,'experience')){validateExperienceSave(p,e.experience);return effectivePackage(p,e.experience.launch)}
  return p
 }
 #compatible(e){
  let p;try{p=this.#effective(e)}catch{return false}
  return !!p&&e.packageVersion===p.manifest.packageVersion&&e.state.contentDigest===p.digest&&e.state.mapDigest===digest(p.map)&&e.actorId===p.presentation.playerActorId&&this.#profiles.users.some(u=>u.id===e.userId)&&e.state.actors?.[e.actorId]?.kind==='human'
 }
 #summary(e){const compatible=this.#compatible(e);return {id:e.id,name:e.name,packageId:e.packageId,packageVersion:e.packageVersion,userId:e.userId,createdAt:e.createdAt,updatedAt:e.updatedAt,tick:e.state.tick,status:e.state.status,outcome:e.state.outcome,launch:compatible?(e.experience?.launch??null):null,compatible}}
 #availableToSwitch(){
  if(this.#active)check(!this.#active.kernel.playerView(this.#active.envelope.actorId).activeBattles.length,'Finish the active deployment before switching','CONFLICT')
 }
 #require(campaignId){check(this.#active&&this.#active.envelope.id===campaignId,'Campaign selection changed','CONFLICT');return this.#active}
 library(){
  const saves=[];
  for(const n of readdirSync(join(this.#root,'campaigns'))){
   if(!n.endsWith('.json')||!uuid(n.slice(0,-5)))continue;
   const k=n.slice(0,-5);
   try{saves.push(this.#summary(this.#read(k)))}catch{saves.push({id:k,name:'Unreadable save',compatible:false,corrupt:true})}
  }
  saves.sort((a,b)=>(b.updatedAt??'').localeCompare(a.updatedAt??''));
  return clone({users:this.#profiles.users,saves,packages:[...this.#catalog.packages].map(([k,p])=>({id:k,version:p.manifest.packageVersion,title:p.presentation.title,description:p.presentation.description,edition:p.presentation.edition,launchOptions:p.presentation.tutorial?null:launchOptions(p)})),packageErrors:this.#catalog.errors.map(e=>({id:e.id,message:'Package validation failed'})),activeId:this.#active?.envelope.id??null})
 }
 createUser(a){
  shape(a,['id','name','callsign'],['callsignParts']);check(uuid(a.id)&&goodName(a.name)&&goodName(a.callsign)&&(!own(a,'callsignParts')||validParts(a.callsignParts)&&a.callsign===callsignText(a.callsignParts)),'Invalid user');
  const existing=this.#profiles.users.find(u=>u.id===a.id);
  if(existing){check(existing.name===a.name.trim()&&existing.callsign===a.callsign.trim()&&digest(existing.callsignParts??null)===digest(a.callsignParts??null),'User ID conflict','CONFLICT');return clone(existing)}
  check(this.#profiles.users.length<100,'User capacity reached');
  const user={id:a.id,accountId:null,name:a.name.trim(),callsign:a.callsign.trim(),...(a.callsignParts?{callsignParts:clone(a.callsignParts)}:{})},next={schemaVersion:1,users:[...this.#profiles.users,user]};
  this.#profileStore.persist(next);this.#profiles=next;return clone(user)
 }
 create(a){
  shape(a,['id','name','userId','packageId'],['launch']);check(uuid(a.id)&&goodName(a.name),'Invalid campaign creation');
  this.#availableToSwitch();
  const original=this.#pack(a.packageId),u=this.#user(a.userId),store=this.#store(a.id);
  check(!original.presentation.tutorial||!own(a,'launch'),'Tutorial uses fixed launch settings');
  const launch=own(a,'launch')?normalizeLaunch(original,a.launch):null,p=effectivePackage(original,launch);
  if(existsSync(join(this.#root,'campaigns',a.id+'.json'))){
   const e=this.#read(a.id);check(e.name===a.name.trim()&&e.userId===a.userId&&e.packageId===a.packageId&&digest(e.experience?.launch??null)===digest(launch),'Save ID conflict','CONFLICT');return this.load(a.id)
  }
  const e={schemaVersion:1,id:a.id,name:a.name.trim(),packageId:p.manifest.id,packageVersion:p.manifest.packageVersion,userId:u.id,actorId:p.presentation.playerActorId,createdAt:now(),updatedAt:now(),state:null,...(p.experience?{experience:newExperience(p,launch)}:{})};
  let committed=false;
  const persist=state=>{const next={...e,updatedAt:now(),state};if(committed)store.persist(next);Object.assign(e,next)};
  const kernel=new WorldKernel({...p,campaignId:e.id,persist});
  kernel.playerDispatch({id:'local-initialize-name',type:'actor.rename',args:{actorId:e.actorId,name:u.name,callsign:u.callsign,...(u.callsignParts?{callsignParts:clone(u.callsignParts)}:{})}},e.actorId);
  store.persist(e);committed=true;this.#active={kernel,envelope:e,pack:p};return this.view(e.id)
 }
 load(k){
  if(this.#active?.envelope.id===k)return this.view(k);
  this.#availableToSwitch();
  const e=this.#read(k);check(this.#compatible(e),'Save package/version unavailable','CONFLICT');
  const pack=this.#effective(e),store=this.#store(k);
  const kernel=new WorldKernel({...pack,campaignId:k,saved:e.state,persist:state=>{const next={...e,state,updatedAt:now()};store.persist(next);Object.assign(e,next)}});
  this.#active={kernel,envelope:e,pack};return this.view(k)
 }
 clockInfo(){
  if(!this.#active)return {campaignId:null,revision:null,eligible:false,realtime:false,hold:'no-campaign'};
  const {kernel,envelope:e,pack}=this.#active,state=e.state;
  const memo=this.#clockMemo;
  if(!memo||memo.id!==e.id||memo.revision!==state.revision||memo.experience!==e.experience){
   const rows=visibleHistory(kernel,e.actorId,pack),n=narrativeView(pack,kernel,e,rows);
   this.#clockMemo={id:e.id,revision:state.revision,experience:e.experience,story:!!n?.records.some(r=>r.channel==='dialog'&&!r.acknowledged)}
  }
  const eligible=!pack.presentation.tutorial&&state.mode==='solo';
  const busyBattle=Object.values(state.war.battles).some(b=>['issued','running'].includes(b.status)&&b.actorId===e.actorId);
  const migrationBlocked=!state.war.realtime&&(busyBattle||state.war.pendingAdvance);
  const externalBattle=Object.values(state.war.battles).some(b=>b.actorId===e.actorId&&b.source==='external'&&['issued','running'].includes(b.status));
  const hold=!eligible?'guided-training':state.status!=='active'?'finished':state.actors[e.actorId].status==='out'?'commander-out':migrationBlocked?'legacy-deployment':externalBattle?'tactical-battle':state.war.paused?'kernel-paused':this.#clockMemo.story?'story':null;
  return {campaignId:e.id,revision:state.revision,tick:state.tick,...(pack.definition.config.calendar?{calendar:{...pack.definition.config.calendar,hour:state.calendarHour}}:{}),eligible,realtime:!!state.war.realtime,hold}
 }
 enableRealtime(k){
  const {kernel,envelope:e,pack}=this.#require(k);
  check(!pack.presentation.tutorial&&e.state.mode==='solo','Guided training retains its authored clock','FORBIDDEN');
  if(!e.state.war.realtime)kernel.dispatch({id:'local-clock-realtime-v1',type:'world.realtime',args:{}},{kind:'operator'});
  if(e.state.war.paused)kernel.dispatch({id:randomUUID(),type:'world.resume',args:{}},{kind:'operator'});
  return this.clockInfo()
 }
 clockStep(k,type){
  const {kernel,envelope:e,pack}=this.#require(k),info=this.clockInfo();
  if(!info.realtime||info.hold)return false;
  check(['world.advance','world.pulse','world.hour'].includes(type),'Invalid runtime step');
  if(type==='world.pulse'){
   const summary=e.state.director?.lastSummary;
   if(!summary||summary.autonomous+summary.proxy>=pack.definition.war.limits.simulationsPerTick)return false
  }
  const r=kernel.dispatch({id:randomUUID(),type,args:type==='world.advance'?{ticks:1}:{}},{kind:'operator'});
  return type==='world.advance'||r.value===true
 }
 view(k){
  const {kernel,envelope:e,pack}=this.#require(k);
  const rows=visibleHistory(kernel,e.actorId,pack);
  const tutorial=tutorialProgress(pack,e.state),view=kernel.playerView(e.actorId);
  return {...(tutorial?{tutorial}:{}),save:this.#summary(e),presentation:clone(pack.presentation),map:clone(pack.map),view,npcs:visibleCommanders(pack,view),history:{items:rows.slice(0,500),next:rows.length>500?rows[499].sequence:null},recentHistory:reviewPage(rows,{limit:6}).items,dispatches:dispatchFeed(rows),experience:narrativeView(pack,kernel,e,rows)}
 }
 // Inspect the saved snapshot without switching active campaigns, writing
 // metadata, starting a battle, or relaxing the player history audience.
 review(k,query={},expectedRevision=null){
  const active=this.#active?.envelope.id===k?this.#active:null;
  const e=active?.envelope??this.#read(k);check(this.#compatible(e),'Save package/version unavailable','CONFLICT');
  const pack=this.#effective(e);
  const kernel=active?this.#active.kernel:new WorldKernel({...pack,campaignId:k,saved:e.state});
  const view=kernel.playerView(e.actorId);
  check(expectedRevision===null||int(expectedRevision),'Invalid review revision');
  check(expectedRevision===null||expectedRevision===view.revision,'Review snapshot changed; reload first','CONFLICT');
  const rows=visibleHistory(kernel,e.actorId,pack);
  const tutorial=tutorialProgress(pack,e.state);
  return {...(tutorial?{tutorial:{...tutorial,lessons:pack.presentation.tutorial.steps.map(x=>clone(x.title))}}:{}),save:this.#summary(e),title:clone(pack.presentation.title),report:campaignReport(view,pack.presentation),history:reviewPage(rows,query)}
 }
 atlas(k,atlasId,tileId=null){
  const {pack}=this.#require(k);
  check(pack.atlas?.id===atlasId,'Atlas not available in current campaign','NOT_FOUND');
  return tileId===null?pack.atlas.overview:pack.atlas.tile(tileId)
 }
 history(k,after=0,limit=100){const {kernel,envelope:e}=this.#require(k);return kernel.playerHistory(e.actorId,{after,limit})}
 latestExternalBattle(campaignId,backendId=null){
  const {envelope:e}=this.#require(campaignId);
  const b=Object.values(e.state.war.battles).filter(b=>b.source==='external'&&b.actorId===e.actorId&&(!backendId||(b.request.execution?.backendId??'vera20k')===backendId)).at(-1);
  return b?clone(b):null
 }
 // Server-owned routing derived from the active mission and actual opposing faction.
 executionPlan(campaignId,missionId,backendId,teammates=0,projection=null){
  const {kernel,envelope:e,pack}=this.#require(campaignId),v=projection??kernel.playerView(e.actorId);
  const m=v.missions.find(x=>x.id===missionId);
  if(!m||!v.faction||m.target.kind!=='contest'||e.state.war.missions[m.id]?.secret||!m.allowsTeammates||pack.map.regions.find(r=>r.id===m.regionId)?.domain!=='land')return null;
  const c=e.state.war.contests[m.target.contestId],enemy=e.state.factions[m.target.side==='attack'?c.defenderFactionId:c.attackerFactionId];
  return routePlan(pack.tactical,backendId,v.profiles.find(p=>p.id===v.templates.find(t=>t.id===m.templateId)?.profileId),m.target,v.faction.arsenalId,enemy.arsenalId,teammates)
 }
 externalMissionIds(campaignId,projection=null,backendId='vera20k',supports=()=>true){
  const {kernel,envelope:e}=this.#require(campaignId),v=projection??kernel.playerView(e.actorId);
  // Compute against the same authoritative snapshot, without exposing enemy state.
  return v.missions.filter(m=>{const plan=this.executionPlan(e.id,m.id,backendId,0,v);return plan&&supports({execution:plan,profile:v.profiles.find(p=>p.id===v.templates.find(t=>t.id===m.templateId)?.profileId),target:m.target,teammates:[]})}).map(m=>m.id)
 }
 claimExternal(body,backendId='vera20k',supports=()=>true){
  shape(body,['campaignId','id','battleId','missionId'],['teammates','guestIds','expectedRoster']);
  const {kernel,envelope:e}=this.#require(body.campaignId);
  check(id(body.id)&&id(body.battleId)&&id(body.missionId),'Invalid deployment IDs');
  const teammates=body.teammates??[],guestIds=body.guestIds??[];
  check(Array.isArray(teammates)&&Array.isArray(guestIds)&&teammates.length+guestIds.length<=1&&[...teammates,...guestIds].every(id),'At most one invited commander');
  if(own(body,'expectedRoster'))check(Array.isArray(body.expectedRoster)&&digest(body.expectedRoster)===digest([...teammates,...guestIds]),'Invitation roster changed; confirm deployment again','CONFLICT');
  const existing=own(e.state.war.battles,body.battleId)?e.state.war.battles[body.battleId]:null;
  if(existing)check(digest(existing.request.teammates)===digest([...teammates,...guestIds]),'Frozen invitation roster mismatch','CONFLICT');
  const plan=existing?existing.request.execution:this.executionPlan(e.id,body.missionId,backendId,teammates.length+guestIds.length);
  check(existing?existing.source==='external'&&existing.actorId===e.actorId&&existing.missionId===body.missionId&&(!existing.request.execution||existing.request.execution.backendId===backendId):!!plan,'Unsupported real battle mission','FORBIDDEN');
  if(!existing){const v=kernel.playerView(e.actorId),m=v.missions.find(x=>x.id===body.missionId),profile=v.profiles.find(p=>p.id===v.templates.find(t=>t.id===m.templateId)?.profileId);check(supports({execution:plan,profile,target:m.target,teammates:[...teammates,...guestIds]}),'Backend does not support this deployment','FORBIDDEN')}
  kernel.playerDispatch({id:body.id,type:'battle.claim',args:{actorId:e.actorId,battleId:body.battleId,missionId:body.missionId,teammates,source:'external',...(guestIds.length?{guestIds}:{}),...(plan?{execution:plan}:{})}},e.actorId);
  return this.view(e.id)
 }
 externalBattle(campaignId,battleId){
  const {kernel,envelope:e}=this.#require(campaignId),b=kernel.battle(battleId);
  check(b.source==='external'&&b.actorId===e.actorId,'External battle not owned by player','FORBIDDEN');return b
 }
 externalStart(campaignId,battleId,requestDigest){
  const {kernel,envelope:e}=this.#require(campaignId),b=this.externalBattle(campaignId,battleId);
  check(b.requestDigest===requestDigest,'Request digest mismatch','CONFLICT');
  kernel.dispatch({id:'vera-start-'+requestDigest,type:'battle.start',args:{battleId,requestDigest}},{kind:'operator'});
  return this.view(e.id)
 }
 externalResolve(campaignId,battleId,requestDigest,outcome){
  const {kernel,envelope:e}=this.#require(campaignId),b=this.externalBattle(campaignId,battleId);
  check(b.requestDigest===requestDigest,'Request digest mismatch','CONFLICT');
  if(outcome===null){
   if(['error','canceled','expired'].includes(b.status))return this.view(e.id);
   kernel.playerDispatch({id:'vera-abort-'+requestDigest,type:'battle.abort',args:{actorId:e.actorId,battleId,reason:'error'}},e.actorId)
  }else{
   check(['win','loss','draw'].includes(outcome),'Invalid trusted result');
   kernel.dispatch({id:'vera-settle-'+requestDigest,type:'battle.settle',args:{battleId,requestDigest,source:'external',outcome}},{kind:'operator'})
  }
  return this.view(e.id)
 }
 action(body){
  shape(body,['campaignId','id','type','args'],['expectedRevision']);check(id(body.id)&&record(body.args)&&typeof body.type==='string','Invalid command');
  const {kernel,envelope:e,pack}=this.#require(body.campaignId),a=clone(body.args);
  check(!own(a,'actorId'),'Actor principal is assigned by local session','FORBIDDEN');
  const external=Object.values(e.state.war.battles).find(b=>b.actorId===e.actorId&&b.source==='external'&&['issued','running'].includes(b.status));
  if(external)check(['local.news_read','local.event_ack'].includes(body.type),'Use tactical deployment controls','CONFLICT');
  if(own(body,'expectedRevision')){
   check(body.type==='world.wait'&&int(body.expectedRevision),'Revision guard is only for cycle advance');
   const current=kernel.playerView(e.actorId);
   check(current.revision===body.expectedRevision&&!current.paused&&!current.pendingAdvance&&current.status==='active'&&current.commander.status!=='out'&&!current.activeBattles.length,'World changed or deployment pending','CONFLICT')
  }
  if(body.type==='local.news_read'||body.type==='local.event_ack'){
   shape(a,['recordId']);
   const experience=updateNarrativeFlags(pack,kernel,e,a.recordId,body.type==='local.event_ack'?'acknowledge':'read');
   if(digest(experience)!==digest(e.experience??null)){
    const next={...e,experience,updatedAt:now()};this.#store(e.id).persist(next);Object.assign(e,next)
   }
  }else if(body.type==='battle.abort'&&kernel.battle(a.battleId).source==='mock'&&['running','settled'].includes(kernel.battle(a.battleId).status)){
   shape(a,['battleId','reason']);check(['canceled','error'].includes(a.reason),'Invalid abort reason');
   const b=kernel.battle(a.battleId);check(b.actorId===e.actorId,'Battle not owned','FORBIDDEN');
   kernel.dispatch({id:body.id,type:'battle.settle',args:{battleId:b.id,requestDigest:b.requestDigest,source:'mock',outcome:'loss'}},{kind:'operator'})
  }else if(actors.has(body.type)){
   if(body.type==='faction.create')check(isPaletteHex(a.color),'Select a standard palette color','INVALID_ARGUMENT');
   if(body.type==='proposal.create'&&a.action?.type==='faction.independent')check(isPaletteHex(a.action.args?.color),'Select a standard palette color','INVALID_ARGUMENT');
   check(body.type!=='battle.claim'||a.source==='mock'&&!own(a,'execution'),'Only Mock deployment is enabled','FORBIDDEN');
   kernel.playerDispatch({id:body.id,type:body.type,args:{...a,actorId:e.actorId}},e.actorId)
  }else if(body.type==='local.pause'||body.type==='local.resume'){
   shape(a,[]);
   kernel.dispatch({id:body.id,type:body.type==='local.pause'?'world.pause':'world.resume',args:{}},{kind:'operator'})
  }else if(body.type==='local.mock_start'||body.type==='local.mock_result'){
   shape(a,body.type==='local.mock_start'?['battleId']:['battleId','outcome']);
   const b=kernel.battle(a.battleId);
   check(b.actorId===e.actorId&&b.source==='mock','Mock deployment not owned by player','FORBIDDEN');
   kernel.dispatch({id:body.id,type:body.type==='local.mock_start'?'battle.start':'battle.settle',args:{battleId:b.id,requestDigest:b.requestDigest,...(body.type==='local.mock_result'?{source:'mock',outcome:a.outcome}:{})}},{kind:'operator'})
  }else check(false,'Action not available to local player','FORBIDDEN');
  // A repeated command returns the CURRENT restricted view, not its raw
  // historical internal receipt. The kernel retains exactly-once semantics.
  return this.view(e.id)
 }
}
