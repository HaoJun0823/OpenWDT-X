import {readLocalCatalog} from '../packages/local-v2/session.mjs';
import {fileURLToPath} from 'node:url';
const c=readLocalCatalog(fileURLToPath(new URL('../content/v2-packages/',import.meta.url)));
for(const [k,p] of c.packages)console.log(`Local V2 package OK: ${k}; ${p.map.regions.length} regions; ${p.presentation.atlasId??'schematic'}.`);
if(c.errors.length||!c.packages.size){console.error(c.errors);process.exitCode=1}
