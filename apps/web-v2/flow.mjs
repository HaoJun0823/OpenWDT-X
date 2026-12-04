// Presentation only. A cycle can advance only by an explicit server world.wait.
// A controller never invents progress, retries a timed request, or catches up.
export const REHEARSAL_SECONDS=[4,8,15];
export function rehearsalBlock({enabled,view,busy=false,modalOpen=false,hidden=false,worldTab=true,hasPendingEvent=false,retryPending=false}){
 if(!enabled)return 'off';
 if(!view||view.status!=='active'||view.commander.status==='out')return 'ended';
 if(view.paused)return 'paused';
 if(view.activeBattles.length||view.pendingAdvance)return 'deployment';
 if(view.commander.status==='awaiting'||view.commander.invitations.length)return 'recovery';
 if(hasPendingEvent||modalOpen)return 'dialog';
 if(hidden)return 'hidden';
 if(!worldTab)return 'workspace';
 if(busy||retryPending)return 'busy';
 return null
}
export function visibleFlow(before,after){
 if(!before||!after||before.save.id!==after.save.id||after.view.revision<=before.view.revision)return null;
 const a=before.view,b=after.view,oldMissions=new Map(a.missions.map(m=>[m.id,m]));
 const oldRegions=new Map(a.regions.map(r=>[r.regionId,r]));
 const fronts=[];
 for(const r of b.regions){
  const prior=oldRegions.get(r.regionId);
  // Never infer capture or progress from disappearance, stale intel, or
  // visibility changes. Both observations must be current and comparable.
  if(r.level>0&&!r.stale&&prior?.level>0&&!prior.stale){
   if(r.ownerFactionId!==prior.ownerFactionId&&Object.hasOwn(r,'ownerFactionId')&&Object.hasOwn(prior,'ownerFactionId'))
    fronts.push({kind:'owner',regionId:r.regionId,from:prior.ownerFactionId,to:r.ownerFactionId});
   else if(r.contest&&prior.contest?.id===r.contest.id&&r.contest.progress!==prior.contest.progress)
    fronts.push({kind:'progress',regionId:r.regionId,from:prior.contest.progress,to:r.contest.progress,target:r.contest.target});
  }
 }
 // Entitled mission contest progress can be visible even without full intel.
 const seen=new Set(fronts.map(x=>x.regionId));
 for(const m of b.missions){
  const p=oldMissions.get(m.id);
  if(!seen.has(m.regionId)&&m.contest&&p?.contest?.id===m.contest.id&&p.contest.progress!==m.contest.progress){
   fronts.push({kind:'progress',regionId:m.regionId,from:p.contest.progress,to:m.contest.progress,target:m.contest.target});
   seen.add(m.regionId)
  }
 }
 const cursor=before.recentHistory?.[0]?.sequence??0;
 const events=(after.recentHistory??[]).filter(e=>e.sequence>cursor);
 const newMissions=b.missions.filter(m=>!oldMissions.has(m.id)).map(m=>({id:m.id,regionId:m.regionId}));
 const available=new Set(b.missions.map(m=>m.id));
 return {fromTick:a.tick,toTick:b.tick,fronts,newMissions,
  unavailable:a.missions.filter(m=>!available.has(m.id)).map(m=>({id:m.id,regionId:m.regionId})),
  funds:b.commander.funds-a.commander.funds,events}
}
