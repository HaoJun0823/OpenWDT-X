import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage} from '../packages/core/v2/index.mjs';
import {clock,actor,cmd,claim,start,settle,abort,wait,state,wallet,hold} from './economy-scenario.mjs';
const read=u=>JSON.parse(readFileSync(new URL(u,import.meta.url),'utf8'));
export {clock,actor,cmd,claim,start,settle,abort,wait,state,wallet,hold};
export function regionalDefinition(){
 const dir=fileURLToPath(new URL('../tests/fixtures/governance-v2/',import.meta.url));
 const map=read('../tests/fixtures/governance-v2/map.json'),pkg=loadKernelPackage(dir,map),d=structuredClone(pkg.definition);
 d.director.fronts.maxNewPerTick=0;
 for(const b of d.initial.actors.filter(a=>a.kind==='bot'))d.director.simulation.botPolicies[b.id]={enabled:false,skill:100,followBps:0,weights:{attack:100,defense:100,site:100,recovery:100}};
 d.governance.botYesBps=10000;d.governance.botFollowBps=0;
 d.initial.actors.find(a=>a.id==='pilot').experience=8;
 d.initial.factions.find(f=>f.id==='blue-one').funds=30;
 // An empty controlled zone allows a public project without replacing the hub.
 // Its link to zone-a intentionally does not change the existing front.
 map.regions.push({id:'zone-e',domain:'land',neighbors:['zone-a']});
 map.regions.find(r=>r.id==='zone-a').neighbors.push('zone-e');
 d.initial.owners['zone-e']='blue-one';
 Object.assign(d.facilities,read('./regional-rules.json'));
 d.economy.cardRules={deploymentFees:{standard:45},maxSupportCards:2};
 return {definition:d,map,campaignId:'regional-pilot',clock};
}
export function makeRegional(change=()=>{},saved=null){
 const opts=regionalDefinition();change(opts.definition,opts.map);
 return new WorldKernel({...opts,saved});
}
export const build=(facilityId='forward-hub',regionId='zone-e',templateId='command-post',factionId='blue-one')=>({type:'facility.build',args:{facilityId,regionId,templateId,factionId}});
export const create=(k,action=build(),proposalId='project',actorId='pilot')=>cmd(k,'create-'+proposalId,'proposal.create',{actorId,proposalId,action},actor(actorId));
export const vote=(k,proposalId='project',actorId='pilot',chamberId='blue-one')=>cmd(k,'vote-'+proposalId+'-'+actorId,'proposal.vote',{actorId,proposalId,chamberKind:'faction',chamberId,choice:'yes'},actor(actorId));
export const execute=(k,proposalId='project',actorId='pilot',id='execute-'+proposalId)=>cmd(k,id,'proposal.execute',{actorId,proposalId},actor(actorId));
export const contribute=(k,amount,proposalId='project',actorId='pilot',id='contribution-'+amount)=>cmd(k,id,'project.contribute',{actorId,proposalId,amount},actor(actorId));
export const project=(k,id='project')=>state(k).governance.proposals[id];
export const funds=(k,id='blue-one')=>state(k).factions[id].funds;
export const control=(k,regionId,factionId,id='control-'+regionId)=>cmd(k,id,'region.set_owner',{regionId,factionId,reason:'test_control'});
export const advance=(k,id='advance',ticks=1)=>cmd(k,id,'world.advance',{ticks});
