import {readFileSync} from 'node:fs';
import {WorldKernel} from '../packages/core/v2/index.mjs';
import {regionalDefinition,cmd,claim,start,settle,abort,wait,state,wallet,hold,actor,control,advance} from './regional-scenario.mjs';
export {cmd,claim,start,settle,abort,wait,state,wallet,hold,actor,control,advance};
export function operationsDefinition(change=()=>{}){
 const opts=regionalDefinition(),d=opts.definition;
 const r=JSON.parse(readFileSync(new URL('./operations-rules.json',import.meta.url),'utf8'));
 d.economy.items.push(...r.items);
 Object.assign(d.economy.cardRules,{tactical:r.tactical,cities:r.cities});
 d.war.sites.push({id:'supply-city',regionId:'zone-a'},{id:'enemy-city',regionId:'zone-c'});
 Object.assign(d.initial.actors.find(a=>a.id==='pilot').stock,{'city-strike':2,'emergency-repair':1,'field-funding':1});
 change(d,opts.map);
 return {...opts,campaignId:'operations-pilot'}
}
export const makeOps=(change=()=>{},options={})=>new WorldKernel({...operationsDefinition(change),...options});
export const useCard=(k,siteId,cardId,actionId,actorId='pilot',commandId='use-'+actionId)=>cmd(k,commandId,'city.use_card',{actorId,siteId,cardId,actionId},actor(actorId));
export const repair=(k,siteId,points,actionId,actorId='pilot')=>cmd(k,'repair-'+actionId,'city.repair',{actorId,siteId,points,actionId},actor(actorId));
export const health=(k,regionId)=>state(k).war.cities[regionId].integrity;
export const cards=(k,cardId)=>state(k).actors.pilot.stock[cardId]??0;
export const quote=k=>k.quoteDeployment('pilot','attack-c');
