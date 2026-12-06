// Combine public scenario objective locations, the current player's visible
// missions/cities/facilities, and their own live/queued actions. No hidden actor state.
export function markerSites(data,defs,mode='all',language='en'){
 const v=data.view,sites=new Map(),intel=new Map((v.regions??[]).map(r=>[r.regionId,r]));
 const get=id=>{
  if(!defs.has(id))return null;
  if(!sites.has(id)){const r=defs.get(id);sites.set(id,{id,regionId:id,lat:r.lat,lon:r.lon,regionMarker:true,objective:false,missionCount:0,facility:null,city:null,activity:[],label:intel.get(id)?.nickname??r.sectorCode??id})}
  return sites.get(id)
 };
 if(mode!=='operations')for(const k of data.presentation.objectives??[]){const x=get(k);if(x)x.objective=true}
 if(mode!=='places')for(const m of v.missions??[]){const x=get(m.regionId);if(x){x.objective=true;x.missionCount++}}
 if(mode!=='operations'){
  for(const loc of data.presentation.locations??[]){const x=get(loc.regionId);if(x){x.city={siteId:loc.id,integrity:null,stale:false};x.label=loc.name[language]??loc.name.en}}
  for(const person of v.personages??[]){const x=get(person.regionId);if(x)x.personages=(x.personages??[]).concat(person)}
  for(const r of v.regions??[])if(r.level===2&&r.facility){const x=get(r.regionId);if(x)x.facility={...r.facility,stale:r.stale}}
  for(const f of v.ownedFacilities??[]){const x=get(f.regionId);if(x)x.facility={...f,stale:false}}
  for(const c of v.cities??[]){if(c.integrity!==null&&c.integrity!==undefined){const x=get(c.regionId);if(x)x.city={...c}}}
 }
 if(mode!=='places'){
  for(const action of v.ownActivity??[]){const x=get(action.regionId);if(x)x.activity.push(action)}
  for(const action of v.alliedActivity??[]){const x=get(action.regionId);if(x)x.activity.push({id:'cycle-'+action.actorId,regionId:action.regionId,status:'cycle',kind:action.kind,commanderIds:[action.actorId]})}
 }
 return [...sites.values()].filter(x=>x.objective||x.city||x.facility||x.personages?.length||x.activity.length)
}
