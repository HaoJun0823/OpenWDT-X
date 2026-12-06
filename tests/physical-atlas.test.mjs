
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CampaignEngine,validateContent} from '../legacy/packages/core/engine.mjs';
import {pickRegion,pickProjected,parsePath,project} from '../apps/web/geoscape.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const m=read('content/maps/earth/planet.json'),sc=read('content/legacy/scenarios/operation-zero.json');
const byId=new Map(m.regions.map(r=>[r.id,r]));
test('physical game atlas: only opaque geographic sectors and actual vector paths; complete area',()=>{
 assert.equal(validateContent(m,sc),true);
 assert.equal(m.type,'geographic-planar');
 assert.equal(m.regions.length,4123);
 assert.equal(m.surface,undefined);assert.equal(m.vectorLand,undefined);assert.equal(m.vertices,undefined);
 assert.ok(Math.abs(m.regions.reduce((a,r)=>a+r.areaSteradians,0)-4*Math.PI)<1e-5);
 const allowedNames=new Set(['陆地地块','水域地块','岛屿地块','台湾岛']);
 for(const r of m.regions){
  assert.match(r.id,/^geo-/);assert.ok(allowedNames.has(r.nameZh));
  assert.ok(r.neighbors.length>0);
  assert.equal(pickProjected(m,...r.labelPoint)?.id,r.id);
  assert.ok(r.neighbors.every(id=>byId.get(id).neighbors.includes(r.id)));
  for(const ring of parsePath(r.path))for(const [x,y] of ring)assert.ok(x>=-.001&&x<=1600.001&&y>=-.001&&y<=m.viewBox[3]+.001);
 }
});
test('the old coastal selection near 7°N is now water; dry land and adjacent water are different objects',()=>{
 const sea=pickRegion(m,7.2685,76.32112),dry=pickRegion(m,9.5,76.5),near=pickRegion(m,10,76);
 assert.equal(sea.domain,'water');
 assert.equal(dry.domain,'land');assert.equal(near.domain,'water');
 assert.notEqual(dry.id,near.id);
 assert.ok(dry.neighbors.includes(near.id));
 assert.equal(dry.id,'geo-g26-067-l');assert.equal(near.id,'geo-g26-067-w');
});
test('Taiwan main island follows the actual physical outline; sea and peninsula picks remain independent',()=>{
 const island=pickRegion(m,23.7,121);
 assert.equal(island.nameZh,'台湾岛');assert.equal(island.domain,'land');
 for(const [a,b] of [[25,121.5],[23,120.5],[22,120.8],[24,121]])assert.equal(pickRegion(m,a,b)?.id,island.id);
 assert.equal(pickRegion(m,23.7,119)?.domain,'water');
 const north=pickRegion(m,40.8,127.3),south=pickRegion(m,35.5,127.6);
 assert.equal(north.domain,'land');assert.equal(south.domain,'land');assert.notEqual(north.id,south.id);
 assert.ok(island.areaSteradians*6371**2>30000&&island.areaSteradians*6371**2<40000);
});
test('all 22 cities retain separate dry-land core bindings and Shanghai capture works in the new geometry',()=>{
 assert.equal(new Set(m.sites.map(s=>s.regionId)).size,22);
 for(const site of m.sites)assert.equal(byId.get(site.regionId).domain,'land');
 const engine=new CampaignEngine({map:m,scenario:sc}),id=m.sites.find(s=>s.id==='shanghai').regionId;
 assert.equal(engine.state.regions[id].contest.target,200);
 assert.equal(engine.siteStatus().siteControl.shanghai.ownerFactionId,'vanguard');
 for(let i=0;i<20;i++){
  const b=engine.claim('black-crab','east-aegis','physical-'+i);
  const s=engine.settle('black-crab',b.id,{battleId:b.id,outcome:'win',trustClass:'mock-local'});
  assert.equal(s.contribution,10);assert.equal(s.reward,120);
 }
 assert.equal(engine.siteStatus().siteControl.shanghai.ownerFactionId,'aegis');
 assert.equal(engine.state.players['black-crab'].stats.wins,20);
});
test('physical atlas rejects raster fallback and political metadata',()=>{
 const map={...m,surface:{width:1,height:1}};
 assert.throws(()=>validateContent(map,sc),/physical vector atlas/);
 const changed={...m,regions:[{...m.regions[0],country:'test'},...m.regions.slice(1)]};
 assert.throws(()=>validateContent(changed,sc),/Political metadata/);
});
