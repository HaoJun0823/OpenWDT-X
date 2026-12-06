
// Shared translation primitives. English is the fallback; IDs are never translated.
export const DEFAULT_LOCALE='en';
export function validateCatalogs(catalogs) {
  if(!catalogs?.en||typeof catalogs.en!=='object')throw Error('Missing English catalog');
  const keys=Object.keys(catalogs.en).sort();
  for(const [locale,messages] of Object.entries(catalogs)){
    if(!messages||typeof messages!=='object'||Array.isArray(messages))throw Error(`Invalid locale: ${locale}`);
    if(JSON.stringify(Object.keys(messages).sort())!==JSON.stringify(keys))throw Error(`Translation key mismatch: ${locale}`);
    for(const k of keys){
      if(typeof messages[k]!=='string'||!messages[k].trim())throw Error(`Empty translation: ${locale}:${k}`);
      const placeholders=s=>[...s.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map(m=>m[1]).sort().join(',');
      if(placeholders(messages[k])!==placeholders(catalogs.en[k]))throw Error(`Placeholder mismatch: ${locale}:${k}`);
    }
  }
  return keys.length;
}
export function translate(catalogs, locale, key, params={}) {
  const value=catalogs[locale]?.[key]??catalogs.en?.[key]??key;
  return value.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,(s,k)=>Object.hasOwn(params,k)?String(params[k]):s);
}
export function localizedRecord(catalogs, locale, record, field='name') {
  if(!record)return '';
  const key=record[field+'Key'];
  if(key&&(Object.hasOwn(catalogs[locale]??{},key)||Object.hasOwn(catalogs.en??{},key)))return translate(catalogs,locale,key);
  return record.translations?.[locale]?.[field]??record.translations?.[locale]??(locale==='zh-CN'?record[field+'Zh']:undefined)??record[field]??key??'';
}
