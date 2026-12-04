import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {LocalSession,readLocalCatalog} from '../packages/local-v2/session.mjs';
import {effectivePackage,normalizeLaunch,validateExperience,narrativeView} from '../packages/local-v2/experience.mjs';
import {WorldKernel} from '../packages/core/v2/index.mjs';
import {createLocalServer} from '../apps/server-v2/server.mjs';

const packages=fileURLToPath(new URL('../content/v2-packages/',import.meta.url));
const code=c=>e=>e.code===c;
function setup(t,modify=null){
 const dir=mkdtempSync(join(tmpdir(),'owdt-experience-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 let packageDir=packages;
 if(modify){packageDir=join(dir,'packages');cpSync(packages,packageDir,{recursive:true});modify(join(packageDir,'frontier-lab'))}
 const dataDir=join(dir,'data'),options={dataDir,packageDir};
 const s=new LocalSession(options);
 const u=s.createUser({id:randomUUID(),name:'Test commander',callsign:'Black Crab'});
 const body={id:'26000000-0000-4000-8000-000000000021',name:'Experience test',packageId:'frontier-lab',userId:u.id};
 return {s,body,options,file:join(dataDir,'campaigns',body.id+'.json')}
}
const selection={difficultyId:'challenging',seed:123,strengthByCamp:{blue:130,red:80}};
const act=(f,type,args={},id=randomUUID())=>f.s.action({campaignId:f.body.id,type,args,id});
const read=f=>JSON.parse(readFileSync(f.file,'utf8'));
function fight(f,mission='attack-c',outcome='win'){
 const battleId=randomUUID();
 const issued=act(f,'battle.claim',{battleId,missionId:mission,teammates:[],source:'mock'});
 act(f,'local.mock_start',{battleId});
 return {issued,result:act(f,'local.mock_result',{battleId,outcome})}
}
function addRule(folder,actions){
 const file=join(folder,'rules.json'),rules=JSON.parse(readFileSync(file,'utf8'));
 rules.push({id:'test-recovery',trigger:{event:'world.ticked'},policy:'once',priority:100,when:{all:[{path:'state.tick',op:'eq',value:1}]},commands:actions});
 writeFileSync(file,JSON.stringify(rules));
}
const terminate={type:'faction.terminate',args:{factionId:'blue-one',successorFactionId:null,reason:'test_recovery'}};
const invite={type:'invitation.issue',args:{invitationId:'test-rescue',actorId:'pilot',factionId:'blue-two',requiresRescue:true}};
const rescue={type:'mission.publish',args:{missionId:'test-rescue-task',templateId:'site-action',target:{kind:'recovery',invitationId:'test-rescue',regionId:'zone-a'},factionIds:['blue-two'],ttl:3,maxCompletions:1}};
const recoveryFixture=folder=>addRule(folder,[terminate,invite,rescue]);
test('catalog exposes only public configurable options for both neutral packages',t=>{
 const f=setup(t),l=f.s.library();
 for(const p of l.packages.filter(p=>p.edition==='development')){
  assert.deepEqual(p.launchOptions.camps.map(c=>c.id).sort(),['blue','red']);
  assert.equal(p.launchOptions.difficulties.standard.humanContributionMultiplier,10);
  assert.equal(p.launchOptions.strength.default,100);
  assert.ok(!Object.hasOwn(p,'experience'));assert.ok(!Object.hasOwn(p,'definition'))
 }
});
test('effective definition applies difficulty, director seed and camp weights, without mutating authored package',t=>{
 const f=setup(t),pack=readLocalCatalog(f.options.packageDir).packages.get('frontier-lab'),before=structuredClone(pack.definition);
 const p=effectivePackage(pack,selection);
 assert.equal(p.definition.war.soloMultiplier,5);assert.equal(p.definition.director.seed,'launch-123');
 assert.deepEqual(p.definition.director.simulation.factionStrength,{'blue-one':130,'blue-two':130,'red-one':80,'red-puppet':80});
 assert.deepEqual(pack.definition,before);
 assert.deepEqual(p.definition.initial,before.initial);
 assert.notEqual(p.digest,pack.digest);
 assert.equal(effectivePackage(pack,null),pack);
});
test('nonstandard launch actually changes frozen battle settlement multiplier',t=>{
 const f=setup(t);const v=f.s.create({...f.body,launch:selection});
 assert.equal(v.view.policy.soloMultiplier,5);assert.deepEqual(v.experience.launch,selection);
 const {issued,result}=fight(f);
 assert.equal(issued.view.activeBattles[0].request.settlementPolicy.multiplier,5);
 const battle=result.view.personalBattles.find(b=>b.source==='mock');
 assert.equal(battle.multiplier,5);assert.equal(battle.appliedWP,5);
 assert.equal(result.view.commander.funds,v.view.commander.funds+120);
 assert.equal(read(f).experience.launch.seed,123)
});
test('custom launch survives process reload and active battle snapshot',t=>{
 const f=setup(t);f.s.create({...f.body,launch:selection});
 const v=act(f,'battle.claim',{battleId:'hold',missionId:'attack-c',teammates:[],source:'mock'});
 const reloaded=new LocalSession(f.options);
 assert.equal(reloaded.library().saves[0].compatible,true);
 assert.deepEqual(reloaded.load(f.body.id),v);
 assert.equal(reloaded.load(f.body.id).view.activeBattles[0].request.settlementPolicy.multiplier,5)
});
test('create retry normalizes defaults and refuses an incompatible selection',t=>{
 const f=setup(t),launch={difficultyId:'standard',seed:42};
 const v=f.s.create({...f.body,launch});
 assert.deepEqual(f.s.create({...f.body,launch:{...launch,strengthByCamp:{blue:100,red:100}}}),v);
 assert.throws(()=>f.s.create({...f.body,launch:{...launch,seed:43}}),code('CONFLICT'));
 assert.throws(()=>f.s.create(f.body),code('CONFLICT'))
});
test('invalid or unknown launch settings cannot create or overwrite a save',t=>{
 const f=setup(t);
 for(const launch of [null,{...selection,seed:-1},{...selection,seed:4294967296},{...selection,difficultyId:'unknown'},{...selection,strengthByCamp:{evil:100}},{...selection,strengthByCamp:{blue:101}},{...selection,strengthByCamp:{red:300}},{...selection,strengthByCamp:null},{...selection,extra:true}]){
  assert.throws(()=>f.s.create({...f.body,launch}),code('INVALID_ARGUMENT'));
 }
 assert.deepEqual(f.s.library().saves,[])
});
test('old v0.0.24 envelope loads without changing state or authored launch parameters',t=>{
 const f=setup(t);f.s.create(f.body);act(f,'world.wait');
 const previous=read(f);delete previous.experience;writeFileSync(f.file,JSON.stringify(previous));
 const reloaded=new LocalSession(f.options),v=reloaded.load(f.body.id);
 assert.equal(v.view.tick,previous.state.tick);assert.equal(v.experience.launch,null);
 assert.equal(v.view.policy.soloMultiplier,10);
 assert.deepEqual(read(f),previous);
 assert.equal(v.experience.records.filter(r=>r.ruleId==='opening').length,1);
});
test('news is generated from real authorized occupation and is persisted as metadata only',t=>{
 const f=setup(t);f.s.create(f.body);
 const v=act(f,'region.occupy',{regionId:'zone-i'});
 const r=v.experience.records.find(r=>r.ruleId==='territory'&&r.args.regionId==='zone-i');
 assert.ok(r);assert.match(r.text['zh-CN'].body,/zone-i/);assert.match(r.text.en.body,/zone-i/);
 const before=read(f);const updated=act(f,'local.news_read',{recordId:r.id});
 assert.equal(updated.experience.records.find(x=>x.id===r.id).read,true);
 assert.deepEqual(read(f).state,before.state);assert.equal(updated.view.tick,v.view.tick);
 const once=read(f);act(f,'local.news_read',{recordId:r.id});assert.deepEqual(read(f),once);
 assert.deepEqual(new LocalSession(f.options).load(f.body.id).experience,updated.experience)
});
test('unknown or non-dialog flags cannot alter persisted data',t=>{
 const f=setup(t),v=f.s.create(f.body),before=read(f),r=v.experience.records[0];
 assert.throws(()=>act(f,'local.event_ack',{recordId:r.id}),code('INVALID_ARGUMENT'));
 assert.throws(()=>act(f,'local.news_read',{recordId:'999999:opening'}),code('NOT_FOUND'));
 assert.throws(()=>act(f,'local.news_read',{recordId:r.id,actorId:'pilot'}),code('FORBIDDEN'));
 assert.deepEqual(read(f),before)
});
test('actual story event is acknowledged once; rescue uses original actor, proxy and invitation',t=>{
 const f=setup(t,recoveryFixture),initial=f.s.create(f.body);
 let v=act(f,'world.wait');
 assert.equal(v.view.commander.status,'awaiting');
 const event=v.experience.records.find(r=>r.ruleId==='crisis');
 assert.ok(event);assert.equal(event.acknowledged,false);
 assert.equal(v.view.commander.invitations.find(o=>o.id==='test-rescue').ready,false);
 assert.throws(()=>act(f,'invitation.accept',{invitationId:'test-rescue'}),code('CONFLICT'));
 v=act(f,'local.event_ack',{recordId:event.id});
 assert.equal(v.experience.records.find(r=>r.id===event.id).acknowledged,true);
 f.s=new LocalSession(f.options);v=f.s.load(f.body.id);
 assert.equal(v.experience.records.find(r=>r.id===event.id).acknowledged,true);
 const {result}=fight(f,'test-rescue-task');
 assert.equal(result.view.commander.invitations.find(o=>o.id==='test-rescue').ready,true);
 const before=result.view.commander;
 v=act(f,'invitation.accept',{invitationId:'test-rescue'});
 assert.equal(v.view.commander.id,initial.view.commander.id);assert.equal(v.view.commander.factionId,'blue-two');
 assert.equal(v.view.commander.funds,before.funds);assert.deepEqual(v.view.commander.stock,before.stock);
 assert.equal(v.view.commander.experience,before.experience);assert.equal(v.view.commander.proxies[0].id,'deputy');
 assert.ok(v.experience.records.some(r=>r.ruleId==='recovered'));
 assert.equal(v.view.regions.find(r=>r.regionId==='zone-a').ownerFactionId,null)
});
test('waiting with no legal offers ends only actor at authoritative deadline, not campaign',t=>{
 const f=setup(t,folder=>{
  addRule(folder,[terminate]);
  const p=join(folder,'governance.json'),d=JSON.parse(readFileSync(p,'utf8'));d.recruitment.offerCrisis=false;writeFileSync(p,JSON.stringify(d));
 });
 f.s.create(f.body);let v=act(f,'world.wait');
 assert.equal(v.view.commander.status,'awaiting');
 for(let i=0;i<25&&v.view.commander.status==='awaiting';i++)v=act(f,'world.wait');
 assert.equal(v.view.commander.status,'out');assert.equal(v.view.status,'active');
 assert.ok(v.experience.records.some(r=>r.ruleId==='out'));
 assert.throws(()=>act(f,'world.wait'),code('FORBIDDEN'));
});
test('narrative follows current visibility, not raw world state or future cursor',t=>{
 const f=setup(t),pack=readLocalCatalog(f.options.packageDir).packages.get('frontier-lab');
 const k=new WorldKernel({...pack,campaignId:f.body.id});
 // Red changes an enemy-owned zone, with no involved blue-one faction.
 k.dispatch({id:'hidden',type:'region.set_owner',args:{regionId:'zone-e',factionId:'red-puppet',reason:'test'}},{kind:'operator'});
 const event=k.snapshot().history.find(e=>e.type==='region.owner_changed'&&e.payload.regionId==='zone-e');
 assert.ok(event);assert.ok(!k.playerHistory('pilot',{limit:500}).items.some(e=>e.sequence===event.sequence));
 const n=narrativeView(pack,k,{id:f.body.id,actorId:'pilot'});
 assert.ok(!n.records.some(r=>r.seq===event.sequence))
});
test('history reconstruction consumes all pages and includes late-visible earlier records',t=>{
 const f=setup(t),pack=readLocalCatalog(f.options.packageDir).packages.get('frontier-lab');
 const rows=Array.from({length:530},(_,i)=>({sequence:i+2,tick:i,type:'region.owner_changed',payload:{regionId:'zone-a',fromFactionId:null,factionId:'blue-one'}}));
 const fake={playerHistory(actor,{after,limit}){const all=rows.filter(r=>r.sequence>after);return {items:all.slice(0,limit),next:all.length>limit?all[limit-1].sequence:null}}};
 const e={id:f.body.id,actorId:'pilot'},first=narrativeView(pack,fake,e);
 assert.equal(first.records.length,530);
 rows.unshift({sequence:1,tick:0,type:'campaign.started',payload:{campaignId:e.id}});
 const second=narrativeView(pack,fake,e);assert.equal(second.records.length,531);
 assert.equal(second.records[0].ruleId,'opening');
});
test('package rules reject hidden/nonprojected narrative fields',t=>{
 const f=setup(t),p=readLocalCatalog(f.options.packageDir).packages.get('frontier-lab'),d=structuredClone(p.experience);
 d.narrative.rules[0].fields.push('secretTreasury');
 assert.throws(()=>validateExperience(d,p),code('INVALID_ARGUMENT'));
});
test('definition changes reject an existing metadata envelope rather than silently migrate',t=>{
 const f=setup(t,()=>{});f.s.create({...f.body,launch:selection});
 const file=join(f.options.packageDir,'frontier-lab','experience.json'),d=JSON.parse(readFileSync(file,'utf8'));
 d.narrative.strings.en['opening.title']='Revised';writeFileSync(file,JSON.stringify(d));
 const before=read(f),next=new LocalSession(f.options);
 assert.equal(next.library().saves[0].compatible,false);
 assert.throws(()=>next.load(f.body.id),code('CONFLICT'));
 assert.deepEqual(read(f),before)
});
test('tampered launch metadata cannot change the existing kernel policy on reload',t=>{
 const f=setup(t);f.s.create({...f.body,launch:selection});
 const v=read(f);v.experience.launch.difficultyId='relaxed';writeFileSync(f.file,JSON.stringify(v));
 const next=new LocalSession(f.options);assert.equal(next.library().saves[0].compatible,false);
 assert.throws(()=>next.load(f.body.id),code('CONFLICT'))
});
test('campaign completion yields real authored outcome dialog, acknowledged after finish',t=>{
 const f=setup(t);f.s.create(f.body);
 let v=f.s.view(f.body.id);
 for(let n=0;n<40&&v.view.status==='active'&&v.view.commander.status!=='out';n++){
  const m=v.view.missions.find(m=>m.target.side==='attack'&&m.beneficiaryFactionId==='blue-one'&&['zone-c','zone-e'].includes(m.regionId));
  v=m?fight(f,m.id).result:act(f,'world.wait')
 }
 assert.equal(v.view.status,'finished');const event=v.experience.records.find(r=>r.ruleId==='ending');
 assert.ok(event);assert.equal(event.args.outcome,v.view.outcome);
 assert.equal(act(f,'local.event_ack',{recordId:event.id}).experience.records.find(r=>r.id===event.id).acknowledged,true)
});
test('HTTP authenticates configurable start and read/ack route; launch settings cannot modify live campaign',async t=>{
 const f=setup(t),server=createLocalServer(f.options);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const html=await (await fetch(url)).text(),token=html.match(/name="owdt-token" content="([a-f0-9]+)"/)[1];
 const headers={'X-OWDT-Token':token,'Content-Type':'application/json'};
 const post=(path,value,h=headers)=>fetch(url+path,{method:'POST',headers:h,body:JSON.stringify(value)});
 const c=await (await post('/api/campaigns',{...f.body,launch:selection})).json();
 assert.equal(c.view.policy.soloMultiplier,5);const r=c.experience.records[0];
 const a={campaignId:c.save.id,id:randomUUID(),type:'local.news_read',args:{recordId:r.id}};
 assert.equal((await post('/api/action',a,{'Content-Type':'application/json'})).status,403);
 const response=await post('/api/action',a);assert.equal(response.status,200);assert.equal((await response.json()).experience.records[0].read,true);
 assert.equal((await post('/api/action',{...a,type:'local.change_launch',args:{launch:selection}})).status,403)
});
