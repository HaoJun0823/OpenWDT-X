
import {fileURLToPath} from 'node:url';
import {CampaignEngine} from '../legacy/packages/core/engine.mjs';
import {loadScenarioPackages} from '../legacy/packages/content/scenario-packages.mjs';
const {worlds,packages,catalogs}=loadScenarioPackages(fileURLToPath(new URL('../content/',import.meta.url)));
console.log(`${packages.length} independent packages; ${Object.keys(catalogs.en).length} matching translation keys per locale`);
for(const [id,{map,scenario,packageId}] of Object.entries(worlds)){
 const e=new CampaignEngine({map,scenario});
 console.log(`${packageId}/${id}: ${map.regions.length} zones; ${scenario.rules.length} rules; ${Object.keys(e.state.offers).length} mission offers; ${e.clockMode}.`);
}
