import {requireThat as check,shape,id,record,text,clone,own} from '../core/v2/model.mjs';
const localized=(v,max,allowEmpty=false)=>{
 shape(v,['zh-CN','en']);
 check(Object.values(v).every(s=>allowEmpty&&s===''||text(s,max)),'Invalid localized commander text');
};
export function validateCommanders(source,pack){
 shape(source,['schemaVersion','commanders']);check(source.schemaVersion===1&&Array.isArray(source.commanders),'Invalid commander file');
 const actors=new Set(pack.definition.initial.actors.filter(a=>a.kind==='bot').map(a=>a.id)),seen=new Set();
 check(source.commanders.length<=actors.size,'Too many NPC records');
 for(const n of source.commanders){
  shape(n,['actorId','name','callsign','portrait','tags','biography','attributes','private']);
  check(actors.has(n.actorId)&&!seen.has(n.actorId),'Unknown or duplicate NPC actor ID');seen.add(n.actorId);
  localized(n.name,100);localized(n.callsign,100);localized(n.biography,2000,true);
  check(n.portrait===null||['shield','star','wing','eye','orbit','spire','leaf','compass','wave','chevron','sun','crown'].includes(n.portrait),'Unknown portrait preset');
  check(Array.isArray(n.tags)&&n.tags.length<=12,'Invalid NPC tags');n.tags.forEach(t=>localized(t,60));
  check(record(n.attributes)&&Object.keys(n.attributes).length<=20,'Invalid NPC attributes');
  for(const [k,v] of Object.entries(n.attributes)){check(id(k),'Invalid attribute key');shape(v,['label','value']);localized(v.label,60);localized(v.value,150,true)}
  check(record(n.private)&&Object.keys(n.private).length<=20&&Object.entries(n.private).every(([k,v])=>id(k)&&typeof v==='string'&&v.length<=1000),'Invalid NPC private metadata');
 }
 return clone(source)
}
export function visibleCommanders(pack,view){
 const visible=new Set([...view.commander.proxies,...view.recruitable,...(view.commanderRoster??[])].map(a=>a.id));
 // The faction's visible office is already part of the restricted projection.
 if(view.governance.office){visible.add(view.governance.office.representative);for(const a of view.governance.office.officers)visible.add(a)}
 return Object.fromEntries((pack.commanders?.commanders??[]).filter(n=>visible.has(n.actorId)).map(({private:_private,...publicRecord})=>[publicRecord.actorId,clone(publicRecord)]))
}
