import {mkdirSync,existsSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {join,resolve,isAbsolute} from 'node:path';
import {localSaveStore} from '../core/index.mjs';
import {requireThat as check,shape,id,text,clone} from '../core/model.mjs';
import {probeInstallation,prepareBattle,executePrepared,supportsRequest} from '../adapters/vera20k/index.mjs';
const active=b=>['issued','running'].includes(b.status);
const msg=e=>String(e?.message??e).slice(0,1500);
const stamp=()=>new Date().toISOString();
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
function alive(pid){
 if(!Number.isSafeInteger(pid)||pid<=0)return false;
 try{process.kill(pid,0);return true}catch(e){return e.code!=='ESRCH'}
}
function validateSettings(s){
 shape(s,['vera20kPath','ra2Path']);
 for(const k of ['vera20kPath','ra2Path'])check(typeof s[k]==='string'&&(s[k]===''||text(s[k],2048)&&isAbsolute(s[k])),'Use absolute local paths');
 return clone(s)
}
export class VeraJobs{
 #root;#session;#store;#settings;#jobs=new Map();#probe=null;#closing=false;
 constructor({dataDir,session}){
  this.#root=resolve(dataDir,'vera20k-battles');mkdirSync(this.#root,{recursive:true});
  this.#session=session;
  this.#store=localSaveStore(resolve(dataDir,'vera20k-settings.json'),{maxBytes:16384});
  this.#settings=validateSettings(this.#store.read()??{vera20kPath:'',ra2Path:''})
 }
 settings(){return clone(this.#settings)}
 configured(){return !!(this.#settings.vera20kPath&&this.#settings.ra2Path)}
 configure(s){
  check(!this.#closing&&!this.#jobs.size&&!this.#probe,'VERA20K operation in progress','CONFLICT');
  const next=validateSettings(s);this.#store.persist(next);this.#settings=next;return this.settings()
 }
 async probe(){
  check(!this.#closing&&!this.#jobs.size&&!this.#probe&&!this.#orphanAlive()&&this.configured(),'Configure VERA20K or wait for active operation','CONFLICT');
  const controller=new AbortController();this.#probe=controller;
  let dir;
  try{dir=mkdtempSync(join(this.#root,'probe-'));return await probeInstallation(this.#settings,dir,{signal:controller.signal})}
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
  return {battleId:j.battleId,phase:j.phase,live,error:j.error??null,result:j.decision??null,processMayBeAlive:!live&&alive(j.pid)}
 }
 view(v){
  const b=v.view.activeBattles.find(x=>x.request.source==='external');
  // No filesystem paths, executable arguments or raw enemy state in a view.
  let job=null;
  if(b){
   const j=this.#read(v.save.id,b.id,b.requestDigest);
   job=this.#summary(j,this.#jobs.has(v.save.id))
  }
  const latest=this.#session.latestExternalBattle(v.save.id);
  const lastResult=latest&&!active(latest)?this.#summary(this.#read(v.save.id,latest.id,latest.requestDigest),false):null;
  return {...v,vera:{configured:this.configured(),missionIds:this.#session.externalMissionIds(v.save.id,v.view),job,lastResult}}
 }
 claim(body){
  check(!this.#closing&&!this.#probe&&this.configured()&&!this.#jobs.size,'Configure VERA20K first or finish current launch','CONFLICT');
  return this.view(this.#session.claimExternal(body))
 }
 start(body){
  shape(body,['campaignId','battleId']);
  const c=body.campaignId,b=this.#session.externalBattle(c,body.battleId);
  if(this.#jobs.has(c)){
   check(this.#jobs.get(c).battleId===b.id,'Different launch in progress','CONFLICT');return this.view(this.#session.view(c))
  }
  check(!this.#closing&&!this.#probe&&!this.#jobs.size&&!this.#orphanAlive()&&this.configured(),'VERA20K unavailable or previous game still running','CONFLICT');
  check(b.status==='issued'&&supportsRequest(b.request),'Battle cannot start','CONFLICT');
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
   console.error('VERA20K job requires recovery:',msg(e))
  }).finally(()=>this.#jobs.delete(c));
  return this.view(this.#session.view(c))
 }
 async #run(b,dir,task,update){
  const c=b.request.campaignId,d=b.requestDigest;
  let decision,committed=false;
  try{
   const prepared=await prepareBattle(this.#settings,b,dir,{signal:task.controller.signal});
   check(!task.controller.signal.aborted&&!this.#closing,'Launch canceled before start','CONFLICT');
   update({phase:'committing'});
   // Kernel saves the running deployment synchronously before spawn.
   this.#session.externalStart(c,b.id,d);committed=true;
   update({phase:'committed'});
   decision=await executePrepared(prepared,{onChild:child=>{task.child=child},onSpawn:pid=>update({phase:'running',pid})})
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
