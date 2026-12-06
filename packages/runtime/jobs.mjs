import {mkdirSync,existsSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {join,resolve,isAbsolute} from 'node:path';
import {localSaveStore} from '../core/index.mjs';
import {requireThat as check,shape,id,text,clone,digest,own} from '../core/model.mjs';
const active=b=>['issued','running'].includes(b.status);
const msg=e=>String(e?.message??e).slice(0,1500);
const stamp=()=>new Date().toISOString();
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
function alive(pid){
 if(!Number.isSafeInteger(pid)||pid<=0)return false;
 try{process.kill(pid,0);return true}catch(e){return e.code!=='ESRCH'}
}
export class BattleJobs{
 #adapter;
 #root;#session;#store;#settings;#jobs=new Map();#probe=null;#closing=false;
 constructor({dataDir,session,adapter}){
  this.#adapter=adapter;
  this.#root=resolve(dataDir,adapter.storageKey+'-battles');mkdirSync(this.#root,{recursive:true});
  this.#session=session;
  this.#store=localSaveStore(resolve(dataDir,adapter.storageKey+'-settings.json'),{maxBytes:16384});
  this.#settings=adapter.validateSettings(this.#store.read()??adapter.defaults)
 }
 settings(){return clone(this.#settings)}
 configured(){return this.#adapter.configured(this.#settings)}
 configure(s){
  check(!this.#closing&&!this.#jobs.size&&!this.#probe,'Tactical operation in progress','CONFLICT');
  const next=this.#adapter.validateSettings(s);this.#store.persist(next);this.#settings=next;return this.settings()
 }
 async probe(){
  check(!this.#closing&&!this.#jobs.size&&!this.#probe&&!this.#orphanAlive()&&this.configured(),'Configure the tactical environment or wait for active operation','CONFLICT');
  const controller=new AbortController();this.#probe=controller;
  let dir;
  try{dir=mkdtempSync(join(this.#root,'probe-'));return await this.#adapter.probe(this.#settings,dir,{signal:controller.signal})}
  catch(e){check(false,msg(e),'CONFLICT')}
  finally{if(dir)rmSync(dir,{recursive:true,force:true});this.#probe=null}
 }
 #orphanAlive(){
  for(const c of readdirSync(this.#root,{withFileTypes:true})){
   if(!c.isDirectory()||!uuid(c.name))continue;
   for(const b of readdirSync(join(this.#root,c.name),{withFileTypes:true})){
    if(!b.isDirectory()||!id(b.name))continue;
    const j=this.#journal(c.name,b.name).read();
    if(j&&alive(j.pid))return true
   }
  }
  return false
 }
 #path(c,b){
  check(uuid(c)&&id(b),'Invalid launch identity');
  return join(this.#root,c,b)
 }
 #journal(c,b){return localSaveStore(join(this.#path(c,b),'job.json'),{maxBytes:256*1024})}
 #read(c,b,d){
  const j=this.#journal(c,b).read();
  if(j)check(j.schemaVersion===1&&j.campaignId===c&&j.battleId===b&&j.requestDigest===d,'Launch journal identity mismatch','CONFLICT');
  return j
 }
 #summary(j,live){
  if(!j)return null;
  return {battleId:j.battleId,phase:j.phase,live,error:j.error??null,result:j.decision??null,launch:j.launch?.summary?clone(j.launch.summary):null,processMayBeAlive:!live&&alive(j.pid)}
 }
 status(v){
  const b=v.view.activeBattles.find(x=>x.request.source==='external'&&this.owns(x.request));
  // No filesystem paths, executable arguments or raw enemy state in a view.
  let job=null;
  if(b){
   const j=this.#read(v.save.id,b.id,b.requestDigest);
   job=this.#summary(j,this.#jobs.has(v.save.id))
  }
  const latest=this.#session.latestExternalBattle(v.save.id,this.#adapter.id);
  const lastResult=latest&&!active(latest)?this.#summary(this.#read(v.save.id,latest.id,latest.requestDigest),false):null;
  const missionIds=this.#session.externalMissionIds(v.save.id,v.view,this.#adapter.id,this.#adapter.supportsRequest);
  return {configured:this.configured(),missionIds,guestLimits:Object.fromEntries(missionIds.map(k=>[k,this.#session.executionPlan(v.save.id,k,this.#adapter.id,0,v.view)?.maxGuests??0])),job,lastResult}
 }
 owns(request){return request.execution?request.execution.backendId===this.#adapter.id:this.#adapter.supportsRequest(request)}
 descriptor(){const {id,label,version,fields}=this.#adapter;return {id,label,version,fields,configured:this.configured(),settings:this.settings()}}
 view(v){return {...v,[this.#adapter.id==='vera20k'?'vera':this.#adapter.id]:this.status(v)}}
 claim(body){
  check(!this.#closing&&!this.#probe&&this.configured()&&!this.#jobs.size,'Configure the tactical environment or finish current launch','CONFLICT');
  return this.view(this.#session.claimExternal(body,this.#adapter.id,this.#adapter.supportsRequest))
 }
 start(body){
  shape(body,['campaignId','battleId'],['expectedRoster']);
  const c=body.campaignId,b=this.#session.externalBattle(c,body.battleId);
  check(this.owns(b.request),'Battle belongs to another backend','FORBIDDEN');
  if(own(body,'expectedRoster'))check(Array.isArray(body.expectedRoster)&&digest(body.expectedRoster)===digest(b.request.teammates),'Frozen invitation roster mismatch','CONFLICT');
  if(this.#jobs.has(c)){
   check(this.#jobs.get(c).battleId===b.id,'Different launch in progress','CONFLICT');return this.view(this.#session.view(c))
  }
  check(!this.#closing&&!this.#probe&&!this.#jobs.size&&!this.#orphanAlive()&&this.configured(),'Tactical environment unavailable or previous game still running','CONFLICT');
  check(b.status==='issued'&&this.#adapter.supportsRequest(b.request),'Battle cannot start','CONFLICT');
  const dir=this.#path(c,b.id);
  check(!existsSync(dir),'Existing launch journal; use recovery, do not relaunch','CONFLICT');
  mkdirSync(join(this.#root,c),{recursive:true});mkdirSync(dir);
  const journal=this.#journal(c,b.id),j={schemaVersion:1,campaignId:c,battleId:b.id,requestDigest:b.requestDigest,phase:'preparing',pid:null,decision:null,error:null,updatedAt:stamp()};
  journal.persist(j);
  const task={battleId:b.id,controller:new AbortController(),child:null,promise:null};
  this.#jobs.set(c,task);
  const update=patch=>{const next={...j,...patch,updatedAt:stamp()};journal.persist(next);Object.assign(j,next)};
  task.promise=this.#run(b,dir,task,update).catch(e=>{
   // If either persistence or settlement failed, retain durable evidence;
   // recovery may retry it. Never turn a valid win into a second loss.
   try{update({error:msg(e)})}catch{}
   console.error('Tactical job requires recovery:',msg(e))
  }).finally(()=>this.#jobs.delete(c));
  return this.view(this.#session.view(c))
 }
 async #run(b,dir,task,update){
  const c=b.request.campaignId,d=b.requestDigest;
  let decision,committed=false;
  try{
   const prepared=await this.#adapter.prepare(this.#settings,b,dir,{signal:task.controller.signal});
   check(!task.controller.signal.aborted&&!this.#closing,'Launch canceled before start','CONFLICT');
   update({phase:'committing',launch:prepared.manifest??null});
   // Kernel saves the running deployment synchronously before spawn.
   this.#session.externalStart(c,b.id,d);committed=true;
   update({phase:'committed'});
   decision=await this.#adapter.execute(prepared,{onChild:child=>{task.child=child},onSpawn:pid=>update({phase:'running',pid})})
  }catch(e){
   // A failed exec/preflight is not a played loss. After the OS has launched
   // the game, a missing/corrupt result or forced termination is a forfeit.
   decision={outcome:committed&&e.processStarted?'loss':null,status:'error',reason:msg(e)}
  }
  update({phase:'decided',pid:null,decision});
  this.#session.externalResolve(c,b.id,d,decision.outcome);
  update({phase:'done'})
 }
 recover(body){
  shape(body,['campaignId','battleId','confirmClosed']);
  check(body.confirmClosed===true,'Confirm the previous game has closed');
  const c=body.campaignId,b=this.#session.externalBattle(c,body.battleId);
  check(this.owns(b.request),'Battle belongs to another backend','FORBIDDEN');
  check(!this.#jobs.size&&!this.#probe&&!this.#closing,'A real launch is still active','CONFLICT');
  const j=this.#read(c,b.id,b.requestDigest);
  check(!j||!alive(j.pid),'Previous game process may still be running','CONFLICT');
  if(!active(b))return this.view(this.#session.view(c));
  // A persisted decision can be replayed; do not trust a loose result file
  // without the exit status observed by the original process owner.
  const decision=j?.decision??{outcome:b.status==='running'?'loss':null,status:'recovered-interruption',reason:'Previous launch was interrupted; no verified result'};
  const next={...(j??{schemaVersion:1,campaignId:c,battleId:b.id,requestDigest:b.requestDigest}),phase:'decided',pid:null,decision,error:null,updatedAt:stamp()};
  this.#journal(c,b.id).persist(next);
  const v=this.#session.externalResolve(c,b.id,b.requestDigest,decision.outcome);
  this.#journal(c,b.id).persist({...next,phase:'done',updatedAt:stamp()});
  return this.view(v)
 }
 async shutdown(){
  this.#closing=true;this.#probe?.abort();
  const jobs=[...this.#jobs.values()];
  for(const task of jobs){task.controller.abort();task.child?.kill()}
  await Promise.allSettled(jobs.map(t=>t.promise))
 }
}
