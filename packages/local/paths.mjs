import {existsSync} from 'node:fs';
import {resolve} from 'node:path';

// Layout changes do not change the save schema. Prefer the existing old directory
// if it is the only one present. Never merge two stores automatically.
export function localDataDirectory(root,{debug=false,env=process.env}={}){
 const override=env.OWDT_DATA_DIR||env.OWDT_V2_DATA_DIR;
 if(override)return resolve(override);
 const current=resolve(root,debug?'data/local-debug':'data/local');
 const previous=resolve(root,debug?'data/v2-debug':'data/v2');
 if(existsSync(current)&&existsSync(previous))throw Error('Both current and previous save directories exist; set OWDT_DATA_DIR to the intended directory.');
 return existsSync(previous)?previous:current;
}
export function localPort(env=process.env){return Number(env.OWDT_PORT??env.OWDT_V2_PORT??4790)}
