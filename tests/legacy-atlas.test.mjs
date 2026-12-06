
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CampaignEngine,validateContent} from '../legacy/packages/core/engine.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const map=read('content/maps/earth/planet.json'),scenario=read('content/legacy/scenarios/operation-zero.json');
const make=()=>new CampaignEngine({map,scenario:structuredClone(scenario)});
test('strategic city effects are derived from current sector control and survive reload',()=>{
 const e=make(),site=map.sites.find(s=>s.id==='new-york'),before=e.siteStatus(),owner=before.siteControl[site.id].ownerFactionId,other=scenario.factions.find(f=>f.id!==owner).id;
 assert.equal(before.siteControl[site.id].effects[0].value,1);
 e.command({commandId:'site-transfer',type:'region.set_owner',args:{regionId:site.regionId,factionId:other,reason:'test'}},'local-owner');
 const after=e.siteStatus();
 assert.equal(after.siteControl[site.id].ownerFactionId,other);
 const count=map.sites.filter(s=>s.regionId===site.regionId).length;
 assert.equal(after.factionBonuses[owner]['strategic.capacity'],before.factionBonuses[owner]['strategic.capacity']-count);
 assert.equal(after.factionBonuses[other]['strategic.capacity'],before.factionBonuses[other]['strategic.capacity']+count);
 assert.deepEqual(new CampaignEngine({map,scenario,saved:e.snapshot()}).siteStatus(),after);
});
test('optional authored city win-reward modifier is frozen at battle issuance, not client-controlled',()=>{
 const sc=structuredClone(scenario),site=map.sites.find(s=>sc.initialOwners[s.regionId]==='aegis');
 sc.siteBonuses[site.id].push({type:'battle.rewardFlat',value:15});
 const e=new CampaignEngine({map,scenario:sc});
 const b=e.claim('black-crab','east-aegis','before-loss');
 assert.equal(b.configSnapshot.siteRewardBonus,15);
 e.command({commandId:'loss-core',type:'region.set_owner',args:{regionId:site.regionId,factionId:'vanguard',reason:'test'}},'local-owner');
 assert.equal(e.siteStatus().factionBonuses.aegis['battle.rewardFlat'],0);
 const result=e.settle('black-crab',b.id,{battleId:b.id,outcome:'win',trustClass:'mock-local'});
 assert.equal(result.reward,135);assert.equal(result.contribution,10);
 const b2=e.claim('black-crab','east-aegis','after-loss');
 assert.equal(b2.configSnapshot.siteRewardBonus,0);
 assert.equal(e.settle('black-crab',b2.id,{battleId:b2.id,outcome:'win',trustClass:'mock-local'}).reward,120);
});
test('map and scenario validate city reference and effect definitions',()=>{
 const s=structuredClone(scenario);s.siteBonuses['unknown-city']=[{type:'strategic.capacity',value:1}];
 assert.throws(()=>validateContent(map,s),/site bonus reference/);
 delete s.siteBonuses['unknown-city'];s.siteBonuses['new-york']=[{type:'unknown.effect',value:1}];
 assert.throws(()=>validateContent(map,s),/site effect/);
});
