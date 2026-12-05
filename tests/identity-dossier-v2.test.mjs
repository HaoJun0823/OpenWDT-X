import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {LocalSession,readLocalCatalog} from '../packages/local-v2/session.mjs';
import {PALETTE,WORD_A,WORD_B,EMBLEMS,callsignText} from '../packages/core/identity-catalog.mjs';
import {validIdentity,validEmblem} from '../packages/core/v2/identity.mjs';
import {validateCommanders} from '../packages/local-v2/commanders.mjs';
const packageDir=fileURLToPath(new URL('../content/v2-packages/',import.meta.url));
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l4sAAAAASUVORK5CYII=';
const parts={a:'blue',b:'pine'},code=c=>e=>e.code===c;
function fixture(t,packageId='tutorial'){
 const dataDir=mkdtempSync(join(tmpdir(),'owdt-id-'));t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
 const opts={dataDir,packageDir},s=new LocalSession(opts),userId=randomUUID(),id=randomUUID();
 const u=s.createUser({id:userId,name:'Commander',callsign:callsignText(parts),callsignParts:parts});
 let v=s.create({id,userId,name:'Identity test',packageId});
 const act=(type,args)=>v=s.action({campaignId:id,id:randomUUID(),type,args});
 return {s,id,u,opts,act,get v(){return v}}
}
test('standard palette, word groups, and preset emblems are stable and distinct',()=>{
 assert.equal(PALETTE.length,16);assert.equal(new Set(PALETTE.map(x=>x.hex)).size,16);
 assert.equal(EMBLEMS.length,12);assert.equal(WORD_A.length*WORD_B.length,432);
 assert.equal(callsignText(parts,'zh-CN'),'蓝松');assert.equal(callsignText(parts,'en'),'Blue Pine');
 assert.equal(callsignText({a:'invalid',b:'pine'}),null);
 assert.ok(validEmblem({kind:'png',data:png}));
 assert.ok(!validEmblem({kind:'png',data:'data:image/svg+xml;base64,PHN2Zz4='}));
 assert.ok(!validEmblem({kind:'png',data:png.replace('iVBORw0K','QUFBQUFB')}));
 assert.ok(!validIdentity({colorId:'#123456',emblem:{kind:'preset',id:'shield'}}));
});
test('standard callsign keys are saved, canonical text is validated, old/custom names remain supported',t=>{
 const f=fixture(t);
 assert.deepEqual(f.u.callsignParts,parts);assert.deepEqual(f.v.view.commander.callsignParts,parts);
 assert.throws(()=>f.s.createUser({id:randomUUID(),name:'Invalid',callsign:'Not the selected words',callsignParts:parts}),code('INVALID_ARGUMENT'));
 const b='word-battle';
 f.act('battle.claim',{battleId:b,missionId:'training-strike',source:'mock',teammates:[]});
 f.act('local.mock_start',{battleId:b});f.act('local.mock_result',{battleId:b,outcome:'win'});
 assert.deepEqual(f.v.view.personalBattles.at(-1).callsignParts,parts);
 assert.ok(f.v.recentHistory.some(e=>e.type==='battle.settled')||f.v.history.items.some(e=>e.type==='battle.settled'&&e.payload.callsignLocalized['zh-CN']==='蓝松'));
 f.act('actor.rename',{name:'Commander',callsign:'本地自定义'});
 assert.ok(!Object.hasOwn(f.v.view.commander,'callsignParts'));
 assert.deepEqual(f.v.view.personalBattles.at(-1).callsignParts,parts);
 assert.equal(new LocalSession(f.opts).load(f.id).view.commander.callsign,'本地自定义');
});
test('faction emblem is authoritative, persists and does not change region/camp identity; invalid colors denied',t=>{
 const f=fixture(t),old=f.v.view.faction,identity={colorId:'gold',emblem:{kind:'png',data:png}};
 f.act('faction.set_identity',{identity});
 assert.deepEqual(f.v.view.faction.identity,identity);assert.equal(f.v.view.faction.id,old.id);assert.equal(f.v.view.faction.campId,old.campId);
 assert.deepEqual(f.v.view.governance.directory.find(x=>x.id===old.id).identity,identity);
 assert.deepEqual(new LocalSession(f.opts).load(f.id).view.faction.identity,identity);
 assert.throws(()=>f.act('faction.set_identity',{identity:{colorId:'bad',emblem:{kind:'preset',id:'shield'}}}),code('INVALID_ARGUMENT'));
 assert.throws(()=>f.act('faction.create',{factionId:'new',campId:'new-camp',name:'New',campName:'New',color:'#123456',arsenalId:'blue-kit'}),code('INVALID_ARGUMENT'));
 assert.throws(()=>f.act('proposal.create',{proposalId:'bad-rgb',action:{type:'faction.independent',args:{factionId:old.id,campId:'new-camp',name:'New',color:'#123456'}}}),code('INVALID_ARGUMENT'));
 f.act('actor.leave',{});
 assert.throws(()=>f.act('faction.set_identity',{identity}),code('FORBIDDEN'));
});
test('NPC file is keyed to authored actor IDs, bilingual, and private fields never appear in player projection',t=>{
 const f=fixture(t),cat=readLocalCatalog(packageDir),p=cat.packages.get('tutorial'),npc=p.commanders.commanders.find(n=>n.actorId==='deputy');
 assert.equal(npc.name['zh-CN'],'回声');assert.ok(npc.private);
 assert.equal(f.v.npcs.deputy.callsign.en,npc.callsign.en);assert.ok(!Object.hasOwn(f.v.npcs.deputy,'private'));
 assert.ok(!Object.hasOwn(f.v.npcs,'opposition'));
 assert.throws(()=>validateCommanders({schemaVersion:1,commanders:[{...npc,actorId:'fake-npc'}]},p));
});
test('Mind Games new chapter retains original revision and dossiers use real authorized events',t=>{
 const f=fixture(t,'yuris-revenge'),c=readLocalCatalog(packageDir);
 assert.equal(c.packages.get('yuris-revenge').presentation.title['zh-CN'],'心灵游戏 · 第一章：沉默的世界');
 assert.ok(c.revisions.get('yuris-revenge').has('0.4.0'));
 const n=f.v.experience.records.find(x=>x.ruleId==='opening');
 assert.equal(n.category,'headquarters');assert.ok(n.text.en.article.paragraphs.length>=2);
 assert.ok(n.text['zh-CN'].article.author);assert.ok(f.v.history.items.some(x=>x.sequence===n.seq));
 f.act('local.news_read',{recordId:n.id});
 assert.equal(f.v.experience.records.find(x=>x.id===n.id).read,true);
 assert.equal(f.v.experience.records.find(x=>x.id===n.id).acknowledged,false);
 f.act('local.event_ack',{recordId:n.id});
 assert.equal(new LocalSession(f.opts).load(f.id).experience.records.find(x=>x.id===n.id).acknowledged,true);
});
