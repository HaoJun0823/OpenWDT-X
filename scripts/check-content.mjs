import {readFileSync} from 'node:fs';
import {CampaignEngine,validateContent} from '../packages/core/engine.mjs';
const map=JSON.parse(readFileSync(new URL('../content/maps/earth.json',import.meta.url)));
const scenario=JSON.parse(readFileSync(new URL('../content/scenarios/operation-zero.json',import.meta.url)));
validateContent(map,scenario);
const engine=new CampaignEngine({map,scenario});
console.log(`${map.regions.length} regions; ${scenario.rules.length} rules; ${Object.keys(engine.state.offers).length} starting mission offers.`);
