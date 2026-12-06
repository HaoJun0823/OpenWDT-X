import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CampaignEngine,validateContent} from '../legacy/packages/core/engine.mjs';
import {mockAdapter} from '../legacy/packages/adapters/mock/index.mjs';
const map=JSON.parse(readFileSync(new URL('../content/maps/earth/planet-v004.json',import.meta.url)));
const scenario=JSON.parse(readFileSync(new URL('./fixtures/operation-zero-v003.json',import.meta.url)));
scenario.clock.mode='interval'; // interval policy regression fixture
const make=(options={})=>new CampaignEngine({map,scenario,...options});
const result=(id,outcome='win')=>({battleId:id,outcome,trustClass:'mock-local'});
const claim=(engine,player,offer,key)=>engine.claim(player,offer,key);
const win=(engine,player,offer,key)=>{const b=claim(engine,player,offer,key);return engine.settle(player,b.id,result(b.id))};
const command=(engine,id,type,args={},role='local-owner')=>engine.command({commandId:id,type,args},role);
test('global spherical map: area coverage, geography-only names and symmetric links',()=>{
 assert.equal(validateContent(map,scenario),true);
 assert.equal(map.regions.length,653);
 const a=map.regions.reduce((n,r)=>n+r.areaSteradians,0);
 assert.ok(Math.abs(a-4*Math.PI)<.0001);
 assert.ok(map.regions.some(r=>r.lat<-80));assert.ok(map.regions.some(r=>r.lat>80));
 assert.ok(map.regions.some(r=>r.id==='taiwan'));assert.ok(map.regions.some(r=>r.id==='zhejiang'));
 for(const r of map.regions){
  assert.equal(r.country,undefined);assert.equal(r.countryCode,undefined);
  assert.ok(Math.abs(Math.hypot(...r.center)-1)<.0001);
  for(const n of r.neighbors)assert.ok(map.regions.find(x=>x.id===n).neighbors.includes(r.id));
 }
});
test('scenario starts from declarative rules, not LLM',()=>{
 const e=make();
 assert.equal(e.state.tick,0);
 assert.equal(Object.values(e.state.regions).filter(r=>r.contest).length,3);
 assert.equal(Object.keys(e.state.offers).length,6);
 assert.equal(e.dashboard('black-crab').missions.length,3);
 assert.equal(e.dashboard('black-crab').orders[0].id,'hold-primary');
 assert.equal(e.state.flags.phase,1);
});
test('same mission can be claimed independently, duplicate claims and results idempotent',()=>{
 const e=make(),a=claim(e,'black-crab','primary-aegis','claim-a'),b=claim(e,'white-fox','primary-aegis','claim-b');
 assert.notEqual(a.id,b.id);
 assert.equal(claim(e,'black-crab','primary-aegis','claim-a').id,a.id);
 assert.throws(()=>claim(e,'black-crab','south-aegis','claim-a'),/Claim ID reused/);
 assert.throws(()=>claim(e,'black-crab','south-aegis','claim-other'),/active battle/);
 const s=e.settle('black-crab',a.id,result(a.id));
 assert.deepEqual(e.settle('black-crab',a.id,result(a.id)),s);
 assert.equal(e.state.players['black-crab'].supply,120);
 assert.equal(e.state.regions['great-basin'].contest.progress,240);
 assert.throws(()=>e.settle('black-crab',a.id,result(a.id,'loss')),/Conflicting result/);
 assert.throws(()=>e.settle('red-raven',b.id,result(b.id)),/owner mismatch/);
 e.settle('white-fox',b.id,result(b.id));
 assert.equal(e.state.orders['hold-primary'].progress,2);
});
test('major order closes front, opens new stage; late battle cannot modify closed contest',()=>{
 const e=make(),late=claim(e,'red-raven','primary-vanguard','late-attempt');
 win(e,'black-crab','primary-aegis','a1');win(e,'white-fox','primary-aegis','a2');win(e,'black-crab','primary-aegis','a3');
 assert.equal(e.state.orders['hold-primary'].status,'completed');
 assert.equal(e.state.regions['great-basin'].contest,null);
 assert.equal(e.state.flags.phase,2);
 assert.equal(e.state.regions['eastern-australia'].contest.id,'front-reserve');
 assert.equal(e.state.offers['reserve-aegis'].status,'open');
 const settlement=e.settle('red-raven',late.id,result(late.id));
 assert.equal(settlement.appliedContestDelta,0);
 assert.equal(e.state.players['red-raven'].supply,120);
 assert.equal(e.state.regions['great-basin'].ownerFactionId,'aegis');
});
test('attacker capture happens once and only changes fictional sector control',()=>{
 const e=make();
 for(let i=0;i<4;i++)win(e,'red-raven','primary-vanguard',`attack-${i}`);
 assert.equal(e.state.regions['great-basin'].ownerFactionId,'vanguard');
 assert.equal(e.state.regions['great-basin'].contest,null);
 assert.equal(e.state.events.filter(x=>x.type==='region.captured'&&x.payload.regionId==='great-basin').length,1);
 assert.throws(()=>claim(e,'red-raven','primary-vanguard','attack-later'),/Offer unavailable/);
});
test('world clock pause and manual tick; local-only commands are restricted',()=>{
 const e=make();
 assert.throws(()=>command(e,'bad','world.pause',{},'operator'),/Restricted/);
 assert.throws(()=>command(e,'bad-player','news.publish',{text:'x'},'player'),/forbidden/);
 command(e,'pause','world.pause');
 assert.equal(e.tick(),false);assert.equal(e.state.tick,0);
 command(e,'step','world.advance',{ticks:2});
 assert.equal(e.state.tick,2);assert.equal(e.state.regions['great-basin'].contest.progress,460);
 const revision=e.state.revision;
 command(e,'step','world.advance',{ticks:2});
 assert.equal(e.state.revision,revision);
 assert.throws(()=>command(e,'step','world.advance',{ticks:1}),/ID reused/);
 command(e,'resume','world.resume');assert.equal(e.tick(),true);
});
test('no player participation: clock and scenario rules reach a finished campaign',()=>{
 const e=make();
 for(let i=0;i<100&&e.state.status==='active';i++)e.tick();
 assert.equal(e.state.status,'finished');
 assert.equal(e.state.flags.phase,2);
 assert.ok(Object.entries(e.state.flags).filter(([k])=>k.startsWith('resolved-')).every(([,v])=>v));
 assert.equal(e.state.events.filter(x=>x.type==='campaign.finished').length,1);
});
test('reload preserves state and rule execution; failed persistence rolls back',()=>{
 let saved;
 const e=make({persist:s=>saved=structuredClone(s)});
 win(e,'black-crab','primary-aegis','save-a');
 const f=make({saved});
 assert.deepEqual(f.snapshot(),e.snapshot());
 assert.equal(f.state.events.filter(x=>x.type==='campaign.started').length,1);
 const rev=f.state.revision;
 f.persist=()=>{throw Error('disk failure')};
 assert.throws(()=>command(f,'news-failure','news.publish',{text:'test'}),/disk failure/);
 assert.equal(f.state.revision,rev);
});
test('expired or aborted attempts cannot settle; crash is not a loss',()=>{
 let time=1e12;const e=make({clock:()=>time});
 let b=claim(e,'black-crab','primary-aegis','abort-me');e.abort('black-crab',b.id);
 assert.throws(()=>e.settle('black-crab',b.id,result(b.id)),/no longer valid/);
 b=claim(e,'black-crab','primary-aegis','expire-me');time+=7200001;
 assert.throws(()=>e.settle('black-crab',b.id,result(b.id)),/no longer valid/);
 assert.equal(e.state.players['black-crab'].stats.losses,0);
 assert.equal(e.state.players['black-crab'].supply,0);
});
test('archive filtering and pagination use stable sequence',()=>{
 const e=make();
 win(e,'black-crab','primary-aegis','archive-a');
 const p=e.activity({type:'battle.settled',playerId:'black-crab',regionId:'great-basin'});
 assert.equal(p.items.length,1);
 const first=e.activity({limit:2}),second=e.activity({limit:2,before:first.next});
 assert.ok(first.items.at(-1).sequence>second.items[0].sequence);
});
test('mock adapter launches a real local child process and parses JSON result',async()=>{
 const e=make(),b=claim(e,'black-crab','primary-aegis','mock-a');
 const r=await mockAdapter.execute(b,'win');
 assert.equal(r.battleId,b.id);assert.equal(r.trustClass,'mock-local');
 assert.equal(e.settle('black-crab',b.id,r).reward,120);
});
