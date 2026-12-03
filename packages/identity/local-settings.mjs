
import {readFileSync,writeFileSync,renameSync,existsSync,statSync} from 'node:fs';
import {isAbsolute} from 'node:path';
export function normalizeSettings(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['vera20kPath','ra2Path','battleBackend'].includes(k))||typeof value.vera20kPath!=='string')throw Error('Invalid local settings');
 const validate=p=>{
  if(typeof p!=='string')throw Error('Invalid path');
  p=p.trim();
  if(p.length>2048||/[\u0000-\u001f\u007f]/.test(p)||p&&!isAbsolute(p))throw Error('Use an absolute local installation path');
  return p;
 };
 const out={vera20kPath:validate(value.vera20kPath)};
 if(value.ra2Path!==undefined)out.ra2Path=validate(value.ra2Path);
 if(value.battleBackend!==undefined){
  if(!['mock','vera20k'].includes(value.battleBackend))throw Error('Unknown battle backend');
  out.battleBackend=value.battleBackend;
 }
 return out;
}
export function settingsStatus(settings){
 let pathStatus='not-configured';
 if(settings.vera20kPath){
  try{const stat=statSync(settings.vera20kPath);pathStatus=stat.isDirectory()?'directory':stat.isFile()?'file':'unsupported'}
  catch{pathStatus='missing'}
 }
 return {...settings,pathStatus,adapterStatus:'experimental'};
}
export function loadSettings(file){
 return existsSync(file)?normalizeSettings(JSON.parse(readFileSync(file,'utf8'))):{vera20kPath:''};
}
export function saveSettings(file,settings){
 const normalized=normalizeSettings(settings),tmp=file+'.tmp';
 writeFileSync(tmp,JSON.stringify(normalized,null,2),{encoding:'utf8',mode:0o600});
 renameSync(tmp,file);return normalized;
}
