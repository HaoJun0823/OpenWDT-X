
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CampaignEngine,validateContent} from '../legacy/packages/core/engine.mjs';
import {VIEW,viewFor,project,unproject,projectedCells,pickRegion} from '../apps/web/geoscape.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const map=read('content/maps/earth/planet.json'),source=read('content/legacy/scenarios/operation-zero.json');
const shanghai=map.sites.find(s=>s.id==='shanghai').regionId;
const legacy=read('content/maps/earth/planet-v006.json');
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
 const e=make(),r=shanghai;
 assert.equal(e.state.regions[r].contest.target,200);
 assert.equal(e.state.regions[r].contest.progress,0);
 assert.equal(e.dashboard('black-crab').contributionMultiplier,10);
 const before=e.siteStatus().factionBonuses;
 assert.equal(e.siteStatus().siteControl.shanghai.ownerFactionId,'vanguard');
 for(let i=1;i<=20;i++){
  const s=win(e,'black-crab','east-aegis',`win-${i}`);
  assert.equal(s.baseContribution,1);assert.equal(s.contribution,10);assert.equal(s.appliedContestDelta,10);assert.equal(s.reward,120);
  if(i<20)assert.equal(e.state.regions[r].contest.progress,i*10);
 }
 assert.equal(e.state.regions[r].ownerFactionId,'aegis');
 assert.equal(e.siteStatus().siteControl.shanghai.ownerFactionId,'aegis');
 assert.equal(e.siteStatus().factionBonuses.aegis['strategic.capacity'],before.aegis['strategic.capacity']+1);
 assert.equal(e.siteStatus().factionBonuses.vanguard['strategic.capacity'],before.vanguard['strategic.capacity']-1);
 assert.equal(e.activity({type:'site.control_changed',regionId:r}).items.length,1);
 const p=e.state.players['black-crab'];
 assert.equal(p.stats.wins,20);assert.equal(p.actionCycle,20);assert.equal(p.supply,2400);assert.equal(e.state.tick,20);
});
test('coop and pvp: 1x irrespective of solo multiplier; personal clock advances independently',()=>{
 for(const mode of ['coop','pvp']){
  const e=make(mode),r=shanghai;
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
 assert.equal(e.state.regions[shanghai].contest.progress,11);
});
test('only remaining points apply; loss and draw grant no contribution',()=>{
 const e=make();
 e.command({commandId:'near-end',type:'contest.adjust',args:{regionId:shanghai,contestId:'front-east',delta:197}},'local-owner');
 const s=win(e,'black-crab','east-aegis','end');
 assert.equal(s.contribution,10);assert.equal(s.appliedContestDelta,3);
 assert.equal(e.state.regions[shanghai].ownerFactionId,'aegis');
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
test('Patterson and equirectangular round trips, pole widths, and antimeridian picking',()=>{
 for(const p of [legacy,read('content/maps/moon/planet.json')]){
  const mode=p.projection,view=viewFor(mode);
  for(const lat of [-90,-89,-45,0,45,89,90])for(const lon of [-180,-179,0,179,180]){
   const ll=unproject(...project(lat,lon,mode),mode);assert.ok(ll);
   assert.ok(Math.abs(ll[0]-lat)<.00001);assert.ok(Math.abs(ll[1]-lon)<.00001);
  }
  assert.equal(project(90,180,mode)[0]-project(90,-180,mode)[0],view[2]);
  assert.equal(unproject(-1,0,mode),null);
  for(const r of p.regions)assert.equal(pickRegion(p,...unproject(...project(r.lat,r.lon,mode),mode)).id,r.id);
 }
 assert.ok(Math.abs(VIEW[2]/VIEW[3]-1.754)<.001);
});
test('refined atlas covers rectangular map; seam-split cells and named city cores are valid',()=>{
 for(const m of [legacy,read('content/maps/moon/planet.json')]){
  const cells=projectedCells(m),v=viewFor(m.projection);assert.equal(cells.length,m.regions.length);
  const area=poly=>Math.abs(poly.reduce((s,a,i)=>{const b=poly[(i+1)%poly.length];return s+a[0]*b[1]-b[0]*a[1]},0))/2;
  const total=cells.reduce((sum,c)=>sum+c.parts.reduce((a,p)=>a+area(p),0),0);
  assert.ok(Math.abs(total/(v[2]*v[3])-1)<.01,`${m.id}: ${total/(v[2]*v[3])}`);
  for(const c of cells){
   assert.ok(c.parts.length>=1,c.id);
   for(const part of c.parts){assert.ok(part.length>=3);for(const [x,y] of part)assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&x>=-1&&x<=v[2]+1&&y>=-1&&y<=v[3]+1,c.id)}
  }
  assert.equal(new Set(m.regions.map(r=>r.sectorCode)).size,m.regions.length);
  assert.equal(new Set(m.sites.map(s=>s.regionId)).size,m.sites.length);
  for(const site of m.sites)assert.equal(pickRegion(m,site.lat,site.lon).id,site.regionId);
  for(const r of m.regions){assert.ok(r.name&&!/^Sector [EM]-/i.test(r.name));assert.ok(r.nameZh&&!r.nameZh.startsWith('地理区'));assert.equal(r.country,undefined)}
 }
 assert.equal(legacy.regions.length,1209);
 assert.equal(legacy.surface.width,2160);
 assert.equal(legacy.regions.find(r=>r.sectorCode==='E-0199').nameZh,'南太平洋东部');
});
test('demo deadline closes unresolved fronts instead of leaving an expired campaign stuck',()=>{
 const e=make();
 e.command({commandId:'pause-for-deadline',type:'world.pause',args:{}},'local-owner');
 for(let i=0;i<24&&e.state.status==='active';i++)e.command({commandId:'deadline-'+i,type:'world.advance',args:{ticks:10}},'local-owner');
 assert.equal(e.state.status,'finished');
 assert.equal(e.state.regions[shanghai].contest,null);
 assert.equal(e.state.regions[shanghai].ownerFactionId,'vanguard');
});
