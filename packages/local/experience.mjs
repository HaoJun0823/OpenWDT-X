import {callsignText} from '../core/identity-catalog.mjs';
import {visibleHistory} from './review.mjs';
// Local campaign experience: authored configuration, restricted narrative projection,
 // and save metadata. Never applies a tactical result or changes world state.
import {requireThat as check,shape,int,record,own,clone,digest} from '../core/model.mjs';
const copy=clone;
const obj=(v,label)=>{check(record(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v)),label);return v};
const keys=(o,allowed,label)=>{obj(o,label);check(Object.keys(o).every(k=>allowed.includes(k)),label)};
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(v);
const uint=v=>int(v);
const str=v=>typeof v==='string'&&v.length<=2048;
const unique=a=>new Set(a).size===a.length;
const validateScope=s=>{shape(s,['campaignId','actorId']);check(id(s.campaignId)&&id(s.actorId),'Invalid scope')};
const templateFields=t=>[...t.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(m=>m[1]);

// Only these fields, from the kernel's playerHistory projection, may be used.
export const NEWS_CATEGORIES=['headquarters','frontline','correspondence','brief'];
export function newsCategory(rule){
 if(rule.category)return rule.category;
 if(rule.eventType==='region.owner_changed'||rule.eventType==='battle.settled')return 'frontline';
 if(rule.eventType==='camp.relation_changed'||rule.eventType==='actor.recovered')return 'correspondence';
 if(rule.eventType.startsWith('campaign.')||rule.channel==='dialog')return 'headquarters';
 return 'brief'
}
const projectedFields={
 'campaign.started':['campaignId'],
 'campaign.finished':['outcome'],
 'camp.relation_changed':['a','b','oldStatus','status'],
 'region.owner_changed':['regionId','fromFactionId','factionId'],
 'actor.recovery_started':['actorId','formerFactionId','expiresAt'],
 'actor.recovered':['actorId','factionId','invitationId'],
 'actor.out':['actorId','reason'],
 'actor.promoted':['actorId','rankId','proxySlots'],
 'mission.expired':['missionId'],
 'battle.settled':['missionId','callsign','regionId','outcome','source','appliedWP']
};
export function validateExperience(def,pack){
 shape(def,['schema','launch','narrative']);check(def.schema===1,'Experience schema');
 shape(def.launch,['difficulties','strength','defaultDifficulty','defaultSeed']);
 const l=def.launch;
 check(record(l.difficulties)&&Object.keys(l.difficulties).length>0&&Object.keys(l.difficulties).length<=12&&own(l.difficulties,l.defaultDifficulty)&&int(l.defaultSeed,0,0xffffffff),'Invalid launch options');
 for(const [k,v] of Object.entries(l.difficulties)){
  shape(v,['title','humanContributionMultiplier']);shape(v.title,['zh-CN','en']);
  check(id(k)&&Object.values(v.title).every(t=>str(t)&&t.length>0&&t.length<=80)&&int(v.humanContributionMultiplier,1,100),'Invalid difficulty');
 }
 check(l.difficulties[l.defaultDifficulty].humanContributionMultiplier===pack.definition.war.soloMultiplier,'Default difficulty differs from authored war policy');
 shape(l.strength,['min','max','default','step']);
 const {min,max,default:d,step}=l.strength;
 check(int(min,1,100)&&int(max,100,1000)&&d===100&&int(step,1,100)&&(max-min)%step===0&&(d-min)%step===0,'Invalid strength range');
 const sim=pack.definition.director.simulation;
 for(const f of pack.definition.initial.factions){
  const original=sim.factionStrength[f.id]??sim.defaultStrength;
  check(Math.round(original*min/100)>=1&&Math.round(original*max/100)<=1000,'Strength range exceeds director policy');
 }
 const n=validateNarrative(def.narrative);
 check(n.rules.length<=64,'Too many narrative rules');
 for(const r of n.rules)check(own(projectedFields,r.eventType)&&[...r.fields,...Object.keys(r.when??{})].every(k=>projectedFields[r.eventType].includes(k)),'Narrative uses unauthorized field');
 return clone(def)
}
export function launchOptions(pack){
 if(!pack.experience)return null;
 return {...clone(pack.experience.launch),camps:pack.definition.initial.camps.map(({id,name})=>({id,name}))}
}
export function normalizeLaunch(pack,selection){
 check(pack.experience,'Package has no adjustable launch settings');
 shape(selection,['difficultyId','seed'],['strengthByCamp']);
 const l=pack.experience.launch,cs=pack.definition.initial.camps.map(c=>c.id);
 check(id(selection.difficultyId)&&own(l.difficulties,selection.difficultyId)&&int(selection.seed,0,0xffffffff),'Invalid launch selection');
 const o=own(selection,'strengthByCamp')?selection.strengthByCamp:{};
 obj(o,'Invalid strength overrides');
 const {min,max,default:d,step}=l.strength;
 check(Object.entries(o).every(([k,v])=>cs.includes(k)&&int(v,min,max)&&(v-min)%step===0),'Invalid camp strength');
 return {difficultyId:selection.difficultyId,seed:selection.seed,strengthByCamp:Object.fromEntries(cs.map(k=>[k,own(o,k)?o[k]:d]))}
}
export function effectivePackage(pack,launch){
 if(launch===null)return pack;
 const selection=normalizeLaunch(pack,launch),definition=clone(pack.definition);
 definition.war.soloMultiplier=pack.experience.launch.difficulties[selection.difficultyId].humanContributionMultiplier;
 // The director also incorporates campaign identity and tick in its roll.
 definition.director.seed='launch-'+selection.seed;
 const sim=definition.director.simulation;
 for(const f of definition.initial.factions){
  const pct=selection.strengthByCamp[f.campId],original=sim.factionStrength[f.id]??sim.defaultStrength;
  sim.factionStrength[f.id]=Math.round(original*pct/100)
 }
 return {...pack,definition,digest:digest(definition)}
}
export function newExperience(pack,launch=null){
 return {schema:1,definitionDigest:digest(pack.experience),launch:clone(launch),readIds:[],acknowledgedIds:[]}
}
export function validateExperienceSave(pack,meta){
 shape(meta,['schema','definitionDigest','launch','readIds','acknowledgedIds']);
 check(pack.experience&&meta.schema===1&&meta.definitionDigest===digest(pack.experience),'Experience definition mismatch','CONFLICT');
 if(meta.launch!==null)check(digest(meta.launch)===digest(normalizeLaunch(pack,meta.launch)),'Noncanonical launch selection','INVALID_STATE');
 for(const k of ['readIds','acknowledgedIds'])check(Array.isArray(meta[k])&&meta[k].length<=100000&&meta[k].every(id)&&unique(meta[k]),'Invalid narrative flags','INVALID_STATE');
 check(meta.acknowledgedIds.every(k=>meta.readIds.includes(k)),'Acknowledgment requires reading','INVALID_STATE');
 return meta
}
// Feed input is a TRUSTED, already-authorized per-actor projection, not raw
// history. Do not call this with world state, user-submitted facts, or secrets.
export function validateNarrative(def){
  keys(def,["schema","rules","strings"],"narrative");
  check(def.schema===1&&Array.isArray(def.rules),"narrative schema");
  obj(def.strings,"strings");
  check(own(def.strings,"en")&&own(def.strings,"zh-CN"),"required locales");
  for(const table of Object.values(def.strings)){
    obj(table,"locale");
    check(Object.values(table).every(str),"locale text");
  }
  const ruleIds=[];
  for(const r of def.rules){
    keys(r,["id","eventType","channel","titleKey","bodyKey","fields","when","category","article"],"narrative rule");
    check([r.id,r.eventType,r.titleKey,r.bodyKey].every(id),"rule ids");
    check(["news","dialog"].includes(r.channel),"channel");
    check(Array.isArray(r.fields)&&r.fields.every(f=>typeof f==="string"&&/^[A-Za-z][A-Za-z0-9_]*$/.test(f))&&unique(r.fields),"fields");
    if(own(r,"when")){
      obj(r.when,"narrative condition");
      check(Object.keys(r.when).length<=12&&Object.entries(r.when).every(([k,v])=>/^[A-Za-z][A-Za-z0-9_]*$/.test(k)&&(str(v)||Number.isSafeInteger(v))),"invalid narrative condition");
    }
    if(own(r,'category'))check(NEWS_CATEGORIES.includes(r.category),'Invalid news category');
    if(own(r,'article')){
      shape(r.article,['authorKey','summaryKey','paragraphKeys']);
      check(id(r.article.authorKey)&&id(r.article.summaryKey)&&Array.isArray(r.article.paragraphKeys)&&r.article.paragraphKeys.length>=1&&r.article.paragraphKeys.length<=12&&r.article.paragraphKeys.every(id),'Invalid article metadata');
    }
    ruleIds.push(r.id);
    for(const table of Object.values(def.strings)){
      obj(table,"locale");
      for(const k of [r.titleKey,r.bodyKey,...(r.article?[r.article.authorKey,r.article.summaryKey,...r.article.paragraphKeys]:[])]){
        check(own(table,k)&&str(table[k]),"missing string");
        check(templateFields(table[k]).every(f=>r.fields.includes(f)),"undeclared placeholder");
        check(!/[{}]/.test(table[k].replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g,"")),"invalid template");
      }
    }
  }
  check(unique(ruleIds),"duplicate narrative rule");
  return copy(def);
}
export function createJournal(scope){
  validateScope(scope);
  return {schema:1,scope:copy(scope),cursor:0,records:[]};
}
export function validateJournal(j,definition){
  keys(j,["schema","scope","cursor","records"],"journal");
  validateScope(j.scope);
  check(j.schema===1&&uint(j.cursor)&&Array.isArray(j.records),"journal schema");
  const def=definition===undefined?null:validateNarrative(definition);
  const ids=[];
  let previous=0;
  for(const r of j.records){
    keys(r,["id","seq","cycle","ruleId","channel","titleKey","bodyKey","args","read","acknowledged"],"record");
    check(id(r.ruleId)&&typeof r.id==="string"&&r.id===`${r.seq}:${r.ruleId}`&&uint(r.seq)&&r.seq>0&&r.seq<=j.cursor&&uint(r.cycle),"record id");
    check(["news","dialog"].includes(r.channel)&&id(r.titleKey)&&id(r.bodyKey),"record keys");
    obj(r.args,"record args");
    check(Object.values(r.args).every(v=>str(v)||Number.isSafeInteger(v)),"record argument");
    check(typeof r.read==="boolean"&&typeof r.acknowledged==="boolean"&&(!r.acknowledged||(r.channel==="dialog"&&r.read)),"record flags");
    check(r.seq>=previous,"record ordering");
    previous=r.seq;
    if(def) validateRecordRule(r,def);
    ids.push(r.id);
  }
  check(unique(ids),"duplicate record");
  return true;
}
function validateRecordRule(r,def){
  const rule=def.rules.find(item=>item.id===r.ruleId);
  check(rule&&rule.channel===r.channel&&rule.titleKey===r.titleKey&&rule.bodyKey===r.bodyKey,"record rule mismatch");
  obj(r.args,"record arguments");
  check(Object.keys(r.args).length===rule.fields.length&&rule.fields.every(f=>own(r.args,f)&&(str(r.args[f])||Number.isSafeInteger(r.args[f]))),"record fields mismatch");
}
const matches=(r,args)=>Object.entries(r.when??{}).every(([k,v])=>own(args,k)&&args[k]===v);
export function ingestNarrative(journal,definition,batch){
  const def=validateNarrative(definition);
  validateJournal(journal,def);
  keys(batch,["scope","after","through","events"],"event batch");
  validateScope(batch.scope);
  check(batch.scope.campaignId===journal.scope.campaignId&&batch.scope.actorId===journal.scope.actorId,"scope mismatch");
  check(uint(batch.after)&&uint(batch.through)&&batch.through>=batch.after&&Array.isArray(batch.events),"invalid batch");
  // Retransmission of an already committed range is a no-op. Partial overlap
  // is rejected: fetch a new batch from the current cursor.
  if(batch.through<=journal.cursor) return copy(journal);
  check(batch.after===journal.cursor,"cursor gap or partial overlap");
  const next=copy(journal);
  let previous=batch.after;
  for(const e of batch.events){
    keys(e,["seq","cycle","type","args"],"projected event");
    check(uint(e.seq)&&e.seq>previous&&e.seq<=batch.through&&uint(e.cycle)&&id(e.type),"invalid event ordering");
    previous=e.seq;
    obj(e.args,"projected args");
    for(const r of def.rules.filter(r=>r.eventType===e.type&&matches(r,e.args))){
      const args=Object.fromEntries(r.fields.map(f=>{
        check(own(e.args,f)&&(str(e.args[f])||Number.isSafeInteger(e.args[f])),"missing or invalid authorized field");
        return [f,e.args[f]];
      }));
      next.records.push({id:`${e.seq}:${r.id}`,seq:e.seq,cycle:e.cycle,ruleId:r.id,
        channel:r.channel,titleKey:r.titleKey,bodyKey:r.bodyKey,args,read:false,acknowledged:false});
    }
  }
  next.cursor=batch.through;
  return next;
}
export function markRecord(journal,recordId,action){
  validateJournal(journal);
  const j=copy(journal), r=j.records.find(r=>r.id===recordId);
  check(r,"unknown record");
  check(action==="read"||action==="acknowledge","unknown record action");
  check(action!=="acknowledge"||r.channel==="dialog","not a dialog");
  r.read=true;
  if(action==="acknowledge") r.acknowledged=true;
  return j;
}
export function nextDialog(journal){
  validateJournal(journal);
  const r=journal.records.find(r=>r.channel==="dialog"&&!r.acknowledged);
  return r?copy(r):null;
}
export function renderRecord(record,definition,locale="en"){
  const def=validateNarrative(definition);
  validateRecordRule(record,def);
  const t=own(def.strings,locale)?def.strings[locale]:def.strings.en;
  const render=k=>{
    check(own(t,k),"missing record string");
    return t[k].replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,(_,f)=>{
      check(own(record.args,f),"missing record argument");
      return String(record.args[f]);
    });
  };
  // Return plain text. A browser consumer MUST use textContent, not innerHTML.
  return {title:render(record.titleKey),body:render(record.bodyKey)};
}


// Rebuild from all authorized pages, not only the newest batch. A previously
// restricted historical result may become public later; a forward cursor
// alone would miss it. The kernel's global sequence is sparse in this view.
export function narrativeView(pack,kernel,envelope,authorizedRows=null){
 if(!pack.experience)return null;
 const meta=envelope.experience??newExperience(pack);
 const def=pack.experience.narrative,scope={campaignId:envelope.id,actorId:envelope.actorId};
 // The optional rows argument is a trusted local-session optimization;
 // neither this argument nor the actor identity is accepted from HTTP.
 const rows=authorizedRows??visibleHistory(kernel,envelope.actorId);
 const through=rows.at(-1)?.sequence??0;
 const events=rows.filter(e=>own(projectedFields,e.type)).map(e=>({
  seq:e.sequence,cycle:e.tick,type:e.type,
  args:Object.fromEntries(Object.entries(e.payload).filter(([k,v])=>projectedFields[e.type].includes(k)&&(v===null||str(v)||Number.isSafeInteger(v))).map(([k,v])=>[k,v===null?'—':v]))
 }));
 const compatibleEvents=events.filter(e=>def.rules.filter(r=>r.eventType===e.type&&matches(r,e.args)).every(r=>r.fields.every(k=>own(e.args,k))));
 const journal=ingestNarrative(createJournal(scope),def,{scope,after:0,through,events:compatibleEvents});
 const read=new Set(meta.readIds),ack=new Set(meta.acknowledgedIds);
 const bySeq=new Map(rows.map(e=>[e.sequence,e])),rules=new Map(def.rules.map(r=>[r.id,r]));
 const records=journal.records.map(r=>{
  const rule=rules.get(r.ruleId),source=bySeq.get(r.seq),p=source?.payload??{};
  const localized=locale=>{
   const args={...r.args};
   if(own(args,'callsign')){
    const npc=pack.commanders?.commanders.find(n=>n.actorId===p.actorId);
    args.callsign=callsignText(p.callsignParts,locale)??npc?.callsign[locale]??args.callsign
   }
   const basic=renderRecord({...r,args},def,locale);
   if(!rule.article)return basic;
   const table=def.strings[locale],render=k=>table[k].replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,(_,f)=>String(args[f]));
   return {...basic,article:{author:render(rule.article.authorKey),summary:render(rule.article.summaryKey),paragraphs:rule.article.paragraphKeys.map(render)}}
  };
  return {...r,category:newsCategory(rule),...(typeof p.regionId==='string'?{regionId:p.regionId}:{}),read:read.has(r.id),acknowledged:r.channel==='dialog'&&ack.has(r.id),text:{'zh-CN':localized('zh-CN'),en:localized('en')}}
 });
 return {launch:clone(meta.launch),records,unread:records.filter(r=>!r.read).length}
}
export function updateNarrativeFlags(pack,kernel,envelope,recordId,action){
 check(id(recordId)&&['read','acknowledge'].includes(action),'Invalid narrative action');
 const record=narrativeView(pack,kernel,envelope)?.records.find(r=>r.id===recordId);
 check(record,'Narrative record unavailable','NOT_FOUND');
 check(action!=='acknowledge'||record.channel==='dialog','Not a story dialog');
 const meta=clone(envelope.experience??newExperience(pack));
 if(!meta.readIds.includes(recordId))meta.readIds.push(recordId);
 if(action==='acknowledge'&&!meta.acknowledgedIds.includes(recordId))meta.acknowledgedIds.push(recordId);
 validateExperienceSave(pack,meta);
 return meta
}
