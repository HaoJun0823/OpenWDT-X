
import {existsSync,readdirSync,readFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,sep} from 'node:path';
const idPattern=/^[a-z0-9][a-z0-9-]{0,63}$/;
const versionPattern=/^\d+\.\d+\.\d+$/;
const isId=v=>typeof v==='string'&&idPattern.test(v);
const isVersion=v=>typeof v==='string'&&versionPattern.test(v);
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)};
function dirs(path){
 if(!existsSync(path))return [];
 return readdirSync(path,{withFileTypes:true}).filter(e=>e.isDirectory()&&!e.name.startsWith('.')).map(e=>e.name).sort();
}
export function loadModCatalog(contentRoot){
 const root=resolve(contentRoot,'mods'),catalog=new Map();
 for(const backendId of dirs(root)){
  ensure(isId(backendId),'Invalid mod backend directory');
  for(const id of dirs(resolve(root,backendId))){
   const dir=resolve(root,backendId,id),file=resolve(dir,'manifest.json');
   // Empty resource folders may be prepared by an author; a manifest
   // explicitly registers a mod. Nothing is inferred from arbitrary files.
   if(!existsSync(file))continue;
   try{
    ensure(realpathSync(file).startsWith(realpathSync(dir)+sep)&&statSync(file).size<=65536,'Invalid mod manifest path/size');
    const m=JSON.parse(readFileSync(file,'utf8'));
    ensure(m.schemaVersion===1&&m.id===id&&m.backendId===backendId&&isId(id)&&isVersion(m.version),'Invalid mod identity/version');
    ensure(typeof m.name==='string'&&m.name.length>0&&m.name.length<=120&&typeof m.nameZh==='string'&&m.nameZh.length>0&&m.nameZh.length<=120,'Invalid mod display name');
    // The payload is a data location for a future trusted adapter. Do not
    // scan, hash, serve or launch external-game assets at application boot.
    ensure(m.payload==='payload','Mod payload must be the local payload directory');
    const payload=resolve(dir,m.payload);
    const installed=existsSync(payload)&&statSync(payload).isDirectory()&&realpathSync(payload).startsWith(realpathSync(dir)+sep)&&readdirSync(payload).some(n=>!n.startsWith('.'));
    const descriptor={id,backendId,version:m.version,name:m.name,nameZh:m.nameZh,installed};
    catalog.set(`${backendId}/${id}`,descriptor);
   }catch(e){throw Error(`Mod ${backendId}/${id}: ${e.message}`,{cause:e})}
  }
 }
 return catalog;
}
export function resolveModReferences(refs,catalog){
 ensure(Array.isArray(refs)&&refs.length<=32,'Invalid mod references');
 const seen=new Set();
 return refs.map(ref=>{
  ensure(ref&&isId(ref.backendId)&&isId(ref.id)&&isVersion(ref.version),'Invalid mod reference');
  const key=`${ref.backendId}/${ref.id}`;
  ensure(!seen.has(key),'Duplicate mod reference');seen.add(key);
  const mod=catalog.get(key);
  const status=!mod?'missing':mod.version!==ref.version?'version-mismatch':!mod.installed?'payload-missing':'present';
  return {backendId:ref.backendId,id:ref.id,version:ref.version,status,name:mod?.name??ref.id,nameZh:mod?.nameZh??ref.id};
 });
}
