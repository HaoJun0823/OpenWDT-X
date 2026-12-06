import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CampaignEngine,validateContent} from '../legacy/packages/core/engine.mjs';
import {cameraBasis,cameraPoint,sphereHit,nearestRegion,fromLatLon,clipHemisphere} from '../legacy/apps/web/globe.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const earth=read('content/maps/earth/planet-v006.json'),moon=read('content/maps/moon/planet.json');
test('both planet packs cover the whole sphere and have symmetric adjacency',()=>{
 for(const [map,id] of [[earth,'operation-zero'],[moon,'lunar-watch']]){
  const scenario=read(id==='operation-zero'?'tests/fixtures/operation-zero-v006.json':`content/legacy/scenarios/${id}.json`);
  assert.equal(validateContent(map,scenario),true);
  assert.ok(Math.abs(map.regions.reduce((s,r)=>s+r.areaSteradians,0)-4*Math.PI)<.0001);
  const e=new CampaignEngine({map,scenario});assert.equal(e.dashboard('black-crab').mapId,map.id);
  assert.equal(e.dashboard('black-crab').missions.length,3);
 }
 assert.equal(moon.regions.length,500);
});
test('rotating the real sphere centers named regions; ray pick and projection agree',()=>{
 for(const map of [earth,moon]){
  for(const r of map.regions){
   const b=cameraBasis(r.lat,r.lon);
   const p=cameraPoint(r.center,b);
   assert.ok(Math.abs(p[0])<.00001&&Math.abs(p[1])<.00001&&Math.abs(p[2]-1)<.00001);
   assert.equal(nearestRegion(sphereHit(0,0,b),map.regions).id,r.id);
  }
 }
 assert.equal(sphereHit(1.01,0,cameraBasis(0,0)),null);
});
test('camera round-trip and antimeridian/polar stability',()=>{
 for(const [lat,lon] of [[0,179.99],[89,0],[-89,180],[23,112],[0,-180]]){
  const b=cameraBasis(lat,lon);
  for(const [x,y] of [[0,0],[.3,-.6],[-.6,.4],[.999,0]]){
   const p=cameraPoint(sphereHit(x,y,b),b);
   assert.ok(Math.abs(p[0]-x)<1e-9&&Math.abs(p[1]-y)<1e-9&&p[2]>=0);
  }
 }
 const near=fromLatLon(23.7,121),other=fromLatLon(29.2,120.1);
 assert.equal(nearestRegion(near,earth.regions).id,'taiwan');
 assert.equal(nearestRegion(other,earth.regions).id,'zhejiang');
});
test('CPU fallback clips the invisible hemisphere instead of showing back-side cells',()=>{
 const p=clipHemisphere([[.4,.2,.8],[-.3,.6,.7],[-.9,.1,-.4],[.2,-.5,-.8]]);
 assert.ok(p.length>=3);assert.ok(p.every(v=>v[2]>=0));
 assert.equal(p.filter(v=>v[2]===0).length,2);
});
