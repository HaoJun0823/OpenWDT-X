// Pure deployment state. An invitation is never silently converted into a solo match.
export function rosterIntent(mode,ids,eligible,guestIds,limit){
 const selected=[...ids];
 if(new Set(selected).size!==selected.length||selected.length>limit||selected.some(k=>!eligible.has(k)))return null;
 if(mode==='solo'&&selected.length!==0||mode==='team'&&selected.length!==1)return null;
 return {teammates:selected.filter(k=>!guestIds.has(k)),guestIds:selected.filter(k=>guestIds.has(k)),expectedRoster:selected};
}
export function sameRoster(a,b){
 return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
}
