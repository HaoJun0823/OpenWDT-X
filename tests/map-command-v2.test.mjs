import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {LocalSession} from '../packages/local-v2/session.mjs';
import {markerSites} from '../apps/web-v2/map-markers.mjs';
const packageDir=fileURLToPath(new URL('../content/v2-packages/',import.meta.url));
function fixture(t,packageId='yuris-revenge'){
 const dataDir=mkdtempSync(join(tmpdir(),'owdt-guest-'));t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
 const opts={dataDir,packageDir},s=new LocalSession(opts),userId=randomUUID(),id=randomUUID();
 s.createUser({id:userId,name:'UI test',callsign:'Blue Pine'});
 let v=s.create({id,userId,name:'Map and commander test',packageId});
 const act=(type,args)=>v=s.action({campaignId:id,id:randomUUID(),type,args});
 return {s,id,opts,act,get v(){return v}}
}
test('temporary independent commander accepts one eligible Mock operation without joining the squad',t=>{
 const f=fixture(t),m=f.v.view.missions.find(x=>x.id==='supply-convoy'),guest=m.guestCandidates.find(x=>x.status==='ready').id;
 const squad=f.v.view.commander.proxies.map(x=>x.id),battleId=randomUUID(),funds=f.v.view.commander.funds;
 assert.equal(guest,'blue-falcon');assert.ok(!squad.includes(guest));
 assert.throws(()=>f.act('battle.claim',{battleId,missionId:m.id,source:'mock',teammates:[guest]}),e=>e.code==='FORBIDDEN');
 f.act('battle.claim',{battleId,missionId:m.id,source:'mock',teammates:[...squad],guestIds:[guest]});
 assert.deepEqual(f.v.view.activeBattles[0].request.guestIds,[guest]);
 assert.equal(f.v.view.ownActivity[0].status,'issued');assert.deepEqual(f.v.view.ownActivity[0].commanderIds,['black-crab',...squad,guest]);
 assert.equal(f.v.view.commander.funds,funds);
 const reload=new LocalSession(f.opts).load(f.id);assert.deepEqual(reload.view.ownActivity,f.v.view.ownActivity);
 f.act('local.mock_start',{battleId});assert.equal(f.v.view.ownActivity[0].status,'running');
 f.act('local.mock_result',{battleId,outcome:'win'});
 assert.equal(f.v.view.personalBattles.at(-1).outcome,'win');assert.deepEqual(f.v.view.ownActivity,[]);
 assert.deepEqual(f.v.view.commander.proxies.map(x=>x.id),squad);
 assert.ok(f.v.view.recruitable.some(x=>x.id===guest));
});
test('guest invitations reject foreign, locked, mission-ineligible and external-backend candidates',t=>{
 const f=fixture(t);
 const claim=(missionId,guestIds,source='mock')=>f.act('battle.claim',{battleId:randomUUID(),missionId,source,teammates:[],guestIds});
 for(const guest of ['vladimir','carville','deputy','violet-mantis'])assert.throws(()=>claim('supply-convoy',[guest]),e=>e.code==='FORBIDDEN');
 assert.throws(()=>claim('defend-command',['blue-falcon']),e=>e.code==='FORBIDDEN');
 assert.throws(()=>claim('supply-convoy',['blue-falcon'],'external'),e=>e.code==='FORBIDDEN');
 assert.equal(f.v.view.activeBattles.length,0);
 const battleId=randomUUID();
 f.act('battle.claim',{battleId,missionId:'supply-convoy',source:'mock',teammates:[],guestIds:['blue-falcon']});
 f.act('battle.abort',{battleId,reason:'canceled'});
 assert.equal(f.v.view.ownActivity.length,0);
 assert.equal(f.v.view.missions.find(x=>x.id==='supply-convoy').guestCandidates.find(x=>x.id==='blue-falcon').status,'ready')
});
test('marker layer combines only projected real activity, objectives, visible facility and observed city',()=>{
 const ids=['a','b','c','d','e','f','g','h'],defs=new Map(ids.map((id,i)=>[id,{id,lat:i,lon:i,sectorCode:id.toUpperCase()}]));
 const data={presentation:{objectives:['a']},view:{missions:[{regionId:'b'},{regionId:'b'}],regions:[{regionId:'c',level:2,stale:true,facility:{templateId:'relay'}},{regionId:'g',level:0,facility:{templateId:'hidden'}}],ownedFacilities:[{regionId:'d',templateId:'refinery'}],cities:[{regionId:'e',integrity:80,stale:false},{regionId:'h',integrity:null}],ownActivity:[{regionId:'f',status:'queued',commanderIds:['player-proxy']}] }};
 const all=new Map(markerSites(data,defs).map(x=>[x.id,x]));
 assert.equal(all.get('b').missionCount,2);assert.equal(all.get('c').facility.stale,true);assert.equal(all.get('e').city.integrity,80);assert.equal(all.get('f').activity[0].status,'queued');
 assert.ok(!all.has('g')&&!all.has('h'));
 assert.deepEqual(markerSites(data,defs,'operations').map(x=>x.id),['b','f']);
 assert.deepEqual(markerSites(data,defs,'places').map(x=>x.id),['a','c','d','e']);
});
