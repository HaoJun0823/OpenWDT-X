
import {readFileSync,writeFileSync,renameSync,existsSync,statSync} from 'node:fs';
import {isAbsolute} from 'node:path';
export function normalizeSettings(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>k!=='vera20kPath')||typeof value.vera20kPath!=='string')throw Error('Invalid local settings');
 const path=value.vera20kPath.trim();
 if(path.length>2048||/[\u0000-\u001f\u007f]/.test(path)||path&&!isAbsolute(path))throw Error('Use an absolute local installation path');
 return {vera20kPath:path};
}
export function settingsStatus(settings){
 let pathStatus='not-configured';
 if(settings.vera20kPath){
  try{const stat=statSync(settings.vera20kPath);pathStatus=stat.isDirectory()?'directory':stat.isFile()?'file':'unsupported'}
  catch{pathStatus='missing'}
 }
 return {...settings,pathStatus,adapterStatus:'not-integrated'};
}
export function loadSettings(file){
 return existsSync(file)?normalizeSettings(JSON.parse(readFileSync(file,'utf8'))):{vera20kPath:''};
}
export function saveSettings(file,settings){
 const normalized=normalizeSettings(settings),tmp=file+'.tmp';
 writeFileSync(tmp,JSON.stringify(normalized,null,2),{encoding:'utf8',mode:0o600});
 renameSync(tmp,file);return normalized;
}
