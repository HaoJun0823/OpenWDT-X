
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {normalizeSettings,settingsStatus,loadSettings,saveSettings} from '../legacy/packages/identity/local-settings.mjs';
import {projectLandRing,pickRegion,viewFor} from '../apps/web/geoscape.mjs';
import {validateContent} from '../legacy/packages/core/engine.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const map=read('content/maps/earth/planet-v006.json'),scenario=read('tests/fixtures/operation-zero-v006.json');
test('launcher path saves and reloads, detects files/directories/missing, never enables adapter',()=>{
 const dir=mkdtempSync(join(tmpdir(),'owdt-settings-')),file=join(dir,'settings.json');
 try{
  assert.deepEqual(loadSettings(file),{vera20kPath:''});
  assert.equal(settingsStatus(loadSettings(file)).pathStatus,'not-configured');
  const value=saveSettings(file,{vera20kPath:dir});
  assert.deepEqual(loadSettings(file),value);
  assert.equal(settingsStatus(value).pathStatus,'directory');
  assert.equal(settingsStatus({vera20kPath:file}).pathStatus,'file');
  assert.equal(settingsStatus({vera20kPath:join(dir,'absent')}).pathStatus,'missing');
  assert.equal(settingsStatus(value).adapterStatus,'experimental');
  assert.throws(()=>normalizeSettings({vera20kPath:'relative/path'}));
  assert.throws(()=>normalizeSettings({vera20kPath:dir,command:'execute'}));
  assert.throws(()=>normalizeSettings({vera20kPath:'x\0y'}));
  assert.equal(saveSettings(file,{vera20kPath:''}).vera20kPath,'');
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('natural geography refinements: separate peninsula sectors, island and surrounding sea',()=>{
 const points=[[40.8,127.3,'peninsula-north'],[38.8,126.1,'peninsula-west'],[37,127.8,'korean-peninsula'],[35.5,127.6,'peninsula-south'],[23.7,121,'taiwan'],[23.8,118.3,'taiwan-strait'],[23.8,124.4,'taiwan-east-sea']];
 for(const [lat,lon,id] of points)assert.equal(pickRegion(map,lat,lon).id,id);
 assert.equal(map.regions.find(r=>r.id==='taiwan').nameZh,'台湾岛');
 assert.equal(map.regions.find(r=>r.id==='taiwan').name,'Taiwan Island');
 assert.equal(map.regions.find(r=>r.id==='kyushu').nameZh,'九州岛');
 assert.equal(new Set(map.sites.map(s=>s.regionId)).size,22);
 assert.ok(Math.abs(map.regions.reduce((a,r)=>a+r.areaSteradians,0)-4*Math.PI)<.0001);
});
test('vector levels are physical geographic coordinates, project within bounds, detail is finer',()=>{
 assert.equal(validateContent(map,scenario),true);
 const v=viewFor('patterson');
 const count=k=>map.vectorLand[k].reduce((a,r)=>a+r.length,0);
 assert.ok(count('detail')>count('overview')*3);
 for(const rings of Object.values(map.vectorLand))for(const ring of rings){
  for(const [x,y] of projectLandRing(ring))assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&x>=-1e-6&&x<=v[2]+1e-6&&y>=-1e-6&&y<=v[3]+1e-6);
 }
 const invalid=structuredClone(map);invalid.vectorLand.detail[0][1]=91;
 assert.throws(()=>validateContent(invalid,scenario),/vector land coordinates/);
});

function contains(ring,x,y){
 let inside=false;
 for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
  const xi=ring[i],yi=ring[i+1],xj=ring[j],yj=ring[j+1];
  if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside;
 }
 return inside;
}
test('physical Taiwan main island is contained in its gameplay sector, peninsula land is retained',()=>{
 const rings=map.vectorLand.detail;
 const candidates=rings.filter(r=>contains(r,121,23.7));
 const mainIsland=candidates.find(r=>r.every((v,i)=>i%2?v>20&&v<26:v>118&&v<124));
 assert.ok(mainIsland);
 for(let i=0;i<mainIsland.length;i+=2)assert.equal(pickRegion(map,mainIsland[i+1],mainIsland[i]).id,'taiwan');
 const isLand=(lat,lon)=>rings.reduce((n,r)=>n+Number(contains(r,lon,lat)),0)%2===1;
 for(const [lat,lon] of [[40.8,127.3],[38.8,126.1],[37,127.8],[35.5,127.6],[23.7,121]])assert.ok(isLand(lat,lon),`${lat},${lon}`);
});
