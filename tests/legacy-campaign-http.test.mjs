
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),delay=ms=>new Promise(r=>setTimeout(r,ms));
test('HTTP named campaigns preserve config across switch and restart; history never activates a save',{timeout:25000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'owdt-campaign-api-'));
 const sock=createServer();sock.listen(0,'127.0.0.1');await once(sock,'listening');const port=sock.address().port;await new Promise(r=>sock.close(r));
 const base=`http://127.0.0.1:${port}`;
 let child,token;
 async function req(path,body){
  const r=await fetch(base+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-OWDT-Token':token},body:JSON.stringify(body)});
  return {status:r.status,value:await r.json()};
 }
 async function ok(path,body){
  const r=await req(path,body);assert.ok(r.status>=200&&r.status<300,JSON.stringify(r));return r.value;
 }
 async function start(){
  child=spawn(process.execPath,['legacy/apps/server/server.mjs'],{cwd:root,env:{...process.env,OWDT_PORT:String(port),OWDT_DATA_DIR:dir},stdio:'ignore'});
  token=null;
  for(let i=0;i<100;i++){try{token=(await ok('/api/session')).token;break}catch{await delay(50)}}
  assert.ok(token);
 }
 async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done}}
 const create=(name,difficulty)=>ok('/api/campaigns/create',{presetId:'signal-relay-solo',name,parameters:{difficulty,factionStrengths:{aegis:100,vanguard:200}}});
 try{
  await start();
  const a=await create('A','standard');
  const b=await create('B','hard');
  assert.notEqual(a.saveId,b.saveId);assert.notEqual(a.campaignId,b.campaignId);
  let d=await ok('/api/dashboard?player=black-crab');
  assert.equal(d.saveId,b.saveId);assert.equal(d.campaignParameters.difficulty,'hard');
  assert.equal(d.missions[0].contribution,3);
  const battle=await ok('/api/battles',{playerId:'black-crab',offerId:d.missions[0].id,requestId:'named-win',campaignId:b.campaignId});
  const settlement=await ok(`/api/battles/${battle.id}/mock-run`,{playerId:'black-crab',outcome:'win',campaignId:b.campaignId});
  assert.equal(settlement.contribution,3);
  const review=await ok('/api/campaigns/history?id='+encodeURIComponent(a.saveId));
  assert.equal(review.summary.battles,0);
  assert.equal((await ok('/api/dashboard')).saveId,b.saveId);
  assert.equal((await req('/api/reset',{campaignId:b.campaignId})).status,403);
  assert.equal((await req('/api/campaigns/load',{id:'../bad'})).status,404);
  await stop();await start();
  const list=await ok('/api/campaigns');
  assert.ok(list.items.some(s=>s.id===a.saveId&&s.battles===0));
  assert.ok(list.items.some(s=>s.id===b.saveId&&s.battles===1));
  await ok('/api/campaigns/load',{id:b.saveId});
  d=await ok('/api/dashboard');assert.equal(d.saveId,b.saveId);assert.equal(d.player.supply,120);assert.equal(d.campaignParameters.difficulty,'hard');
  assert.equal(d.missions[0].contribution,3);
  await ok('/api/campaigns/load',{id:a.saveId});d=await ok('/api/dashboard');
  assert.equal(d.player.supply,0);assert.equal(d.missions[0].contribution,5);
 }finally{await stop();await rm(dir,{recursive:true,force:true})}
});
