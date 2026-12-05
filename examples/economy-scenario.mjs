// Reference fixture only. Values are not the final YR balance.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {loadKernelPackage,WorldKernel} from '../packages/core/v2/index.mjs';
const json=url=>JSON.parse(readFileSync(new URL(url,import.meta.url),'utf8'));
export function exampleDefinition({facilities=false}={}){
 const dir=fileURLToPath(new URL(`../tests/fixtures/${facilities?'facilities':'economy'}-v2/`,import.meta.url));
 const map=json(`../tests/fixtures/${facilities?'facilities':'economy'}-v2/map.json`),pkg=loadKernelPackage(dir,map),d=structuredClone(pkg.definition);
 d.director.fronts.maxNewPerTick=0;
 for(const b of d.initial.actors.filter(a=>a.kind==='bot'))d.director.simulation.botPolicies[b.id]={enabled:false,skill:100,followBps:0,weights:{attack:100,defense:100,site:100,recovery:100}};
 const rules=json('./economy-rules.json');
 d.economy.items.push(...rules.cards);
 const pilot=d.initial.actors.find(a=>a.id==='pilot');Object.assign(pilot.stock,rules.initialCards);
 Object.assign(d.economy.pools.find(p=>p.id===d.economy.rewardPoolId).stock,rules.poolCards);
 d.war.templates.find(t=>t.id==='standard').reward=rules.standardReward;
 d.economy.stockRewards.standard=rules.standardCardRewards;
 d.economy.cardRules={deploymentFees:rules.deploymentFees,maxSupportCards:rules.maxSupportCards,research:{catalog:json('./talents.json'),rewards:rules.researchRewards}};
 return {definition:d,map};
}
export const clock=()=>1700000000000;
export function make(options={}){return new WorldKernel({...exampleDefinition(),campaignId:'economy-pilot',clock,...options});}
export const op={kind:'operator'};
export const actor=actorId=>({kind:'actor',actorId});
export function cmd(k,id,type,args,principal=op){return k.dispatch({id,type,args},principal);}
export const claim=(k,battleId,extra={},actorId='pilot',missionId='attack-c')=>cmd(k,'claim-'+battleId,'battle.claim',{battleId,actorId,missionId,teammates:[],source:'mock',...extra},actor(actorId)).value;
export const start=(k,battleId)=>cmd(k,'start-'+battleId,'battle.start',{battleId,requestDigest:k.battle(battleId).requestDigest});
export const settle=(k,battleId,outcome='win',commandId='settle-'+battleId)=>cmd(k,commandId,'battle.settle',{battleId,requestDigest:k.battle(battleId).requestDigest,source:k.battle(battleId).source,outcome}).value;
export const abort=(k,battleId,reason='canceled')=>cmd(k,'abort-'+battleId,'battle.abort',{actorId:'pilot',battleId,reason},actor('pilot'));
export const wait=(k,id='wait')=>cmd(k,id,'world.wait',{actorId:'pilot'},actor('pilot'));
export const state=k=>k.snapshot();
export const wallet=k=>state(k).actors.pilot.funds;
export const stock=(k,id)=>state(k).actors.pilot.stock[id]??0;
export const points=k=>state(k).economy.research.actors.pilot?.points??0;
export const hold=(k,type,id)=>state(k).economy.escrows[type+':'+id];
