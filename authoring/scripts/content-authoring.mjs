// OpenWDT-X content authoring helper, Node.js 22+, no dependencies.
// This tool stages reviewable files; it never changes an active campaign package.
import {readFileSync, writeFileSync, mkdirSync, existsSync, realpathSync, statSync} from 'node:fs';
import {resolve, join, relative, isAbsolute, dirname, basename, sep} from 'node:path';

const fail = msg => { throw new Error(msg); };
const check = (ok, msg) => { if (!ok) fail(msg); };
const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o,k) => Object.hasOwn(o,k);
const newId = v => typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,95}$/.test(v) && !['constructor','prototype'].includes(v);
const engineId = v => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(v) && !['constructor','prototype'].includes(v);
const txt = (v,max,blank=false) => typeof v === 'string' && (blank || v.trim().length>0) && v.length<=max && !/[\u0000-\u001f\u007f]/.test(v);
const shape = (v,keys,label) => check(obj(v) && keys.every(k=>own(v,k)) && Object.keys(v).every(k=>keys.includes(k)), `${label}: unexpected or missing fields`);
const integer = (n,min,max) => Number.isSafeInteger(n) && n>=min && n<=max;
const languages = ['zh-CN','en'];
const localized = (v,max,label,blank=false) => {
  shape(v,languages,label);
  for(const l of languages) check(txt(v[l],max,blank),`${label}.${l}: invalid text`);
};
const load = file => {
  check(statSync(file).isFile() && statSync(file).size<=32*1024*1024,`Invalid or oversized JSON: ${file}`);
  return JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
};
function within(root, path){
  check(typeof path==='string' && /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.json$/.test(path),'Unsafe package JSON path');
  const p=realpathSync(join(root,path)), r=relative(root,p);
  check(r && !r.startsWith('..') && !isAbsolute(r),'Package path escapes root');
  return p;
}
function unique(rows,key,label,validator=engineId){
  check(Array.isArray(rows),`${label}: expected array`);
  const result=new Map();
  for(const row of rows){
    check(obj(row)&&validator(row[key])&&!result.has(row[key]),`${label}: invalid/duplicate ${key} ${row?.[key]}`);
    result.set(row[key],row);
  }
  return result;
}
function packageData(path){
  const root=realpathSync(path), manifest=load(within(root,'manifest.json'));
  check(manifest.schemaVersion===2&&obj(manifest.files),'Expected a schema-2 scenario package');
  const initial=load(within(root,manifest.files.initial)), config=load(within(root,manifest.files.config));
  const camps=unique(initial.camps,'id','camps'), factions=unique(initial.factions,'id','factions'), actors=unique(initial.actors,'id','actors');
  check(integer(config.limits?.actors,1,4096),'Unsupported or invalid actor limit');
  check(Array.isArray(config.ranks)&&config.ranks.length>0&&config.ranks[0]?.minExperience===0,'Invalid rank list');
  for(const f of factions.values()) check(camps.has(f.campId),`Unknown camp for ${f.id}`);
  const profilePath=join(root,'commanders.json');
  let profileFile=null,profileRows=null,profileForm=null;
  if(existsSync(profilePath)){
    profileFile=load(within(root,'commanders.json'));
    if(Array.isArray(profileFile)){profileRows=profileFile;profileForm='array';}
    else if(obj(profileFile)&&Array.isArray(profileFile.commanders)){profileRows=profileFile.commanders;profileForm='object';}
    else profileForm='unknown';
  }
  const profiles=profileRows===null?new Map():unique(profileRows,'actorId','commander profiles');
  return {root,manifest,initial,config,camps,factions,actors,profileFile,profileRows,profileForm,profiles};
}
function rosterPlan(p,path){
  const source=load(path);
  shape(source,['schemaVersion','commanders'],'authoring roster');
  check(source.schemaVersion===1,'Unsupported authoring schema');
  const rows=unique(source.commanders,'id','new commanders',newId);
  check(rows.size>0,'No commanders to add');
  check(p.actors.size+rows.size<=p.config.limits.actors,`Actor limit exceeded: ${p.actors.size}+${rows.size}>${p.config.limits.actors}`);
  const additions=[], profiles=[], warnings=[];
  const seen=Object.fromEntries(languages.map(l=>[l,new Set()]));
  for(const a of p.actors.values()){
    if(a.kind!=='bot')continue;
    const profile=p.profiles.get(a.id);
    for(const l of languages){
      const c=profile?.callsign?.[l]??a.callsign;
      if(typeof c==='string')seen[l].add(c.trim().toLowerCase());
    }
  }
  for(const [id,row] of rows){
    shape(row,['id','factionId','experience','name','callsign','portrait','tags','biography','attributes','private'],id);
    check(!p.actors.has(id)&&!p.profiles.has(id),`${id}: ID already exists`);
    check(engineId(row.factionId)&&p.factions.has(row.factionId),`${id}: unknown faction ${row.factionId}`);
    check(integer(row.experience,0,1000000000),`${id}: invalid experience`);
    localized(row.name,100,`${id}.name`);
    localized(row.callsign,100,`${id}.callsign`);
    localized(row.biography,1000,`${id}.biography`,true);
    check(newId(row.portrait),`${id}: portrait must be a symbolic preset ID, not a file path`);
    if(row.portrait!=='compass') warnings.push(`${id}: portrait preset ${row.portrait} must be confirmed against the current game's registry`);
    check(Array.isArray(row.tags)&&row.tags.length<=32&&row.tags.every(newId)&&new Set(row.tags).size===row.tags.length,`${id}: tags must be unique stable IDs`);
    check(obj(row.attributes)&&Object.keys(row.attributes).length<=32,`${id}: invalid attributes`);
    for(const [key,entry] of Object.entries(row.attributes)){
      check(newId(key),`${id}: invalid attribute ID ${key}`);
      shape(entry,['label','value'],`${id}.${key}`);
      localized(entry.label,80,`${id}.${key}.label`);
      localized(entry.value,200,`${id}.${key}.value`,true);
    }
    shape(row.private,['voiceNotes','designerNotes'],`${id}.private`);
    check(txt(row.private.voiceNotes,1000,true)&&txt(row.private.designerNotes,1000,true),`${id}: invalid private notes`);
    for(const l of languages){
      const name=row.callsign[l].trim().toLowerCase();
      if(seen[l].has(name))warnings.push(`${id}: repeated callsign (${l}) ${row.callsign[l]}`);
      seen[l].add(name);
    }
    // BOT personal funds and stock are deliberately zero/empty. The faction
    // supplies deployments; no automatic office, clearance or proxy assignment.
    additions.push({id,kind:'bot',name:row.name.en,callsign:row.callsign.en,factionId:row.factionId,experience:row.experience,funds:0,stock:{}});
    const {factionId,experience,id:actorId,...metadata}=row;
    profiles.push({actorId,...metadata,tags:metadata.tags.map(t=>({'zh-CN':metadata.attributes?.specialty?.value?.['zh-CN']??t,en:metadata.attributes?.specialty?.value?.en??t}))});
  }
  if(p.profileForm==='unknown')warnings.push('Unrecognized commanders.json container; profile entries will be staged without attempting to replace it.');
  if(p.profileForm===null)warnings.push('No commanders.json in this baseline; bilingual entries are staged separately and require the later profile loader.');
  const mergedInitial={...p.initial,actors:[...p.initial.actors,...additions]};
  let mergedProfiles=null;
  if(p.profileForm==='array')mergedProfiles=[...p.profileRows,...profiles];
  if(p.profileForm==='object')mergedProfiles={...p.profileFile,commanders:[...p.profileRows,...profiles]};
  return {additions,profiles,mergedInitial,mergedProfiles,warnings};
}
function list(p){
  console.log(`${p.manifest.id} @ ${p.manifest.packageVersion}`);
  console.log(`Actors: ${p.actors.size}/${p.config.limits.actors}`);
  for(const c of p.camps.values()){
    console.log(`\n${c.id} | ${c.name}`);
    for(const f of p.factions.values())if(f.campId===c.id){
      const actors=[...p.actors.values()].filter(a=>a.factionId===f.id);
      console.log(`  ${f.id} | ${f.name} | ${actors.filter(a=>a.kind==='bot').length} BOT`);
    }
  }
  console.log('\nRank thresholds:');
  for(const r of p.config.ranks)console.log(`  ${r.id}: XP ${r.minExperience}; proxy slots ${r.proxySlots}`);
}
function writeJson(file,data){writeFileSync(file,JSON.stringify(data,null,2)+'\n',{encoding:'utf8',flag:'wx'});}
function stage(p,plan,dest){
  const output=resolve(dest);
  check(!existsSync(output),'Staging directory already exists; choose a new directory');
  // Reject output inside the active package (including symlinked parents).
  const parent=realpathSync(dirname(output));
  const target=join(parent,basename(output));
  const rel=relative(p.root,target);
  check(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel),'Stage outside the active package');
  mkdirSync(output);
  writeJson(join(output,'initial.json'),plan.mergedInitial);
  writeJson(join(output,'actors.entries.json'),plan.additions);
  writeJson(join(output,'commanders.entries.json'),plan.profiles);
  if(plan.mergedProfiles!==null)writeJson(join(output,'commanders.json'),plan.mergedProfiles);
  writeJson(join(output,'review.json'),{
    packageId:p.manifest.id,basePackageVersion:p.manifest.packageVersion,
    initialFile:p.manifest.files.initial,addedActorIds:plan.additions.map(a=>a.id),
    profileMergeAvailable:plan.mergedProfiles!==null,warnings:plan.warnings,
    action:'Review, archive old revision, merge into current package, bump content version, run project checks; do not copy blindly.'
  });
  console.log(`Staged ${plan.additions.length} new BOT(s) in ${output}`);
}
function locations(mapFile,draftFile){
  const map=load(mapFile), draft=load(draftFile);
  shape(draft,['schemaVersion','mapId','mapVersion','locations','pending'],'location draft');
  check(draft.schemaVersion===1&&draft.mapId===map.id&&draft.mapVersion===map.version,'Atlas ID/version mismatch');
  const anchors=unique(map.sites,'id','atlas anchors'), regions=unique(map.regions,'id','regions');
  const locs=unique(draft.locations,'id','locations',newId), pending=unique(draft.pending,'id','pending locations',newId);
  const usedAnchors=new Set(), usedCityRegions=new Set();
  for(const [id,x] of locs){
    shape(x,['id','kind','atlasAnchorId','regionId','name','mapPool','featureRefs'],id);
    check(['city','site'].includes(x.kind),`${id}: invalid kind`);
    const anchor=anchors.get(x.atlasAnchorId), region=regions.get(x.regionId);
    check(anchor&&region?.domain==='land'&&anchor.regionId===region.id,`${id}: invalid anchor/land region binding`);
    check(!usedAnchors.has(anchor.id),`${id}: duplicate atlas anchor`);usedAnchors.add(anchor.id);
    if(x.kind==='city'){
      check(!usedCityRegions.has(region.id),`${id}: only one integrity-bearing city per region in current engine`);
      usedCityRegions.add(region.id);
    }
    localized(x.name,100,`${id}.name`);
    check(Array.isArray(x.mapPool)&&x.mapPool.length===0,`${id}: fixed map pools are deferred until supported`);
    check(Array.isArray(x.featureRefs)&&x.featureRefs.length===0,`${id}: feature references are deferred until supported`);
  }
  for(const [id,x] of pending){
    shape(x,['id','kind','name','reason'],id);
    check(!locs.has(id)&&['city','site'].includes(x.kind)&&txt(x.reason,300),`${id}: invalid pending location`);
    localized(x.name,100,`${id}.name`);
  }
  console.log(`Location draft OK: ${locs.size} atlas-bound locations, ${pending.size} pending; no game data changed.`);
}
function main(){
  const [mode,a,b,c,...extra]=process.argv.slice(2);
  check(!extra.length,'Too many arguments');
  if(mode==='locations'){check(a&&b&&!c,'Usage: locations <planet.json> <draft.json>');locations(a,b);return;}
  check(['list','check','stage'].includes(mode)&&a,'Usage: list <package> | check <package> <roster> | stage <package> <roster> <new-directory> | locations <atlas> <draft>');
  const p=packageData(a);
  if(mode==='list'){check(!b&&!c,'Usage: list <package>');list(p);return;}
  check(b&&(mode==='stage'?!!c:!c),'Provide roster and (for stage) new output directory');
  const plan=rosterPlan(p,b);
  for(const w of plan.warnings)console.log('WARNING: '+w);
  if(mode==='check')console.log(`Roster OK: ${plan.additions.length} new BOT(s); ${plan.mergedInitial.actors.length}/${p.config.limits.actors} actors after merge. No game data changed.`);
  else stage(p,plan,c);
}
try{main();}catch(e){console.error('CONTENT ERROR: '+e.message);process.exitCode=1;}
