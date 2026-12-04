import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {LocalSession,readLocalCatalog} from '../packages/local-v2/session.mjs';
import {createLocalServer} from '../apps/server-v2/server.mjs';
import {rehearsalBlock,visibleFlow,REHEARSAL_SECONDS} from '../apps/web-v2/flow.mjs';

const packageDir=fileURLToPath(new URL('../content/v2-packages/',import.meta.url));
const id='28000000-0000-4000-8000-000000000001',userId='28000000-0000-4000-8000-000000000002';
function setup(t,packages=packageDir,dataDir=null){
 if(!dataDir){dataDir=mkdtempSync(join(tmpdir(),'owdt-flow-'));t.after(()=>rmSync(dataDir,{recursive:true,force:true}))}
 const s=new LocalSession({dataDir,packageDir:packages});
 s.createUser({id:userId,name:'Test commander',callsign:'Black Crab'});
 const body={id,userId,name:'Flow acceptance',packageId:'yuris-revenge',launch:{difficultyId:'standard',seed:42}};
 const initial=s.create(body);let n=0;
 const act=(type,args={},extra={})=>s.action({campaignId:id,id:'flow-'+(++n),type,args,...extra});
 const fight=(missionId,outcome='win')=>{
  const battleId='flow-battle-'+(++n);
  act('battle.claim',{battleId,missionId,source:'mock',teammates:[]});
  act('local.mock_start',{battleId});return act('local.mock_result',{battleId,outcome})
 };
 return {s,initial,act,fight,dataDir,body,file:join(dataDir,'campaigns',id+'.json')}
}
test('rehearsal is opt-in and blocks pause, pending deployment, recovery, events, hidden pages and concurrent operations',()=>{
 const view={status:'active',paused:false,pendingAdvance:false,activeBattles:[],commander:{status:'normal',invitations:[]}};
 const base={enabled:true,view};
 assert.equal(rehearsalBlock({...base,enabled:false}),'off');
 assert.equal(rehearsalBlock(base),null);
 for(const [patch,reason] of [[{paused:true},'paused'],[{status:'finished'},'ended'],[{activeBattles:[{}]},'deployment'],[{pendingAdvance:true},'deployment'],[{commander:{status:'awaiting',invitations:[]}},'recovery'],[{commander:{status:'normal',invitations:[{}]}},'recovery'],[{commander:{status:'out',invitations:[]}},'ended']])
  assert.equal(rehearsalBlock({...base,view:{...view,...patch}}),reason);
 for(const [patch,reason] of [[{hasPendingEvent:true},'dialog'],[{modalOpen:true},'dialog'],[{hidden:true},'hidden'],[{worldTab:false},'workspace'],[{busy:true},'busy'],[{retryPending:true},'busy']])
  assert.equal(rehearsalBlock({...base,...patch}),reason);
 assert.deepEqual(REHEARSAL_SECONDS,[4,8,15])
});
test('flow reports comparable visible changes and new offers, never hidden or stale ownership',()=>{
 const snapshot=(revision,regions,missions,funds,recentHistory=[])=>({save:{id},view:{revision,tick:revision,regions,missions,commander:{funds}},recentHistory});
 const a=snapshot(1,[{regionId:'visible',level:2,ownerFactionId:'a',contest:{id:'c',progress:3,target:10}},{regionId:'stale',level:2,ownerFactionId:'a',stale:true},{regionId:'unknown',level:0}],[{id:'old',regionId:'visible',contest:{id:'c',progress:3,target:10}}],10,[{sequence:8}]);
 const b=snapshot(2,[{regionId:'visible',level:2,ownerFactionId:'a',contest:{id:'c',progress:5,target:10}},{regionId:'stale',level:2,ownerFactionId:'b'},{regionId:'unknown',level:2,ownerFactionId:'b'}],[{id:'new',regionId:'visible'}],30,[{sequence:9},{sequence:8}]);
 const d=visibleFlow(a,b);
 assert.deepEqual(d.fronts,[{kind:'progress',regionId:'visible',from:3,to:5,target:10}]);
 assert.equal(d.funds,20);assert.deepEqual(d.newMissions,[{id:'new',regionId:'visible'}]);assert.deepEqual(d.unavailable,[{id:'old',regionId:'visible'}]);assert.deepEqual(d.events,[{sequence:9}]);
 assert.equal(visibleFlow(a,a),null);assert.equal(visibleFlow(a,{...b,save:{id:'other'}}),null)
});
test('opening logistics victory unlocks a real follow-up, pays funds and stock, and persists the news',t=>{
 const f=setup(t),v=f.initial;
 assert.equal(v.save.packageVersion,'0.4.0');
 assert.ok(v.view.missions.some(m=>m.id==='supply-convoy'));
 assert.ok(!v.view.missions.some(m=>m.id==='reinforcement-delivery'));
 const after=f.fight('supply-convoy');
 assert.ok(after.view.missions.some(m=>m.id==='reinforcement-delivery'));
 assert.equal(after.view.commander.funds,v.view.commander.funds+180);
 assert.equal(after.view.commander.stock['soviet-mcv'],(v.view.commander.stock['soviet-mcv']??0)+1);
 assert.ok(after.experience.records.some(r=>r.ruleId==='convoy-arrived'));
 assert.ok(visibleFlow(v,after).newMissions.some(m=>m.id==='reinforcement-delivery'));
 const s=new LocalSession({dataDir:f.dataDir,packageDir});
 assert.deepEqual(s.load(id).view,after.view);
 assert.deepEqual(s.view(id).experience,after.experience)
});
test('ordinary cycle advance produces actual director activity and survey offer at cycle two',t=>{
 const f=setup(t);const first=f.act('world.wait',{}, {expectedRevision:f.initial.view.revision});
 assert.equal(first.view.tick,1);
 const second=f.act('world.wait',{}, {expectedRevision:first.view.revision});
 assert.equal(second.view.tick,2);assert.ok(second.view.missions.some(m=>m.id==='survey-front'));
 assert.ok(visibleFlow(first,second).newMissions.some(m=>m.id==='survey-front'));
 const state=JSON.parse(readFileSync(f.file,'utf8')).state;
 assert.ok(Object.values(state.war.battles).some(b=>b.settlement?.source==='simulated'));
 assert.equal(state.tick,2);
 const before=readFileSync(f.file);
 assert.throws(()=>f.act('world.wait',{}, {expectedRevision:first.view.revision}),e=>e.code==='CONFLICT');
 assert.deepEqual(readFileSync(f.file),before)
});
test('guarded advance refuses issued deployments, pauses, stale revisions and non-clock actions',t=>{
 const f=setup(t),v=f.initial;
 assert.throws(()=>f.act('actor.rename',{name:'test',callsign:'test'},{expectedRevision:v.view.revision}),e=>e.code==='INVALID_ARGUMENT');
 const issued=f.act('battle.claim',{battleId:'held',missionId:'defend-command',source:'mock',teammates:[]});
 const before=readFileSync(f.file);
 assert.throws(()=>f.act('world.wait',{}, {expectedRevision:issued.view.revision}),e=>e.code==='CONFLICT');
 assert.deepEqual(readFileSync(f.file),before);
 f.act('battle.abort',{battleId:'held',reason:'canceled'});
 const paused=f.act('local.pause');
 assert.equal(paused.view.paused,true);
 assert.throws(()=>f.act('world.wait',{}, {expectedRevision:paused.view.revision}),e=>e.code==='CONFLICT')
});
test('catalog offers only the newest YR package and keeps the original version for old saves',()=>{
 const c=readLocalCatalog(packageDir);
 assert.equal(c.errors.length,0);
 assert.equal(c.packages.get('yuris-revenge').manifest.packageVersion,'0.4.0');
 assert.equal(c.revisions.get('yuris-revenge').get('0.3.0').manifest.packageVersion,'0.3.0');
 assert.equal([...c.packages.values()].filter(p=>p.presentation.edition==='official').length,1)
});
test('actual HTTP serves the flow module and advances the same saved world with a revision guard',async t=>{
 const dataDir=mkdtempSync(join(tmpdir(),'owdt-flow-http-'));t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
 const server=createLocalServer({dataDir,packageDir});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const html=await(await fetch(url)).text(),token=html.match(/name="owdt-token" content="([a-f0-9]+)"/)[1];
 const headers={'X-OWDT-Token':token,'Content-Type':'application/json'};
 const post=(path,body)=>fetch(url+path,{method:'POST',headers,body:JSON.stringify(body)});
 assert.match(await(await fetch(url+'/flow.mjs')).text(),/export function rehearsalBlock/);
 await post('/api/users',{id:userId,name:'HTTP commander',callsign:'Black Crab'});
 const v=await(await post('/api/campaigns',{id,userId,name:'HTTP flow',packageId:'yuris-revenge',launch:{difficultyId:'standard',seed:42}})).json();
 const action={campaignId:id,id:'guarded',type:'world.wait',args:{},expectedRevision:v.view.revision};
 const r=await post('/api/action',action);assert.equal(r.status,200);
 const after=await r.json();assert.equal(after.view.tick,1);
 assert.equal((await post('/api/action',{...action,id:'stale'})).status,409);
 assert.equal((await(await fetch(url+'/api/view?campaignId='+id,{headers})).json()).view.tick,1)
});
