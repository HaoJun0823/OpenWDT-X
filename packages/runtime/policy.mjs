import {requireThat as check,shape,id,record,clone,digest,own} from '../core/model.mjs';

// Declarative routing only: a package cannot supply a command, executable,
// arbitrary path or new trusted code. Backend bindings are opaque IDs.
export function validateTacticalPolicy(raw,pack){
 shape(raw,['schemaVersion','routes']);
 check(raw.schemaVersion===1&&Array.isArray(raw.routes)&&raw.routes.length<=16,'Invalid tactical routes');
 const seen=new Set();
 for(const r of raw.routes){
  shape(r,['backendId','profileIds','objective','arsenalBindings','maxGuests'],['modRef']);
  if(own(r,'modRef')){shape(r.modRef,['id','version']);check(id(r.modRef.id)&&/^\d+\.\d+\.\d+$/.test(r.modRef.version),'Invalid Mod reference')}
  check(id(r.backendId)&&!seen.has(r.backendId)&&r.objective==='annihilation'&&[0,1].includes(r.maxGuests),'Invalid tactical route');seen.add(r.backendId);
  check(Array.isArray(r.profileIds)&&r.profileIds.length&&new Set(r.profileIds).size===r.profileIds.length&&r.profileIds.every(k=>pack.definition.war?.profiles.some(p=>p.id===k&&p.mapSource.kind==='generated'&&p.domains.includes('land'))),'Invalid tactical profiles');
  check(record(r.arsenalBindings)&&Object.keys(r.arsenalBindings).length>0&&Object.entries(r.arsenalBindings).every(([k,v])=>pack.definition.config.arsenals.includes(k)&&id(v)),'Invalid arsenal bindings');
 }
 return clone(raw)
}
export function routePlan(policy,backendId,profile,target,ownArsenal,enemyArsenal,guests=0){
 if(target?.kind!=='contest'||!profile||profile.mapSource.kind!=='generated')return null;
 const r=policy?.routes.find(r=>r.backendId===backendId&&r.profileIds.includes(profile.id));
 if(!r||guests>r.maxGuests||!own(r.arsenalBindings,ownArsenal)||!own(r.arsenalBindings,enemyArsenal))return null;
 return {backendId,objective:r.objective,playerArsenalId:ownArsenal,opponentArsenalId:enemyArsenal,playerBinding:r.arsenalBindings[ownArsenal],opponentBinding:r.arsenalBindings[enemyArsenal],policyDigest:digest(policy),maxGuests:r.maxGuests,...(r.modRef?{modRef:clone(r.modRef)}:{})}
}
