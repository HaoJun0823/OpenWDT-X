
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync,readdirSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {CampaignEngine,DomainError} from '../core/engine.mjs';
import {createParameters,scenarioForParameters,worldForSavedRevision} from './campaign-setup.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const own=(o,k)=>Object.hasOwn(o,k);
const ensure=(ok,msg,code='INVALID_ARGUMENT')=>{if(!ok)throw new DomainError(code,msg)};
const now=()=>new Date().toISOString();
const atomic=(file,value)=>{
 const temp=file+'.tmp';writeFileSync(temp,JSON.stringify(value),{encoding:'utf8',mode:0o600});renameSync(temp,file);
};
export class CampaignLibrary{
 constructor(dataDir,worlds){
  this.dataDir=dataDir;this.dir=resolve(dataDir,'campaigns');this.worlds=worlds;mkdirSync(this.dir,{recursive:true});
 }
 legacyFile(key){ensure(typeof key==='string'&&own(this.worlds,key),'Unknown preset','NOT_FOUND');return resolve(this.dataDir,`${key}-v007-campaign.json`)}
 file(id){
  ensure(typeof id==='string','Unknown save','NOT_FOUND');
  if(id.startsWith('legacy:'))return this.legacyFile(id.slice(7));
  ensure(uuid.test(id),'Unknown save','NOT_FOUND');return resolve(this.dir,id+'.json');
 }
 read(id){
  const file=this.file(id);ensure(existsSync(file),'Save not found','NOT_FOUND');
  let raw;try{raw=JSON.parse(readFileSync(file,'utf8'))}catch{throw new DomainError('INVALID_STATE','Unreadable save')}
  if(id.startsWith('legacy:')){
   const presetId=id.slice(7),world=this.worlds[presetId];
   return {schemaVersion:1,id,presetId,name:world.scenario.name,nameZh:world.scenario.nameZh,legacy:true,parameters:null,packageVersion:null,createdAt:raw.events?.[0]?.occurredAt??statSync(file).birthtime.toISOString(),updatedAt:statSync(file).mtime.toISOString(),state:raw};
  }
  ensure(raw?.schemaVersion===1&&raw.id===id&&typeof raw.presetId==='string'&&typeof raw.name==='string'&&raw.state&&typeof raw.state.campaignId==='string','Invalid save envelope','INVALID_STATE');
  return raw;
 }
 compatible(record){
  const s=record.state,w=worldForSavedRevision(this.worlds[record.presetId],s);
  if(!w||!s||s.schemaVersion!==1||s.campaignMode!==w.scenario.campaignMode)return false;
  try{
   const scenario=record.legacy?w.scenario:scenarioForParameters(w,record.parameters);
   const expected=scenario.campaignMode==='solo'?(scenario.soloContributionMultiplier??10):1;
   if(s.humanContributionMultiplier!==expected)return false;
   if(scenario.factionStrengths&&!Object.keys(scenario.factionStrengths).every(k=>s.factionStrengths?.[k]===scenario.factionStrengths[k]))return false;
   return true;
  }catch{return false}
 }
 summary(record){
  const w=this.worlds[record.presetId],s=record.state;
  const player=Object.values(s.players??{}).find(p=>(p.actorKind??'human')==='human');
  return {id:record.id,presetId:record.presetId,name:record.name,nameZh:record.nameZh,legacy:!!record.legacy,parameters:record.parameters,packageVersion:record.packageVersion,
   scenarioName:w?.scenario.name??s.scenarioId,scenarioNameZh:w?.scenario.nameZh??s.scenarioId,
   campaignId:s.campaignId,scenarioVersion:s.scenarioVersion,mode:s.campaignMode,status:s.status,outcome:s.outcome,tick:s.tick,phase:s.flags?.phase??1,
   createdAt:record.createdAt,updatedAt:record.updatedAt,compatible:this.compatible(record),
   player:player?{id:player.id,name:player.name,nameZh:player.nameZh,factionId:player.factionId,stats:player.stats,supply:player.supply,actionCycle:player.actionCycle}:null,
   battles:Object.values(s.battles??{}).filter(b=>b.status==='settled').length,simulatedBattles:Object.values(s.battles??{}).filter(b=>b.status==='settled'&&b.settlement?.trustClass==='simulated').length};
 }
 list(){
  const ids=[...Object.keys(this.worlds).map(k=>'legacy:'+k).filter(id=>existsSync(this.file(id))),...readdirSync(this.dir,{withFileTypes:true}).filter(e=>e.isFile()&&e.name.endsWith('.json')&&uuid.test(e.name.slice(0,-5))).map(e=>e.name.slice(0,-5))];
  return ids.map(id=>{try{return this.summary(this.read(id))}catch(e){return {id,name:id,compatible:false,error:e.message,updatedAt:statSync(this.file(id)).mtime.toISOString()}}}).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
 }
 instantiate(record){
  ensure(this.compatible(record),'Save content or policy version mismatch','INVALID_STATE');
  const w=worldForSavedRevision(this.worlds[record.presetId],record.state),scenario=record.legacy?w.scenario:scenarioForParameters(w,record.parameters),file=this.file(record.id);
  const persist=s=>{if(record.legacy)atomic(file,s);else atomic(file,{...record,updatedAt:now(),state:s})};
  const engine=new CampaignEngine({map:w.map,scenario,persist,saved:record.state});
  return {engine,map:w.map,scenario,persist,file,id:record.id,presetId:record.presetId,name:record.name,nameZh:record.nameZh,parameters:record.parameters};
 }
 create(presetId,name,input){
  ensure(typeof presetId==='string'&&own(this.worlds,presetId),'Unknown preset','NOT_FOUND');
  const w=this.worlds[presetId];ensure(w.scenario.campaignMode==='solo','Only offline campaigns can be created here');
  ensure(typeof name==='string'&&name.trim().length>0&&name.trim().length<=80&&!/[\x00-\x1f\x7f]/.test(name),'Invalid campaign name');
  let parameters;try{parameters=createParameters(w,input)}catch(e){throw new DomainError('INVALID_ARGUMENT',e.message)}
  const id=randomUUID(),file=this.file(id),record={schemaVersion:1,id,presetId,name:name.trim(),legacy:false,parameters,packageVersion:w.packageVersion,createdAt:now()};
  const scenario=scenarioForParameters(w,parameters);
  const persist=s=>atomic(file,{...record,updatedAt:now(),state:s});
  const engine=new CampaignEngine({map:w.map,scenario,persist});
  return {engine,map:w.map,scenario,persist,file,id,presetId,name:record.name,parameters};
 }
 history(id,{before=Infinity,limit=30}={}){
  ensure((before===Infinity||Number.isSafeInteger(before)&&before>0)&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'Invalid history page');
  const rec=this.read(id),s=rec.state,w=this.worlds[rec.presetId];
  const factions=w?.scenario.factions??[];
  const counts=Object.create(null);
  for(const r of Object.values(s.regions??{}))counts[r.ownerFactionId]=(counts[r.ownerFactionId]??0)+1;
  const nodeCounts=Object.create(null);
  if(this.compatible(rec))for(const site of w.map.sites??[]){const owner=s.regions[site.regionId]?.ownerFactionId;if(owner)nodeCounts[owner]=(nodeCounts[owner]??0)+1}
  const interesting=new Set(['campaign.started','campaign.finished','battle.settled','region.captured','region.owner_changed','contest.opened','contest.closed','order.completed','news.published','site.control_changed','faction.relation_changed']);
  const selected=[];
  for(let i=(s.events?.length??0)-1;i>=0;i--){
   const event=s.events[i];if(event.sequence>=before||!interesting.has(event.type))continue;
   selected.push(event);if(selected.length>limit)break;
  }
  const more=selected.length>limit;if(more)selected.pop();
  return {summary:this.summary(rec),factions,control:counts,nodeControl:nodeCounts,events:selected,next:more?selected.at(-1).sequence:null};
 }
}
