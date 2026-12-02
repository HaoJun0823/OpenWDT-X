import {readFileSync} from 'node:fs';
import {CampaignEngine,validateContent} from '../packages/core/engine.mjs';
for(const [planet,scenarioId] of [['earth','operation-zero'],['moon','lunar-watch']]){
 const map=JSON.parse(readFileSync(new URL(`../content/maps/${planet}/planet.json`,import.meta.url)));
 const scenario=JSON.parse(readFileSync(new URL(`../content/scenarios/${scenarioId}.json`,import.meta.url)));
 validateContent(map,scenario);const e=new CampaignEngine({map,scenario});
 console.log(`${map.name}: ${map.regions.length} regions; ${scenario.rules.length} rules; ${Object.keys(e.state.offers).length} mission offers.`);
}
