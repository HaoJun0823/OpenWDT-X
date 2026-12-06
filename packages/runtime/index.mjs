import {BattleJobs} from './jobs.mjs';
import {requireThat as check,shape,id} from '../core/model.mjs';
export class TacticalRuntime{
 #jobs=new Map();
 constructor({session,dataDir,adapters=[]}){
  this.session=session;
  for(const adapter of adapters){
   check(id(adapter.id)&&id(adapter.storageKey)&&!this.#jobs.has(adapter.id),'Invalid or duplicate adapter');
   this.#jobs.set(adapter.id,new BattleJobs({session,dataDir,adapter}))
  }
 }
 get(key){check(this.#jobs.has(key),'Tactical backend unavailable','NOT_FOUND');return this.#jobs.get(key)}
 descriptors(){return [...this.#jobs.values()].map(j=>j.descriptor())}
 library(v){
  const backends=this.descriptors();
  return {...v,tacticalBackends:backends,...(this.#jobs.has('vera20k')?{veraSettings:this.get('vera20k').settings()}:{})}
 }
 view(v){
  const tactical=Object.fromEntries([...this.#jobs].map(([key,j])=>[key,{id:key,label:j.descriptor().label,...j.status(v)}]));
  return {...v,tactical,...(tactical.vera20k?{vera:tactical.vera20k}:{})}
 }
 async command(key,action,body){
  const j=this.get(key);
  if(action==='settings')return j.configure(body);
  if(action==='probe'){shape(body,[]);return j.probe()}
  check(['claim','start','recover'].includes(action),'Invalid tactical action','NOT_FOUND');
  const v=await j[action](body);
  return this.view(v)
 }
 shutdown(){return Promise.allSettled([...this.#jobs.values()].map(j=>j.shutdown()))}
}
