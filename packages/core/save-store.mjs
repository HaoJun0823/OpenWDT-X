import {randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,openSync,closeSync,writeFileSync,readFileSync,fsyncSync,renameSync,unlinkSync,statSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {requireThat as check} from './model.mjs';

// Local-owner utility, not a remote file endpoint. The caller chooses the
// trusted save path. A save file belongs to one kernel, not multiple writers.
export function localSaveStore(path,{maxBytes=64*1024*1024}={}){
 const file=resolve(path);
 check(Number.isSafeInteger(maxBytes)&&maxBytes>0,'Invalid save size bound');
 return Object.freeze({
  read(){
   if(!existsSync(file))return null;
   check(statSync(file).size<=maxBytes,'Save exceeds size limit','INVALID_STATE');
   return JSON.parse(readFileSync(file,'utf8'))
  },
  persist(snapshot){
   const payload=JSON.stringify(snapshot);
   check(Buffer.byteLength(payload)<=maxBytes,'Save exceeds size limit','INVALID_STATE');
   mkdirSync(dirname(file),{recursive:true});
   const tmp=file+'.'+randomUUID()+'.tmp';
   let fd=null;
   try{
    fd=openSync(tmp,'wx',0o600);writeFileSync(fd,payload,'utf8');fsyncSync(fd);closeSync(fd);fd=null;
    // Same-directory rename is the commit point. No operations that can
    // throw after the rename, so a failed callback never claims rollback
    // after a successful commit.
    renameSync(tmp,file)
   }finally{
    if(fd!==null)try{closeSync(fd)}catch{}
    if(existsSync(tmp))try{unlinkSync(tmp)}catch{}
   }
  }
 })
}
