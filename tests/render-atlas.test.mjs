
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {visibleTileCopies,renderLevel,parsePath} from '../apps/web/geoscape.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const base='content/maps/earth/',m=read(base+'planet.json'),a=read(base+'render-v008/overview.json');
const regions=new Map(m.regions.map(r=>[r.id,r]));
test('display atlas is derived from unchanged authoritative geometry; every detail path is lossless',()=>{
 const hash=createHash('sha256').update(readFileSync(new URL('../'+base+'planet.json',import.meta.url))).digest('hex');
 assert.equal(a.sourceHash,hash);
 assert.equal(a.version,m.version);assert.equal(a.regions.length,m.regions.length);
 assert.equal(a.renderVersion,'svg-tiles-v1');assert.ok(a.tiles.length>100);
 const seen=new Set(),edgeIds=new Set();
 for(const tile of a.tiles){
  const d=read(base+'render-v008/tiles/'+tile.id+'.json');
  const full=new Map(d.regions.map(([id,mid,exact])=>[id,exact]));
  const fullEdges=new Map(d.edges.map(([id,mid,exact])=>[id,exact]));
  for(const [id,preview] of tile.regions){
   assert.ok(!seen.has(id));seen.add(id);
   assert.equal(full.get(id),regions.get(id).path);
   assert.ok(parsePath(preview).length>0);
  }
  for(const [id,x,y] of tile.edges){
   assert.ok(!edgeIds.has(id));edgeIds.add(id);
   assert.equal(m.edges[id].a,x);assert.equal(m.edges[id].b,y);
   assert.ok(typeof fullEdges.get(id)==='string');
  }
 }
 assert.equal(seen.size,m.regions.length);assert.equal(edgeIds.size,m.edges.length);
 for(const r of a.regions){assert.equal(r.path,undefined);assert.equal(r.domain,regions.get(r.id).domain);assert.ok(a.tiles.find(t=>t.id===r.tileId)?.regions.some(x=>x[0]===r.id))}
});
test('LOD and viewport culling: world is complete, local detail is bounded, seam wraps',()=>{
 const [,,w,h]=a.viewBox;
 assert.equal(renderLevel(1),0);assert.equal(renderLevel(3),1);assert.equal(renderLevel(12),2);
 assert.equal(visibleTileCopies(a.tiles,[0,0,w,h],w,1).length,a.tiles.length);
 const local=visibleTileCopies(a.tiles,[1060,300,1200,390],w,12);
 assert.ok(local.length>0&&local.length<25,local.length);
 const seam=visibleTileCopies(a.tiles,[-50,360,50,450],w,12);
 assert.ok(seam.some(x=>x.offset===-w)&&seam.some(x=>x.offset===0));
 const n=s=>(s.match(/[ML]/g)??[]).length;
 const preview=a.tiles.reduce((sum,t)=>sum+t.regions.reduce((n0,r)=>n0+n(r[1]),0),0);
 const full=m.regions.reduce((s,r)=>s+n(r.path),0);
 assert.ok(preview/full<.15);
});
