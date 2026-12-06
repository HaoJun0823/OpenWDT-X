
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp,rm,copyFile,chmod,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),delay=ms=>new Promise(r=>setTimeout(r,ms));
test('HTTP VERA job: trusted local outcome only; quit/mismatch never changes campaign',{skip:process.platform==='win32',timeout:25000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'owdt-vera-http-')),exe=join(dir,'vera20k'),ra2=join(dir,'retail');
 await mkdir(ra2);await copyFile(join(root,'tests/fixtures/vera20k-contract-double.mjs'),exe);await chmod(exe,0o755);
 const sock=createServer();sock.listen(0,'127.0.0.1');await once(sock,'listening');const port=sock.address().port;await new Promise(r=>sock.close(r));
 const base=`http://127.0.0.1:${port}`;
 const child=spawn(process.execPath,['legacy/apps/server/server.mjs'],{cwd:root,env:{...process.env,OWDT_PORT:String(port),OWDT_DATA_DIR:join(dir,'data')},stdio:'ignore'});
 let token;
 async function req(path,body){
  const r=await fetch(base+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-OWDT-Token':token},body:JSON.stringify(body)});
  return {status:r.status,value:await r.json()};
 }
 async function ok(path,body){
  const r=await req(path,body);assert.ok(r.status>=200&&r.status<300,JSON.stringify(r));return r.value;
 }
 try{
  for(let i=0;i<100;i++){try{token=(await ok('/api/session')).token;break}catch{await delay(50)}}
  assert.ok(token);
  const view=await ok('/api/map?atlas=009&planet=earth');
  assert.equal(view.presentationVersion,'war-zones-v1');assert.equal(view.features,undefined);assert.equal(view.theaters,undefined);
  assert.ok(view.sites.every(s=>/^战略节点 \d+$/.test(s.nameZh)));
  assert.ok(view.regions.every(r=>['陆上战区','海上战区'].includes(r.nameZh)));
  await ok('/api/settings',{vera20kPath:exe,ra2Path:ra2,battleBackend:'vera20k'});
  assert.equal((await ok('/api/vera/probe',{})).generateMap,true);
  let wins=0;
  for(const kind of ['won','quit','mismatch','missing']){
   await writeFile(join(ra2,'fixture-outcome.txt'),kind);
   const b=await ok('/api/battles',{playerId:'black-crab',offerId:'east-aegis',requestId:'vera-'+kind});
   assert.equal(b.adapterId,'vera20k');
   assert.equal((await req(`/api/battles/${b.id}/mock-run`,{playerId:'black-crab',outcome:'win'})).status,403);
   const job=await ok(`/api/battles/${b.id}/vera-run`,{playerId:'black-crab',outcome:'win'});
   assert.ok(['preparing','running'].includes(job.status));
   let end;
   for(let i=0;i<120;i++){
    end=await ok(`/api/battles/${b.id}/vera-status`);
    if(['settled','aborted','error'].includes(end.status))break;
    await delay(50);
   }
   assert.equal(end.status,kind==='won'?'settled':kind==='quit'?'aborted':'error');
   if(kind==='won'){wins++;assert.equal(end.result.contribution,10)}
   const d=await ok('/api/dashboard?player=black-crab');
   assert.equal(d.player.stats.wins,wins);assert.equal(d.player.supply,wins*120);assert.equal(d.tick,wins);
   assert.equal(d.activeBattle,null);
  }
 }finally{
  if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done}
  await rm(dir,{recursive:true,force:true});
 }
});
