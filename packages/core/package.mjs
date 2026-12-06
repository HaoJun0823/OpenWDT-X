import {readFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
import {requireThat,shape,id,text,topology,validateConfig} from './model.mjs';
function jsonInside(root,rel){
 requireThat(typeof rel==='string'&&/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.json$/.test(rel),'Invalid package path');
 const file=realpathSync(resolve(root,rel)),r=relative(root,file);
 requireThat(r!==''&&!r.startsWith('..')&&!isAbsolute(r)&&statSync(file).isFile()&&statSync(file).size<=16*1024*1024,'Package path/size violation');
 return JSON.parse(readFileSync(file,'utf8'))
}
// The caller supplies the shared map. Only physical topology reaches the kernel.
// No import(), eval(), shell command, arbitrary asset path or game launcher.
export function loadKernelPackage(dir,map){
 const root=realpathSync(dir),m=jsonInside(root,'manifest.json');
 shape(m,['schemaVersion','id','packageVersion','mapId','files']);
 requireThat(m.schemaVersion===2&&id(m.id)&&text(m.packageVersion,40),'Invalid schema-2 manifest');
 shape(m.files,['config','initial','rules'],['war','director','economy','facilities','governance','strategic','personages']);
 const atlas=topology(map);
 requireThat(atlas.id===m.mapId,'Map reference mismatch');
 const definition={config:jsonInside(root,m.files.config),initial:jsonInside(root,m.files.initial),rules:jsonInside(root,m.files.rules)};
 if(Object.hasOwn(m.files,'war'))definition.war=jsonInside(root,m.files.war);
 if(Object.hasOwn(m.files,'director'))definition.director=jsonInside(root,m.files.director);
 if(Object.hasOwn(m.files,'economy'))definition.economy=jsonInside(root,m.files.economy);
 if(Object.hasOwn(m.files,'facilities'))definition.facilities=jsonInside(root,m.files.facilities);
 if(Object.hasOwn(m.files,'governance'))definition.governance=jsonInside(root,m.files.governance);
 if(Object.hasOwn(m.files,'strategic'))definition.strategic=jsonInside(root,m.files.strategic);
 if(Object.hasOwn(m.files,'personages'))definition.personages=jsonInside(root,m.files.personages);
 validateConfig(definition.config);
 requireThat(definition.config.id===m.id,'Package identity mismatch');
 return {manifest:m,definition,map:atlas}
}
