import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readLocalCatalog} from '../packages/local-v2/session.mjs';
import {WorldKernel} from '../packages/core/v2/index.mjs';
import {personageIncomeBps,personageCapacity} from '../packages/core/v2/personages.mjs';
const catalog=readLocalCatalog(fileURLToPath(new URL('../content/v2-packages/',import.meta.url)));
const p=catalog.packages.get('yuris-revenge');
const fresh=()=>new WorldKernel({...p,campaignId:randomUUID()});
const op=(k,type,args={})=>k.dispatch({id:randomUUID(),type,args},{kind:'operator'});
const actor=(k,type,args={})=>k.dispatch({id:randomUUID(),type,args:{actorId:'black-crab',...args}},{kind:'actor',actorId:'black-crab'});
test('merged campaign loads with seven visible factions, 30 fixed profiles and four separate personages',()=>{
 assert.equal(catalog.errors.length,0);
 assert.equal(p.manifest.packageVersion,'0.6.0');
 assert.equal(p.definition.initial.factions.filter(x=>!x.id.startsWith('puppet-')).length,7);
 const k=fresh(),s=k.snapshot();
 assert.equal(Object.keys(s.actors).length,39);
 assert.equal(Object.keys(s.personages).length,4);
 assert.equal(personageIncomeBps(s,'allied-command'),1000);
 assert.equal(personageCapacity(s,'allied-reserve'),1);
 assert.equal(personageIncomeBps(s,'soviet-command'),1000);
 assert.equal(s.actors.carville.factionId,'allied-reserve');
});
test('fictional hours persist independently from logistics cycles',()=>{
 const k=fresh();
 op(k,'world.realtime');
 for(let h=1;h<=5;h++){
  op(k,'world.hour');assert.equal(k.snapshot().calendarHour,h);assert.equal(k.snapshot().tick,0)
 }
 const s=k.snapshot();
 assert.deepEqual(new WorldKernel({...p,campaignId:s.campaignId,saved:s}).snapshot(),s);
 op(k,'world.advance',{ticks:1});assert.equal(k.snapshot().calendarHour,6);assert.equal(k.snapshot().tick,1);
});
test('personage transfer, capture, rescue and saved identity history',()=>{
 const k=fresh();op(k,'world.realtime');
 const factionId='allied-command',personageId='einstein';
 assert.throws(()=>actor(k,'personage.transfer',{factionId,personageId,destinationFactionId:factionId,siteId:'berlin'}));
 op(k,'personage.transfer',{factionId,personageId,destinationFactionId:factionId,siteId:'berlin'});
 let s=k.snapshot();assert.equal(s.personages.einstein.siteId,'berlin');
 const regionId=s.personages.einstein.regionId;
 op(k,'region.set_owner',{regionId,factionId:'yuri-network',reason:'test'});
 s=k.snapshot();assert.equal(s.personages.einstein.status,'captured');assert.equal(personageIncomeBps(s,factionId),0);
 op(k,'personage.rescue',{factionId,personageId,destinationSiteId:'paris',missionId:'rescue-einstein'});
 const fight=(battleId,outcome)=>{
  actor(k,'battle.claim',{battleId,missionId:'rescue-einstein',source:'mock',teammates:[]});
  const r=k.snapshot().war.battles[battleId].request;
  op(k,'battle.start',{battleId,requestDigest:r.digest??k.snapshot().war.battles[battleId].requestDigest});
  op(k,'battle.settle',{battleId,requestDigest:r.digest??k.snapshot().war.battles[battleId].requestDigest,source:'mock',outcome});
 };
 fight('rescue-loss','loss');assert.equal(k.snapshot().personages.einstein.status,'captured');
 fight('rescue-win','win');s=k.snapshot();assert.equal(s.personages.einstein.status,'active');assert.equal(s.personages.einstein.siteId,'paris');assert.equal(personageIncomeBps(s,factionId),1000);
 assert.deepEqual(new WorldKernel({...p,campaignId:s.campaignId,saved:s}).snapshot(),s);
});
