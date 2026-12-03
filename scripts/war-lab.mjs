import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage} from '../packages/core/v2/index.mjs';

const dir=process.argv[2]??fileURLToPath(new URL('../tests/fixtures/war-v2/',import.meta.url));
const read=name=>JSON.parse(readFileSync(join(dir,name),'utf8'));
const pack=loadKernelPackage(dir,read('map.json'));
const k=new WorldKernel({...pack,campaignId:'war-lab-demo',clock:()=>1700000000000});
const spec=read('demo.json');
const operator={kind:'operator'};
let seq=0;
const command=(type,args,principal=operator)=>k.dispatch({id:`demo-${++seq}`,type,args},principal);
console.log('WORLD KERNEL V2 // WAR LAB (trusted test outcomes only)');
for(const step of spec.steps){
 if(step.kind==='command'){command(step.type,step.args,step.actorId?{kind:'actor',actorId:step.actorId}:operator);continue}
 if(step.kind!=='fight')throw Error('Unknown lab step');
 const {battleId,actorId,missionId,outcome,teammates=[],mcvId}=step;
 const issued=command('battle.claim',{battleId,actorId,missionId,teammates,source:'mock',...(mcvId===undefined?{}:{mcvId})},{kind:'actor',actorId});
 command('battle.start',{battleId,requestDigest:issued.value.requestDigest});
 const receipt=command('battle.settle',{battleId,requestDigest:issued.value.requestDigest,source:'mock',outcome}).value;
 console.log(JSON.stringify(receipt));
}
const final=k.overview(spec.inspectActor);
if(pack.definition.strategic){
 console.log('STRATEGIC OPERATIONS AND RESTRICTED JOURNAL');
 console.log(JSON.stringify({strategic:k.playerView(spec.inspectActor).strategic,history:k.playerHistory(spec.inspectActor,{limit:100})},null,2))
}
console.log(JSON.stringify({tick:final.tick,regions:k.snapshot().regions,commander:final.commander,war:final.war,...(final.economy?{economy:final.economy,director:final.director,ledger:k.ledger({limit:100})}:{})},null,2));
