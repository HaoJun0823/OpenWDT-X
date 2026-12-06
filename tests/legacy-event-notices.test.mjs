
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CampaignEngine} from '../legacy/packages/core/engine.mjs';
import {loadScenarioPackages} from '../legacy/packages/content/scenario-packages.mjs';
import {validateEventNotices,projectEventNotices} from '../legacy/packages/content/event-notices.mjs';
import {loadModCatalog,resolveModReferences} from '../legacy/packages/content/mod-catalog.mjs';
const root=fileURLToPath(new URL('../content/',import.meta.url));
const library=loadScenarioPackages(root);
const w=library.worlds['signal-relay-solo'];
const create=()=>new CampaignEngine({map:w.map,scenario:w.scenario});
const notices=e=>projectEventNotices(e.state.events,w.eventNotices,'aegis');
function win(e,offer,i){
 const b=e.claim('black-crab',offer,'event-test-'+i);
 return e.settle('black-crab',b.id,{battleId:b.id,outcome:'win',trustClass:'mock-local'});
}
test('event projection follows the actual opening, phase transition and conclusion without changing gameplay',()=>{
 const e=create();
 assert.deepEqual(notices(e).map(n=>n.definitionId),['opening']);
 for(let i=0;i<5;i++)win(e,i<3?'east-aegis':'reserve-aegis',i);
 assert.deepEqual(notices(e).map(n=>n.definitionId),['opening','reserve-activation','campaign-conclusion']);
 assert.equal(e.state.status,'finished');assert.equal(e.state.players['black-crab'].supply,600);
 assert.ok(notices(e).every((n,i,a)=>i===0||a[i-1].sequence<n.sequence));
 const restored=new CampaignEngine({map:w.map,scenario:w.scenario,saved:structuredClone(e.state)});
 assert.deepEqual(notices(restored),notices(e));
});
test('near-loss warning is one-shot, sourced from a real contest, and has no gameplay effect',()=>{
 const e=create();
 for(let i=0;i<3;i++)win(e,'east-aegis',i);
 const reserve=Object.values(e.state.regions).find(r=>r.contest?.id==='front-reserve');
 const before=reserve.contest.progress;
 assert.ok(before<40);
 e.command({commandId:'pressure-1',type:'contest.adjust',args:{regionId:reserve.regionId,contestId:'front-reserve',delta:40-before}});
 assert.equal(e.state.regions[reserve.regionId].contest.progress,40);
 assert.equal(notices(e).filter(n=>n.definitionId==='relay-crisis').length,1);
 e.command({commandId:'pressure-2',type:'contest.adjust',args:{regionId:reserve.regionId,contestId:'front-reserve',delta:1}});
 assert.equal(notices(e).filter(n=>n.definitionId==='relay-crisis').length,1);
 assert.equal(e.state.regions[reserve.regionId].contest.progress,41);
 assert.equal(e.state.players['black-crab'].supply,360);
 assert.equal(e.state.players['black-crab'].stats.wins,3);
});
test('event records are validated against actual rule news and optional faction scope',()=>{
 const bad={...w.eventNotices[0],messageKey:'scenario.signal-relay.nonexistent'};
 assert.throws(()=>validateEventNotices([bad],w.scenario,library.catalogs.en),/published news/);
 assert.throws(()=>validateEventNotices([{...w.eventNotices[0],effects:[]}],w.scenario,library.catalogs.en),/Unexpected/);
 const e=create(),defs=[{...w.eventNotices[0],factionIds:['vanguard']}];
 assert.equal(projectEventNotices(e.state.events,defs,'aegis').length,0);
 assert.equal(projectEventNotices(e.state.events,defs,'vanguard').length,1);
});
test('mod catalog supports independent games, missing payload and exact reference version',()=>{
 const dir=mkdtempSync(join(tmpdir(),'owdt-mods-'));
 try{
  const mod=join(dir,'mods','vera20k','example');mkdirSync(mod,{recursive:true});
  const manifest={schemaVersion:1,backendId:'vera20k',id:'example',version:'1.0.0',name:'Example',nameZh:'示例',payload:'payload'};
  writeFileSync(join(mod,'manifest.json'),JSON.stringify(manifest));
  const ref={backendId:'vera20k',id:'example',version:'1.0.0'};
  assert.equal(resolveModReferences([ref],loadModCatalog(dir))[0].status,'payload-missing');
  mkdirSync(join(mod,'payload'));writeFileSync(join(mod,'payload','example.txt'),'test-only');
  const catalog=loadModCatalog(dir);
  assert.equal(resolveModReferences([ref],catalog)[0].status,'present');
  assert.equal(resolveModReferences([{...ref,version:'2.0.0'}],catalog)[0].status,'version-mismatch');
  assert.equal(resolveModReferences([{...ref,backendId:'other-adapter'}],catalog)[0].status,'missing');
  assert.throws(()=>resolveModReferences([ref,ref],catalog),/Duplicate/);
  assert.throws(()=>resolveModReferences([{...ref,id:null}],catalog),/Invalid/);
  manifest.payload='../escape';writeFileSync(join(mod,'manifest.json'),JSON.stringify(manifest));
  assert.throws(()=>loadModCatalog(dir),/payload/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
