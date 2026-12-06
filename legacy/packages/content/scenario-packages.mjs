
import {readFileSync,readdirSync,realpathSync,statSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {validateContent} from '../core/engine.mjs';
import {validateCatalogs} from '../i18n/catalog.mjs';
import {loadModCatalog,resolveModReferences} from './mod-catalog.mjs';
import {validateEventNotices} from './event-notices.mjs';
import {validateNewsArticles} from './news-articles.mjs';
import {DEFAULT_SETUP,validateSetup} from './campaign-setup.mjs';

const ID=/^[a-z0-9][a-z0-9-]{0,63}$/;
const LANGS=['en','zh-CN'];
const ensure=(ok,message)=>{if(!ok)throw Error(message)};
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
function jsonInside(dir,relative){
 ensure(typeof relative==='string'&&/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.json$/.test(relative),'Invalid package JSON path');
 const root=realpathSync(dir),file=realpathSync(resolve(root,relative));
 ensure(file.startsWith(root+sep)&&statSync(file).isFile(),'Package path escapes its root');
 ensure(statSync(file).size<=48*1024*1024,'Content file too large');
 return JSON.parse(readFileSync(file,'utf8'));
}
function checkMessageKeys(o,catalog){
 if(Array.isArray(o))o.forEach(x=>checkMessageKeys(x,catalog));
 else if(object(o))for(const [key,value] of Object.entries(o)){
  if(['nameKey','messageKey'].includes(key))ensure(typeof value==='string'&&Object.hasOwn(catalog,value),'Unknown message key: '+value);
  checkMessageKeys(value,catalog);
 }
}
function briefingFor(scenario,map,manifest,briefing){
 // Actual initial and future contest descriptors come from rules, not
 // a second hand-authored copy of gameplay numbers in the briefing.
 const fronts=[];
 const regions=new Map(map.regions.map(r=>[r.id,r]));
 for(const rule of scenario.rules)for(const cmd of rule.commands){
  if(cmd.type!=='contest.open')continue;
  const a=cmd.args,r=regions.get(a.regionId);
  ensure(r,'Briefing references unknown war zone');
  const order=rule.commands.find(c=>c.type==='order.publish'&&c.args.contestId===a.contestId)?.args;
  fronts.push({
   id:a.contestId,regionId:a.regionId,sectorCode:r.sectorCode??r.id,initial:rule.trigger.event==='campaign.started',
   name:scenario.regionAliases?.[r.id]?.name??'Operation',
   nameZh:scenario.regionAliases?.[r.id]?.nameZh??'行动',
   defenderFactionId:scenario.initialOwners[r.id],attackerFactionId:a.attackerFactionId,
   target:a.target,initialProgress:a.initialProgress??0,
   orderTarget:order?.target??null,orderDeadline:order?.expiresAtTick??null
  });
 }
 const initialControl=Object.fromEntries(scenario.factions.map(f=>[f.id,0]));
 for(const owner of Object.values(scenario.initialOwners))initialControl[owner]++;
 return {id:manifest.id,edition:manifest.edition??'community',initialControl,packageVersion:manifest.packageVersion,sortOrder:manifest.sortOrder,icon:manifest.icon,
  name:scenario.name,nameZh:scenario.nameZh,nameKey:scenario.nameKey,mapId:map.id,mapName:map.name,mapNameZh:map.nameZh,
  themeId:manifest.themeId,defaultCommander:scenario.players.find(p=>(p.actorKind??'human')==='human'),regions:map.regions.length,strategicNodes:map.sites?.length??0,
  factions:scenario.factions.map(f=>({...f,descriptionKey:briefing.factionDescriptionKeys?.[f.id]??null})),
  briefing:{tagKey:briefing.tagKey,summaryKey:briefing.summaryKey,backgroundKey:briefing.backgroundKey,completionKey:briefing.completionKey},
  fronts,variants:manifest.variants.map(v=>({id:v.id,mode:v.mode}))};
}
export function loadScenarioPackages(contentRoot){
 const root=resolve(contentRoot),packagesRoot=resolve(root,'legacy','packages'),themes=jsonInside(root,'themes/themes.json');
 const catalogs=Object.fromEntries(LANGS.map(l=>[l,jsonInside(root,`locales/${l}.json`)]));
 validateCatalogs(catalogs);
 const sharedMaps=new Map(),worlds=Object.create(null),packages=[],defaults=[],modCatalog=loadModCatalog(root);
 const directories=readdirSync(packagesRoot,{withFileTypes:true}).filter(e=>e.isDirectory()&&!e.name.startsWith('.')).map(e=>e.name).sort();
 ensure(directories.length>0,'No installed scenario packages');
 for(const directory of directories){
  try{
   const dir=resolve(packagesRoot,directory),m=jsonInside(dir,'manifest.json');
   ensure(m.schemaVersion===1&&ID.test(m.id)&&m.id===directory,'Invalid package identity');
   ensure(typeof m.packageVersion==='string'&&/^\d+\.\d+\.\d+$/.test(m.packageVersion),'Invalid package version');
   ensure(Number.isSafeInteger(m.sortOrder)&&['network','orbit','shield'].includes(m.icon),'Invalid presentation');
   ensure(['official','development','community'].includes(m.edition??'community'),'Invalid package edition');
   ensure(themes.some(t=>t.id===m.themeId),'Unknown theme');
   // Current renderer supports the two installed shared atlas contracts.
   // Future custom atlas types get an explicit renderer, not a silent fallback.
   ensure(['maps/earth/planet.json','maps/moon/planet.json'].includes(m.map),'Unsupported shared atlas');
   ensure(object(m.files)&&object(m.files.locales),'Invalid file manifest');
   for(const key of ['world','actors','missions','rules','nodes','briefing'])ensure(typeof m.files[key]==='string','Missing package file: '+key);
   const local=Object.fromEntries(LANGS.map(l=>[l,jsonInside(dir,m.files.locales[l])]));
   validateCatalogs(local);
   for(const l of LANGS)for(const [key,val] of Object.entries(local[l])){
    ensure(key.startsWith('scenario.'+m.id+'.')&&!Object.hasOwn(catalogs[l],key),'Invalid/colliding package translation: '+key);
    catalogs[l][key]=val;
   }
   const world=jsonInside(dir,m.files.world),actors=jsonInside(dir,m.files.actors),nodes=jsonInside(dir,m.files.nodes);
   ensure(object(world)&&world.id===m.id&&world.schemaVersion===1&&world.themeId===m.themeId,'World identity/theme mismatch');
   ensure(object(actors)&&Array.isArray(actors.factions)&&Array.isArray(actors.players),'Invalid actors');
   ensure(object(nodes)&&Array.isArray(nodes.sites)&&object(nodes.bonuses),'Invalid strategic nodes');
   if(!sharedMaps.has(m.map))sharedMaps.set(m.map,jsonInside(root,m.map));
   const map={...sharedMaps.get(m.map),sites:nodes.sites};
   const scenario={...world,factions:actors.factions,players:actors.players,templates:jsonInside(dir,m.files.missions),rules:jsonInside(dir,m.files.rules),siteBonuses:nodes.bonuses,...(m.files.forces?{forces:jsonInside(dir,m.files.forces)}:{})};
   const briefing=jsonInside(dir,m.files.briefing);
   const revisions=Object.create(null);
   for(const [version,relative] of Object.entries(m.revisions??{})){
    ensure(/^\d+\.\d+\.\d+$/.test(version)&&version!==scenario.version,'Invalid scenario revision');
    const previous=jsonInside(dir,relative);
    ensure(previous.version===version&&previous.id===scenario.id&&previous.mapId===scenario.mapId,'Scenario revision identity mismatch');
    checkMessageKeys(previous,catalogs.en);validateContent(map,previous);
    if(previous.legacyBriefing){const b=previous.legacyBriefing;for(const k of [b.tagKey,b.summaryKey,b.backgroundKey,b.completionKey,...Object.values(b.factionDescriptionKeys??{})])ensure(Object.hasOwn(local.en,k),'Missing revision briefing key');}
    revisions[version]=previous;
   }
   const setup=validateSetup(m.files.setup===undefined?DEFAULT_SETUP:jsonInside(dir,m.files.setup));
   const mods=resolveModReferences(m.modRefs??[],modCatalog);
   const eventNotices=validateEventNotices(m.files.events===undefined?[]:jsonInside(dir,m.files.events),scenario,local.en);
   const newsArticles=validateNewsArticles(m.files.news===undefined?[]:jsonInside(dir,m.files.news),scenario,local.en);
   ensure(object(briefing)&&object(briefing.factionDescriptionKeys),'Invalid briefing');
   for(const key of [briefing.tagKey,briefing.summaryKey,briefing.backgroundKey,briefing.completionKey,...Object.values(briefing.factionDescriptionKeys)])
    ensure(typeof key==='string'&&Object.hasOwn(local.en,key),'Missing package briefing translation: '+key);
   checkMessageKeys(scenario,catalogs.en);checkMessageKeys(map,catalogs.en);
   ensure(Array.isArray(m.variants)&&m.variants.length>0,'Missing package variants');
   const modes=new Set();
   for(const v of m.variants){
    ensure(ID.test(v.id)&&!Object.hasOwn(worlds,v.id)&&['solo','coop','pvp'].includes(v.mode)&&!modes.has(v.mode),'Invalid or duplicate preset');
    modes.add(v.mode);
    ensure(v.default===undefined||typeof v.default==='boolean','Invalid default preset flag');
    const variant={...scenario,campaignMode:v.mode,clock:{...scenario.clock,...(v.mode==='solo'?{}:{mode:'manual-window'})}};
    validateContent(map,variant);
    worlds[v.id]={map,scenario:variant,packageId:m.id,packageVersion:m.packageVersion,edition:m.edition??'community',eventNotices,mods,newsArticles,setup,revisions};
    if(v.default)defaults.push(v.id);
   }
   packages.push({...briefingFor(scenario,map,m,briefing),mods,eventNoticeCount:eventNotices.length,newsArticleCount:newsArticles.length,setup,forceModule:scenario.forces??null,scenarioVersion:scenario.version,previousPlans:Object.fromEntries(Object.entries(revisions).map(([version,old])=>[version,briefingFor(old,map,m,old.legacyBriefing??briefing)]))});
  }catch(e){throw Error(`Scenario package ${directory}: ${e.message}`,{cause:e})}
 }
 ensure(defaults.length===1,'Exactly one installed preset must be the default');
 validateCatalogs(catalogs);
 packages.sort((a,b)=>a.sortOrder-b.sortOrder||a.id.localeCompare(b.id));
 return {worlds,packages,defaultId:defaults[0],catalogs,themes};
}
