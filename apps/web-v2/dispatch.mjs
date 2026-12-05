// Session-local notification state. Never generates events or changes the campaign.
export const DISPATCH_LIMIT=120;
export const DISPATCH_TOAST_MS=5000;
export function updateDispatchState(previous,campaignId,items){
 const records=items.slice(0,DISPATCH_LIMIT);
 const ids=new Set(records.map(r=>r.sequence));
 if(!previous||previous.campaignId!==campaignId)
  return {campaignId,known:ids,unread:new Set(),fresh:[]};
 // A formerly secret record can become visible at an older sequence.
 const fresh=records.filter(r=>!previous.known.has(r.sequence));
 const unread=new Set([...previous.unread].filter(n=>ids.has(n)));
 fresh.forEach(r=>unread.add(r.sequence));
 return {campaignId,known:ids,unread,fresh}
}
export function readDispatch(state,sequence=null){
 if(!state)return state;
 const unread=new Set(state.unread);
 if(sequence===null)unread.clear();else unread.delete(sequence);
 return {...state,unread,fresh:[]}
}
