import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,stat,realpath,open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,isAbsolute,relative,sep} from 'node:path';
import {randomSed,regionSliders} from './random-map.mjs';
import {stageMod,modArgs} from './mod.mjs';
import {earthAtlas} from '../../local/atlas.mjs';
const exec=promisify(execFile);
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/i.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
// Do not inherit VERA's test automation/hidden-window switches.
const env=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.toUpperCase().startsWith('VERA20K_')));
export async function installation(settings){
 const p=settings.vera20kPath,r=settings.ra2Path;
 check(typeof p==='string'&&isAbsolute(p)&&typeof r==='string'&&isAbsolute(r),'Configure absolute executable and retail paths');
 const path=await realpath(p),ra2=await realpath(r),s=await stat(path);
 const exe=s.isDirectory()?await realpath(join(path,process.platform==='win32'?'vera20k.exe':'vera20k')):path;
 check((await stat(exe)).isFile()&&(await stat(ra2)).isDirectory(),'Invalid VERA20K installation paths');
 return {exe,ra2}
}
async function jsonCommand(exe,args,cwd,signal){
 const {stdout}=await exec(exe,args,{cwd,env:env(),encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,windowsHide:true,shell:false,signal});
 const r=JSON.parse(stdout.trim());check(r&&typeof r==='object'&&!Array.isArray(r),'Invalid VERA20K JSON output');return r
}
// 0.4.5 起 --probe / --generate-map / -SPAWN 的启动契约保持稳定。
// 只要求版本不低于 0.4.5 且身份自洽；上游若改动启动契约，再提高这个下限。
const MIN_VERSION=[0,4,5];
const versionTuple=x=>{const m=/^(\d+)\.(\d+)\.(\d+)$/.exec(x);return m?[+m[1],+m[2],+m[3]]:null};
const compareVersion=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2];
export function versionReport(v){
 const b=v?.build_identity,p=b?.package_version,n=p&&versionTuple(p);
 check(n&&compareVersion(n,MIN_VERSION)>=0&&hex(b.network_build)&&v.version===p+':'+b.network_build,'Expected VERA20K 0.4.5+ build with a self-consistent signed identity');
 return v.version
}
function probe(p,version){
 check(p.version===version&&hex(p.rules_digest)&&Array.isArray(p.countries)&&Array.isArray(p.colors)&&Array.isArray(p.game_modes),'Invalid VERA20K probe');
 check(p.generate_map===true,'Random map generation unavailable');
 // The generator uses the default skirmish mode. Restrict this initial
 // contract to a reported mode 1 with exactly that digest (stock Battle).
 const mode=p.game_modes.find(m=>m.id===1);
 check(mode&&mode.rules_digest===p.rules_digest,'Default Battle mode 1 is unavailable or differs');
 return p
}
// settings_dir stays in the per-battle directory. A shared user VERA.INI is
// deliberately NOT used: its OriginalAI / BuildingProductionQueue switches are
// folded into VERA's runtime rules digest, while --probe reports the stock
// digest. Reading such an INI at launch therefore makes ExpectedRulesDigest
// mismatch and VERA refuses to start. Keeping settings_dir="." also preserves
// per-battle isolation and reproducibility.
async function config(dir,ra2){
 const d=await realpath(dir),rel=relative(ra2,d);
 check(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel),'Battle working directory must be outside retail directory');
 await writeFile(join(dir,'config.toml'),`[paths]\nra2_dir = ${JSON.stringify(ra2)}\nsettings_dir = "."\n\n[ini]\nprofile = "yr"\n`,{flag:'wx',mode:0o600})
}
const probeArgs=(ra2,map,modId)=>['--probe','--ra2-dir',ra2,...(map?['--map',map]:[]),...modArgs(modId),'--ares','Off'];
// A region's public game profile drives neutral content on its tactical map.
// Lookup is best-effort: a battle whose region is absent from the shared atlas
// keeps the generator's original behaviour rather than failing to launch.
function regionMapSliders(regionId){
 if(typeof regionId!=='string'||!regionId)return null;
 try{
  const r=earthAtlas().overview.regions.find(x=>x.id===regionId);
  return r?regionSliders({...r.profile,domain:r.domain}):null
 }catch{return null}
}
const sideIndex={allied:0,soviet:1,yuri:2};
const oldBindings={'blue-kit':'allied','red-kit':'soviet'};
function binding(r){
 if(r.execution)return r.execution;
 // Compatibility for already-issued historical tutorial deployments.
 const playerBinding=oldBindings[r.arsenalId];
 if(r.scenarioId==='tutorial'&&r.profile?.id==='land-random'&&r.profile.rulesId==='standard-rules'&&playerBinding)
  return {backendId:'vera20k',objective:'annihilation',playerBinding,opponentBinding:playerBinding==='allied'?'soviet':'allied',maxGuests:0};
 return null
}
function slots(p,r){
 const x=binding(r),n=r.teammates.length;
 const countries=p.countries.filter(c=>c.selectable===true&&Number.isInteger(c.index)&&c.index>=0&&c.index<=9);
 const human=countries.find(c=>c.side===sideIndex[x.playerBinding]),enemy=countries.find(c=>c.side===sideIndex[x.opponentBinding]);
 const colors=[...new Set(p.colors.map(c=>c.index).filter(c=>Number.isInteger(c)&&c>=0&&c<=7))];
 check(human&&enemy&&colors.length>=2+n,'Required stock countries or distinct colors unavailable');
 return {human:human.index,ai:enemy.index,humanColor:colors[0],aiColor:colors[1],...(n?{ally:human.index,allyColor:colors[2],allyActorId:r.teammates[0]}:{})}
}
export function supportsRequest(r){
 const x=binding(r);
 return !!(x&&x.backendId==='vera20k'&&x.objective==='annihilation'&&Object.hasOwn(sideIndex,x.playerBinding)&&Object.hasOwn(sideIndex,x.opponentBinding)&&
  r.profile?.domains?.includes('land')&&r.profile.mapSource?.kind==='generated'&&r.target?.kind==='contest'&&Array.isArray(r.teammates)&&r.teammates.length<=Math.min(1,x.maxGuests)&&
  !r.economy?.mcvId&&!r.economy?.cards?.startingCredits&&!r.tactical&&(!r.facilityCapabilities||r.facilityCapabilities.length===0))
}
export function spawnIniV2({version,rulesDigest,mapDigest,seed,slots:s,gameSpeed=3}){
 const vn=versionTuple(version?.replace(/:[a-f0-9]{64}$/i,''));
 check(vn&&compareVersion(vn,MIN_VERSION)>=0&&/^\d+\.\d+\.\d+:[a-f0-9]{64}$/i.test(version)&&hex(rulesDigest)&&hex(mapDigest),'Invalid launch expectations');
 check(Number.isInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid battle seed');
 check([0,1,2,3,4,5,6,8].includes(gameSpeed),'Invalid game speed');
 const teamed=Object.hasOwn(s,'ally'),countries=[s.human,s.ai,...(teamed?[s.ally]:[])],colors=[s.humanColor,s.aiColor,...(teamed?[s.allyColor]:[])];
 check(countries.every(x=>Number.isInteger(x)&&x>=0&&x<=9)&&colors.every(x=>Number.isInteger(x)&&x>=0&&x<=7)&&new Set(colors).size===colors.length,'Invalid player slots');
 // Multi1 human, Multi2 enemy AI, Multi3 invited allied AI. All starts unique.
 // HouseTeams is the native symmetric team contract; AlliesAllowed controls
 // changing alliances during play, not the fixed initial teams.
 return `[Settings]\nName=Commander\nPlayerCount=1\nAIPlayers=${teamed?2:1}\nIsSinglePlayer=No\nSpecialHouseIsAlly=No\nScenario=spawnmap.ini\nGameMode=1\nSide=${s.human}\nColor=${s.humanColor}\nSeed=${seed|0}\nExpectedVersion=${version}\nExpectedRulesDigest=${rulesDigest}\nExpectedMapDigest=${mapDigest}\nAres=Off\nCredits=10000\nUnitCount=0\nTechLevel=10\nGameSpeed=${gameSpeed}\nAIDifficulty=1\nShortGame=Yes\nBases=Yes\nAlliesAllowed=No\nSuperweapons=No\nCrates=No\n\n[HouseHandicaps]\nMulti2=1\n${teamed?'Multi3=1\n':''}[HouseCountries]\nMulti2=${s.ai}\n${teamed?`Multi3=${s.ally}\n`:''}[HouseColors]\nMulti2=${s.aiColor}\n${teamed?`Multi3=${s.allyColor}\n`:''}[SpawnLocations]\nMulti1=0\nMulti2=1\n${teamed?'Multi3=2\n\n[HouseTeams]\nMulti1=0\nMulti2=1\nMulti3=0\n':''}`
}
// Independently parse the actual file, not merely the JS slot object. This prevents
// a missing AI row, incorrect team, duplicated start or count from silently becoming 1v1.
export function verifySpawnRoster(ini,request,slots,players){
 const sections=new Map();let current=null;
 for(const raw of ini.split(/\r?\n/)){
  const l=raw.trim();if(!l||l.startsWith(';'))continue;
  if(/^\[[^\]]+\]$/.test(l)){const k=l.slice(1,-1);check(!sections.has(k),'Duplicate spawn section');current=new Map();sections.set(k,current);continue}
  const split=l.indexOf('=');check(current&&split>0,'Invalid spawn line');const k=l.slice(0,split);
  check(!current.has(k),'Duplicate spawn key: '+k);current.set(k,l.slice(split+1));
 }
 const section=k=>sections.get(k)??new Map();
 const expected=2+request.teammates.length,team=expected===3;
 check(expected===players&&[2,3].includes(players)&&section('Settings').get('PlayerCount')==='1'&&section('Settings').get('AIPlayers')===String(players-1),'Spawn roster count mismatch');
 const rows=[{slot:'Multi1',role:'player',actorId:request.actorId,team:0,country:slots.human,color:slots.humanColor,start:0},{slot:'Multi2',role:'enemy',actorId:null,team:1,country:slots.ai,color:slots.aiColor,start:1}];
 if(team){
  check(slots.allyActorId===request.teammates[0],'Invited actor does not match AI slot');
  rows.push({slot:'Multi3',role:'ally',actorId:slots.allyActorId,team:0,country:slots.ally,color:slots.allyColor,start:2});
 }
 check(section('HouseHandicaps').size===players-1&&section('HouseCountries').size===players-1&&section('HouseColors').size===players-1&&section('SpawnLocations').size===players,'Missing or excess spawn rows');
 check(section('Settings').get('Side')===String(slots.human)&&section('Settings').get('Color')===String(slots.humanColor),'Human slot mismatch');
 check(section('HouseTeams').size===(team?3:0),'Unexpected team rows');
 for(const r of rows){
  check(section('SpawnLocations').get(r.slot)===String(r.start),'Spawn start mismatch');
  if(r.role!=='player')check(section('HouseHandicaps').get(r.slot)==='1'&&section('HouseCountries').get(r.slot)===String(r.country)&&section('HouseColors').get(r.slot)===String(r.color),'AI seat mismatch');
  if(team)check(section('HouseTeams').get(r.slot)===String(r.team),'Team assignment mismatch');
 }
 return {playerCount:1,aiCount:players-1,mapPlayers:players,roster:rows}
}
export async function probeInstallation(settings,dir,{signal}={}){
 const {exe,ra2}=await installation(settings);await config(dir,ra2);
 const version=versionReport(await jsonCommand(exe,['--probe','--version'],dir,signal));
 const p=probe(await jsonCommand(exe,probeArgs(ra2),dir,signal),version);
 const bindings=Object.entries(sideIndex).filter(([,side])=>p.countries.some(c=>c.selectable===true&&c.side===side&&Number.isInteger(c.index)&&c.index>=0&&c.index<=9)).map(([k])=>k);
 check(bindings.includes('allied')&&bindings.includes('soviet'),'Stock Allied/Soviet countries unavailable');
 return {version,commit:p.build_identity?.commit??null,rulesDigest:p.rules_digest,generateMap:true,bindings,teamSeats:new Set(p.colors.filter(c=>Number.isInteger(c.index)&&c.index>=0&&c.index<=7).map(c=>c.index)).size>=3}
}
export async function prepareBattle(settings,battle,dir,{signal,modRoot}={}){
 const r=battle.request;check(battle.source==='external'&&supportsRequest(r),'Unsupported external battle profile');
 const {exe,ra2}=await installation(settings);await config(dir,ra2);
 const version=versionReport(await jsonCommand(exe,['--probe','--version'],dir,signal));
 const mod=await stageMod(settings,r,dir,{modRoot}),modId=mod?.id??null;
 const before=probe(await jsonCommand(exe,probeArgs(ra2,undefined,modId),dir,signal),version);
 const sed=join(dir,'battle.sed'),map=join(dir,'spawnmap.ini');
 const players=2+r.teammates.length;
 const sliders=regionMapSliders(r.regionId);
 await writeFile(sed,randomSed(r.seed,players,sliders),{flag:'wx'});
 const generated=await jsonCommand(exe,['--generate-map','--sed',sed,'--output',map,...modArgs(modId)],dir,signal);
 check((await stat(map)).size<=64*1024*1024,'Generated map exceeds size limit');
 const bytes=await readFile(map),mapDigest=sha(bytes);
 check(generated.sha256===mapDigest&&generated.byte_length===bytes.length&&generated.seed===(r.seed&65535)&&generated.players===players,'Generated map identity mismatch');
 const p=probe(await jsonCommand(exe,probeArgs(ra2,map,modId),dir,signal),version);
 check(p.rules_digest===before.rules_digest&&p.map?.source_sha256===mapDigest&&p.map.byte_length===bytes.length&&Number.isInteger(p.max_start_waypoints)&&p.max_start_waypoints>=players,'Map or rules changed during preparation');
 const manifest={campaignId:r.campaignId,battleId:battle.id,requestDigest:battle.requestDigest,version,rulesDigest:p.rules_digest,mapDigest,seed:r.seed,slots:slots(p,r),gameSpeed:settings.gameSpeed??3,mod,regionId:r.regionId??null,regionSliders:sliders};
 const ini=spawnIniV2(manifest);
 manifest.summary={...verifySpawnRoster(ini,r,manifest.slots,players),modId};
 manifest.launchDigest=sha(Buffer.from(JSON.stringify({requestDigest:battle.requestDigest,version,rulesDigest:p.rules_digest,mapDigest,modDigest:mod?.digest??null,ini}))); // separate from VERA's own RulesDigest
 await writeFile(join(dir,'spawn.ini'),ini,{flag:'wx',mode:0o600});
 await writeFile(join(dir,'request.json'),JSON.stringify({request:r,...manifest},null,2),{flag:'wx',mode:0o600});
 return {exe,dir,manifest,modId}
}
// Strict local single-match report. Quit is loss after a committed launch,
// not a successful return. A proven pre-match startup refusal is no result.
export function interpretOfflineResult(r,code){
 const codes={won:10,lost:11,draw:12,quit:0,failed:1,disconnected:13};
 check(r&&Object.hasOwn(codes,r.result)&&r.exit_code===codes[r.result]&&code===r.exit_code,'Result/exit code mismatch');
 check(r.mode==='single'&&r.match_id===null&&r.source_index===null&&(!Object.hasOwn(r,'watch')||r.watch===false),'Not a local offline match');
 check(Number.isSafeInteger(r.frames)&&r.frames>=0&&r.frames<=0xffffffff&&Number.isFinite(r.duration_seconds)&&r.duration_seconds>=0,'Invalid match statistics');
 const technical=r.result==='failed'&&r.frames===0&&r.duration_seconds===0;
 const outcome=technical?null:r.result==='won'?'win':r.result==='draw'?'draw':'loss';
 return {outcome,status:r.result,frames:r.frames,durationSeconds:r.duration_seconds,reason:typeof r.reason==='string'?r.reason.slice(0,500):null}
}
export async function executePrepared(prepared,{onSpawn=()=>{},onChild=()=>{},timeout=7200000}={}){
 const {exe,dir,manifest,modId}=prepared;
 // Verify on-disk launch inputs again immediately before spawning. The stock
 // path for old prepared objects is retained only for compatibility tests.
 if(manifest?.summary){
  const actual=await readFile(join(dir,'spawn.ini'),'utf8');
  const receipt=JSON.parse(await readFile(join(dir,'request.json'),'utf8'));
  verifySpawnRoster(actual,receipt.request,manifest.slots,manifest.summary.mapPlayers);
  check(sha(Buffer.from(JSON.stringify({requestDigest:manifest.requestDigest,version:manifest.version,rulesDigest:manifest.rulesDigest,mapDigest:manifest.mapDigest,modDigest:manifest.mod?.digest??null,ini:actual})))===manifest.launchDigest,'Prepared spawn file changed');
  check(sha(await readFile(join(dir,'spawnmap.ini')))===manifest.mapDigest,'Prepared map changed');
  if(manifest.mod)for(const f of manifest.mod.files)check(sha(await readFile(join(dir,'Mods',manifest.mod.id,f.name)))===f.sha256,'Prepared Mod changed: '+f.name);
 }
 const stdout=await open(join(dir,'spawn.stdout.log'),'wx');
 let stderr,started=false;
 try{
  stderr=await open(join(dir,'spawn.stderr.log'),'wx');
  const code=await new Promise((resolve,reject)=>{
   const child=spawn(exe,['-SPAWN',...modArgs(modId)],{cwd:dir,env:env(),shell:false,windowsHide:false,stdio:['ignore',stdout.fd,stderr.fd]});
   const timer=setTimeout(()=>child.kill(),timeout);
   child.once('spawn',()=>{started=true;try{onSpawn(child.pid)}catch(e){child.kill()}});
   child.once('error',e=>{clearTimeout(timer);reject(e)});
   child.once('close',(code,signal)=>{clearTimeout(timer);if(signal||code===null)reject(Error('VERA20K process interrupted'));else resolve(code)});
   onChild(child)
  });
  const file=join(dir,'spawn_result.json');
  check((await stat(file)).size<=128*1024,'Oversized result');
  const raw=JSON.parse(await readFile(file,'utf8'));
  return {...interpretOfflineResult(raw,code),exitCode:code}
 }catch(e){e.processStarted=started;throw e}
 finally{await stdout.close();if(stderr)await stderr.close()}
}
