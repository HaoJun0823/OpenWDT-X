import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {LocalSession} from '../packages/local/session.mjs';
import {RealtimeClock,CYCLE_MS} from '../packages/local/realtime.mjs';
const packageDir=fileURLToPath(new URL('../content/packages/',import.meta.url));
test('monotonic runtime scales elapsed time, pauses, gates stories and avoids suspended-time bursts',()=>{
 let now=0,hold=null;const steps=[];let campaignId='a',realtime=false,revision=0;
 const session={clockInfo:()=>({campaignId,eligible:true,realtime,hold,revision}),enableRealtime:()=>{realtime=true},clockStep:(id,type)=>{steps.push(type);revision++;return true}};
 const clock=new RealtimeClock(session,{now:()=>now,random:()=>0});
 const advance=ms=>{for(let n=0;n<ms;n+=250){now+=250;clock.pump()}};
 clock.configure({campaignId,speed:1});advance(5000);
 assert.deepEqual(steps,['world.pulse']);
 clock.configure({campaignId,speed:0});advance(60000);assert.equal(steps.length,1);
 clock.configure({campaignId,speed:2});advance(2500);assert.equal(steps.length,2);
 hold='story';advance(120000);assert.equal(steps.length,2);
 hold=null;advance(10000);assert.equal(steps.filter(s=>s==='world.advance').length,1);
 clock.configure({campaignId,speed:4});now+=24*3600*1000;clock.pump();
 assert.equal(steps.filter(s=>s==='world.advance').length,1);
 campaignId='b';advance(60000);assert.equal(clock.status().speed,0);
});
test('official campaign realtime separates human settlement from the economy tick and survives reload',t=>{
 const dataDir=mkdtempSync(join(tmpdir(),'owdt-clock-'));t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
 const opts={dataDir,packageDir},s=new LocalSession(opts),id=randomUUID(),userId=randomUUID();
 s.createUser({id:userId,name:'Clock test',callsign:'Blue Pine'});
 let v=s.create({id,userId,name:'Realtime test',packageId:'yuris-revenge'});
 const act=(type,args={})=>v=s.action({campaignId:id,id:randomUUID(),type,args});
 s.enableRealtime(id);v=s.view(id);assert.equal(v.view.realtime,true);
 assert.equal(s.clockInfo().hold,'story');assert.equal(s.clockStep(id,'world.advance'),false);
 for(const r of v.experience.records.filter(x=>x.channel==='dialog'&&!x.acknowledged))act('local.event_ack',{recordId:r.id});
 assert.equal(s.clockInfo().hold,null);
 assert.throws(()=>act('world.wait'),e=>e.code==='FORBIDDEN');
 const battleId=randomUUID();act('battle.claim',{battleId,missionId:'supply-convoy',source:'mock',teammates:[]});act('local.mock_start',{battleId});
 assert.equal(s.clockStep(id,'world.advance'),true);
 const tick=s.view(id).view.tick;assert.equal(tick,1);assert.equal(s.view(id).view.activeBattles[0].status,'running');
 act('local.mock_result',{battleId,outcome:'win'});
 assert.equal(v.view.tick,tick);assert.equal(v.view.personalBattles.at(-1).outcome,'win');
 const reopened=new LocalSession(opts);assert.equal(reopened.load(id).view.realtime,true);
 assert.equal(reopened.view(id).view.tick,tick)
});
test('guided tutorial does not silently change its authored cycle rules',t=>{
 const dataDir=mkdtempSync(join(tmpdir(),'owdt-guided-'));t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
 const s=new LocalSession({dataDir,packageDir}),id=randomUUID(),userId=randomUUID();
 s.createUser({id:userId,name:'Training',callsign:'Blue Pine'});s.create({id,userId,name:'Training',packageId:'tutorial'});
 assert.equal(s.clockInfo().eligible,false);assert.throws(()=>s.enableRealtime(id),e=>e.code==='FORBIDDEN')
});

test('an independent BOT result is generated between logistics ticks while the player is deployed',t=>{
 const dataDir=mkdtempSync(join(tmpdir(),'owdt-pulse-'));t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
 const s=new LocalSession({dataDir,packageDir}),id=randomUUID(),userId=randomUUID();
 s.createUser({id:userId,name:'Director test',callsign:'Blue Pine'});
 let v=s.create({id,userId,name:'Realtime pulse test',packageId:'yuris-revenge'});
 const act=(type,args={})=>v=s.action({campaignId:id,id:randomUUID(),type,args});
 s.enableRealtime(id);
 for(const r of v.experience.records.filter(x=>x.channel==='dialog'&&!x.acknowledged))act('local.event_ack',{recordId:r.id});
 assert.equal(s.clockStep(id,'world.pulse'),false);
 const battleId=randomUUID();act('battle.claim',{battleId,missionId:'defend-command',source:'mock',teammates:[]});act('local.mock_start',{battleId});
 assert.equal(s.clockStep(id,'world.advance'),true);
 v=s.view(id);assert.equal(v.view.tick,1);assert.equal(v.dispatches.items.filter(r=>r.type==='battle.settled').length,0);
 const allyResult=()=>v.dispatches.items.some(r=>r.type==='battle.settled'&&r.payload.source==='simulated'&&['allied-command','allied-reserve','allied-asia-pacific'].includes(r.payload.factionId));
 for(let i=0;i<12&&!allyResult();i++){if(!s.clockStep(id,'world.pulse'))break;v=s.view(id)}
 assert.equal(v.view.tick,1);assert.ok(allyResult());
 assert.equal(v.view.activeBattles[0].status,'running')
});
