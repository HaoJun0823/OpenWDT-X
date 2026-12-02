
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CampaignEngine,validateContent} from '../packages/core/engine.mjs';
import {VIEW,project,unproject,projectedCells,pickRegion} from '../apps/web/geoscape.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const map=read('content/maps/earth/planet.json'),source=read('content/scenarios/operation-zero.json');
const make=(mode='solo',options={})=>{
 const scenario=structuredClone(source);scenario.campaignMode=mode;
 scenario.clock.mode=mode==='solo'?'action-driven':'manual-window';
 if(options.virtual)scenario.players.push({id:'virtual-wolf',name:'Wolf',factionId:'aegis',actorKind:'virtual'});
 return new CampaignEngine({map,scenario});
};
const win=(e,p,id,key)=>{
 const b=e.claim(p,id,key);return e.settle(p,b.id,{battleId:b.id,outcome:'win',trustClass:'mock-local'});
};
test('solo: 20 real victories conquer a 200-point front at 10x; no personal reward inflation',()=>{
 const e=make(),r='zhejiang';
 assert.equal(e.state.regions[r].contest.target,200);
 assert.equal(e.state.regions[r].contest.progress,0);
 assert.equal(e.dashboard('black-crab').contributionMultiplier,10);
 for(let i=1;i<=20;i++){
  const s=win(e,'black-crab','east-aegis',`win-${i}`);
  assert.equal(s.baseContribution,1);assert.equal(s.contribution,10);assert.equal(s.appliedContestDelta,10);assert.equal(s.reward,120);
  if(i<20)assert.equal(e.state.regions[r].contest.progress,i*10);
 }
 assert.equal(e.state.regions[r].ownerFactionId,'aegis');
 const p=e.state.players['black-crab'];
 assert.equal(p.stats.wins,20);assert.equal(p.actionCycle,20);assert.equal(p.supply,2400);assert.equal(e.state.tick,20);
});
test('coop and pvp: 1x irrespective of solo multiplier; personal clock advances independently',()=>{
 for(const mode of ['coop','pvp']){
  const e=make(mode),r='zhejiang';
  const s=win(e,'black-crab','east-aegis','a');assert.equal(s.contribution,1);assert.equal(s.appliedContestDelta,1);
  assert.equal(e.state.regions[r].contest.progress,1);assert.equal(e.state.tick,0);
  assert.equal(e.state.players['black-crab'].actionCycle,1);assert.equal(e.dashboard('black-crab').contributionMultiplier,1);
 }
});
test('contribution snapshot and idempotency; virtual actors remain at base rate',()=>{
 const e=make('solo',{virtual:true});
 const b=e.claim('virtual-wolf','east-aegis','v');
 assert.equal(b.configSnapshot.contributionMultiplier,1);
 assert.equal(e.settleSimulated('virtual-wolf',b.id,'win').contribution,1);
 assert.equal(e.state.tick,0);
 const h=e.claim('black-crab','east-aegis','h');
 assert.equal(h.configSnapshot.contributionMultiplier,10);
 const result={battleId:h.id,outcome:'win',trustClass:'mock-local',contributionMultiplier:1000};
 const s=e.settle('black-crab',h.id,result);
 assert.equal(s.contribution,10);assert.deepEqual(e.settle('black-crab',h.id,result),s);
 assert.equal(e.state.regions.zhejiang.contest.progress,11);
});
test('only remaining points apply; loss and draw grant no contribution',()=>{
 const e=make();
 e.command({commandId:'near-end',type:'contest.adjust',args:{regionId:'zhejiang',contestId:'front-east',delta:197}},'local-owner');
 const s=win(e,'black-crab','east-aegis','end');
 assert.equal(s.contribution,10);assert.equal(s.appliedContestDelta,3);
 assert.equal(e.state.regions.zhejiang.ownerFactionId,'aegis');
 for(const outcome of ['loss','draw']){
  const b=e.claim('black-crab','primary-aegis','test-'+outcome);
  const s=e.settle('black-crab',b.id,{battleId:b.id,outcome,trustClass:'mock-local'});
  assert.equal(s.contribution,0);assert.equal(s.appliedContestDelta,0);
 }
});
test('invalid multiplier/mode rejected and save policy cannot silently change',()=>{
 const scenario=structuredClone(source);scenario.soloContributionMultiplier=0;
 assert.throws(()=>validateContent(map,scenario),/multiplier/);
 scenario.soloContributionMultiplier=10;scenario.campaignMode='unknown';assert.throws(()=>validateContent(map,scenario),/campaign mode/);
 const e=make();const coop=structuredClone(source);coop.campaignMode='coop';
 assert.throws(()=>new CampaignEngine({map,scenario:coop,saved:e.snapshot()}),/policy mismatch/);
});
test('Equal Earth forward/inverse, poles, and antimeridian picking',()=>{
 for(const lat of [-90,-89,-45,0,45,89,90])for(const lon of [-180,-179,0,179,180]){
  const ll=unproject(...project(lat,lon));
  assert.ok(ll);assert.ok(Math.abs(ll[0]-lat)<.00001);assert.ok(Math.abs(ll[1]-lon)<.00001);
 }
 assert.equal(unproject(0,0),null);
 for(const p of [map,read('content/maps/moon/planet.json')])for(const r of p.regions)assert.equal(pickRegion(p,...unproject(...project(r.lat,r.lon))).id,r.id);
});
test('every flat region renders, seam-split parts have finite coordinates in view, and total projected area is preserved',()=>{
 for(const m of [map,read('content/maps/moon/planet.json')]){
  const cells=projectedCells(m);assert.equal(cells.length,m.regions.length);
  const area=poly=>Math.abs(poly.reduce((s,a,i)=>{const b=poly[(i+1)%poly.length];return s+a[0]*b[1]-b[0]*a[1]},0))/2;
  const total=cells.reduce((sum,c)=>sum+c.parts.reduce((a,p)=>a+area(p),0),0);
  const ratio=area(cells[0].parts[0])/total;
  assert.ok(Number.isFinite(ratio)&&total>500000);
  for(const [i,c] of cells.entries()){
   assert.ok(c.parts.length>=1,c.id);
   for(const part of c.parts){assert.ok(part.length>=3);for(const [x,y] of part)assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&x>=-1&&x<=VIEW[2]+1&&y>=-1&&y<=VIEW[3]+1,c.id)}
   // Equal Earth preserves relative surface area. Small sampling error is allowed.
   const actual=c.parts.reduce((a,p)=>a+area(p),0)/total,expected=m.regions[i].areaSteradians/(4*Math.PI);
   assert.ok(Math.abs(actual/expected-1)<.06,`${c.id}: ${actual/expected}`);
  }
  assert.equal(new Set(m.regions.map(r=>r.sectorCode)).size,m.regions.length);
  for(const site of m.sites)assert.equal(pickRegion(m,site.lat,site.lon).id,site.regionId);
 }
});

test('demo deadline closes unresolved fronts instead of leaving an expired campaign stuck',()=>{
 const e=make();
 e.command({commandId:'pause-for-deadline',type:'world.pause',args:{}},'local-owner');
 for(let i=0;i<24&&e.state.status==='active';i++)e.command({commandId:'deadline-'+i,type:'world.advance',args:{ticks:10}},'local-owner');
 assert.equal(e.state.status,'finished');
 assert.equal(e.state.regions.zhejiang.contest,null);
 assert.equal(e.state.regions.zhejiang.ownerFactionId,'vanguard');
});
