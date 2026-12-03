
const idPattern=/^[a-z0-9][a-z0-9-]{0,63}$/;
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)};
export function validateEventNotices(records,scenario,catalog){
 ensure(Array.isArray(records)&&records.length<=256,'Invalid event notices');
 const ids=new Set(),keys=new Set();
 const published=new Set(scenario.rules.flatMap(r=>r.commands).filter(c=>c.type==='news.publish').map(c=>c.args.messageKey).filter(Boolean));
 const factions=new Set(scenario.factions.map(f=>f.id));
 for(const item of records){
  ensure(item&&typeof item.id==='string'&&idPattern.test(item.id)&&!ids.has(item.id),'Invalid or duplicate event notice ID');ids.add(item.id);
  ensure(typeof item.messageKey==='string'&&published.has(item.messageKey)&&!keys.has(item.messageKey),'Event notice must bind one distinct published news key');keys.add(item.messageKey);
  ensure(['dispatch','turning-point','crisis','conclusion'].includes(item.kind),'Invalid event notice kind');
  for(const key of ['titleKey','bodyKey','acknowledgeKey']){
   const value=item[key];
   ensure(typeof value==='string'&&value.startsWith('scenario.'+scenario.id+'.')&&Object.hasOwn(catalog,value),'Unknown event notice translation: '+value);
  }
  ensure(item.factionIds===undefined||Array.isArray(item.factionIds)&&item.factionIds.length>0&&new Set(item.factionIds).size===item.factionIds.length&&item.factionIds.every(f=>factions.has(f)),'Invalid event notice audience');
  // No action/effect fields: the dialog cannot settle battles, change
  // ownership or execute arbitrary commands.
  ensure(Object.keys(item).every(k=>['id','messageKey','kind','titleKey','bodyKey','acknowledgeKey','factionIds'].includes(k)),'Unexpected event notice field');
 }
 return records;
}
export function projectEventNotices(events,definitions,factionId){
 if(!definitions?.length)return [];
 const byKey=new Map(definitions.filter(d=>!d.factionIds||d.factionIds.includes(factionId)).map(d=>[d.messageKey,d]));
 const notices=[];
 for(const e of events){
  if(e.type!=='news.published')continue;
  const d=byKey.get(e.payload.messageKey);if(!d)continue;
  notices.push({id:e.id,sequence:e.sequence,tick:e.tick,occurredAt:e.occurredAt,regionId:e.payload.regionId??null,
    definitionId:d.id,kind:d.kind,titleKey:d.titleKey,bodyKey:d.bodyKey,acknowledgeKey:d.acknowledgeKey,params:e.payload.params??{}});
 }
 return notices;
}
