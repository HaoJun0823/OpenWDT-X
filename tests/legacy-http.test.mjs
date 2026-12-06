import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){
 const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise((r,j)=>s.close(e=>e?j(e):r()));return p;
}
test('HTTP local runtime: shared missions, subprocess results, phase progression, archive, restart and access checks',{timeout:25000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'owdt-http-')),p=await port(),base=`http://127.0.0.1:${p}`;
 let child,logs='';
 async function launch(){
  child=spawn(process.execPath,['legacy/apps/server/server.mjs'],{cwd:root,env:{...process.env,OWDT_PORT:String(p),OWDT_DATA_DIR:dir},stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
  for(let i=0;i<60;i++){
   if(child.exitCode!==null)throw Error(logs);
   try{const r=await fetch(base+'/api/session');if(r.ok)return await r.json()}catch{}
   await delay(50);
  }
  throw Error('Server startup failed: '+logs);
 }
 async function stop(){
  if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited}
 }
 try{
  let session=await launch();
  const accountId=session.account.id;
  assert.equal((await (await fetch(base+'/api/settings')).json()).pathStatus,'not-configured');
  assert.equal(session.account.provider,'guest');
  assert.equal(session.role,'local-owner');
  const providers=await (await fetch(base+'/api/identity/providers')).json();
  assert.equal(providers.find(p=>p.id==='bridge').enabled,false);
  assert.equal(providers.find(p=>p.id==='native').enabled,false);
  const zh=await (await fetch(base+'/api/locales/zh-CN')).json();
  assert.equal(zh.guestAccount,'本地游客');
  const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','X-OWDT-Token':session.token,...headers},body:JSON.stringify(body)});
  const json=async(path,body)=>{const r=await post(path,body);assert.ok(r.ok,`${path}: ${r.status} ${r.ok?'':await r.text()}`);return r.json()};
  assert.equal((await post('/api/settings',{vera20kPath:dir},{'X-OWDT-Token':'wrong'})).status,403);
  assert.equal((await post('/api/settings',{vera20kPath:'relative/path'})).status,400);
  const settings=await json('/api/settings',{vera20kPath:dir});
  assert.equal(settings.pathStatus,'directory');assert.equal(settings.adapterStatus,'experimental');
  const dashboard=async player=>(await fetch(base+'/api/dashboard?player='+player)).json();
  const opening=await dashboard('black-crab');
  assert.ok(opening.missions.every(m=>Array.isArray(m.briefing.objectives)));
  assert.ok(opening.missions.every(m=>m.briefing.reward.win===m.reward));
  const newsURL=base+'/api/news?campaignId='+encodeURIComponent(opening.campaignId);
  const recent=await (await fetch(newsURL+'&limit=1')).json();
  assert.equal(recent.campaignId,opening.campaignId);
  assert.equal(recent.items.length,1);
  assert.ok(recent.next>0);
  const older=await (await fetch(newsURL+'&before='+recent.next)).json();
  assert.ok(older.items.every(n=>n.sequence<recent.next));
  assert.equal((await fetch(newsURL+'&category=unknown')).status,400);
  assert.equal((await fetch(base+'/api/news?campaignId=wrong')).status,409);
  const article=await (await fetch(newsURL+'&category=headquarters')).json();
  assert.equal(article.items.length,1);
  assert.equal(article.items[0].article.id,'opening');

  for(const path of ['/','/style.css','/app.mjs','/i18n.mjs','/geoscape.mjs'])assert.equal((await fetch(base+path)).status,200);
  const m=await fetch(base+'/api/map');const atlas=await m.json();assert.equal(atlas.regions.length,4123);assert.equal(atlas.type,'geographic-planar');assert.equal(m.headers.get('cache-control'),'no-store');assert.equal(atlas.surface,undefined);
  const library=await (await fetch(base+'/api/scenarios')).json();
  assert.deepEqual(library.packages.map(p=>p.id),['yuris-revenge','signal-relay','operation-zero','lunar-watch']);
  const presets=(await (await fetch(base+'/api/planets')).json()).items;
  assert.equal(presets.find(p=>p.id==='earth').packageId,'operation-zero');
  assert.equal(presets.find(p=>p.id==='signal-relay-solo').packageId,'signal-relay');
  const relayView=await (await fetch(base+'/api/map?atlas=009&planet=signal-relay-solo')).json();
  const earthView=await (await fetch(base+'/api/map?atlas=009&planet=earth')).json();
  assert.equal(relayView.sites.length,2);assert.equal(earthView.sites.length,22);
  assert.equal(relayView.tileBase,earthView.tileBase);
  assert.deepEqual(relayView.sites.map(s=>s.id),['relay-01','relay-02']);
  const optimized=await fetch(base+'/api/map?atlas=008&planet=earth');
  const display=await optimized.json();assert.equal(display.renderVersion,'svg-tiles-v1');
  assert.equal(display.regions.length,atlas.regions.length);assert.ok(!display.regions[0].path);
  const tile=display.tiles[0],tileResponse=await fetch(base+display.tileBase+tile.id+'.json');
  assert.ok(tileResponse.headers.get('cache-control').includes('immutable'));
  const detail=await tileResponse.json();
  assert.equal(detail.id,tile.id);assert.equal(detail.regions[0][2],atlas.regions.find(r=>r.id===detail.regions[0][0]).path);
  assert.equal((await fetch(base+display.tileBase+'unknown.json')).status,404);

  const compressed=await fetch(base+'/api/map',{headers:{'Accept-Encoding':'gzip'}});
  assert.equal(compressed.headers.get('content-encoding'),'gzip');
  assert.equal((await compressed.json()).regions.length,4123);

  assert.equal((await fetch(base+'/api/map',{headers:{'If-None-Match':m.headers.get('etag')}})).status,304);
  assert.equal((await post('/api/commands',{},{'X-OWDT-Token':'wrong'})).status,403);
  assert.equal((await post('/api/commands',{},{Origin:'https://untrusted.invalid'})).status,403);
  assert.equal((await dashboard('black-crab')).missions.length,3);
  const a=await json('/api/battles',{playerId:'black-crab',offerId:'primary-aegis',requestId:'http-a'});
  const b=await json('/api/battles',{playerId:'white-fox',offerId:'primary-aegis',requestId:'http-b'});
  assert.notEqual(a.id,b.id);
  const [ra,rb]=await Promise.all([
   json(`/api/battles/${a.id}/mock-run`,{playerId:'black-crab',outcome:'win'}),
   json(`/api/battles/${b.id}/mock-run`,{playerId:'white-fox',outcome:'win'})
  ]);
  assert.equal(ra.reward,120);assert.equal(rb.reward,120);
  assert.deepEqual(await json(`/api/battles/${a.id}/mock-run`,{playerId:'black-crab',outcome:'win'}),ra);
  const c=await json('/api/battles',{playerId:'black-crab',offerId:'primary-aegis',requestId:'http-c'});
  await json(`/api/battles/${c.id}/mock-run`,{playerId:'black-crab',outcome:'win'});
  const d=await dashboard('black-crab');assert.equal(d.phase,2);assert.equal(d.player.supply,240);
  assert.ok(d.missions.some(x=>x.id==='reserve-aegis'));
  const archive=await (await fetch(base+'/api/activity?type=battle.settled')).json();
  assert.equal(archive.items.length,3);
  await json('/api/commands',{commandId:'http-pause',type:'world.pause',args:{}});
  await json('/api/commands',{commandId:'http-step',type:'world.advance',args:{ticks:1}});
  const persisted=JSON.parse(await readFile(join(dir,'earth-v007-campaign.json'),'utf8'));
  await stop();session=await launch();assert.equal(session.account.id,accountId);
  assert.equal((await (await fetch(base+'/api/settings')).json()).vera20kPath,dir);
  const restored=await dashboard('black-crab');
  assert.equal(restored.campaignId,persisted.campaignId);assert.equal(restored.tick,4);assert.equal(restored.player.supply,240);assert.equal(restored.paused,true);
  const planets=await (await fetch(base+'/api/planets')).json();
  assert.equal(planets.items.length,5);assert.equal(planets.active,'earth');
  await json('/api/planet',{planet:'moon'});
  const lunar=await dashboard('black-crab');
  assert.equal(lunar.mapId,'moon-sphere');assert.equal(lunar.player.supply,0);
  assert.equal((await post('/api/battles',{campaignId:restored.campaignId,playerId:'black-crab',offerId:'primary-aegis',requestId:'stale-earth'})).status,409);
  assert.equal((await (await fetch(base+'/api/map')).json()).regions.length,500);
  const mb=await json('/api/battles',{playerId:'black-crab',offerId:'primary-aegis',requestId:'moon-a'});
  assert.equal(mb.regionId,'mare-imbrium');
  await json(`/api/battles/${mb.id}/mock-run`,{playerId:'black-crab',outcome:'win'});
  await json('/api/planet',{planet:'earth'});
  const restoredEarth=await dashboard('black-crab');
  assert.equal(restoredEarth.player.supply,240);assert.equal(restoredEarth.tick,4);
  await json('/api/planet',{planet:'moon'});
  assert.equal((await dashboard('black-crab')).player.supply,120);
  await json('/api/planet',{planet:'earth-coop'});
  const coop=await dashboard('black-crab');assert.equal(coop.contributionMultiplier,1);assert.equal(coop.player.supply,0);assert.equal(coop.clockMode,'manual-window');
  const cb=await json('/api/battles',{playerId:'black-crab',offerId:'east-aegis',requestId:'coop-a'});
  const cs=await json(`/api/battles/${cb.id}/mock-run`,{playerId:'black-crab',outcome:'win',contributionMultiplier:1000});
  assert.equal(cs.contribution,1);assert.equal(cs.appliedContestDelta,1);
  assert.equal((await dashboard('black-crab')).tick,0);
  await json('/api/planet',{planet:'earth'});
  const solo=await dashboard('black-crab');assert.equal(solo.contributionMultiplier,10);assert.equal(solo.player.supply,240);


 }finally{await stop();await rm(dir,{recursive:true,force:true})}
});
