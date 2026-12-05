// Server-owned monotonic time. Speed scales simulated seconds, never wall-clock
// timestamps in saved history. No offline catch-up or burst after suspension.
import {requireThat as check,shape} from '../core/v2/model.mjs';
export const CYCLE_MS=30000;
export const SPEEDS=[0,1,2,4];
export class RealtimeClock{
 constructor(session,{now=()=>performance.now(),random=Math.random}={}){
  Object.assign(this,{session,now,random,campaignId:null,speed:0,last:now(),cycleLeft:CYCLE_MS,pulseLeft:6000,error:null})
 }
 configure({campaignId,speed}){
  shape({campaignId,speed},['campaignId','speed']);
  check(SPEEDS.includes(speed),'Invalid world speed');
  const current=this.session.clockInfo();
  check(current.campaignId===campaignId&&current.eligible,'Clock unavailable','CONFLICT');
  if(speed>0&&(!current.realtime||current.hold==='kernel-paused'))this.session.enableRealtime(campaignId);
  if(this.campaignId!==campaignId){this.cycleLeft=CYCLE_MS;this.pulseLeft=this.interval()}
  this.campaignId=campaignId;this.speed=speed;this.last=this.now();this.error=null;
  return this.status()
 }
 interval(){return 5000+Math.floor(this.random()*7000)}
 status(){
  const info=this.session.clockInfo(),same=info.campaignId===this.campaignId;
  return {...info,speed:same?this.speed:0,secondsToCycle:Math.max(0,Math.ceil((same?this.cycleLeft:CYCLE_MS)/1000)),error:same?this.error:null}
 }
 pump(){
  const n=this.now(),elapsed=Math.max(0,Math.min(1000,n-this.last));this.last=n;
  if(!this.speed)return;
  try{
   const info=this.session.clockInfo();
   if(info.campaignId!==this.campaignId||!info.realtime||info.hold)return;
   const dt=elapsed*this.speed;this.cycleLeft-=dt;this.pulseLeft-=dt;
   if(this.cycleLeft<=0){this.session.clockStep(this.campaignId,'world.advance');this.cycleLeft=CYCLE_MS}
   // One real, eligible simulated result at most per pulse; no backlog.
   if(this.pulseLeft<=0){this.session.clockStep(this.campaignId,'world.pulse');this.pulseLeft=this.interval()}
  }catch(e){this.speed=0;this.error=e.code??'CLOCK_ERROR'}
 }
}
