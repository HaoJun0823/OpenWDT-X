import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync,cpSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage,commandTypes,localSaveStore} from '../packages/core/index.mjs';

const dir=fileURLToPath(new URL('./fixtures/kernel/',import.meta.url));
const fixtureMap=JSON.parse(readFileSync(join(dir,'map.json'),'utf8'));
const pkg=loadKernelPackage(dir,fixtureMap);
const clock=()=>1700000000000;
const operator={kind:'operator'};
const actor=actorId=>({kind:'actor',actorId});
const make=(opts={})=>new WorldKernel({...pkg,clock,campaignId:'test-campaign',...opts});
function cmd(k,id,type,args,principal=operator){return k.dispatch({id,type,args},principal)}
function issue(k,id,factionId='blue-two',requiresRescue=false){
 return cmd(k,`issue-${id}`,'invitation.issue',{invitationId:id,actorId:'pilot',factionId,requiresRescue})
}
function collapse(k,successorFactionId=null){
 return cmd(k,'collapse','faction.terminate',{factionId:'blue-one',successorFactionId,reason:'test-collapse'})
}
test('V2 package is data-driven, distinguishes factions from camps and unowned regions',()=>{
 const k=make(),s=k.snapshot(),view=k.overview('pilot');
 assert.equal(s.schemaVersion,2);
 assert.equal(s.flags.initialized,true);
 assert.equal(view.unowned,1);
 assert.equal(view.camps.find(c=>c.id==='blue').regions,2);
 assert.equal(view.factions.find(f=>f.id==='blue-two').arsenalId,'red-kit');
 assert.equal(view.commander.proxyCapacity,1);
 assert.equal(view.commander.proxies.length,1);
 assert.equal(k.relation('blue','red'),'hostile');
 s.regions['zone-a'].ownerFactionId=null;
 view.commander.proxies[0].name='edited';
 assert.equal(k.snapshot().regions['zone-a'].ownerFactionId,'blue-one');
 assert.equal(k.overview('pilot').commander.proxies[0].name,'Deputy');
});
test('independence preserves faction identity, assets, arsenal, membership and all actual owners',()=>{
 const k=make(),before=k.snapshot();
 cmd(k,'independent','faction.independent',{factionId:'blue-one',campId:'new-camp',name:'Independent',color:'#abcdef'});
 const s=k.snapshot();
 assert.deepEqual(s.regions,before.regions);
 assert.deepEqual(s.actors,before.actors);
 assert.deepEqual(s.factions['blue-one'],{...before.factions['blue-one'],campId:'new-camp'});
 assert.equal(k.relation('new-camp','blue'),'neutral');
 assert.equal(k.relation('red','new-camp'),'neutral');
 assert.equal(k.overview().camps.find(c=>c.id==='new-camp').regions,1);
 cmd(k,'move','faction.move',{factionId:'blue-one',campId:'red'});
 assert.equal(k.snapshot().camps['new-camp'].status,'archived');
 assert.equal(k.overview().camps.find(c=>c.id==='red').regions,2);
});
test('ordinary actor cannot seize regions, forge rank, issue an invitation or operate another actor',()=>{
 const k=make(),before=k.snapshot(),p=actor('pilot');
 for(const [type,args] of [
  ['region.set_owner',{regionId:'zone-c',factionId:'blue-one',reason:'test'}],
  ['actor.award_experience',{actorId:'pilot',amount:100}],
  ['invitation.issue',{invitationId:'forged',actorId:'pilot',factionId:'blue-two',requiresRescue:false}],
  ['actor.rename',{actorId:'helper',name:'New',callsign:'New'}],
  ['invitation.unlock',{invitationId:'forged'}]
 ])assert.throws(()=>cmd(k,'forged',type,args,p),e=>e.code==='FORBIDDEN');
 assert.deepEqual(k.snapshot(),before);
 assert.throws(()=>cmd(k,'rule','flag.set',{key:'fake',value:true},{kind:'rule'}));
});
test('custom identity and rank-based bot capacity; no human, locked BOT or duplicate recruitment',()=>{
 const k=make(),p=actor('pilot');
 cmd(k,'rename','actor.rename',{actorId:'pilot',name:'Orbit_77',callsign:'Black Crab'},p);
 assert.equal(k.overview('pilot').commander.name,'Orbit_77');
 assert.throws(()=>cmd(k,'full','squad.recruit',{actorId:'pilot',botId:'scout'},p),/capacity/);
 cmd(k,'experience','actor.award_experience',{actorId:'pilot',amount:3});
 assert.equal(k.overview('pilot').commander.proxyCapacity,2);
 assert.equal(k.snapshot().flags['promotion-observed'],true);
 for(const botId of ['helper','deputy','locked','opposition'])assert.throws(()=>cmd(k,'bad','squad.recruit',{actorId:'pilot',botId},p));
 cmd(k,'recruit','squad.recruit',{actorId:'pilot',botId:'scout'},p);
 assert.equal(k.overview('pilot').commander.proxies.length,2);
 cmd(k,'release','squad.release',{actorId:'pilot',botId:'scout'},p);
 assert.equal(k.snapshot().actors.scout.proxyOf,null);
 assert.throws(()=>cmd(k,'release-other','squad.release',{actorId:'helper',botId:'deputy'},actor('helper')));
});
test('custom rank table, not a hardcoded five-person squad or rank threshold',()=>{
 const def=structuredClone(pkg.definition);
 def.config.ranks=[{id:'one',minExperience:0,proxySlots:1,voteWeight:1},{id:'marshal',minExperience:2,proxySlots:7,voteWeight:4}];
 const k=make({definition:def});
 cmd(k,'xp','actor.award_experience',{actorId:'pilot',amount:2});
 assert.equal(k.overview('pilot').commander.proxyCapacity,7);
 assert.equal(k.overview('pilot').commander.rankId,'marshal');
});
test('creating an independent faction spends configured funds, grants no territory or public treasury',()=>{
 const k=make(),p=actor('free');
 const args={actorId:'free',factionId:'new-faction',name:'New',campId:'new-camp',campName:'New camp',color:'#123456',arsenalId:'red-kit'};
 const first=cmd(k,'create','faction.create',args,p);
 assert.equal(k.snapshot().actors.free.funds,50);
 assert.equal(k.snapshot().factions['new-faction'].funds,0);
 assert.equal(k.overview().factions.find(f=>f.id==='new-faction').regions,0);
 assert.deepEqual(cmd(k,'create','faction.create',args,p),first);
 assert.throws(()=>cmd(k,'create','faction.create',{...args,name:'Other'},p),/ID conflict/);
 assert.equal(k.snapshot().actors.free.funds,50);
});
test('crisis offers survive dissolution, preserve player and loyal proxy, public funds do not become personal',()=>{
 const k=make(),before=k.snapshot().actors.pilot;
 cmd(k,'crisis','faction.set_status',{factionId:'blue-one',status:'crisis'});
 assert.equal(k.snapshot().actors.pilot.status,'normal');
 issue(k,'safe');
 collapse(k,'blue-two');
 const s=k.snapshot();
 assert.equal(s.actors.pilot.status,'awaiting');
 assert.equal(s.actors.pilot.factionId,null);
 assert.equal(s.actors.pilot.funds,before.funds);
 assert.deepEqual(s.actors.pilot.stock,before.stock);
 assert.equal(s.actors.deputy.proxyOf,'pilot');
 assert.equal(s.actors.deputy.status,'awaiting');
 assert.equal(s.actors.scout.factionId,null);
 assert.equal(s.factions['blue-one'].funds,0);
 assert.equal(s.factions['blue-two'].funds,500);
 assert.equal(s.regions['zone-a'].ownerFactionId,'blue-two');
 assert.equal(s.invitations.safe.kind,'recovery');
 cmd(k,'accept','invitation.accept',{actorId:'pilot',invitationId:'safe'},actor('pilot'));
 const restored=k.snapshot();
 assert.equal(restored.actors.pilot.status,'normal');
 assert.equal(restored.actors.pilot.factionId,'blue-two');
 assert.equal(restored.actors.deputy.factionId,'blue-two');
 assert.equal(restored.actors.pilot.id,before.id);
 assert.equal(restored.actors.pilot.funds,before.funds);
 assert.deepEqual(restored.actors.pilot.stock,before.stock);
 assert.equal(restored.factions['blue-one'].status,'terminated');
 assert.ok(restored.history.some(e=>e.type==='actor.recovered'));
});
test('conditional rescue must be unlocked by trusted command; no reinitialization or double recovery',()=>{
 const k=make();collapse(k);issue(k,'rescue','blue-two',true);
 assert.equal(k.snapshot().regions['zone-a'].ownerFactionId,null);
 assert.equal(k.snapshot().factions['blue-one'].funds,300);
 const accept=()=>cmd(k,'accept','invitation.accept',{actorId:'pilot',invitationId:'rescue'},actor('pilot'));
 assert.throws(accept,/not available/);
 cmd(k,'unlock','invitation.unlock',{invitationId:'rescue'});
 const result=accept(),after=k.snapshot();
 assert.equal(after.actors.pilot.funds,120);
 assert.deepEqual(accept(),result);
 assert.deepEqual(k.snapshot(),after);
 assert.throws(()=>cmd(k,'again','invitation.accept',{actorId:'pilot',invitationId:'rescue'},actor('pilot')));
});
test('waiting is explicit, expiry ends a failed actor route but preserves campaign and other participants',()=>{
 const k=make();collapse(k);issue(k,'offer','blue-two',true);
 cmd(k,'wait1','world.wait',{actorId:'pilot'},actor('pilot'));
 assert.equal(k.snapshot().tick,1);
 cmd(k,'advance','world.advance',{ticks:4});
 const s=k.snapshot();
 assert.equal(s.tick,5);
 assert.equal(s.actors.pilot.status,'out');
 assert.equal(s.actors.deputy.status,'out');
 assert.equal(s.actors.helper.status,'normal');
 assert.equal(s.status,'active');
 assert.equal(s.invitations.offer.status,'expired');
 assert.throws(()=>cmd(k,'wait2','world.wait',{actorId:'pilot'},actor('pilot')));
 assert.throws(()=>issue(k,'late'));
});
test('coop is a separate clock policy; no actor-controlled global advance',()=>{
 const def=structuredClone(pkg.definition);def.config.mode='coop';def.config.clock.mode='manual-window';
 const k=make({definition:def});
 assert.throws(()=>cmd(k,'wait','world.wait',{actorId:'pilot'},actor('pilot')),e=>e.code==='FORBIDDEN');
 cmd(k,'window','world.advance',{ticks:2});
 assert.equal(k.snapshot().tick,2);
});
test('hostile invitations are rejected and a change to hostile closes existing invitations',()=>{
 const k=make();assert.throws(()=>issue(k,'enemy','red-one'));
 cmd(k,'cooperation','camp.set_relation',{a:'red',b:'blue',status:'cooperative'});
 issue(k,'allowed','red-one');
 cmd(k,'hostility','camp.set_relation',{a:'blue',b:'red',status:'hostile'});
 assert.equal(k.snapshot().invitations.allowed.status,'closed');
 assert.throws(()=>cmd(k,'accept','invitation.accept',{actorId:'pilot',invitationId:'allowed'},actor('pilot')));
});
test('save/reload keeps invitation, recovery deadline, rules, metadata and command receipts',()=>{
 const k=make();collapse(k);issue(k,'offer','blue-two',true);
 cmd(k,'wait','world.wait',{actorId:'pilot'},actor('pilot'));
 const saved=k.snapshot(),restored=make({saved});
 assert.deepEqual(restored.snapshot(),saved);
 assert.equal(cmd(restored,'wait','world.wait',{actorId:'pilot'},actor('pilot')).tick,1);
 cmd(restored,'unlock','invitation.unlock',{invitationId:'offer'});
 cmd(restored,'accept','invitation.accept',{actorId:'pilot',invitationId:'offer'},actor('pilot'));
 assert.equal(restored.snapshot().actors.pilot.status,'normal');
 assert.equal(restored.snapshot().ruleRuns.opening,1);
 assert.equal(restored.snapshot().history.filter(e=>e.type==='campaign.started').length,1);
 const page=restored.history({limit:2});assert.equal(page.items.length,2);assert.ok(page.next);
 assert.ok(restored.history({after:page.next}).items.every(e=>e.sequence>page.next));
 assert.equal(restored.history({type:'actor.recovered'}).items.length,1);
 const changed=structuredClone(pkg.definition);changed.config.creation.cost++;
 assert.throws(()=>make({saved,definition:changed}),/Save\/content mismatch/);
 const invalid=structuredClone(saved);invalid.regions['zone-a'].ownerFactionId='blue-one';
 assert.throws(()=>make({saved:invalid}),/Invalid region ownership/);
 assert.throws(()=>make({saved:{schemaVersion:1}}),/Save\/content mismatch/);
});
test('failed persistence rolls back a multi-object transaction, and command can be retried',()=>{
 let fail=false;
 const k=make({persist:()=>{if(fail)throw Error('disk full')}});
 const before=k.snapshot();fail=true;
 assert.throws(()=>collapse(k,'blue-two'),/disk full/);
 assert.deepEqual(k.snapshot(),before);
 fail=false;collapse(k,'blue-two');
 assert.equal(k.snapshot().actors.pilot.status,'awaiting');
});
test('data rules run on event metadata, support relative cadence and once-only effects',()=>{
 const def=structuredClone(pkg.definition);
 def.rules.push({id:'crisis-by-data',trigger:{event:'world.ticked',everyTicks:2},policy:'once',priority:4,when:{all:[{path:'event.tick',op:'gte',value:2}]},commands:[{type:'faction.set_status',args:{factionId:'blue-one',status:'crisis'}}]});
 const k=make({definition:def});cmd(k,'advance','world.advance',{ticks:4});
 assert.equal(k.snapshot().factions['blue-one'].status,'crisis');
 assert.equal(k.snapshot().ruleRuns['crisis-by-data'],1);
});
test('bad rule argument rejected at load; runaway rule cascade rolls back whole transaction',()=>{
 const bad=structuredClone(pkg.definition);
 bad.rules[0].commands=[{type:'world.advance',args:{ticks:1}}];
 assert.throws(()=>make({definition:bad}),/not available in rules/);
 const def=structuredClone(pkg.definition);def.config.limits.rulesPerTransaction=8;
 for(const [name,from,to] of [['flip-a',true,false],['flip-b',false,true]])def.rules.push({id:name,trigger:{event:'flag.changed'},policy:'per_event',priority:0,when:{all:[{path:'event.payload.key',op:'eq',value:'loop'},{path:'event.payload.value',op:'eq',value:from}]},commands:[{type:'flag.set',args:{key:'loop',value:to}}]});
 const k=make({definition:def}),before=k.snapshot();
 assert.throws(()=>cmd(k,'loop','flag.set',{key:'loop',value:true}),e=>e.code==='BUDGET_EXCEEDED');
 assert.deepEqual(k.snapshot(),before);
});
test('loader rejects path escape, unknown schema and unsafe symlink',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'owdt-kernel-'));
 try{
  const root=join(tmp,'pack');cpSync(dir,root,{recursive:true});
  const m=JSON.parse(readFileSync(join(root,'manifest.json')));
  writeFileSync(join(root,'manifest.json'),JSON.stringify({...m,files:{...m.files,config:'../outside.json'}}));
  assert.throws(()=>loadKernelPackage(root,fixtureMap),/Invalid package path/);
  writeFileSync(join(root,'manifest.json'),JSON.stringify({...m,schemaVersion:1}));
  assert.throws(()=>loadKernelPackage(root,fixtureMap),/Invalid schema-2 manifest/);
  writeFileSync(join(tmp,'outside.json'),'{}');
  if(process.platform!=='win32'){
   symlinkSync(join(tmp,'outside.json'),join(root,'escape.json'));
   writeFileSync(join(root,'manifest.json'),JSON.stringify({...m,files:{...m.files,config:'escape.json'}}));
   assert.throws(()=>loadKernelPackage(root,fixtureMap),/path\/size violation/);
  }
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('finished campaign rejects new commands, accepts idempotent receipt and closes offers',()=>{
 const k=make();issue(k,'open');
 const args={outcome:'complete'},r=cmd(k,'finish','campaign.finish',args);
 assert.equal(k.snapshot().invitations.open.status,'closed');
 assert.deepEqual(cmd(k,'finish','campaign.finish',args),r);
 assert.throws(()=>cmd(k,'advance','world.advance',{ticks:1}),/Campaign finished/);
});
test('the actual 4123-region Earth atlas can be used by V2 without loading scenario rules or geometry into state',()=>{
 const map=JSON.parse(readFileSync(new URL('../content/maps/earth/planet.json',import.meta.url),'utf8'));
 const def=structuredClone(pkg.definition);
 def.initial.owners=Object.fromEntries(map.regions.map(r=>[r.id,'blue-one']));
 const k=make({definition:def,map});
 assert.equal(k.overview().factions.find(f=>f.id==='blue-one').regions,4123);
 collapse(k,'blue-two');
 const s=k.snapshot();
 assert.equal(k.overview().factions.find(f=>f.id==='blue-two').regions,4123);
 assert.equal(s.history.find(e=>e.type==='region.ownership_batch_changed').payload.regionIds.length,4123);
 assert.ok(Object.values(s.regions).every(r=>Object.keys(r).length===1));
});

test('founding can be disabled or restricted to configured rank experience',()=>{
 const def=structuredClone(pkg.definition);def.config.creation.enabled=false;
 const args={actorId:'free',factionId:'found',name:'New',campId:'independent',campName:'New camp',color:'#123456',arsenalId:'red-kit'};
 const k=make({definition:def});assert.throws(()=>cmd(k,'create','faction.create',args,actor('free')),e=>e.code==='FORBIDDEN');
 assert.equal(k.snapshot().actors.free.funds,100);
 def.config.creation.enabled=true;def.config.creation.minExperience=3;
 const ranked=make({definition:def});assert.throws(()=>cmd(ranked,'create','faction.create',args,actor('free')));
 cmd(ranked,'xp','actor.award_experience',{actorId:'free',amount:3});
 cmd(ranked,'create','faction.create',args,actor('free'));assert.equal(ranked.snapshot().actors.free.funds,50);
});
test('real local save file survives a restart and a rejected transaction cannot overwrite it',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'owdt-v2-save-'));
 try{
  const store=localSaveStore(join(tmp,'world.json'));assert.equal(store.read(),null);
  const k=make({persist:store.persist});
  collapse(k);issue(k,'safety','blue-two',true);
  const before=store.read();assert.deepEqual(before,k.snapshot());
  assert.throws(()=>cmd(k,'bad','invitation.accept',{actorId:'pilot',invitationId:'safety'},actor('pilot')));
  assert.deepEqual(store.read(),before);
  const reloaded=make({saved:store.read(),persist:store.persist});cmd(reloaded,'unlock','invitation.unlock',{invitationId:'safety'});
  cmd(reloaded,'accept','invitation.accept',{actorId:'pilot',invitationId:'safety'},actor('pilot'));
  assert.equal(store.read().actors.pilot.factionId,'blue-two');
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('a second arbitrary authored package works without changing a kernel source file',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'owdt-v2-other-'));
 try{
  cpSync(dir,tmp,{recursive:true});
  // Change all fictional identifiers and content values consistently.
  const replacements={'kernel-lab':'another-world','test-grid':'different-map','blue':'dawn','red':'dusk','blue-one':'west','blue-two':'east','red-one':'night','pilot':'traveler','deputy':'wing'};
  const change=x=>Array.isArray(x)?x.map(change):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[replacements[k]??k,change(v)])):typeof x==='string'?(replacements[x]??x):x;
  for(const file of ['manifest','map','config','initial','rules']){
   const obj=change(JSON.parse(readFileSync(join(tmp,file+'.json'))));writeFileSync(join(tmp,file+'.json'),JSON.stringify(obj))
  }
  const pack=loadKernelPackage(tmp,JSON.parse(readFileSync(join(tmp,'map.json')))),k=new WorldKernel({...pack,clock,campaignId:'other-campaign'});
  cmd(k,'crisis','faction.set_status',{factionId:'west',status:'crisis'});
  cmd(k,'offer','invitation.issue',{invitationId:'safety',actorId:'traveler',factionId:'east',requiresRescue:false});
  cmd(k,'end','faction.terminate',{factionId:'west',successorFactionId:null,reason:'test'});
  cmd(k,'accept','invitation.accept',{actorId:'traveler',invitationId:'safety'},actor('traveler'));
  assert.equal(k.snapshot().actors.wing.factionId,'east');
  assert.equal(k.overview('traveler').commander.proxyCapacity,1);
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
