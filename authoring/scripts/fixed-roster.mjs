// Authoring-only roster validator and non-destructive candidate staging.
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,existsSync,realpathSync} from 'node:fs';
import {resolve,join,dirname,basename,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const load=p=>JSON.parse(readFileSync(p,'utf8'));
const ok=(v,m)=>{if(!v)throw Error(m)};
const id=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9_-]{0,95}$/.test(v)&&!['constructor','prototype'].includes(v);
const loc=v=>v&&Object.keys(v).length===2&&['zh-CN','en'].every(k=>typeof v[k]==='string'&&v[k].trim());
const unique=(rows,key)=>{ok(Array.isArray(rows)&&rows.every(x=>id(x[key])),`Invalid ${key}`);const s=new Set(rows.map(x=>x[key]));ok(s.size===rows.length,`Duplicate ${key}`);return s};
const save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n',{encoding:'utf8',flag:'wx'});
const outside=(pkg,dest)=>{
 const target=join(realpathSync(dirname(dest)),basename(dest)), rel=relative(realpathSync(pkg),target);
 ok(!existsSync(target)&&rel&&(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel)),'Stage into a new directory outside the active package');
 return target;
};
try{
 const plan=load(join(root,'factions/roster.json')), roster=load(join(root,'commanders/roster.json')), personages=load(join(root,'personages/roster.json'));
 const fs=plan.factions, cs=roster.commanders, ns=personages.personages;
 ok(plan.schemaVersion===1&&roster.schemaVersion===1&&personages.schemaVersion===1&&personages.authoringOnly===true,'Unsupported authoring format');
 ok(fs.length===7&&cs.length===30&&ns.length===7,'Expected 7 factions, 30 commanders, 7 personages');
 const ids=unique(fs,'id');unique([...cs,...ns],'id');
 const expected={allied:16,soviet:14,yuri:0}, totals={allied:0,soviet:0,yuri:0};
 for(const f of fs){
  ok(Object.hasOwn(expected,f.campId)&&f.arsenalId===f.campId+'-kit'&&loc(f.name),`Invalid faction ${f.id}`);
  const count=cs.filter(c=>c.factionId===f.id).length,npcCount=ns.filter(n=>n.factionId===f.id).length;
  ok(count===f.fixedCommanderCount&&npcCount===f.personageCount,`Wrong faction count ${f.id}`);
  ok(f.campId==='yuri'?count===0:count>=4,`Unexpected headcount ${f.id}`);totals[f.campId]+=count;
 }
 for(const k of Object.keys(expected))ok(totals[k]===expected[k],`Wrong camp count ${k}`);
 for(const c of cs)ok(ids.has(c.factionId)&&loc(c.name)&&loc(c.callsign)&&loc(c.biography)&&c.portrait==='compass'&&[3,8].includes(c.experience),`Invalid commander ${c.id}`);
 for(const l of ['zh-CN','en'])ok(new Set(cs.map(c=>c.callsign[l].toLowerCase())).size===cs.length,`Duplicate ${l} callsign`);
 for(const n of ns)ok(ids.has(n.factionId)&&loc(n.name)&&loc(n.role)&&loc(n.biography)&&loc(n.source)&&n.initialRegionId===null&&n.initialStatus==='active'&&n.transferable===true&&n.capturable===true&&['deferred','previous-design','proposed'].includes(n.effectDraft?.status),`Invalid personage ${n.id}`);
 const cut=cs.filter(c=>c.attributes?.['source-status']?.value?.en==='Cut boss challenge').map(c=>c.id).sort();
 ok(JSON.stringify(cut)===JSON.stringify(['zh-ironside','zh-mohmar-deathstrike']),'Cut boss labels wrong');
 ok(cs.filter(c=>c.id.startsWith('ra3-')).length===16&&cs.filter(c=>c.id.startsWith('zh-')).length===12&&cs.some(c=>c.id==='carville')&&cs.some(c=>c.id==='vladimir'),'Source counts/legacy IDs wrong');
 console.log('Design OK: 7 factions; 30 fixed commanders (16 Allied / 14 Soviet / 0 Yuri); 7 separate personages; no duplicate IDs or callsigns.');
 const [mode='check',pkg,a,b,...extra]=process.argv.slice(2);
 ok(!extra.length&&['check','stage'].includes(mode),'Usage: check [package] [bindings.json] | stage <package> <new-output-dir> [bindings.json]');
 if(!pkg){ok(mode==='check'&&!a&&!b,'Provide package');process.exit(0)}
 ok(mode==='stage'?!!a:!b,'Invalid arguments');
 const bindingFile=mode==='stage'?b:a;
 const map=bindingFile?load(resolve(bindingFile)).bindings:Object.fromEntries(fs.map(f=>[f.id,f.id]));
 ok(map&&Object.keys(map).length===fs.length&&fs.every(f=>id(map[f.id]))&&new Set(Object.values(map)).size===fs.length,'Bindings must map seven factions one-to-one');
 const dir=realpathSync(pkg), manifest=load(join(dir,'manifest.json'));
 ok(manifest.id===plan.campaignId&&manifest.schemaVersion===2,'Wrong target package');
 ok(typeof manifest.files?.initial==='string'&&/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.json$/.test(manifest.files.initial),'Unsafe initial path');
 const initialPath=realpathSync(join(dir,manifest.files.initial)), initialRel=relative(dir,initialPath);
 ok(initialRel&&!initialRel.startsWith('..')&&!isAbsolute(initialRel),'Initial file escapes package');
 const actual=load(initialPath), byId=new Map(actual.factions.map(f=>[f.id,f]));
 for(const f of fs){
  const target=byId.get(map[f.id]);
  ok(target,`Missing actual faction ${map[f.id]} (${f.id}); integrate faction ownership/governance first; no files changed.`);
  ok(target.campId===f.campId&&target.arsenalId===f.arsenalId,`Camp/arsenal mismatch: ${f.id}`);
 }
 const actors=new Map(actual.actors.map(a=>[a.id,a])), newRows=[], reused=[], warnings=[];
 const all=cs.map(c=>({...c,factionId:map[c.factionId]}));
 for(const c of all){
  const old=actors.get(c.id);
  if(!old){newRows.push(c);continue}
  ok(old.kind==='bot'&&!old.proxyOf,`${c.id}: existing actor is not an independent BOT; review manually`);
  ok(old.factionId===c.factionId,`${c.id}: existing faction ${old.factionId} differs from target ${c.factionId}; migrate actor, offices and related references first`);
  const identity=[old.name,old.callsign].filter(x=>typeof x==='string').join(' ').toLowerCase();
  const checkName=c.name.en.toLowerCase(), call=c.callsign.en.toLowerCase();
  ok(identity.includes(checkName)||identity.includes(call),`${c.id}: existing identity needs manual review`);
  reused.push(c.id);
  if(old.locked)warnings.push(`${c.id}: existing locked state preserved; review its gameplay semantics`);
 }
 console.log(`New Actor records: ${newRows.length}; existing IDs reused: ${reused.join(', ')||'none'}.`);
 for(const w of warnings)console.log('WARNING: '+w);
 const temp=mkdtempSync(join(tmpdir(),'owdt-roster-'));
 try{
  const file=join(temp,'roster.json');
  save(file,{schemaVersion:1,commanders:newRows});
  const dest=mode==='stage'?outside(dir,resolve(a)):null;
  if(newRows.length){
   const args=[join(root,'scripts/content-authoring.mjs'),mode,dir,file];
   if(dest)args.push(dest);
   execFileSync(process.execPath,args,{stdio:'inherit'});
  }else if(dest){
   mkdirSync(dest);save(join(dest,'initial.json'),actual);save(join(dest,'actors.entries.json'),[]);
  }
  if(dest){
   // The generic helper stages only new records; produce a full profile entry list
   // for explicit identity-aware review instead of silently overwriting existing profiles.
   for(const n of ['commanders.entries.json','commanders.json','review.json'])rmSync(join(dest,n),{force:true});
   save(join(dest,'commanders.entries.json'),all.map(({id:actorId,factionId,experience,...profile})=>({actorId,...profile,tags:profile.tags.map(t=>({'zh-CN':profile.attributes?.specialty?.value?.['zh-CN']??t,en:profile.attributes?.specialty?.value?.en??t}))})));
   save(join(dest,'personages.authoring.json'),{...personages,personages:ns.map(n=>({...n,factionId:map[n.factionId]}))});
   save(join(dest,'review.json'),{packageId:manifest.id,basePackageVersion:manifest.packageVersion,newActorIds:newRows.map(c=>c.id),reusedActorIds:reused,warnings,personagesAreAuthoringOnly:true,action:'Review existing profile identities, offices, lock status, personage IDs/regions/effects, and all actual runtime schemas. Do not copy over a newer package. Archive and bump content version before merging.'});
   console.log('Staged all 30 profile entries and 7 authoring-only personages; reused actor records unchanged.');
  }
 }finally{rmSync(temp,{recursive:true,force:true})}
}catch(e){console.error('FIXED ROSTER ERROR: '+e.message);process.exitCode=1}
