
const ID=/^[a-z0-9][a-z0-9-]{0,63}$/;
export const NEWS_CATEGORIES=['headquarters','frontline','correspondence','brief'];
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)};
export function validateNewsArticles(items,scenario,catalog){
 ensure(Array.isArray(items)&&items.length<=256,'Invalid news articles');
 const keys=new Set(),ids=new Set();
 const sources=new Set(scenario.rules.flatMap(r=>r.commands).filter(c=>c.type==='news.publish').map(c=>c.args.messageKey).filter(Boolean));
 for(const item of items){
  ensure(item&&typeof item.id==='string'&&ID.test(item.id)&&!ids.has(item.id),'Invalid or duplicate article ID');ids.add(item.id);
  ensure(sources.has(item.messageKey)&&!keys.has(item.messageKey),'Article must bind a distinct rule news key');keys.add(item.messageKey);
  ensure(NEWS_CATEGORIES.slice(0,3).includes(item.category),'Invalid article category');
  ensure(Array.isArray(item.paragraphKeys)&&item.paragraphKeys.length>=1&&item.paragraphKeys.length<=24,'Invalid article paragraphs');
  for(const k of [item.titleKey,item.summaryKey,item.authorKey,...item.paragraphKeys]){
   ensure(typeof k==='string'&&k.startsWith('scenario.'+scenario.id+'.')&&Object.hasOwn(catalog,k)&&catalog[k].length<=12000,'Invalid article translation: '+k);
  }
  ensure(Object.keys(item).every(k=>['id','messageKey','category','titleKey','summaryKey','authorKey','paragraphKeys'].includes(k)),'Unexpected article field');
 }
 return items;
}
export function projectNews(events,articles=[]){
 const byKey=new Map(articles.map(a=>[a.messageKey,a]));
 return events.filter(e=>e.type==='news.published').map(e=>{
  const a=byKey.get(e.payload.messageKey);
  return {id:e.id,sequence:e.sequence,tick:e.tick,occurredAt:e.occurredAt,regionId:e.payload.regionId??null,
    messageKey:e.payload.messageKey??null,text:e.payload.text,textZh:e.payload.textZh,params:e.payload.params??{},
    article:a??null,category:a?.category??'brief'};
 }).reverse();
}
export function pageNews(records,{before=Infinity,limit=20,category=null,cycle=null}={}){
 ensure((before===Infinity||Number.isSafeInteger(before)&&before>0)&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'Invalid news page');
 ensure(category===null||NEWS_CATEGORIES.includes(category),'Invalid news category');
 ensure(cycle===null||Number.isSafeInteger(cycle)&&cycle>=0,'Invalid news cycle');
 const items=[];
 for(const item of records){
  if(item.sequence>=before||(category!==null&&item.category!==category)||(cycle!==null&&item.tick!==cycle))continue;
  items.push(item);if(items.length>limit)break;
 }
 const more=items.length>limit;
 if(more)items.pop();
 return {items,next:more?items.at(-1).sequence:null};
}
