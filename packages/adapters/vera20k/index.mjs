import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,stat,realpath,open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,isAbsolute,relative,sep} from 'node:path';
import {randomSed} from './random-map.mjs';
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
function versionReport(v){
 check(v.build_identity?.package_version==='0.4.5'&&hex(v.build_identity.network_build)&&v.version==='0.4.5:'+v.build_identity.network_build,'Expected VERA20K 0.4.5 source-compatible build');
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
async function config(dir,ra2){
 const d=await realpath(dir),rel=relative(ra2,d);
 check(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel),'Battle working directory must be outside retail directory');
 await writeFile(join(dir,'config.toml'),`[paths]\nra2_dir = ${JSON.stringify(ra2)}\nsettings_dir = "."\n\n[ini]\nprofile = "yr"\n`,{flag:'wx',mode:0o600})
}
const probeArgs=(ra2,map)=>['--probe','--ra2-dir',ra2,...(map?['--map',map]:[]),'--no-mod','--ares','Off'];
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
 check(/^0\.4\.5:[a-f0-9]{64}$/i.test(version)&&hex(rulesDigest)&&hex(mapDigest),'Invalid launch expectations');
 check(Number.isInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid battle seed');
 check([0,1,2,3,4,5,6,8].includes(gameSpeed),'Invalid game speed');
 const teamed=Object.hasOwn(s,'ally'),countries=[s.human,s.ai,...(teamed?[s.ally]:[])],colors=[s.humanColor,s.aiColor,...(teamed?[s.allyColor]:[])];
 check(countries.every(x=>Number.isInteger(x)&&x>=0&&x<=9)&&colors.every(x=>Number.isInteger(x)&&x>=0&&x<=7)&&new Set(colors).size===colors.length,'Invalid player slots');
 // Multi1 human, Multi2 enemy AI, Multi3 invited allied AI. All starts unique.
 // HouseTeams is the native symmetric team contract; AlliesAllowed controls
 // changing alliances during play, not the fixed initial teams.
 return `[Settings]\nName=Commander\nPlayerCount=1\nAIPlayers=${teamed?2:1}\nIsSinglePlayer=No\nSpecialHouseIsAlly=No\nScenario=spawnmap.ini\nGameMode=1\nSide=${s.human}\nColor=${s.humanColor}\nSeed=${seed|0}\nExpectedVersion=${version}\nExpectedRulesDigest=${rulesDigest}\nExpectedMapDigest=${mapDigest}\nAres=Off\nCredits=10000\nUnitCount=0\nTechLevel=10\nGameSpeed=${gameSpeed}\nAIDifficulty=1\nShortGame=Yes\nBases=Yes\nAlliesAllowed=No\nSuperweapons=No\nCrates=No\n\n[HouseHandicaps]\nMulti2=1\n${teamed?'Multi3=1\n':''}[HouseCountries]\nMulti2=${s.ai}\n${teamed?`Multi3=${s.ally}\n`:''}[HouseColors]\nMulti2=${s.aiColor}\n${teamed?`Multi3=${s.allyColor}\n`:''}[SpawnLocations]\nMulti1=0\nMulti2=1\n${teamed?'Multi3=2\n\n[HouseTeams]\nMulti1=0\nMulti2=1\nMulti3=0\n':''}`
}
export async function probeInstallation(settings,dir,{signal}={}){
 const {exe,ra2}=await installation(settings);await config(dir,ra2);
 const version=versionReport(await jsonCommand(exe,['--probe','--version'],dir,signal));
 const p=probe(await jsonCommand(exe,probeArgs(ra2),dir,signal),version);
 const bindings=Object.entries(sideIndex).filter(([,side])=>p.countries.some(c=>c.selectable===true&&c.side===side&&Number.isInteger(c.index)&&c.index>=0&&c.index<=9)).map(([k])=>k);
 check(bindings.includes('allied')&&bindings.includes('soviet'),'Stock Allied/Soviet countries unavailable');
 return {version,commit:p.build_identity?.commit??null,rulesDigest:p.rules_digest,generateMap:true,bindings,teamSeats:new Set(p.colors.filter(c=>Number.isInteger(c.index)&&c.index>=0&&c.index<=7).map(c=>c.index)).size>=3}
}
export async function prepareBattle(settings,battle,dir,{signal}={}){
 const r=battle.request;check(battle.source==='external'&&supportsRequest(r),'Unsupported external battle profile');
 const {exe,ra2}=await installation(settings);await config(dir,ra2);
 const version=versionReport(await jsonCommand(exe,['--probe','--version'],dir,signal));
 const before=probe(await jsonCommand(exe,probeArgs(ra2),dir,signal),version);
 const sed=join(dir,'battle.sed'),map=join(dir,'spawnmap.ini');
 const players=2+r.teammates.length;
 await writeFile(sed,randomSed(r.seed,players),{flag:'wx'});
 const generated=await jsonCommand(exe,['--generate-map','--sed',sed,'--output',map,'--no-mod'],dir,signal);
 check((await stat(map)).size<=64*1024*1024,'Generated map exceeds size limit');
 const bytes=await readFile(map),mapDigest=sha(bytes);
 check(generated.sha256===mapDigest&&generated.byte_length===bytes.length&&generated.seed===(r.seed&65535)&&generated.players===players,'Generated map identity mismatch');
 const p=probe(await jsonCommand(exe,probeArgs(ra2,map),dir,signal),version);
 check(p.rules_digest===before.rules_digest&&p.map?.source_sha256===mapDigest&&p.map.byte_length===bytes.length&&Number.isInteger(p.max_start_waypoints)&&p.max_start_waypoints>=players,'Map or rules changed during preparation');
 const manifest={campaignId:r.campaignId,battleId:battle.id,requestDigest:battle.requestDigest,version,rulesDigest:p.rules_digest,mapDigest,seed:r.seed,slots:slots(p,r),gameSpeed:settings.gameSpeed??3};
 const ini=spawnIniV2(manifest);
 manifest.launchDigest=sha(Buffer.from(JSON.stringify({requestDigest:battle.requestDigest,version,rulesDigest:p.rules_digest,mapDigest,ini}))); // separate from VERA's own RulesDigest
 await writeFile(join(dir,'spawn.ini'),ini,{flag:'wx',mode:0o600});
 await writeFile(join(dir,'request.json'),JSON.stringify({request:r,...manifest},null,2),{flag:'wx',mode:0o600});
 return {exe,dir,manifest}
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
 const {exe,dir}=prepared,stdout=await open(join(dir,'spawn.stdout.log'),'wx');
 let stderr,started=false;
 try{
  stderr=await open(join(dir,'spawn.stderr.log'),'wx');
  const code=await new Promise((resolve,reject)=>{
   const child=spawn(exe,['-SPAWN','--no-mod'],{cwd:dir,env:env(),shell:false,windowsHide:false,stdio:['ignore',stdout.fd,stderr.fd]});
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
