
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CampaignEngine} from '../legacy/packages/core/engine.mjs';
import {createLocalGuest,validateLocalGuest,IdentityProviders} from '../legacy/packages/identity/identity.mjs';
import {translate,validateCatalogs,localizedRecord} from '../legacy/packages/i18n/catalog.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const map=read('content/maps/earth/planet.json');
const base=read('content/legacy/scenarios/operation-zero.json');
const make=(mode='action-driven',virtual=false)=>{
 const scenario=structuredClone(base);scenario.clock.mode=mode;
 if(virtual)scenario.players.push({id:'virtual-wolf',name:'Virtual Wolf',nameZh:'虚拟狼',factionId:'aegis',actorKind:'virtual'});
 return new CampaignEngine({map,scenario});
};
const result=(b,outcome='win')=>({battleId:b.id,outcome,trustClass:'mock-local'});
test('offline: only a newly settled human result advances personal and world cycles',()=>{
 const e=make();assert.equal(e.tick(),false);
 const b=e.claim('black-crab','primary-aegis','a');assert.equal(e.state.tick,0);
 e.settle('black-crab',b.id,result(b,'loss'));
 assert.equal(e.state.tick,1);assert.equal(e.state.players['black-crab'].actionCycle,1);
 e.settle('black-crab',b.id,result(b,'loss'));assert.equal(e.state.tick,1);
 const c=e.claim('black-crab','primary-aegis','b');e.abort('black-crab',c.id);
 assert.equal(e.state.tick,1);assert.equal(e.state.players['black-crab'].actionCycle,1);
});
test('paused and manual-window campaigns retain personal progress without advancing global time',()=>{
 for(const mode of ['action-driven','manual-window']){
  const e=make(mode);if(mode==='action-driven')e.command({commandId:'p',type:'world.pause',args:{}},'local-owner');
  const b=e.claim('black-crab','primary-aegis','a');e.settle('black-crab',b.id,result(b));
  assert.equal(e.state.tick,0);assert.equal(e.state.players['black-crab'].actionCycle,1);
  assert.equal(e.tick(),false);
 }
});
test('trusted internal virtual resolution shares rewards, contributions and idempotency but does not drive the clock',()=>{
 const e=make('action-driven',true);
 const b=e.claim('virtual-wolf','primary-aegis','virtual-a');
 assert.throws(()=>e.settle('virtual-wolf',b.id,result(b)),/result source/);
 const s=e.settleSimulated('virtual-wolf',b.id,'win');
 assert.equal(s.actorKind,'virtual');assert.equal(s.trustClass,'simulated');
 assert.equal(e.state.tick,0);assert.equal(e.state.orders['hold-primary'].progress,1);
 assert.equal(e.state.players['virtual-wolf'].actionCycle,1);
 assert.deepEqual(e.settleSimulated('virtual-wolf',b.id,'win'),s);
 assert.equal(e.state.orders['hold-primary'].progress,1);
 assert.ok(!e.dashboard('black-crab').players.some(p=>p.id==='virtual-wolf'));
 const h=e.claim('black-crab','primary-aegis','human-a');
 assert.throws(()=>e.settleSimulated('black-crab',h.id,'win'),/result source/);
 assert.equal(e.state.tick,0);
});
test('guest identity is local and stable when persisted; external providers fail closed',async()=>{
 const guest=createLocalGuest(),restored=validateLocalGuest(JSON.parse(JSON.stringify(guest)));
 assert.equal(guest.id,restored.id);assert.equal(restored.provider,'guest');
 assert.notEqual(createLocalGuest().id,guest.id);
 const providers=new IdentityProviders();
 assert.equal(providers.capabilities().find(x=>x.id==='bridge').enabled,false);
 assert.equal(providers.capabilities().find(x=>x.id==='native').enabled,false);
 await assert.rejects(providers.verify('bridge','client-asserted-id'),{code:'PROVIDER_DISABLED'});
 await assert.rejects(providers.verify('native','client-asserted-id'),{code:'PROVIDER_DISABLED'});
 assert.throws(()=>validateLocalGuest({...guest,provider:'bridge'}),/Invalid local guest/);
});
test('future provider contract returns verified subject only, not caller-supplied account IDs or roles',async()=>{
 const providers=new IdentityProviders();
 providers.register('test-bridge','bridge',{verify:async credential=>credential==='ok'?{subject:'verified-42',accountId:'ignored',role:'administrator'}:null});
 assert.deepEqual(await providers.verify('test-bridge','ok'),{providerId:'test-bridge',subject:'verified-42'});
 await assert.rejects(providers.verify('test-bridge','bad'),{code:'FORBIDDEN'});
});
test('translation keys match; fallback, parameter substitution and content record compatibility',()=>{
 const catalogs={en:read('content/locales/en.json'),'zh-CN':read('content/locales/zh-CN.json')};
 assert.ok(validateCatalogs(catalogs)>=140);
 assert.equal(translate(catalogs,'zh-CN','guestAccount'),'本地游客');
 assert.equal(translate(catalogs,'fr','guestAccount'),'LOCAL GUEST');
 assert.equal(localizedRecord(catalogs,'zh-CN',{name:'Taiwan',nameZh:'台湾'}),'台湾');
 assert.equal(localizedRecord(catalogs,'zh-CN',{nameKey:'guestAccount',name:'fallback'}),'本地游客');
 assert.equal(translate({en:{g:'Hello {name}'}},'fr','g',{name:'Fox'}),'Hello Fox');
 assert.throws(()=>validateCatalogs({en:{g:'Hi {name}'},'zh-CN':{g:'你好'}}),/Placeholder mismatch/);
});
