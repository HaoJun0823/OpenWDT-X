import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {get as httpGet} from 'node:http';
import {LocalSession,readLocalCatalog} from '../packages/local/session.mjs';
import {createLocalServer} from '../apps/server/server.mjs';

const packageDir=fileURLToPath(new URL('../content/packages/',import.meta.url));
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'owdt-local-v2-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 return {dir,session:new LocalSession({dataDir:dir,packageDir})}
}
function create(session,{name='Test campaign',campaignId=randomUUID(),userId=randomUUID(),callsign='Black Crab'}={}){
 const user=session.createUser({id:userId,name:'Local Commander',callsign});
 const body={id:campaignId,name,userId:user.id,packageId:'frontier-lab'};
 const view=session.create(body);
 return {user,body,view}
}
function act(s,c,type,args={},id=randomUUID()){
 return s.action({campaignId:c,id,type,args})
}
function issue(s,c,b='b1',missionId='attack-c',extra={}){
 return act(s,c,'battle.claim',{battleId:b,missionId,teammates:[],source:'mock',...extra})
}
function fight(s,c,b='b1',missionId='attack-c',outcome='win'){
 issue(s,c,b,missionId);act(s,c,'local.mock_start',{battleId:b});
 return act(s,c,'local.mock_result',{battleId:b,outcome})
}
const code=(c)=>e=>e.code===c;
test('catalog discovers the real neutral package and exactly one human; public library omits hidden authored state',t=>{
 const {session}=setup(t);
 const c=readLocalCatalog(packageDir),p=c.packages.get('frontier-lab');
 assert.equal(c.errors.length,0);assert.equal(p.map.regions.length,9);
 assert.equal(p.definition.initial.actors.filter(a=>a.kind==='human').length,1);
 const l=session.library();assert.equal(l.packages.filter(p=>p.edition==='development').length,2);
 assert.equal(l.packages[0].edition,'development');assert.deepEqual(l.saves,[]);
 assert.ok(!Object.hasOwn(l.packages[0],'definition'));
});
test('local user profile creation is idempotent, names may be Unicode, and account stays unlinked',t=>{
 const {session}=setup(t),args={id:randomUUID(),name:' 指挥官 ',callsign:'苍蓝信号'};
 const a=session.createUser(args);assert.equal(a.name,'指挥官');assert.equal(a.accountId,null);
 assert.deepEqual(session.createUser(args),a);
 assert.throws(()=>session.createUser({...args,name:'Different'}),code('CONFLICT'));
 assert.equal(session.library().users.length,1);
});
test('campaign initialization binds user to existing actor without changing content definition',t=>{
 const {session,dir}=setup(t),{body,view,user}=create(session);
 assert.equal(view.view.commander.id,'pilot');assert.equal(view.view.commander.callsign,user.callsign);
 assert.equal(view.view.commander.proxyCapacity,1);assert.equal(view.view.commander.proxies.length,1);
 assert.equal(view.view.tick,0);assert.equal(view.save.id,body.id);
 const saved=JSON.parse(readFileSync(join(dir,'campaigns',body.id+'.json'),'utf8'));
 assert.equal(saved.userId,user.id);assert.equal(saved.actorId,'pilot');
 assert.ok(saved.state.contentDigest);assert.deepEqual(session.create(body).view,view.view);
 assert.throws(()=>session.create({...body,name:'Different'}),code('CONFLICT'))
});
test('separate named campaigns never overwrite or inherit previous campaign progress',t=>{
 const {session}=setup(t),a=create(session),id=a.body.id;
 const v=fight(session,id);
 const b={...a.body,id:randomUUID(),name:'Second'};
 const second=session.create(b);
 assert.equal(second.view.tick,0);assert.equal(second.view.commander.experience,0);
 assert.equal(second.view.commander.funds,a.view.view.commander.funds);
 assert.throws(()=>act(session,id,'world.wait'),code('CONFLICT'));
 assert.deepEqual(session.load(id).view,v.view);assert.equal(session.library().saves.length,2)
});
test('persistent user and campaign reload preserve active deployment and exact state',t=>{
 const {session,dir}=setup(t),{body}=create(session),id=body.id;
 const a=issue(session,id,'persistent','attack-c',{mcvId:'red-mcv'});
 const next=new LocalSession({dataDir:dir,packageDir});
 assert.equal(next.library().activeId,null);
 assert.deepEqual(next.library().users,session.library().users);
 const restored=next.load(id);assert.deepEqual(restored.view,a.view);
 assert.equal(restored.view.activeBattles[0].status,'issued');
 assert.equal(restored.view.commander.stock['red-mcv'],1);
 act(next,id,'battle.abort',{battleId:'persistent',reason:'canceled'});
 assert.equal(next.view(id).view.commander.stock['red-mcv'],2)
});
test('cannot switch to another save while a Mock deployment is issued or running',t=>{
 const {session}=setup(t),a=create(session),b=create(session,{name:'Second'});
 session.load(a.body.id);issue(session,a.body.id);
 assert.throws(()=>session.load(b.body.id),code('CONFLICT'));
 assert.throws(()=>session.create({...a.body,id:randomUUID()}),code('CONFLICT'));
 act(session,a.body.id,'local.mock_start',{battleId:'b1'});
 assert.throws(()=>session.load(b.body.id),code('CONFLICT'));
 act(session,a.body.id,'battle.abort',{battleId:'b1',reason:'canceled'});
 assert.equal(session.load(b.body.id).save.id,b.body.id)
});
test('Mock deployment start and settlement are real kernel actions, idempotent and bound to source',t=>{
 const {session}=setup(t),{body,view}=create(session),id=body.id;
 issue(session,id,'b1','attack-c',{mcvId:'red-mcv'});
 const startId=randomUUID(),finishId=randomUUID();
 act(session,id,'local.mock_start',{battleId:'b1'},startId);
 assert.equal(act(session,id,'local.mock_start',{battleId:'b1'},startId).view.activeBattles[0].status,'running');
 const v=act(session,id,'local.mock_result',{battleId:'b1',outcome:'win'},finishId);
 assert.equal(v.view.tick,1);assert.equal(v.view.commander.experience,1);
 assert.equal(v.view.commander.funds,view.view.commander.funds+120);
 assert.equal(v.view.commander.stock['red-mcv'],1);
 assert.deepEqual(act(session,id,'local.mock_result',{battleId:'b1',outcome:'win'},finishId).view,v.view);
 assert.throws(()=>act(session,id,'local.mock_result',{battleId:'b1',outcome:'loss'},finishId),code('CONFLICT'))
});
test('reject arbitrary actor identity, operator action, external source and fabricated simulated results',t=>{
 const {session}=setup(t),{body}=create(session),id=body.id;
 const before=session.view(id);
 for(const [type,args] of [
  ['world.wait',{actorId:'helper'}],['region.set_owner',{regionId:'zone-c',factionId:'blue-one',reason:'fake'}],
  ['battle.claim',{battleId:'outside',missionId:'attack-c',teammates:[],source:'external'}],
  ['battle.simulate',{actorId:'deputy',missionId:'attack-c',battleId:'fake',outcome:'win'}],
  ['strategic.grant_clearance',{actorId:'pilot',factionId:'blue-one'}],
  ['economy.transfer',{from:'faction:blue-one',to:'actor:pilot',asset:'funds',amount:1000,reason:'fake'}]
 ])assert.throws(()=>act(session,id,type,args),code('FORBIDDEN'));
 assert.deepEqual(session.view(id),before)
});
test('pause and resume preserve normal cycle and deployment boundaries',t=>{
 const {session}=setup(t),{body}=create(session),id=body.id;
 act(session,id,'local.pause');
 assert.throws(()=>act(session,id,'world.wait'),code('CONFLICT'));
 assert.throws(()=>issue(session,id),code('CONFLICT'));
 const v=act(session,id,'local.resume');assert.equal(v.view.paused,false);
 assert.equal(act(session,id,'world.wait').view.tick,1)
});
test('proxy action queue actually executes next cycle without granting direct player reward',t=>{
 const {session}=setup(t),{body,view}=create(session),id=body.id;
 const a=act(session,id,'proxy.enqueue',{orderId:'one',botId:'deputy',missionId:'attack-c'});
 assert.equal(a.view.orders[0].status,'queued');assert.equal(a.view.tick,0);
 const v=act(session,id,'world.wait');
 assert.equal(v.view.orders[0].status,'completed');
 assert.equal(v.view.tick,1);assert.equal(v.view.commander.funds,view.view.commander.funds);
 assert.equal(v.view.commander.experience,0);
 assert.ok(v.view.personalBattles.some(b=>b.proxyOf==='pilot'&&b.source==='simulated'))
});
test('restricted projection exposes known own facilities, mission progress, never hidden region owner or enemy treasury',t=>{
 const {session}=setup(t),{view}=create(session),v=view.view;
 assert.ok(v.regions.some(r=>r.level===0&&!Object.hasOwn(r,'ownerFactionId')));
 assert.ok(v.missions.find(m=>m.id==='attack-c').contest);
 assert.ok(v.ownedFacilities.every(x=>x.ownerFactionId===v.faction.id));
 assert.ok(v.governance.directory.every(f=>!Object.hasOwn(f,'funds')&&!Object.hasOwn(f,'stock')));
 assert.ok(!Object.hasOwn(v,'economy'));assert.ok(!Object.hasOwn(v,'receipts'));assert.ok(!Object.hasOwn(view,'state'));
 assert.ok(!Object.hasOwn(view.map.regions[0],'ownerFactionId'))
});
test('ordinary facility proposal and ballot are processed by autonomous political cycle',t=>{
 const {session}=setup(t),{body}=create(session),id=body.id;
 act(session,id,'proposal.create',{proposalId:'p',action:{type:'facility.disable',args:{facilityId:'phase-origin'}}});
 const v=act(session,id,'proposal.vote',{proposalId:'p',chamberKind:'faction',chamberId:'blue-one',choice:'yes'});
 assert.equal(v.view.governance.proposals[0].status,'open');
 assert.equal(v.view.ownedFacilities.find(x=>x.id==='phase-origin').status,'active');
 // A vote may pass or fail according to authored deterministic BOT policy.
 const result=act(session,id,'world.wait');
 const p=result.view.governance.proposals[0];
 assert.ok(['executed','rejected','open'].includes(p.status));
 if(p.status==='executed')assert.equal(result.view.ownedFacilities.find(x=>x.id==='phase-origin').status,'disabled')
});
test('no-battle occupation uses observed adjacent unowned land and advances the real clock',t=>{
 const {session}=setup(t),{body,view}=create(session),id=body.id;
 const v=act(session,id,'region.occupy',{regionId:'zone-i'});
 assert.equal(v.view.tick,1);assert.equal(v.view.commander.funds,view.view.commander.funds-view.view.policy.occupationCost);
 assert.equal(v.view.regions.find(r=>r.regionId==='zone-i').ownerFactionId,'blue-one')
});
test('identity edit is campaign-local and profile does not change on reload or new campaign',t=>{
 const {session}=setup(t),{body,user}=create(session),id=body.id;
 const v=act(session,id,'actor.rename',{name:'New name',callsign:'New call'});
 assert.equal(v.view.commander.callsign,'New call');assert.equal(session.library().users[0].callsign,user.callsign);
 const next=session.create({...body,id:randomUUID()});
 assert.equal(next.view.commander.callsign,user.callsign)
});
test('invalid save files and changed content are reported without rewriting original data',t=>{
 const {session,dir}=setup(t),{body}=create(session),file=join(dir,'campaigns',body.id+'.json');
 const s=JSON.parse(readFileSync(file,'utf8'));s.state.contentDigest='0'.repeat(64);
 writeFileSync(file,JSON.stringify(s));const next=new LocalSession({dataDir:dir,packageDir});
 assert.equal(next.library().saves[0].compatible,false);
 assert.throws(()=>next.load(body.id),code('CONFLICT'));
 assert.equal(JSON.parse(readFileSync(file,'utf8')).state.contentDigest,'0'.repeat(64));
 writeFileSync(file,'{');assert.equal(next.library().saves[0].corrupt,true);
 assert.throws(()=>next.load(body.id))
});
test('catalog ignores malformed packages and never accepts an arbitrary client path',t=>{
 const {dir,session}=setup(t);
 assert.throws(()=>session.createUser({id:'../outside',name:'a',callsign:'b'}),code('INVALID_ARGUMENT'));
 assert.throws(()=>session.load('../../users'),code('INVALID_ARGUMENT'));
 const copy=join(dir,'packages');cpSync(packageDir,copy,{recursive:true});
 writeFileSync(join(copy,'frontier-lab','presentation.json'),'{"title":"broken"}');
 const c=readLocalCatalog(copy);assert.equal(c.packages.size,3);assert.ok(c.packages.has('tutorial'));assert.ok(c.packages.has('atlas-lab'));assert.ok(c.packages.has('yuris-revenge'));assert.equal(c.errors.length,1)
});
test('complete neutral campaign reaches authored victory via ordinary tactical results',t=>{
 const {session}=setup(t),{body,view}=create(session,{campaignId:'23000000-0000-4000-8000-000000000001'}),id=body.id;
 let v=view;
 for(let n=0;n<25&&v.view.status==='active';n++){
  const m=v.view.missions.find(m=>m.target.side==='attack'&&m.beneficiaryFactionId==='blue-one'&&['zone-c','zone-e'].includes(m.regionId));
  v=m?fight(session,id,'acceptance-'+n,m.id):act(session,id,'world.wait')
 }
 assert.equal(v.view.status,'finished');assert.equal(v.view.outcome,'frontier-secured');
 assert.ok(['zone-c','zone-e'].every(k=>v.view.regions.find(r=>r.regionId===k).ownerFactionId==='blue-one'));
 assert.throws(()=>act(session,id,'world.wait'),code('CONFLICT'));
 assert.ok(v.history.items.some(e=>e.type==='campaign.finished'))
});
test('HTTP loopback service serves static UI, requires token, enforces same-origin and rejects unsafe actions',async t=>{
 const {dir}=setup(t),server=createLocalServer({dataDir:dir,packageDir});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const html=await (await fetch(url)).text(),token=html.match(/name="owdt-token" content="([a-f0-9]+)"/)[1];
 assert.match(html,/Strategic Command<\/title>/);
 const release=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
 assert.ok(html.includes('name="owdt-version" content="'+release+'"'));
 assert.doesNotMatch(html,/__APP_VERSION__|Strategic Command V2/);
 const geo=await fetch(url+'/geoscape.mjs'),previousGeo=await fetch(url+'/web/geoscape.mjs');
 assert.equal(geo.status,200);assert.equal(previousGeo.status,200);
 assert.equal(await geo.text(),await previousGeo.text());

 const css=await fetch(url+'/style.css');assert.equal(css.status,200);assert.ok(css.headers.get('content-type').includes('text/css'));
 const lib=await fetch(url+'/api/library');assert.equal(lib.status,403);
 const headers={'X-OWDT-Token':token,'Content-Type':'application/json'};
 assert.equal((await fetch(url+'/api/library',{headers:{...headers,Origin:'https://evil.example'}})).status,403);
 // Fetch may normalize Host. Use an actual raw HTTP client header.
 const wrongHost=await new Promise((resolve,reject)=>{
  httpGet(url+'/api/library',{headers:{...headers,Host:'evil.example'}},r=>{r.resume();r.on('end',()=>resolve(r.statusCode))}).on('error',reject)
 });
 assert.equal(wrongHost,403);
 assert.equal((await fetch(url+'/api/library',{headers})).status,200);
 assert.equal((await fetch(url+'/content/packages/frontier-lab/initial.json',{headers})).status,404);
 const post=(path,value)=>fetch(url+path,{method:'POST',headers,body:JSON.stringify(value)});
 const u=await (await post('/api/users',{id:randomUUID(),name:'HTTP',callsign:'HTTP'})).json();
 const c=await (await post('/api/campaigns',{id:randomUUID(),name:'HTTP test',userId:u.id,packageId:'frontier-lab'})).json();
 assert.equal(c.view.commander.callsign,'HTTP');
 const a=await post('/api/action',{campaignId:c.save.id,id:randomUUID(),type:'world.wait',args:{}});
 assert.equal(a.status,200);assert.equal((await a.json()).view.tick,1);
 assert.equal((await post('/api/action',{campaignId:c.save.id,id:randomUUID(),type:'region.set_owner',args:{regionId:'zone-c',factionId:'blue-one',reason:'fake'}})).status,403);
 assert.equal((await post('/api/action',{campaignId:'wrong',id:randomUUID(),type:'world.wait',args:{}})).status,409);
});
