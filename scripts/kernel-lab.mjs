import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage} from '../packages/core/v2/index.mjs';
const defaultDir=fileURLToPath(new URL('../tests/fixtures/kernel-v2/',import.meta.url));
const args=process.argv.slice(2),checkOnly=args.includes('--check');
const dirs=args.filter(x=>x!=='--check');
if(dirs.length>1)throw Error('Usage: node scripts/kernel-lab.mjs [test-package-dir] [--check]');
const dir=dirs.length?resolve(dirs[0]):defaultDir;
const load=name=>JSON.parse(readFileSync(join(dir,name),'utf8'));
const pack=loadKernelPackage(dir,load('map.json'));
const kernel=new WorldKernel({...pack,campaignId:'lab-campaign',clock:()=>1700000000000});
if(checkOnly){
 console.log(`Kernel V2 package OK: ${pack.manifest.id}; ${pack.map.regions.length} regions; ${pack.definition.rules.length} rules.`);
}else{
 const script=load('demo.json');
 if(!Array.isArray(script.steps)||script.steps.length>1000)throw Error('Invalid lab script');
 console.log(`KERNEL V2 LAB // ${pack.manifest.id}`);
 for(const step of script.steps){
  const r=kernel.dispatch(step.command,step.principal);
  console.log(`${step.command.id}: revision=${r.revision}, tick=${r.tick}, events=${r.events.map(e=>e.type).join(',')||'-'}`);
 }
 const view=kernel.overview(script.inspectActor??null);
 console.log(JSON.stringify(view,null,2));
 if(pack.definition.governance&&script.inspectActor){
  console.log('PLAYER INTELLIGENCE PROJECTION');
  console.log(JSON.stringify(kernel.playerView(script.inspectActor),null,2))
 }
}
