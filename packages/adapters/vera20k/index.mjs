
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir,stat,open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname,join,isAbsolute} from 'node:path';
const exec=promisify(execFile),hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/i.test(x);
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const outcomes={won:[10,'win'],lost:[11,'loss'],draw:[12,'draw'],quit:[0,null],failed:[1,null],disconnected:[13,null]};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function executable(settings){
 const p=settings.vera20kPath;
 check(p&&isAbsolute(p),'Configure the VERA20K executable first');
 const s=await stat(p);
 if(s.isFile())return p;
 check(s.isDirectory(),'Invalid VERA20K path');
 for(const n of process.platform==='win32'?['vera20k.exe']:['vera20k','vera20k.exe']){
  const f=join(p,n);try{if((await stat(f)).isFile())return f}catch{}
 }
 throw Error('VERA20K executable not found in configured directory');
}
async function installation(settings){
 const exe=await executable(settings),ra2=settings.ra2Path;
 check(ra2&&isAbsolute(ra2)&&(await stat(ra2)).isDirectory(),'Configure the retail game data directory first');
 return {exe,ra2};
}
async function jsonCommand(exe,args,cwd,signal){
 const {stdout}=await exec(exe,args,{cwd,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,windowsHide:true,shell:false,signal});
 const value=JSON.parse(stdout.trim());
 check(value&&typeof value==='object'&&!Array.isArray(value),'Invalid VERA20K JSON report');
 return value;
}
function validateVersion(v){
 check(typeof v.version==='string'&&v.version.startsWith('0.4.4:')&&v.build_identity?.package_version==='0.4.4','This prototype supports the documented VERA20K 0.4.4 contract only');
 return v.version;
}
function validateProbe(p,version){
 check(p.version===version&&hex(p.rules_digest),'Incompatible version or rules digest');
 check(Array.isArray(p.countries)&&Array.isArray(p.colors),'Missing player capability arrays');
 return p;
}
async function config(dir,ra2){
 await writeFile(join(dir,'config.toml'),`[paths]\nra2_dir = ${JSON.stringify(ra2)}\n`,{flag:'wx',mode:0o600});
}
const probeArgs=(ra2,map)=>['--probe','--ra2-dir',ra2,...(map?['--map',map]:[]),'--no-mod','--ares','Off'];
export function chooseSlots(p){
 const countries=p.countries.filter(c=>c.selectable===true&&Number.isInteger(c.index)&&c.index>=0&&c.index<=9);
 const human=countries[0],ai=countries.find(c=>c.side!==human?.side)??countries.find(c=>c.index!==human?.index);
 const colors=p.colors.filter(c=>Number.isInteger(c.index)&&c.index>=0&&c.index!==8);
 const c1=colors[0],c2=colors.find(c=>c.index!==c1?.index);
 check(human&&ai&&c1&&c2,'Probe did not report two usable sides/colors');
 return {human:human.index,ai:ai.index,humanColor:c1.index,aiColor:c2.index};
}
export function randomSed(seed){
 check(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid battle seed');
 return `[RandomMap]\nWidth=1\nHeight=1\nNumPlayers=2\nSeed=${seed&65535}\nMapType=1\nTheater=0\nVeraFair=yes\n`;
}
export function spawnIni({version,rulesDigest,mapDigest,seed,slots}){
 check(typeof version==='string'&&/^0\.4\.4:[a-zA-Z0-9_.:-]+$/.test(version)&&hex(rulesDigest)&&hex(mapDigest),'Invalid expected digests');
 check(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid spawn seed');
 check(Object.values(slots).every(x=>Number.isSafeInteger(x)&&x>=0),'Invalid seats');
 check(slots.human<=9&&slots.ai<=9&&slots.humanColor!==8&&slots.aiColor!==8&&slots.humanColor!==slots.aiColor,'Invalid sides/colors');
 return `[Settings]\nPlayerCount=1\nName=Commander\nSide=${slots.human}\nColor=${slots.humanColor}\nSourceIndex=0\nAIPlayers=1\nGameSpeed=3\nSeed=${seed}\nScenario=spawnmap.ini\nGameMode=1\nExpectedVersion=${version}\nExpectedRulesDigest=${rulesDigest}\nExpectedMapDigest=${mapDigest}\nAres=Off\nCredits=10000\nUnitCount=0\nTechLevel=10\nAIDifficulty=1\nShortGame=yes\nBases=yes\nIsSinglePlayer=no\n\n[SpawnLocations]\nMulti1=0\nMulti2=1\n\n[HouseHandicaps]\nMulti2=1\n\n[HouseCountries]\nMulti2=${slots.ai}\n\n[HouseColors]\nMulti2=${slots.aiColor}\n`;
}
export function interpretResult(report,exitCode){
 check(report&&Object.hasOwn(outcomes,report.result),'Missing/unknown spawn result');
 const [expected,outcome]=outcomes[report.result];
 check(report.exit_code===expected&&exitCode===expected,'Result/exit code mismatch');
 check(report.mode==='single'||report.mode==='direct','Unexpected multiplayer transport');
 check(!report.watch&&report.match_id==null&&(report.source_index==null||report.source_index===0),'Unexpected participant identity');
 check(Number.isSafeInteger(report.frames)&&report.frames>=0&&Number.isFinite(report.duration_seconds)&&report.duration_seconds>=0,'Invalid result statistics');
 return {status:report.result,outcome,frames:report.frames,durationSeconds:report.duration_seconds,reason:typeof report.reason==='string'?report.reason.slice(0,500):null};
}
export async function probeInstallation(settings,dir){
 const {exe,ra2}=await installation(settings);
 await mkdir(dir,{recursive:true});await config(dir,ra2);
 const version=validateVersion(await jsonCommand(exe,['--version'],dir));
 const p=validateProbe(await jsonCommand(exe,probeArgs(ra2),dir),version);
 check(p.generate_map===true,'This build does not advertise random map generation');
 chooseSlots(p);
 return {version,rulesDigest:p.rules_digest,countries:p.countries.length,colors:p.colors.length,generateMap:true};
}
export async function prepareBattle(settings,battle,dir,{signal}={}){
 const {exe,ra2}=await installation(settings);
 check(battle.adapterId==='vera20k'&&Number.isSafeInteger(battle.seed),'Wrong adapter or seed');
 // A fresh, unique working directory is mandatory. Never overwrite a prior
 // result or config, and never write into the user's installation directory.
 await mkdir(dir,{recursive:false});await config(dir,ra2);
 const version=validateVersion(await jsonCommand(exe,['--version'],dir,signal));
 const initial=validateProbe(await jsonCommand(exe,probeArgs(ra2),dir,signal),version);
 check(initial.generate_map===true,'Random map generation unavailable');
 const sed=join(dir,'battle.sed'),map=join(dir,'spawnmap.ini');
 await writeFile(sed,randomSed(battle.seed),{flag:'wx'});
 const generated=await jsonCommand(exe,['--generate-map','--sed',sed,'--output',map,'--no-mod'],dir,signal);
 const bytes=await readFile(map),digest=sha(bytes);
 check(hex(generated.sha256)&&generated.sha256.toLowerCase()===digest&&generated.byte_length===bytes.length&&generated.seed===(battle.seed&65535)&&generated.players===2,'Generated map digest/seed/seat count mismatch');
 const p=validateProbe(await jsonCommand(exe,probeArgs(ra2,map),dir,signal),version);
 check(p.map?.source_sha256?.toLowerCase()===digest&&p.map.byte_length===bytes.length,'Map probe does not match generated map');
 check(Number.isInteger(p.max_start_waypoints)&&p.max_start_waypoints>=2,'Map has fewer than two starts');
 // Mode 1 is the documented default skirmish. If a matching row is
 // reported use it; otherwise use the documented default top-level digest.
 const row=p.game_modes?.find(x=>x.id===1);
 const rulesDigest=row?.rules_digest??p.rules_digest;
 check(hex(rulesDigest),'Invalid skirmish digest');
 const manifest={battleId:battle.id,version,rulesDigest,mapDigest:digest,seed:battle.seed,slots:chooseSlots(p)};
 await writeFile(join(dir,'spawn.ini'),spawnIni(manifest),{flag:'wx',mode:0o600});
 await writeFile(join(dir,'request.json'),JSON.stringify(manifest,null,2),{flag:'wx',mode:0o600});
 return {exe,dir,manifest};
}

export async function executePrepared(prepared,{timeout=7200000,onChild=()=>{}}={}){
 const {exe,dir}=prepared;
 const stdout=await open(join(dir,'spawn.stdout.log'),'wx');
 let stderr;
 try{
  stderr=await open(join(dir,'spawn.stderr.log'),'wx');
  const exit=await new Promise((resolve,reject)=>{
   const child=spawn(exe,['-SPAWN','--no-mod'],{cwd:dir,shell:false,windowsHide:false,stdio:['ignore',stdout.fd,stderr.fd]});
   let timedOut=false;
   const timer=setTimeout(()=>{timedOut=true;child.kill()},Math.max(1,timeout));
   child.once('error',e=>{clearTimeout(timer);reject(e)});
   child.once('close',(code,signal)=>{clearTimeout(timer);if(timedOut||signal||code===null)reject(Error('VERA20K terminated without a normal result'));else resolve(code)});
   onChild(child);
  });
  const result=JSON.parse(await readFile(join(dir,'spawn_result.json'),'utf8'));
  return interpretResult(result,exit);
 }finally{await stdout.close();if(stderr)await stderr.close()}
}
