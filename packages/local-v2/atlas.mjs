import {readFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,join,relative} from 'node:path';
import {createHash} from 'node:crypto';
import {sectorProfile,GROUPS} from './sector-profile.mjs';
import {fileURLToPath} from 'node:url';
import {requireThat as check,topology,digest,clone} from '../core/v2/model.mjs';

const defaultRoot=fileURLToPath(new URL('../../content/maps/',import.meta.url));
const registry=new Map();
export function earthAtlas(root=defaultRoot){
 const dir=realpathSync(root);
 if(registry.has(dir))return registry.get(dir);
 const within=(rel,max)=>{
  const p=realpathSync(join(dir,rel)),r=relative(dir,p);
  check(r&&!r.startsWith('..')&&statSync(p).isFile()&&statSync(p).size<=max,'Invalid shared atlas asset','INVALID_STATE');
  return readFileSync(p)
 };
 const source=within('earth/planet.json',32*1024*1024),physical=JSON.parse(source),map=topology(physical);
 const physicalById=new Map(physical.regions.map(r=>[r.id,r]));
 const raw=JSON.parse(within('earth/render-v008/overview.json',8*1024*1024));
 check(raw.id===map.id&&raw.version===map.version&&raw.sourceHash===createHash('sha256').update(source).digest('hex')&&raw.type==='geographic-planar'&&raw.renderVersion==='svg-tiles-v1'&&raw.regions.length===map.regions.length,'Earth atlas source mismatch','INVALID_STATE');
 const rs=new Map(map.regions.map(r=>[r.id,r.domain]));
 check(new Set(raw.regions.map(r=>r.id)).size===rs.size&&raw.regions.every(r=>rs.get(r.id)===r.domain),'Earth atlas topology mismatch','INVALID_STATE');
 const tiles=new Set(raw.tiles.map(t=>t.id));
 check(tiles.size===raw.tiles.length&&raw.tiles.every(t=>/^t[0-9]{2}-[0-9]{2}$/.test(t.id))&&raw.regions.every(r=>tiles.has(r.tileId)),'Invalid tile catalog','INVALID_STATE');
 // Whitelist geometry and anonymous sector metadata. Do not expose legacy
 // city sites, named theaters, or original scenario-specific information.
 const overview={id:raw.id,version:raw.version,planet:'earth',type:raw.type,projection:raw.projection,displayVersion:raw.displayVersion,renderVersion:raw.renderVersion,sourceHash:raw.sourceHash,viewBox:raw.viewBox,regions:raw.regions.map(r=>({id:r.id,sectorCode:r.sectorCode,domain:r.domain,lat:r.lat,lon:r.lon,labelPoint:r.labelPoint,bounds:r.bounds,tileId:r.tileId,...sectorProfile(physicalById.get(r.id),physicalById)})),groups:GROUPS.map(([id,zh,en])=>({id,'zh-CN':zh,en})),tiles:raw.tiles,sites:[],tileBase:'/api/atlas/earth/tiles/'};
 const entry=Object.freeze({id:'earth',map,digest:digest(map),overview,
  tile(k){
   check(tiles.has(k),'Atlas tile unavailable','NOT_FOUND');
   return within('earth/render-v008/tiles/'+k+'.json',4*1024*1024)
  }
 });
 registry.set(dir,entry);return entry
}
