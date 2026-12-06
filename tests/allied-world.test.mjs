import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {readLocalCatalog} from '../packages/local/session.mjs';
import {WorldKernel} from '../packages/core/index.mjs';
import {visibleRegions} from '../packages/core/intelligence.mjs';
import {personageCapacity} from '../packages/core/personages.mjs';
import {markerSites} from '../apps/web/map-markers.mjs';
const catalog=readLocalCatalog(fileURLToPath(new URL('../content/packages/',import.meta.url)));
const pack=catalog.packages.get('yuris-revenge'),A='allied-command',S='soviet-command',U='yuri-network';
const fresh=()=>new WorldKernel({...pack,campaignId:'allied-world-regression'});
const op=(k,type,args={})=>k.dispatch({id:randomUUID(),type,args},{kind:'operator'});
const see=(k,id)=>k.playerView('black-crab').regions.find(r=>r.regionId===id);
const owned=(f,k)=>pack.definition.initial.owners[k]===f;
const home=f=>pack.map.regions.find(r=>r.domain==='land'&&owned(f,r.id)&&!r.neighbors.some(k=>owned(A,k))&&r.neighbors.every(k=>!owned(A,k))).id;
test('same camp shares live direct vision; cooperation begins and revokes immediately without storing borrowed observations',()=>{
 assert.equal(catalog.errors.length,0);
 const k=fresh(),american=home('allied-reserve'),soviet=home(S);
 const before=k.snapshot(),r=see(k,american);
 assert.equal(r.level,2);assert.equal(r.stale,false);assert.equal(r.sourceFactionId,'allied-reserve');assert.equal(r.sourceKind,'allied');
 assert.equal(see(k,soviet).level,0);
 assert.ok(!Object.hasOwn(before.intelligence.observations[A],soviet));
 op(k,'camp.set_relation',{a:'allied',b:'soviet',status:'cooperative'});
 const joined=see(k,soviet);assert.equal(joined.level,2);assert.equal(joined.sourceFactionId,S);assert.equal(joined.sourceKind,'allied');assert.equal(joined.stale,false);
 assert.ok(k.playerView('black-crab').alliedVision.partners.includes(S));
 assert.ok(!Object.hasOwn(k.snapshot().intelligence.observations[A],soviet));
 op(k,'camp.set_relation',{a:'allied',b:'soviet',status:'ceasefire'});
 assert.equal(see(k,soviet).level,0);assert.ok(!k.playerView('black-crab').alliedVision.partners.includes(S));
 op(k,'camp.set_relation',{a:'allied',b:'soviet',status:'hostile'});
 assert.equal(see(k,soviet).level,0);
 assert.equal(see(k,american).sourceKind,'allied');
});
test('allied vision does not transit a third camp or automatically share private scout reports',()=>{
 const k=fresh(),enemy=pack.map.regions.find(r=>r.domain==='land'&&owned(U,r.id)&&r.neighbors.every(n=>owned(U,n))&&!owned(A,r.id)&&!pack.map.regions.find(x=>x.id===r.id).neighbors.some(n=>owned(S,n))).id;
 assert.equal(see(k,enemy).level,0);
 op(k,'camp.set_relation',{a:'allied',b:'soviet',status:'cooperative'});
 op(k,'camp.set_relation',{a:'soviet',b:'yuri',status:'cooperative'});
 assert.equal(see(k,enemy).level,0);
 op(k,'intelligence.observe',{factionId:S,regionId:enemy,level:2});
 assert.equal(see(k,enemy).level,0);
 assert.equal(visibleRegions(k.snapshot(),pack.definition,pack.map,S).find(r=>r.regionId===enemy).level,2);
});
test('independent commanders receive bounded actual reports or noncombat status; site tasks run across factions',()=>{
 const k=fresh();op(k,'world.advance',{ticks:1});let s=k.snapshot();
 const rows=Object.values(s.director.activities);
 assert.ok(rows.length>=30,JSON.stringify(rows.map(x=>x.actorId)));
 assert.ok(!rows.some(x=>['black-crab','deputy'].includes(x.actorId)));
 const battles=Object.values(s.war.battles).filter(b=>b.source==='simulated');
 const factions=new Set(battles.map(b=>b.factionId));
 assert.ok(factions.size>=4,JSON.stringify([...factions]));
 assert.ok(battles.every(b=>!b.missionId.endsWith('-support')||b.settlement.appliedWP===0));
 for(const r of rows.filter(r=>['recon','patrol'].includes(r.kind))){
  const report=s.intelligence.reports[r.factionId][r.regionId];assert.equal(report.observedAt,1);
 }
 const projected=k.playerView('black-crab');
 assert.ok(projected.alliedActivity.some(r=>r.factionId==='allied-asia-pacific'));
 assert.ok(projected.alliedActivity.every(r=>['allied-command','allied-reserve','allied-asia-pacific'].includes(r.factionId)));
 assert.ok(projected.missions.every(m=>!m.id.endsWith('-support')));
 const events=k.playerHistory('black-crab',{limit:500}).items.filter(e=>e.type==='battle.settled');
 assert.ok(events.some(e=>e.payload.factionId!=='allied-command'));
 assert.ok(events.every(e=>['allied-command','allied-reserve','allied-asia-pacific'].includes(e.payload.factionId)));

 assert.deepEqual(new WorldKernel({...pack,campaignId:s.campaignId,saved:s}).snapshot(),s);
 op(k,'world.advance',{ticks:2});s=k.snapshot();
 const settled=Object.values(s.war.battles).filter(b=>b.source==='simulated');
 assert.ok(new Set(settled.map(b=>b.factionId)).size>=6);
 assert.ok(settled.some(b=>b.missionId==='china-support'));assert.ok(settled.some(b=>b.missionId==='pacific-support'));
 const participants=new Set(settled.map(b=>b.actorId));
 assert.ok(participants.size>8,JSON.stringify([...participants]));
 assert.ok(Object.values(s.director.activities).every(a=>a.tick===3));
});
test('real-time routine updates at six-hour boundary, BOT pulses produce actual settlement and no proxy auto-task',()=>{
 const k=fresh();op(k,'world.realtime');
 for(let i=0;i<5;i++)op(k,'world.hour');op(k,'world.advance',{ticks:1});
 let s=k.snapshot();assert.equal(s.tick,1);assert.ok(Object.keys(s.director.activities).length>=30);
 const old=Object.values(s.war.battles).length;
 for(let i=0;i<8;i++)op(k,'world.pulse');
 s=k.snapshot();assert.ok(Object.values(s.war.battles).length>old);
 assert.ok(Object.values(s.director.activities).some(x=>x.kind==='battle'));
 assert.ok(!Object.values(s.war.battles).some(b=>b.actorId==='deputy'));
});
test('political and scientific people are separate from commanders; old revision remains unchanged',()=>{
 const k=fresh(),s=k.snapshot();
 assert.equal(pack.manifest.packageVersion,'0.8.0');assert.equal(Object.keys(s.personages).length,7);assert.equal(Object.keys(s.actors).length,39);
 for(const id of ['ra3-ackerman','ra2-romanov','ra3-cherdenko','ra3-zelinsky']){
  assert.equal(s.personages[id].status,'active');assert.ok(!Object.hasOwn(s.actors,id));
 }
 assert.equal(s.personages.dugan.siteId,'washington-dc');assert.equal(s.personages['ra3-ackerman'].siteId,'american-airbase');
 assert.equal(personageCapacity(s,S),1);
 const old=catalog.revisions.get('yuris-revenge').get('0.7.0');
 assert.equal(old.definition.personages.people.length,4);assert.ok(!old.definition.director.routine);
 const v=new WorldKernel({...old,campaignId:'old-world'}).playerView('black-crab');
 assert.ok(!Object.hasOwn(v,'alliedActivity'));
});
test('marker layer clearly separates cycle activity from live player deployment',()=>{
 const defs=new Map([['x',{id:'x',lat:1,lon:2}]]);
 const v={presentation:{objectives:[]},view:{regions:[],alliedActivity:[{actorId:'a',regionId:'x',kind:'battle'}],ownActivity:[]}};
 assert.equal(markerSites(v,defs,'operations')[0].activity[0].status,'cycle');
 assert.equal(markerSites(v,defs,'places').length,0);
});
