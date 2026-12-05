import {readFileSync} from 'node:fs';
import {WorldKernel} from '../packages/core/v2/index.mjs';
import {operationsDefinition,cmd,claim,start,settle,abort,wait,state,wallet,hold,actor,control,advance,useCard,repair,health,cards,quote} from './operations-scenario.mjs';
export {cmd,claim,start,settle,abort,wait,state,wallet,hold,actor,control,advance,useCard,repair,health,cards,quote};
export function autonomyDefinition(change=()=>{}){
 const opts=operationsDefinition((d,map)=>{
  const r=JSON.parse(readFileSync(new URL('./autonomy-rules.json',import.meta.url),'utf8'));
  d.governance.autonomy=r.autonomy;
  d.facilities.templates.find(t=>t.id==='refinery').effects.push(r.authorizationEffects.refinery);
  d.facilities.templates.find(t=>t.id==='mind-array').effects=[r.authorizationEffects['mind-array']];
  const pool=d.economy.pools.find(p=>p.id==='production-fund');
  Object.assign(pool.stock,{'city-strike':4,'emergency-repair':3});
  delete d.initial.actors.find(a=>a.id==='pilot').stock['emergency-repair'];
  // A second red-controlled land zone supplies a real construction candidate.
  map.regions.push({id:'zone-f',domain:'land',neighbors:['zone-c']});
  map.regions.find(x=>x.id==='zone-c').neighbors.push('zone-f');
  d.initial.owners['zone-f']='red-one';
  change(d,map);
 });
 return {...opts,campaignId:'autonomy-pilot'}
}
export const makeAuto=(change=()=>{},options={})=>new WorldKernel({...autonomyDefinition(change),...options});
export const noAI=d=>{delete d.governance.autonomy};
export const buy=(k,actionId='buy',facilityId='oil-base',actorId='pilot',commandId='authorize-'+actionId)=>cmd(k,commandId,'facility.authorize_card',{actorId,facilityId,actionId},actor(actorId));
export const proposals=(k,factionId='red-one')=>Object.values(state(k).governance.proposals).filter(p=>p.originFactionId===factionId);
export const charge=(k,facilityId='oil-base')=>state(k).facilities.instances[facilityId].charge;
export const treasury=(k,factionId='red-one')=>state(k).factions[factionId].funds;
export const publicStock=(k,cardId='city-strike',factionId='red-one')=>state(k).factions[factionId].stock[cardId]??0;
export const poolStock=(k,cardId='emergency-repair')=>state(k).economy.pools['production-fund'].stock[cardId]??0;
