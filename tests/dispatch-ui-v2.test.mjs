import test from 'node:test';
import assert from 'node:assert/strict';
import {updateDispatchState,readDispatch,DISPATCH_LIMIT,DISPATCH_TOAST_MS} from '../apps/web-v2/dispatch.mjs';
import {dispatchFeed} from '../packages/local-v2/review.mjs';
const event=(sequence,type='battle.settled',payload={})=>({sequence,tick:1,type,payload});
test('opening a campaign establishes a silent dispatch baseline',()=>{
 const s=updateDispatchState(null,'a',[event(9),event(4)]);
 assert.equal(s.unread.size,0);assert.equal(s.fresh.length,0);assert.equal(DISPATCH_TOAST_MS,5000)
});
test('fresh dispatches are deduplicated by actual sequence, including newly visible older results',()=>{
 let s=updateDispatchState(null,'a',[event(9),event(4)]);
 s=updateDispatchState(s,'a',[event(12),event(9),event(7),event(4)]);
 assert.deepEqual(s.fresh.map(x=>x.sequence),[12,7]);assert.deepEqual([...s.unread],[12,7]);
 s=updateDispatchState(s,'a',[event(12),event(9),event(7),event(4)]);
 assert.equal(s.fresh.length,0);assert.equal(s.unread.size,2);
 s=readDispatch(s,12);assert.deepEqual([...s.unread],[7]);
 s=updateDispatchState(s,'a',[event(12),event(9),event(7),event(4)]);
 assert.deepEqual([...s.unread],[7]);assert.equal(readDispatch(s).unread.size,0)
});
test('switching saves never carries across notifications or unread state',()=>{
 let s=updateDispatchState(null,'a',[]);
 s=updateDispatchState(s,'a',[event(1)]);
 assert.equal(s.unread.size,1);
 s=updateDispatchState(s,'b',[event(1),event(2)]);
 assert.equal(s.fresh.length,0);assert.equal(s.unread.size,0)
});
test('dispatch projection excludes routine commands, bounds history, and preserves visible event identity',()=>{
 const rows=[event(1,'campaign.started'),event(2,'region.captured'),event(3,'world.advanced'),...Array.from({length:132},(_,i)=>event(i+4,'battle.settled',{outcome:'win'})),event(136,'city.integrity_changed')];
 const feed=dispatchFeed(rows);
 assert.equal(feed.total,133);assert.equal(feed.items.length,DISPATCH_LIMIT);
 assert.equal(feed.items[0].sequence,136);assert.equal(feed.items[0].category,'territory');
 assert.ok(feed.items.every(r=>['battle.settled','city.integrity_changed'].includes(r.type)));
 assert.equal(feed.items[1].payload.outcome,'win');
 assert.notEqual(feed.items[1].payload,rows.find(r=>r.sequence===135).payload)
});
test('bounded session unread state drops records no longer in the authorized feed',()=>{
 let s=updateDispatchState(null,'a',[]);
 s=updateDispatchState(s,'a',[event(1),event(2)]);
 assert.equal(s.unread.size,2);
 s=updateDispatchState(s,'a',[event(3),event(2)]);
 assert.deepEqual([...s.unread],[2,3])
});
