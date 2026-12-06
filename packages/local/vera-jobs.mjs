// Historical import compatibility. New code composes registered adapters in runtime.
import {BattleJobs} from '../runtime/jobs.mjs';
import {veraAdapter} from '../adapters/vera20k/descriptor.mjs';
export class VeraJobs extends BattleJobs{
 constructor(options){super({...options,adapter:veraAdapter})}
}
