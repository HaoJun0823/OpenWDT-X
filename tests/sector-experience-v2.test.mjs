import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {LocalSession,readLocalCatalog} from '../packages/local-v2/session.mjs';
import {earthAtlas} from '../packages/local-v2/atlas.mjs';
const packageDir=fileURLToPath(new URL('../content/v2-packages/',import.meta.url));
const dir=()=>mkdtempSync(join(tmpdir(),'owdt-sector-'));
test('training and story share exact Earth topology and geometry; legacy training revision is retained',()=>{
 const cat=readLocalCatalog(packageDir),t=cat.packages.get('tutorial'),y=cat.packages.get('yuris-revenge');
 assert.deepEqual(cat.errors,[]);
 assert.equal(t.atlas,y.atlas);assert.deepEqual(t.map,y.map);assert.equal(t.map.regions.length,4123);
 assert.equal(cat.revisions.get('tutorial').get('0.1.0').map.regions.length,9);
 assert.equal(t.presentation.atlasId,'earth');assert.equal(t.presentation.layout,undefined);
});
test('all sectors have geographic groups and bounded deterministic generation defaults without faction state',()=>{
 const a=earthAtlas(),g=a.overview.groups;
 assert.equal(g.length,11);assert.equal(new Set(g.map(x=>x.id)).size,11);
 const observed=new Set();
 for(const r of a.overview.regions){
  assert.ok(g.some(x=>x.id===r.groupId));observed.add(r.groupId);
  assert.ok(!Object.hasOwn(r,'ownerFactionId')&&!Object.hasOwn(r,'nickname'));
  const p=r.profile;assert.equal(p.version,1);assert.equal(p.source,'game-defaults');
  for(const k of ['waterPercent','hillPercent','populationDensityIndex','prosperity','integrity'])assert.ok(Number.isInteger(p[k])&&p[k]>=0&&p[k]<=100);
  if(r.domain==='water'){assert.equal(p.waterPercent,100);assert.equal(p.populationDensityIndex,0);assert.equal(p.support,null)}
 }
 assert.equal(observed.size,11);
});
test('only the controlling faction officer can name sectors; nickname is in the save and restricted intel',t=>{
 const dataDir=dir();t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
 const opts={dataDir,packageDir},s=new LocalSession(opts);
 const u=s.createUser({id:randomUUID(),name:'Test',callsign:'Test'}),id=randomUUID();
 let v=s.create({id,userId:u.id,name:'Map training',packageId:'tutorial'});
 const own=v.view.regions.find(r=>r.ownerFactionId===v.view.faction.id),foreign=v.view.regions.find(r=>r.ownerFactionId&&r.ownerFactionId!==v.view.faction.id);
 assert.ok(own&&foreign);
 const call=(type,args)=>s.action({campaignId:id,id:randomUUID(),type,args});
 assert.throws(()=>call('region.nickname',{regionId:foreign.regionId,nickname:'Not mine'}),e=>e.code==='FORBIDDEN');
 assert.throws(()=>call('region.nickname',{regionId:own.regionId,nickname:'x'.repeat(41)}));
 v=call('region.nickname',{regionId:own.regionId,nickname:'黎明前哨'});
 assert.equal(v.view.regions.find(r=>r.regionId===own.regionId).nickname,'黎明前哨');
 assert.ok(v.history.items.some(e=>e.type==='region.renamed'&&e.payload.nickname==='黎明前哨'));
 assert.equal(new LocalSession(opts).load(id).view.regions.find(r=>r.regionId===own.regionId).nickname,'黎明前哨');
 v=call('region.nickname',{regionId:own.regionId,nickname:''});
 assert.ok(!Object.hasOwn(v.view.regions.find(r=>r.regionId===own.regionId),'nickname'));
 assert.ok(v.view.regions.filter(r=>r.level===0).every(r=>!Object.hasOwn(r,'nickname')));
});
