import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage,localSaveStore} from '../packages/core/v2/index.mjs';
const dir=fileURLToPath(new URL('./fixtures/facilities-v2/',import.meta.url));
const map=JSON.parse(readFileSync(join(dir,'map.json'),'utf8')),pkg=loadKernelPackage(dir,map);
const operator={kind:'operator'},actor=actorId=>({kind:'actor',actorId}),clock=()=>1700000000000;
function def(){
 const d=structuredClone(pkg.definition);
 d.director.fronts.maxNewPerTick=0;
 for(const b of d.initial.actors.filter(a=>a.kind==='bot'))d.director.simulation.botPolicies[b.id]={enabled:false,skill:100,followBps:0,weights:{attack:100,defense:100,site:100,recovery:100}};
 return d
}
const make=(options={})=>new WorldKernel({...pkg,definition:def(),campaignId:'facility-test',clock,...options});
const cmd=(k,id,type,args,principal=operator)=>k.dispatch({id,type,args},principal);
const row=(k,id)=>k.snapshot().facilities.instances[id];
const funds=(k,id='blue-one')=>k.snapshot().factions[id].funds;
const stock=(k,id='blue-two',item='red-mcv')=>k.snapshot().factions[id].stock[item]??0;
const pool=k=>k.snapshot().economy.pools['production-fund'];
const permits=(k,id='blue-one')=>k.snapshot().facilities.permits[id]??[];
const view=(k,id='pilot')=>k.overview(id).facilities;
const advance=(k,id='advance',ticks=1)=>cmd(k,id,'world.advance',{ticks});
const destroy=(k,id)=>cmd(k,'destroy-'+id,'facility.destroy',{facilityId:id});
const control=(k,regionId,factionId,id='control')=>cmd(k,id,'region.set_owner',{regionId,factionId,reason:'test_control'});
const restore=(k,id)=>cmd(k,'restore-'+id,'facility.restore',{facilityId:id});
const share=(k,id='share',ttl=10,facilityId='original-factory',recipientFactionId='blue-one')=>cmd(k,id,'facility.share',{shareId:id,facilityId,recipientFactionId,ttl});
const build=(k,id,templateId='refinery',regionId='zone-a',factionId='blue-one',principal=operator)=>cmd(k,'build-'+id,'facility.build',{facilityId:id,templateId,regionId,factionId},principal);
const grant=(k,factionId='blue-one',templateId='special-factory')=>cmd(k,'grant-'+factionId+'-'+templateId,'facility.grant_permit',{factionId,templateId});
function claim(k,id,actorId='pilot',missionId='attack-c',source='mock',extra={}){
 return cmd(k,'claim-'+id,'battle.claim',{actorId,battleId:id,missionId,teammates:[],source,...extra},actor(actorId)).value
}
function start(k,id){return cmd(k,'start-'+id,'battle.start',{battleId:id,requestDigest:k.battle(id).requestDigest})}
function settle(k,id,outcome='win'){
 const b=k.battle(id);return cmd(k,'settle-'+id,'battle.settle',{battleId:id,requestDigest:b.requestDigest,source:b.source,outcome})
}
test('initial data separates placement, controlling faction, durable build permit and active capability',()=>{
 const k=make(),s=k.snapshot();
 assert.equal(row(k,'original-factory').ownerFactionId,'blue-two');
 assert.deepEqual(permits(k,'blue-two'),['special-factory']);assert.deepEqual(permits(k),[]);
 assert.deepEqual(view(k,'helper').capabilities,['fortress-defense']);assert.deepEqual(view(k).capabilities,[]);
 assert.equal(s.facilities.lastCycle,0);assert.equal(stock(k),0);assert.equal(funds(k),300)
});
test('one facility per controlled region; ordinary actor cannot spend public treasury',()=>{
 const k=make(),before=k.snapshot();
 assert.throws(()=>build(k,'duplicate'),/slot/);
 assert.throws(()=>build(k,'foreign','refinery','zone-c'),/controlled region/);
 assert.throws(()=>build(k,'unauthorized','refinery','zone-a','blue-one',actor('pilot')),e=>e.code==='FORBIDDEN');
 assert.deepEqual(k.snapshot(),before)
});
test('construction costs funds once, acceleration bounded, facility becomes active after remaining cycles',()=>{
 const k=make();destroy(k,'oil-base');
 const a=build(k,'new');assert.equal(a.value.status,'building');assert.equal(funds(k),220);assert.equal(row(k,'new').remaining,3);
 assert.deepEqual(build(k,'new'),a);
 cmd(k,'boost','facility.accelerate',{facilityId:'new',ticks:1});assert.equal(funds(k),210);assert.equal(row(k,'new').remaining,2);
 assert.throws(()=>cmd(k,'overboost','facility.accelerate',{facilityId:'new',ticks:1}),/limit/);
 advance(k,'one');assert.equal(row(k,'new').remaining,1);
 advance(k,'two');assert.equal(row(k,'new').status,'active');assert.equal(funds(k),210);
 advance(k,'three');assert.equal(funds(k),255);
 assert.equal(k.history({type:'facility.completed'}).items.length,1);
 assert.equal(k.ledger({account:'faction:blue-one'}).items.filter(x=>x.reason==='facility_construction').length,1)
});
test('construction validation enforces domain, arsenal and separate build permits',()=>{
 const k=make();destroy(k,'oil-base');
 assert.throws(()=>build(k,'factory','special-factory'),/requirements/);
 assert.throws(()=>build(k,'mind','mind-array'),/requirements/);
 grant(k);build(k,'factory','special-factory');assert.equal(row(k,'factory').status,'building');
 const d=def();d.initial.owners['zone-d']='blue-one';const l=make({definition:d});
 assert.throws(()=>build(l,'land-on-water','refinery','zone-d'),/requirements/);
 build(l,'water-relay','relay','zone-d');assert.equal(row(l,'water-relay').status,'building')
});
test('funds insufficient to construct or accelerate rolls back all state',()=>{
 const d=def();d.initial.factions.find(f=>f.id==='blue-one').funds=85;const k=make({definition:d});
 destroy(k,'oil-base');grant(k);const before=k.snapshot();assert.throws(()=>build(k,'expensive','special-factory'),/Insufficient/);assert.deepEqual(k.snapshot(),before);
 build(k,'cheap');assert.equal(funds(k),5);const built=k.snapshot();
 assert.throws(()=>cmd(k,'boost','facility.accelerate',{facilityId:'cheap',ticks:1}),/Insufficient/);assert.deepEqual(k.snapshot(),built)
});
test('upkeep and finite production use existing ledger; refinery and factory have distinct outputs',()=>{
 const k=make();advance(k,'cycles',2);
 assert.equal(funds(k),390);assert.equal(funds(k,'blue-two'),180);assert.equal(funds(k,'red-one'),390);
 assert.equal(stock(k),2);assert.equal(pool(k).funds,4900);assert.equal(pool(k).stock['red-mcv'],8);
 const z=k.snapshot().facilities.lastSummary;assert.equal(z.maintained,3);assert.equal(z.maintenance,20);assert.equal(z.income,50);assert.deepEqual(z.stock,{'red-mcv':1});
 assert.ok(k.ledger().items.some(r=>r.reason==='facility_production'&&r.to==='faction:blue-two'));
 assert.deepEqual(make({saved:k.snapshot()}).snapshot(),k.snapshot())
});
test('depleted production source yields partial output, then zero without negative balance',()=>{
 const d=def();const p=d.economy.pools.find(p=>p.id==='production-fund');p.funds=30;p.stock['red-mcv']=1;
 const k=make({definition:d});advance(k,'first');
 assert.equal(funds(k),325);assert.equal(pool(k).funds,0);assert.equal(stock(k),1);
 advance(k,'second');assert.equal(funds(k),320);assert.equal(stock(k),1);
 assert.equal(k.snapshot().facilities.lastSummary.income,0);assert.deepEqual(k.snapshot().facilities.lastSummary.stock,{})
});
test('maintenance shortfall disables facilities without debt or automatic restart',()=>{
 const d=def();d.initial.factions.find(f=>f.id==='blue-two').funds=9;
 const k=make({definition:d});advance(k);
 assert.equal(row(k,'original-factory').status,'disabled');assert.equal(row(k,'original-factory').reason,'maintenance_unfunded');
 assert.equal(stock(k),0);assert.equal(funds(k,'blue-two'),9);assert.deepEqual(view(k,'helper').capabilities,[]);
 assert.throws(()=>restore(k,'original-factory'),/Insufficient/);
 cmd(k,'fund','economy.transfer',{from:'pool:production-fund',to:'faction:blue-two',asset:'funds',amount:40,reason:'test_funding'});
 advance(k,'still-disabled');assert.equal(row(k,'original-factory').status,'disabled');
 restore(k,'original-factory');assert.equal(funds(k,'blue-two'),29);assert.deepEqual(view(k,'helper').capabilities,['fortress-defense']);
 advance(k,'active');assert.equal(funds(k,'blue-two'),19);assert.equal(stock(k),1)
});
test('maintenance precedes production; own refinery income cannot retroactively fund an unfunded factory',()=>{
 const d=def();d.initial.owners['zone-b']='blue-one';d.initial.factions.find(f=>f.id==='blue-one').funds=5;
 const k=make({definition:d});advance(k);
 assert.equal(row(k,'oil-base').status,'active');assert.equal(row(k,'original-factory').status,'disabled');assert.equal(funds(k),50);assert.equal(stock(k,'blue-one'),0)
});
test('public produced stock can be transferred through authorized ledger, not claimed freely by BOT or player',()=>{
 const k=make();advance(k);
 assert.throws(()=>cmd(k,'forge','economy.transfer',{from:'faction:blue-two',to:'actor:pilot',asset:'red-mcv',amount:1,reason:'test'},actor('pilot')),e=>e.code==='FORBIDDEN');
 cmd(k,'allocate','economy.transfer',{from:'faction:blue-two',to:'actor:helper',asset:'red-mcv',amount:1,reason:'factory_allocation'});
 assert.equal(stock(k),0);assert.equal(k.snapshot().actors.helper.stock['red-mcv'],1)
});
test('capture disables ordinary installation, grants authored permit and retains prior permit without old capability',()=>{
 const k=make();control(k,'zone-b','blue-one');
 assert.equal(row(k,'original-factory').ownerFactionId,'blue-one');assert.equal(row(k,'original-factory').status,'disabled');
 assert.deepEqual(permits(k,'blue-two'),['special-factory']);assert.deepEqual(permits(k),['special-factory']);
 assert.deepEqual(view(k,'helper').capabilities,[]);assert.deepEqual(view(k).capabilities,[]);
 restore(k,'original-factory');assert.deepEqual(view(k).capabilities,['fortress-defense']);
 assert.equal(funds(k),280);assert.equal(funds(k,'blue-two'),200);
 control(k,'zone-b','red-one','lose');assert.deepEqual(view(k).capabilities,[]);assert.deepEqual(permits(k),['special-factory'])
});
test('captured construction is destroyed; completed destructive special facility loses charge and cannot be restored',()=>{
 const k=make();destroy(k,'oil-base');build(k,'new');
 control(k,'zone-a','red-one');assert.equal(row(k,'new').status,'destroyed');assert.equal(row(k,'new').remaining,0);
 assert.equal(funds(k),220);assert.throws(()=>restore(k,'new'));
 advance(k);assert.equal(row(k,'mind-tower').charge,1);
 control(k,'zone-c','blue-one','capture');assert.equal(row(k,'mind-tower').status,'destroyed');assert.equal(row(k,'mind-tower').charge,0);
 build(k,'replace','refinery','zone-c');assert.equal(row(k,'replace').status,'building')
});
test('unowned captured installation remains disabled until a legal new controller restores it',()=>{
 const k=make();control(k,'zone-b',null);
 assert.equal(row(k,'original-factory').status,'disabled');assert.equal(row(k,'original-factory').ownerFactionId,null);
 assert.throws(()=>restore(k,'original-factory'),/not controlled/);
 control(k,'zone-b','red-one','new');restore(k,'original-factory');
 assert.equal(row(k,'original-factory').ownerFactionId,'red-one');assert.equal(row(k,'original-factory').status,'active')
});
test('use share does not confer construction permit, factory ownership or produced stock',()=>{
 const k=make();share(k);
 assert.deepEqual(view(k).capabilities,['fortress-defense']);assert.deepEqual(permits(k),[]);
 advance(k);assert.equal(stock(k,'blue-one'),0);assert.equal(stock(k,'blue-two'),1);
 destroy(k,'oil-base');assert.throws(()=>build(k,'no-permit','special-factory'),/requirements/)
});
test('sharing requires active facility and cooperative parties; expires and revokes on diplomatic or ownership changes',()=>{
 const k=make();assert.throws(()=>share(k,'enemy',10,'original-factory','red-one'),/unavailable/);
 share(k,'short',1);advance(k);
 assert.equal(k.snapshot().facilities.shares.short.status,'closed');assert.deepEqual(view(k).capabilities,[]);
 share(k,'later');cmd(k,'split','faction.independent',{factionId:'blue-one',campId:'new-camp',name:'New',color:'#abcdef'});
 assert.equal(k.snapshot().facilities.shares.later.status,'closed');assert.deepEqual(view(k).capabilities,[]);
 const l=make();share(l);control(l,'zone-b','red-one');assert.equal(l.snapshot().facilities.shares.share.status,'closed')
});
test('disabled sharing temporarily suspends use, restoration can reactivate existing valid share',()=>{
 const k=make();share(k);cmd(k,'stop','facility.disable',{facilityId:'original-factory'});
 assert.equal(k.snapshot().facilities.shares.share.status,'open');assert.deepEqual(view(k).capabilities,[]);
 restore(k,'original-factory');assert.deepEqual(view(k).capabilities,['fortress-defense']);
 cmd(k,'revoke','facility.revoke_share',{shareId:'share'});assert.deepEqual(view(k).capabilities,[])
});
test('build permission can be revoked separately from operating an existing controlled factory',()=>{
 const k=make();cmd(k,'revoke','facility.revoke_permit',{factionId:'blue-two',templateId:'special-factory'});
 assert.deepEqual(permits(k,'blue-two'),[]);assert.deepEqual(view(k,'helper').capabilities,['fortress-defense'])
});
test('mock request freezes compatible facility capability; lost share cancels unstarted request and releases reward escrow',()=>{
 const k=make();share(k);const req=claim(k,'one');
 assert.deepEqual(req.request.facilityCapabilities,['fortress-defense']);
 assert.equal(k.snapshot().economy.escrows['reward:one'].funds,120);
 cmd(k,'revoke','facility.revoke_share',{shareId:'share'});
 assert.equal(k.battle('one').status,'canceled');assert.equal(k.snapshot().economy.escrows['reward:one'].funds,0);
 assert.throws(()=>start(k,'one'),/cannot start/)
});
test('already started battle keeps frozen capability while current access is lost',()=>{
 const k=make();share(k);claim(k,'one');start(k,'one');
 cmd(k,'revoke','facility.revoke_share',{shareId:'share'});
 assert.equal(k.battle('one').status,'running');assert.equal(k.battle('one').worldEligible,true);
 assert.deepEqual(view(k).capabilities,[]);assert.deepEqual(k.battle('one').request.facilityCapabilities,['fortress-defense']);
 settle(k,'one');assert.equal(k.battle('one').settlement.appliedWP,10)
});
test('external profile does not claim unverified facility capabilities; ordinary combat remains available without any facilities',()=>{
 const k=make();share(k);
 assert.deepEqual(claim(k,'external','pilot','attack-c','external').request.facilityCapabilities,[]);
 const d=def();d.facilities.placements=[];const l=make({definition:d});
 const r=claim(l,'basic');assert.deepEqual(r.request.facilityCapabilities,[]);start(l,'basic');assert.equal(settle(l,'basic').value.appliedWP,10)
});
test('tactical capability compatibility is checked against selected cross-arsenal MCV and profile',()=>{
 const d=def(),t=d.facilities.templates.find(t=>t.id==='special-factory');t.effects.find(e=>e.type==='unlock').arsenalIds=['red-kit'];
 const k=make({definition:d});share(k);
 assert.deepEqual(claim(k,'mcv','pilot','attack-c','mock',{mcvId:'red-mcv'}).request.facilityCapabilities,['fortress-defense']);
 const l=make({definition:d});share(l);assert.deepEqual(claim(l,'basic').request.facilityCapabilities,[])
});
test('war capture actually reconciles facility ownership before next cycle production',()=>{
 const d=def();d.rules[0].commands.find(c=>c.type==='contest.open').args.target=10;
 d.facilities.placements.find(p=>p.id==='mind-tower').templateId='refinery';
 const k=make({definition:d});claim(k,'win');start(k,'win');settle(k,'win');
 assert.equal(k.snapshot().regions['zone-c'].ownerFactionId,'blue-one');
 assert.equal(row(k,'mind-tower').ownerFactionId,'blue-one');assert.equal(row(k,'mind-tower').status,'disabled');
 assert.equal(funds(k),345);assert.equal(k.snapshot().facilities.lastSummary.income,50)
});
test('faction collapse transfers public stock through ledger and preserves private stock; facilities follow new owner disabled',()=>{
 const k=make();advance(k,'production',2);
 assert.equal(stock(k),2);
 cmd(k,'collapse','faction.terminate',{factionId:'blue-two',successorFactionId:'blue-one',reason:'test'});
 const s=k.snapshot();
 assert.equal(stock(k,'blue-two'),0);assert.equal(stock(k,'blue-one'),2);assert.equal(funds(k),570);assert.equal(funds(k,'blue-two'),0);
 assert.equal(row(k,'original-factory').ownerFactionId,'blue-one');assert.equal(row(k,'original-factory').status,'disabled');
 assert.equal(s.actors.pilot.stock['red-mcv'],2);assert.equal(s.actors.helper.status,'awaiting');
 assert.ok(k.ledger().items.some(r=>r.reason==='faction_inheritance'&&r.asset==='red-mcv'))
});
test('without successor public stock is frozen and installation loses operational control',()=>{
 const k=make();advance(k);
 cmd(k,'collapse','faction.terminate',{factionId:'blue-two',successorFactionId:null,reason:'test'});
 assert.equal(stock(k),1);assert.equal(row(k,'original-factory').ownerFactionId,null);
 assert.throws(()=>cmd(k,'take','economy.transfer',{from:'faction:blue-two',to:'actor:pilot',asset:'red-mcv',amount:1,reason:'test'}),/unavailable/)
});
test('new factions in a facility-enabled world have one empty audited public inventory',()=>{
 const k=make();cmd(k,'found','faction.create',{actorId:'free',factionId:'new-faction',name:'New',campId:'new-camp',campName:'New',color:'#123456',arsenalId:'blue-kit'},actor('free'));
 assert.deepEqual(k.snapshot().factions['new-faction'].stock,{});
 cmd(k,'grant-stock','economy.transfer',{from:'pool:production-fund',to:'faction:new-faction',asset:'red-mcv',amount:1,reason:'allocation'});
 assert.equal(stock(k,'new-faction'),1)
});
test('radar, command and relay expose active typed strategic effects, no effects from disabled installations',()=>{
 const d=def();d.initial.owners['zone-b']='blue-one';d.initial.owners['zone-d']='blue-one';
 d.facilities.placements=[
 {id:'radar',templateId:'radar-matrix',regionId:'zone-a',status:'active',grantPermitOnControl:false},
 {id:'command',templateId:'command-post',regionId:'zone-b',status:'active',grantPermitOnControl:false},
 {id:'relay',templateId:'relay',regionId:'zone-d',status:'active',grantPermitOnControl:false}];
 const k=make({definition:d});
 assert.deepEqual(view(k).radar,{'zone-a':25,'zone-b':25});assert.equal(view(k).commandCapacity,2);assert.deepEqual(view(k).relays,['long-range-route']);
 cmd(k,'disable','facility.disable',{facilityId:'radar'});assert.deepEqual(view(k).radar,{})
});
test('charged ability validates range/target relation and consumes charge exactly once, without invented automatic capture',()=>{
 const k=make();
 const args={facilityId:'mind-tower',targetRegionId:'zone-b'};
 assert.throws(()=>cmd(k,'early','facility.activate',args),/not charged/);
 advance(k,'charge',2);assert.equal(row(k,'mind-tower').charge,2);
 assert.throws(()=>cmd(k,'far','facility.activate',{...args,targetRegionId:'zone-a'}),/Invalid ability target/);
 const r=cmd(k,'activate','facility.activate',args);assert.equal(row(k,'mind-tower').charge,0);assert.equal(k.snapshot().regions['zone-b'].ownerFactionId,'blue-two');
 assert.deepEqual(cmd(k,'activate','facility.activate',args),r);
 assert.throws(()=>cmd(k,'repeat','facility.activate',args),/not charged/);
 assert.equal(k.history({type:'facility.activated'}).items.length,1)
});
test('authored rule may react to a charged ability event, keeping narrative and actual effects outside engine',()=>{
 const d=def();d.rules.push({id:'ability-effect',trigger:{event:'facility.activated'},policy:'once',priority:5,when:{all:[{path:'event.payload.abilityId',op:'eq',value:'influence-wave'},{path:'event.payload.targetRegionId',op:'eq',value:'zone-b'}]},commands:[{type:'flag.set',args:{key:'wave-triggered',value:true}}]});
 const k=make({definition:d});advance(k,'charge',2);cmd(k,'fire','facility.activate',{facilityId:'mind-tower',targetRegionId:'zone-b'});
 assert.equal(k.snapshot().flags['wave-triggered'],true);assert.equal(k.snapshot().ruleRuns['ability-effect'],1)
});
test('paused world and terminal state cannot generate facility output or advance charges',()=>{
 const k=make();cmd(k,'pause','world.pause',{});assert.throws(()=>advance(k),/paused/);
 assert.equal(stock(k),0);assert.equal(row(k,'mind-tower').charge,0);
 cmd(k,'resume','world.resume',{});advance(k,'next');
 cmd(k,'finish','campaign.finish',{outcome:'done'});const before=k.snapshot();
 assert.throws(()=>advance(k,'after'));assert.deepEqual(k.snapshot(),before)
});
test('save restore verifies slot, control, shares, charge, stock and cycle invariants',()=>{
 const k=make();share(k);advance(k);
 const s=k.snapshot();assert.deepEqual(make({saved:s}).snapshot(),s);
 for(const alter of [
  x=>x.facilities.instances['original-factory'].ownerFactionId='blue-one',
  x=>x.facilities.instances['mind-tower'].charge=3,
  x=>x.facilities.lastCycle=0,
  x=>x.facilities.shares.share.recipientFactionId='red-one',
  x=>x.factions['blue-two'].stock['red-mcv']++,
  x=>x.facilities.instances.copy={...x.facilities.instances['oil-base'],id:'copy'}
 ]){const v=structuredClone(s);alter(v);assert.throws(()=>make({saved:v}))}
});
test('disk failure rolls back maintenance, production, construction progress and time together',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'owdt-facility-'));
 try{
  const store=localSaveStore(join(tmp,'world.json'));let fail=false;
  const k=make({persist:s=>{if(fail)throw Error('disk');store.persist(s)}});
  destroy(k,'oil-base');build(k,'build');const before=k.snapshot();fail=true;
  assert.throws(()=>advance(k),/disk/);assert.deepEqual(k.snapshot(),before);assert.deepEqual(store.read(),before);
  const l=make({saved:store.read(),persist:store.persist});advance(l);assert.equal(stock(l),1);assert.equal(row(l,'build').remaining,2);
  assert.deepEqual(make({saved:store.read()}).snapshot(),l.snapshot())
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('bad data rejects unknown pool, invalid acceleration, overlapping placements and unsupported ability',()=>{
 for(const alter of [
  d=>delete d.economy,
  d=>d.facilities.templates[0].effects[0].poolId='missing',
  d=>d.facilities.templates[0].acceleration.maxTicks=3,
  d=>d.facilities.placements[1].regionId='zone-a',
  d=>d.facilities.templates.at(-1).effects[0].target='arbitrary',
  d=>d.facilities.templates[1].effects[0].profileIds=['missing']
 ]){const d=def();alter(d);assert.throws(()=>make({definition:d}))}
});

test('factory rebuilding after losing original site uses durable construction permit, not shared use or retained stock',()=>{
 const k=make();control(k,'zone-b','blue-one');restore(k,'original-factory');
 control(k,'zone-b','red-one','loss');assert.deepEqual(view(k).capabilities,[]);assert.deepEqual(permits(k),['special-factory']);
 destroy(k,'oil-base');build(k,'rebuilt','special-factory');
 assert.deepEqual(view(k).capabilities,[]);
 advance(k,'build-cycles',3);assert.equal(row(k,'rebuilt').status,'active');assert.deepEqual(view(k).capabilities,['fortress-defense']);
 assert.equal(stock(k,'blue-one'),0);advance(k,'production');assert.equal(stock(k,'blue-one'),1)
});
test('disabling a charged installation clears its charge and repair must recharge',()=>{
 const k=make();advance(k,'charge',2);assert.equal(row(k,'mind-tower').charge,2);
 cmd(k,'disable','facility.disable',{facilityId:'mind-tower'});advance(k,'offline',2);assert.equal(row(k,'mind-tower').charge,0);
 restore(k,'mind-tower');assert.throws(()=>cmd(k,'early','facility.activate',{facilityId:'mind-tower',targetRegionId:'zone-b'}),/not charged/);
 advance(k,'recharge',2);assert.equal(row(k,'mind-tower').charge,2)
});
test('facility cycle and automatic BOT actions are deterministic across save/reload and grouped ticks',()=>{
 const a=make({definition:pkg.definition}),b=make({definition:pkg.definition,saved:a.snapshot()});
 advance(a,'all',3);for(let i=1;i<=3;i++)advance(b,'step-'+i);
 assert.deepEqual(a.snapshot().facilities,b.snapshot().facilities);
 assert.deepEqual(a.snapshot().economy,b.snapshot().economy);
 assert.deepEqual(a.snapshot().war,b.snapshot().war);
 assert.deepEqual(a.snapshot().history,b.snapshot().history)
});

test('a completed but unfunded facility emits construction completion and stays disabled until restored',()=>{
 const d=def();d.initial.factions.find(f=>f.id==='blue-one').funds=80;
 const k=make({definition:d});destroy(k,'oil-base');build(k,'new');
 advance(k,'build-cycles',3);
 assert.equal(row(k,'new').status,'disabled');assert.equal(row(k,'new').remaining,0);assert.equal(funds(k),0);
 const e=k.history({type:'facility.completed'}).items.find(e=>e.payload.facilityId==='new');
 assert.equal(e.payload.status,'disabled');assert.throws(()=>restore(k,'new'),/Insufficient/)
});
test('real Earth topology supports bounded radar projection using faction-owned active facilities',()=>{
 const atlas=JSON.parse(readFileSync(new URL('../content/maps/earth/planet.json',import.meta.url),'utf8'));
 const d=def();d.rules=d.rules.filter(r=>r.id!=='opening');d.war.sites=[];
 const r=atlas.regions.find(r=>r.domain==='land'&&r.neighbors.length);
 d.initial.owners=Object.fromEntries(atlas.regions.map(x=>[x.id,x.id===r.id?'blue-one':null]));
 d.facilities.placements=[{id:'earth-radar',templateId:'radar-matrix',regionId:r.id,status:'active',grantPermitOnControl:false}];
 const k=make({definition:d,map:atlas}),effects=k.facilityEffects('blue-one');
 assert.equal(Object.keys(k.snapshot().regions).length,4123);
 assert.equal(Object.keys(effects.radar).length,r.neighbors.length+1);
 assert.equal(effects.radar[r.id],25);assert.ok(r.neighbors.every(n=>effects.radar[n]===25));
 effects.radar[r.id]=100;assert.equal(k.facilityEffects('blue-one').radar[r.id],25);
 control(k,r.id,'red-one');assert.deepEqual(k.facilityEffects('blue-one').radar,{})
});
