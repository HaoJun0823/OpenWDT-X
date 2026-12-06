import {readFile,writeFile,mkdir,readdir,lstat,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../../../content/mods/vera20k/',import.meta.url));
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(x);
const ver=x=>typeof x==='string'&&/^\d+\.\d+\.\d+$/.test(x);
const sha=b=>createHash('sha256').update(b).digest('hex');
const fileName=x=>/^[a-zA-Z0-9_-]+\.ini$/i.test(x)||['rules.wasm','ui.wasm'].includes(x);
async function regular(path,limit){
 const st=await lstat(path);
 check(st.isFile()&&!st.isSymbolicLink()&&st.size<=limit,'Invalid or oversized Mod file: '+path);
 return readFile(path)
}
export function modArgs(modId){return modId?['--mod',modId]:['--no-mod']}
export async function stageMod(settings,request,dir,{modRoot=root}={}){
 const ref=request.execution?.modRef;
 if((settings.modMode??'stock')==='stock'||!ref)return null;
 check(settings.modMode==='scenario'&&id(ref.id)&&ver(ref.version),'Invalid scenario Mod reference');
 const folder=join(modRoot,ref.id),parent=await realpath(modRoot),actual=await realpath(folder).catch(()=>null);
 check(actual===join(parent,ref.id),'Scenario Mod not installed or invalid directory');
 const m=JSON.parse((await regular(join(folder,'manifest.json'),65536)).toString('utf8'));
 check(m.schemaVersion===1&&m.backendId==='vera20k'&&m.id===ref.id&&m.version===ref.version&&m.payload==='payload','Scenario Mod identity/version mismatch');
 const required=['rulesmd.ini','artmd.ini','aimd.ini','mpmodesmd.ini','mpbattlemd.ini'];
 const payload=join(folder,'payload'),pst=await lstat(payload).catch(()=>null);
 check(pst?.isDirectory()&&!pst.isSymbolicLink(),'Scenario Mod payload missing. Import the legally obtained retail INIs.');
 const entries=await readdir(payload,{withFileTypes:true});
 check(entries.length<=128,'Too many Mod files');
 const files=[],names=new Set();
 for(const e of entries.sort((a,b)=>a.name.localeCompare(b.name,'en'))){
  const n=e.name.toLowerCase();
  check(e.isFile()&&!e.isSymbolicLink()&&fileName(e.name)&&n!=='mod.ini'&&!names.has(n),'Unsupported or duplicate Mod payload file: '+e.name);
  names.add(n);
  const bytes=await regular(join(payload,e.name),16*1024*1024);files.push({name:e.name,bytes,sha256:sha(bytes)})
 }
 check(required.every(n=>names.has(n)),'Scenario Mod payload incomplete: required stock rules/art/AI/modes missing');
 check(files.reduce((sum,f)=>sum+f.bytes.length,0)<=64*1024*1024,'Mod payload too large');
 const meta=await regular(join(folder,'mod.ini'),65536);
 files.unshift({name:'mod.ini',bytes:meta,sha256:sha(meta)});
 const dest=join(dir,'Mods',ref.id);await mkdir(dest,{recursive:true});
 for(const f of files)await writeFile(join(dest,f.name),f.bytes,{flag:'wx',mode:0o600});
 const receipt=files.map(({name,sha256})=>({name,sha256}));
 return {id:ref.id,version:ref.version,files:receipt,digest:sha(JSON.stringify(receipt))}
}
