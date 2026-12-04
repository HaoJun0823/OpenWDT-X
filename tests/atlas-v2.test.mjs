import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {LocalSession,readLocalCatalog} from '../packages/local-v2/session.mjs';
import {earthAtlas} from '../packages/local-v2/atlas.mjs';
import {createLocalServer} from '../apps/server-v2/server.mjs';
import {intelPaint,intelBoundary} from '../apps/web-v2/atlas.mjs';

const packageDir=fileURLToPath(new URL('../content/v2-packages/',import.meta.url));
const code=c=>e=>e.code===c;
function setup(t,packageId='atlas-lab'){
 const dir=mkdtempSync(join(tmpdir(),'owdt-atlas-v2-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const s=new LocalSession({dataDir:dir,packageDir});
 const u=s.createUser({id:randomUUID(),name:'Atlas Commander',callsign:'Cartographer'});
 const id='26000000-0000-4000-8000-000000000011',body={id,name:'Earth test',userId:u.id,packageId};
 const v=s.create(body);
 const act=(type,args={},cid=randomUUID())=>s.action({campaignId:id,id:cid,type,args});
 return {s,id,dir,v,act,body}
}
function propose(act,type,args,id='p'){
 act('proposal.create',{proposalId:id,action:{type,args}});
 act('proposal.vote',{proposalId:id,chamberKind:'faction',chamberId:'blue-one',choice:'yes'});
 return act('world.wait')
}
const shareArgs={shareId:'share-test',facilityId:'lab-player-factory',recipientFactionId:'blue-two',ttl:8};
const contractArgs=(m,planId='field-bounty',suffix='a')=>({contractId:'contract-'+suffix,planId,payer:'faction:blue-one',mission:{missionId:'funded-'+suffix,templateId:'standard',target:m.target,factionIds:['blue-one'],ttl:10,maxCompletions:planId==='field-investment'?12:3}});

test('shared atlas reuses all 4123 regions and 170 verified overview/detail tiles without political metadata',()=>{
 const a=earthAtlas();assert.equal(a.map.regions.length,4123);assert.equal(a.overview.tiles.length,170);
 assert.equal(a.overview.regions.length,a.map.regions.length);assert.deepEqual(a.overview.sites,[]);
 assert.ok(!Object.hasOwn(a.overview,'theaters'));
 assert.ok(a.overview.regions.every(r=>!Object.hasOwn(r,'ownerFactionId')&&!Object.hasOwn(r,'name')));
 const covered=new Set();
 for(const t of a.overview.tiles){
  const raw=JSON.parse(a.tile(t.id).toString());
  assert.equal(raw.id,t.id);assert.deepEqual(raw.regions.map(r=>r[0]).sort(),t.regions.map(r=>r[0]).sort());
  assert.deepEqual(raw.edges.map(e=>e[0]).sort(),t.edges.map(e=>e[0]).sort());
  for(const r of raw.regions){assert.ok(!covered.has(r[0]));covered.add(r[0])}
 }
 assert.equal(covered.size,4123)
});
test('atlas registry refuses unknown tile, and map identity is verified against exact source hash',t=>{
 const a=earthAtlas();assert.throws(()=>a.tile('../../planet'),code('NOT_FOUND'));assert.throws(()=>a.tile('t99-99'),code('NOT_FOUND'));
 const dir=mkdtempSync(join(tmpdir(),'owdt-atlas-corrupt-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const source=fileURLToPath(new URL('../content/maps/earth/',import.meta.url));
 cpSync(source,join(dir,'earth'),{recursive:true,filter:p=>!p.includes('/tiles')});
 const file=join(dir,'earth','planet.json');writeFileSync(file,readFileSync(file,'utf8')+'\n');
 assert.throws(()=>earthAtlas(dir),code('INVALID_STATE'))
});
test('Earth package is catalogued by reference, old schematic remains separately loadable',()=>{
 const c=readLocalCatalog(packageDir);assert.equal(c.errors.length,0);
 assert.equal(c.packages.get('atlas-lab').map.regions.length,4123);assert.equal(c.packages.get('frontier-lab').map.regions.length,9);
 assert.equal(c.packages.get('atlas-lab').atlas.id,'earth')
});
test('geometry endpoints require the active compatible campaign and cannot serve hidden package data',t=>{
 const {s,id,v}=setup(t);
 const a=s.atlas(id,'earth');assert.equal(a.regions.length,4123);
 assert.throws(()=>s.atlas(randomUUID(),'earth'),code('CONFLICT'));
 assert.throws(()=>s.atlas(id,'moon'),code('NOT_FOUND'));
 const b=s.create({id:randomUUID(),userId:v.save.userId,name:'schematic',packageId:'frontier-lab'});
 assert.equal(b.map.regions.length,9);assert.throws(()=>s.atlas(b.save.id,'earth'),code('NOT_FOUND'))
});
test('unknown regions paint distinctly from known unowned and stale ownership; unknown cannot leak owner',()=>{
 const colors={'blue-one':'#467da9'};
 const unknown=intelPaint({level:0,ownerFactionId:'blue-one'},'land',colors);
 assert.equal(unknown.fill,intelPaint(undefined,'land',colors).fill);
 const empty=intelPaint({level:1,ownerFactionId:null,stale:false},'land',colors);
 const known=intelPaint({level:2,ownerFactionId:'blue-one',stale:false},'land',colors);
 const stale=intelPaint({level:2,ownerFactionId:'blue-one',stale:true},'land',colors);
 assert.equal(new Set([unknown.fill,empty.fill,known.fill,stale.fill]).size,4);
 assert.equal(stale.currentOwner,null);assert.equal(unknown.currentOwner,null);
 assert.notEqual(intelPaint(undefined,'land',colors).fill,intelPaint(undefined,'water',colors).fill)
});
test('known boundary requires two current actual different owners, not unknown or neutral/stale',()=>{
 const a={level:2,ownerFactionId:'a'},b={level:1,ownerFactionId:'b'};
 assert.equal(intelBoundary(a,b),true);assert.equal(intelBoundary(a,{...b,stale:true}),false);
 assert.equal(intelBoundary(a,{level:0,ownerFactionId:'b'}),false);assert.equal(intelBoundary(a,{level:1,ownerFactionId:null}),false);assert.equal(intelBoundary(a,a),false)
});
test('initial Earth view uses real topology with no owner field in all unknown observations',t=>{
 const {v}=setup(t);
 assert.equal(v.map.regions.length,4123);assert.equal(v.presentation.atlasId,'earth');
 const unknown=v.view.regions.filter(r=>r.level===0);
 assert.ok(unknown.length>4000);assert.ok(unknown.every(r=>!Object.hasOwn(r,'ownerFactionId')));
 assert.ok(v.map.regions.every(r=>Object.keys(r).sort().join(',')==='domain,id,neighbors'));
 assert.ok(v.view.missions.some(m=>v.presentation.objectives.includes(m.regionId)));
 assert.ok(v.view.shareablePermits.includes('special-factory'));assert.ok(v.view.canDaily)
});
test('bilateral army-use agreement opens with both votes; factory and permits remain separate',t=>{
 const {act,v}=setup(t);
 const before=v.view.ownedFacilities.find(x=>x.id===shareArgs.facilityId);
 const r=propose(act,'facility.share',shareArgs);
 assert.equal(r.view.governance.proposals[0].status,'executed');
 const g=r.view.facilityShares.find(g=>g.id===shareArgs.shareId);
 assert.equal(g.status,'open');assert.equal(g.recipientFactionId,'blue-two');assert.deepEqual(g.capabilityIds,['fortress-defense']);
 assert.equal(r.view.ownedFacilities.find(x=>x.id===before.id).ownerFactionId,before.ownerFactionId);
 assert.ok(r.view.shareablePermits.includes('special-factory'));
 const x=propose(act,'facility.revoke_share',{shareId:g.id},'revoke');
 assert.equal(x.view.facilityShares.find(x=>x.id===g.id).status,'closed')
});
test('joint operation establishes separate mission with fixed territorial beneficiary and can be closed by proposal',t=>{
 const {act,v}=setup(t);
 const m=v.view.missions.find(m=>m.id==='attack-c');
 const x=propose(act,'diplomacy.joint_operation',{factionId:'blue-one',partnerFactionId:'blue-two',missionId:'joint-test',templateId:m.templateId,contestId:m.target.contestId,side:m.target.side,ttl:8,maxCompletions:10});
 const g=x.view.governance.jointOperations[0];
 assert.equal(g.status,'open');assert.equal(g.partnerFactionId,'blue-two');
 assert.equal(x.view.missions.find(m=>m.id==='joint-test').beneficiaryFactionId,'blue-one');
 const y=propose(act,'diplomacy.close_joint',{missionId:g.id},'end-joint');
 assert.equal(y.view.governance.jointOperations[0].status,'closed');assert.ok(!y.view.missions.some(m=>m.id==='joint-test'));assert.ok(y.view.missions.some(m=>m.id==='attack-c'))
});
test('public funding through officer daily authorization uses actual treasury and enforces combined cycle cap',t=>{
 const {act,v}=setup(t),m=v.view.missions.find(m=>m.id==='attack-c'),a=contractArgs(m);
 const x=act('governance.daily',{action:{type:'contract.publish',args:a}});
 assert.equal(x.view.tick,0);assert.equal(x.view.faction.funds,v.view.faction.funds-75);assert.equal(x.view.dailyUsed,75);
 assert.ok(x.view.missions.some(m=>m.id==='funded-a'));assert.equal(x.view.contracts.find(c=>c.id===a.contractId).payer,'faction:blue-one');
 assert.throws(()=>act('governance.daily',{action:{type:'contract.publish',args:contractArgs(m,'field-bounty','b')}}),code('FORBIDDEN'));
 const y=act('world.wait');assert.equal(y.view.dailyUsed,0)
});
test('public investment goes through majority, pays true setup cost, and has recorded contract lifecycle',t=>{
 const {act,v}=setup(t),m=v.view.missions.find(m=>m.id==='attack-c');
 const a=contractArgs(m,'lab-public-investment');
 const x=propose(act,'contract.publish',a);
 assert.equal(x.view.governance.proposals[0].status,'executed');
 assert.ok(x.view.contracts.some(c=>c.id===a.contractId&&c.status==='open'));
 assert.ok(x.view.publicPlans.some(p=>p.id==='lab-public-investment'&&p.cost===60));
 const y=propose(act,'contract.close',{contractId:a.contractId},'close-funding');
 assert.equal(y.view.contracts.find(c=>c.id===a.contractId).status,'closed');
 assert.ok(y.view.missions.some(m=>m.id===a.mission.missionId)) // close funding, not the underlying war mission
});
test('public funding cannot be published from a foreign treasury or secret site through local proposals',t=>{
 const {act,v}=setup(t),m=v.view.missions.find(m=>m.id==='attack-c'),a=contractArgs(m);
 for(const args of [{...a,payer:'faction:blue-two'},{...a,mission:{...a.mission,templateId:'restricted-scout',target:{kind:'site',siteId:'secret-site'}}}]){
  assert.throws(()=>act('proposal.create',{proposalId:'forged',action:{type:'contract.publish',args}}),code('FORBIDDEN'))
 }
 assert.throws(()=>act('contract.close',{contractId:'unknown'}),code('FORBIDDEN'))
});
test('atlas save reload retains identical view and references geometry, not a duplicated map in envelope',t=>{
 const {s,id,dir,act}=setup(t);const before=act('world.wait');
 const next=new LocalSession({dataDir:dir,packageDir}),v=next.load(id);
 assert.deepEqual(v.view,before.view);assert.equal(v.map.regions.length,4123);
 const e=JSON.parse(readFileSync(join(dir,'campaigns',id+'.json'),'utf8'));
 assert.ok(!Object.hasOwn(e,'map'));assert.equal(e.state.mapDigest,earthAtlas().digest);
 assert.equal(next.atlas(id,'earth').sourceHash,earthAtlas().overview.sourceHash)
});
test('Earth battle campaign completes two real region captures and authored victory, not a front-end win flag',t=>{
 const dir=mkdtempSync(join(tmpdir(),'owdt-atlas-win-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const s=new LocalSession({dataDir:dir,packageDir}),u=s.createUser({id:'24000000-0000-4000-8000-000000000002',name:'Atlas test',callsign:'Cartographer'}),id='24000000-0000-4000-8000-000000000001';
 let v=s.create({id,name:'Earth acceptance',userId:u.id,packageId:'atlas-lab'}),n=0;
 const act=(type,args={})=>s.action({campaignId:id,id:'smoke-'+(++n),type,args});
 for(let i=0;i<39&&v.view.status==='active';i++){
  const m=v.view.missions.find(m=>m.target.side==='attack'&&m.beneficiaryFactionId==='blue-one'&&v.presentation.objectives.includes(m.regionId));
  if(m){const battleId='earth-'+i;act('battle.claim',{battleId,missionId:m.id,teammates:[],source:'mock'});act('local.mock_start',{battleId});v=act('local.mock_result',{battleId,outcome:'win'})}else v=act('world.wait')
 }
 assert.equal(v.view.outcome,'frontier-secured');assert.equal(v.view.status,'finished');
 assert.ok(v.presentation.objectives.every(k=>v.view.regions.find(r=>r.regionId===k).ownerFactionId==='blue-one'));
 assert.ok(v.history.items.some(e=>e.type==='campaign.finished'))
});
test('actual HTTP atlas endpoints enforce token/campaign binding and serve only whitelisted geometry',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'owdt-atlas-http-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const server=createLocalServer({dataDir:dir,packageDir});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const html=await (await fetch(url)).text(),token=html.match(/name="owdt-token" content="([a-f0-9]+)"/)[1],headers={'X-OWDT-Token':token,'Content-Type':'application/json'};
 const post=(path,value)=>fetch(url+path,{method:'POST',headers,body:JSON.stringify(value)});
 const u=await(await post('/api/users',{id:randomUUID(),name:'HTTP',callsign:'HTTP'})).json(),id=randomUUID();
 const response=await post('/api/campaigns',{id,userId:u.id,name:'Atlas HTTP',packageId:'atlas-lab'});assert.equal(response.status,200);await response.json();
 const route='/api/atlas/earth?campaignId='+id;
 assert.equal((await fetch(url+route)).status,403);
 const a=await(await fetch(url+route,{headers})).json();assert.equal(a.regions.length,4123);assert.equal(a.tiles.length,170);
 assert.ok(a.regions.every(r=>!Object.hasOwn(r,'ownerFactionId')));
 const tile=await(await fetch(url+a.tileBase+a.tiles[0].id+'.json?campaignId='+id,{headers})).json();assert.equal(tile.id,a.tiles[0].id);
 assert.equal((await fetch(url+a.tileBase+'t99-99.json?campaignId='+id,{headers})).status,404);
 assert.equal((await fetch(url+'/api/atlas/earth?campaignId=wrong',{headers})).status,409);
 assert.equal((await fetch(url+'/api/atlas/earth/tiles/initial.json?campaignId='+id,{headers})).status,404)
});
