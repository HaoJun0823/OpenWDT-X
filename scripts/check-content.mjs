
import {readFileSync} from 'node:fs';
import {CampaignEngine,validateContent} from '../packages/core/engine.mjs';
import {validateCatalogs} from '../packages/i18n/catalog.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../content/'+p,import.meta.url)));
const catalogs={en:read('locales/en.json'),'zh-CN':read('locales/zh-CN.json')};
console.log(`${validateCatalogs(catalogs)} matching translation keys per locale`);
const manifest=read('campaigns.json');
if(manifest.schemaVersion!==1||!manifest.campaigns.some(c=>c.id===manifest.defaultId))throw Error('Invalid campaign manifest');
const checkKeys=o=>{
 if(Array.isArray(o))o.forEach(checkKeys);
 else if(o&&typeof o==='object')for(const [k,v] of Object.entries(o)){
  if(['nameKey','messageKey'].includes(k)&&typeof v==='string'&&!Object.hasOwn(catalogs.en,v))throw Error('Unknown message key '+v);
  checkKeys(v);
 }
};
for(const item of manifest.campaigns){
 const map=read(item.map),scenario=read(item.scenario);
 scenario.campaignMode=item.mode??scenario.campaignMode??'coop';if(scenario.campaignMode!=='solo')scenario.clock.mode='manual-window';
 validateContent(map,scenario);checkKeys(map);checkKeys(scenario);
 const e=new CampaignEngine({map,scenario});
 console.log(`${item.id}: ${map.regions.length} regions; ${scenario.rules.length} rules; ${Object.keys(e.state.offers).length} mission offers; ${e.clockMode}.`);
}
