import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync,chmodSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {rosterIntent,sameRoster} from '../apps/web/deployment.mjs';
import {stageMod} from '../packages/adapters/vera20k/mod.mjs';
import {spawnIniV2,verifySpawnRoster,prepareBattle,executePrepared} from '../packages/adapters/vera20k/index.mjs';
import {LocalSession} from '../packages/local/session.mjs';
import {randomUUID} from 'node:crypto';
const packageDir=fileURLToPath(new URL('../content/packages/',import.meta.url));
const fixture=fileURLToPath(new URL('./fixtures/vera20k-045-contract-double.mjs',import.meta.url));
const skip=process.platform==='win32'?'POSIX process contract fixture':false;
const plan={backendId:'vera20k',objective:'annihilation',playerBinding:'allied',opponentBinding:'yuri',maxGuests:1,modRef:{id:'mind-games',version:'0.1.0'}};
function root(t){const p=mkdtempSync(join(tmpdir(),'owdt-allied-mod-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p}
function mockMod(p){
 const d=join(p,'mind-games'),payload=join(d,'payload');mkdirSync(payload,{recursive:true});
 writeFileSync(join(d,'manifest.json'),JSON.stringify({schemaVersion:1,backendId:'vera20k',id:'mind-games',version:'0.1.0',payload:'payload'}));
 writeFileSync(join(d,'mod.ini'),'[Mod]\nName=Test only\n');
 for(const name of ['rulesmd.ini','artmd.ini','aimd.ini','mpmodesmd.ini','MPBattleMD.ini'])writeFileSync(join(payload,name),'; Synthetic test only\n');
 return payload
}
test('explicit team mode never silently becomes 1v1; both guest and proxy are encoded correctly',()=>{
 const eligible=new Set(['deputy','fuller']),guests=new Set(['fuller']);
 assert.equal(rosterIntent('team',[],eligible,guests,1),null);
 assert.equal(rosterIntent('team',['unavailable'],eligible,guests,1),null);
 assert.equal(rosterIntent('solo',['fuller'],eligible,guests,1),null);
 assert.equal(rosterIntent('team',['deputy','fuller'],eligible,guests,1),null);
 assert.deepEqual(rosterIntent('team',['fuller'],eligible,guests,1),{teammates:[],guestIds:['fuller'],expectedRoster:['fuller']});
 assert.deepEqual(rosterIntent('team',['deputy'],eligible,guests,1),{teammates:['deputy'],guestIds:[],expectedRoster:['deputy']});
 assert.ok(sameRoster(['deputy'],['deputy']));assert.ok(!sameRoster(['deputy'],[]));
});
test('actual serialized INI rejects missing AI, changed teams, incorrect counts and duplicate starts',()=>{
 const slots={human:0,ai:9,humanColor:2,aiColor:1,ally:0,allyColor:3,allyActorId:'fuller'};
 const req={actorId:'player',teammates:['fuller']};
 const ini=spawnIniV2({version:'0.4.5:'+'a'.repeat(64),rulesDigest:'b'.repeat(64),mapDigest:'c'.repeat(64),seed:100,slots});
 const summary=verifySpawnRoster(ini,req,slots,3);
 assert.equal(summary.aiCount,2);assert.equal(summary.roster[2].actorId,'fuller');
 for(const bad of [ini.replace('AIPlayers=2','AIPlayers=1'),ini.replace('Multi3=2','Multi3=1'),ini.replace(/\[HouseTeams\][\s\S]*/,'[HouseTeams]\nMulti1=0\nMulti2=1\nMulti3=1\n'),ini.replace(/\[HouseHandicaps\]\nMulti2=1\nMulti3=1/,'[HouseHandicaps]\nMulti2=1')]){
  assert.throws(()=>verifySpawnRoster(bad,req,slots,3));
 }
});
test('scenario Mod staging preserves exact bytes, rejects incomplete or mismatched payloads, and stock mode remains independent',async t=>{
 const p=root(t),source=join(p,'mods'),payload=mockMod(source),work=join(p,'work');mkdirSync(work);
 const req={execution:plan};
 const receipt=await stageMod({modMode:'scenario'},req,work,{modRoot:source});
 assert.equal(receipt.id,'mind-games');assert.equal(receipt.files.length,6);
 assert.deepEqual(readFileSync(join(work,'Mods/mind-games/rulesmd.ini')),readFileSync(join(payload,'rulesmd.ini')));
 assert.equal(await stageMod({modMode:'stock'},req,work,{modRoot:source}),null);
 assert.equal(await stageMod({modMode:'scenario'},{execution:{...plan,modRef:undefined}},work,{modRoot:source}),null);
 await assert.rejects(stageMod({modMode:'scenario'},{execution:{...plan,modRef:{id:'mind-games',version:'9.0.0'}}},work,{modRoot:source}),/identity/);
 rmSync(join(payload,'rulesmd.ini'));
 await assert.rejects(stageMod({modMode:'scenario'},req,work,{modRoot:source}),/incomplete/);
});
test('modded 2v1 contract double: one isolated mod for map generation, both probes and spawn', {skip},async t=>{
 const p=root(t),source=join(p,'mods');mockMod(source);
 const retail=join(p,'retail'),dir=join(p,'battle'),exe=join(p,'vera20k');mkdirSync(retail);mkdirSync(dir);
 copyFileSync(fixture,exe);chmodSync(exe,0o700);
 const request={campaignId:randomUUID(),actorId:'player',teammates:['deputy'],seed:123,execution:plan,profile:{domains:['land'],mapSource:{kind:'generated'}},target:{kind:'contest'}};
 const b={id:'battle',source:'external',request,requestDigest:'a'.repeat(64)};
 const prepared=await prepareBattle({vera20kPath:exe,ra2Path:retail,modMode:'scenario',gameSpeed:5},b,dir,{modRoot:source});
 assert.equal(prepared.manifest.summary.modId,'mind-games');assert.equal(prepared.manifest.summary.aiCount,2);
 assert.equal(prepared.manifest.mod.files.length,6);
 assert.match(readFileSync(join(dir,'battle.sed'),'utf8'),/^NumPlayers=3$/m);
 const result=await executePrepared(prepared);assert.equal(result.outcome,'win');
});
test('new campaign opens with optional offensive and preserves the 0.6.0 and 0.7.0 revisions',t=>{
 const p=root(t),s=new LocalSession({dataDir:p,packageDir}),u=randomUUID(),c=randomUUID();
 s.createUser({id:u,name:'Player',callsign:'Blue Pine'});
 let v=s.create({id:c,userId:u,name:'Mind Games',packageId:'yuris-revenge'});
 assert.equal(v.save.packageVersion,'0.8.0');
 const m=v.view.missions.find(m=>m.id==='opening-sortie');assert.equal(m.target.side,'attack');assert.equal(m.contest.target,10);
 const route=s.executionPlan(c,m.id,'vera20k',1);assert.equal(route.modRef.id,'mind-games');
 const guest=m.humanLedGuestCandidates.find(x=>x.status==='ready');assert.ok(guest);
 v=s.claimExternal({campaignId:c,id:randomUUID(),battleId:'first-sortie',missionId:m.id,teammates:[],guestIds:[guest.id],expectedRoster:[guest.id]});
 const b=v.view.activeBattles[0];s.externalStart(c,b.id,b.requestDigest);
 v=s.externalResolve(c,b.id,b.requestDigest,'win');
 assert.equal(v.view.personalBattles.find(x=>x.battleId===b.id).captured,true);
 assert.ok(v.view.missions.some(m=>m.id==='defend-command'));
 assert.ok(existsSync(join(packageDir,'yuris-revenge/revisions/0.6.0/manifest.json')));
});
