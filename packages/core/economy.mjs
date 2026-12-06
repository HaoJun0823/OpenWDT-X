// Optional economy: finite source pools, double-entry asset transfers,
// explicit contract budgets and battle/queue escrow. No scenario or backend IDs.
import {requireThat as check,shape,id,int,record,own,get,clone,unique,digest} from './model.mjs';
import {deploymentQuote,assertRegionalQuote} from './regional.mjs';
import {freezeTactical,assertTactical} from './tactical.mjs';
import {authorizationEffect} from './authorizations.mjs';
import {cardKind,validateCardDefinition,validateCardRules,initialCardResearch,deploymentFee,deploymentPayer,validateCardSelection,awardCardResearch,assertCardResearch} from './card-rules.mjs';
export const economyEvents=['economy.transferred','contract.opened','contract.paid','contract.closed'];
const outcomes=['win','loss','draw'];
const kinds=['human','proxy','autonomous'];
const A=k=>'actor:'+k,F=k=>'faction:'+k,P=k=>'pool:'+k;
const E=(kind,k)=>'escrow:'+kind+':'+k;
const at=(o,k,z=0)=>own(o,k)?o[k]:z;
const identifier=x=>check(id(x),'Invalid ID');
const positive=x=>check(int(x,1,1e9),'Invalid amount');
const funds=x=>check(int(x,0,1e9),'Invalid funds');
const items=(v,e)=>{check(record(v),'Invalid stock map');for(const [k,q] of Object.entries(v))check(k!=='funds'&&e.items.some(i=>i.id===k)&&int(q,1,1e9),'Invalid stock item/amount')};
const accountRef=x=>check(typeof x==='string'&&/^(actor|faction|pool):[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(x)&&id(x.split(':')[1]),'Invalid account reference');
function playerAccountRef(x){accountRef(x);check(!x.startsWith('pool:'),'Expected actor or faction account')}
function bool(x){check(typeof x==='boolean','Invalid boolean')}
function enabled(ctx){check(ctx.e,'Economy not enabled','CONFLICT');return ctx.e}
function item(e,k){return e.items.find(i=>i.id===k)}
function plan(e,k){return e.plans.find(p=>p.id===k)}
function template(w,k){return w.templates.find(t=>t.id===k)}
const total=(x,n)=>x*n;

export function validateEconomy(e,w,c,initial){
 check(w,'Economy requires war module');
 shape(e,['maxEntries','maxContracts','items','pools','rewardPoolId','stockRewards','plans'],['cardRules']);
 validateCardRules(e,w);
 if(e.cardRules?.research)check(initial.actors.filter(a=>a.kind==='human').every(a=>a.id.length<=80&&!Object.hasOwn(Object.prototype,a.id)),'Research owner ID incompatible with talent catalog');
 check(int(e.maxEntries,1,1000000)&&int(e.maxContracts,1,100000),'Invalid economy limits');
 const pools=unique(e.pools,'pool',128);unique(e.items,'item',128);unique(e.plans,'plan',128);
 for(const i of e.items){
  shape(i,['id','arsenalId','profileIds'],['card']);check(i.id!=='funds'&&Array.isArray(i.profileIds)&&new Set(i.profileIds).size===i.profileIds.length&&i.profileIds.every(k=>w.profiles.some(p=>p.id===k)),'Invalid item definition');validateCardDefinition(i,e,w,c)
 }
 for(const p of e.pools){shape(p,['id','funds','stock']);funds(p.funds);items(p.stock,e)}
 check(own(pools,e.rewardPoolId),'Unknown base reward pool');
 for(const a of initial.actors){
  check(record(a.stock)&&Object.entries(a.stock).every(([k,n])=>item(e,k)&&int(n,0,1e9)),'Unknown initial stock item')
 }
 check(record(e.stockRewards),'Invalid stock reward definitions');
 for(const [key,value] of Object.entries(e.stockRewards)){
  check(!!template(w,key),'Unknown reward template');shape(value,outcomes);for(const o of outcomes)items(value[o],e)
 }
 for(const p of e.plans){
  shape(p,['id','kind','templateId','slots','ttl','cost','investorFunds','executorFunds','executorStock','sourcePoolId','executors','allowSelf','personal','minExperience']);
  check(['bounty','investment'].includes(p.kind)&&template(w,p.templateId)&&int(p.slots,1,10000)&&int(p.ttl,1,1e6)&&int(p.minExperience,0,1e9),'Invalid contract policy');
  for(const n of [p.cost,p.investorFunds,p.executorFunds])funds(n);
  items(p.executorStock,e);bool(p.allowSelf);bool(p.personal);
  check(Array.isArray(p.executors)&&p.executors.length&&new Set(p.executors).size===p.executors.length&&p.executors.every(k=>kinds.includes(k)),'Invalid contract executors');
  check(!Object.keys(p.executorStock).length||!p.executors.includes('autonomous'),'Autonomous BOT has no personal stock account');
  check(p.executorFunds>0||p.investorFunds>0||Object.keys(p.executorStock).length>0,'Empty contract');
  if(p.kind==='bounty')check(p.cost===0&&p.investorFunds===0&&p.sourcePoolId===null&&!p.allowSelf&&!Object.keys(p.executorStock).length,'Invalid bounty policy');
  else check(p.cost>0&&own(pools,p.sourcePoolId),'Invalid investment funding');
 }
}
export function initialEconomy(e){
 return {pools:Object.fromEntries(e.pools.map(p=>[p.id,{funds:p.funds,stock:clone(p.stock)}])),escrows:{},contracts:{},sink:{funds:0,stock:{}},ledger:[],...initialCardResearch(e)}
}
function account(s,ref){
 if(ref==='sink')return s.economy.sink;
 const [kind,...rest]=ref.split(':'),key=rest.join(':');
 const rows=kind==='actor'?s.actors:kind==='faction'?s.factions:kind==='pool'?s.economy.pools:kind==='escrow'?s.economy.escrows:null;
 check(rows&&own(rows,key),'Unknown asset account','INVALID_STATE');
 const a=rows[key];
 check(kind!=='actor'||a.kind==='human','BOT cannot own assets','FORBIDDEN');
 return a
}
function balance(s,ref,asset){
 const a=account(s,ref);if(asset==='funds')return a.funds;
 check(record(a.stock),'Account does not hold items','CONFLICT');return at(a.stock,asset)
}
function setBalance(s,ref,asset,v){
 const a=account(s,ref);check(int(v),'Asset balance overflow','CONFLICT');
 if(asset==='funds')a.funds=v;
 else {check(record(a.stock),'Account does not hold items','CONFLICT');if(v===0)delete a.stock[asset];else a.stock[asset]=v}
}
// All changes in an economy-enabled world go through this primitive.
export function transferAsset(ctx,from,to,asset,amount,reason,ref){
 if(amount===0)return;
 const e=enabled(ctx),s=ctx.s,ledger=s.economy.ledger;
 check(from!==to&&int(amount,1)&& (asset==='funds'||!!item(e,asset)),'Invalid asset transfer');
 check(ledger.length<e.maxEntries,'Ledger capacity reached','BUDGET_EXCEEDED');
 const a=balance(s,from,asset),b=balance(s,to,asset);
 check(a>=amount&&int(b+amount),'Insufficient balance or overflow','CONFLICT');
 setBalance(s,from,asset,a-amount);setBalance(s,to,asset,b+amount);
 ledger.push({sequence:ledger.length+1,tick:s.tick,from,to,asset,amount,reason,ref})
}
export function spendFunds(ctx,kind,key,amount,reason,ref){
 if(ctx.e)transferAsset(ctx,kind+':'+key,'sink','funds',amount,reason,ref);
 else {const a=kind==='actor'?ctx.s.actors[key]:ctx.s.factions[key];check(a.funds>=amount,'Insufficient funds','CONFLICT');a.funds-=amount}
}
export function inheritFunds(ctx,from,to,amount){
 if(ctx.e)transferAsset(ctx,F(from),F(to),'funds',amount,'faction_inheritance',from);
 else {const a=ctx.s.factions[from],b=ctx.s.factions[to];check(int(b.funds+amount),'Treasury overflow');a.funds-=amount;b.funds+=amount}
}
export function escrow(ctx,kind,k){
 const key=kind+':'+k,rows=ctx.s.economy.escrows;
 check(!own(rows,key),'Escrow already exists','CONFLICT');rows[key]={funds:0,stock:{}};return E(kind,k)
}
function release(ctx,from,to,reason,ref){
 const a=account(ctx.s,from);
 transferAsset(ctx,from,to,'funds',a.funds,reason,ref);
 for(const [k,v] of Object.entries(a.stock))transferAsset(ctx,from,to,k,v,reason,ref)
}
function livePlayer(s,ref){
 const [kind,k]=ref.split(':');
 return kind==='actor'?s.actors[k]?.kind==='human'&&s.actors[k].status==='normal':kind==='faction'&&own(s.factions,k)&&s.factions[k].status!=='terminated'
}
function canReceive(s,ref){
 const [kind,k]=ref.split(':');return kind==='actor'?s.actors[k]?.kind==='human'&&s.actors[k].status!=='out':livePlayer(s,ref)
}
function affiliation(s,ref){
 const [kind,k]=ref.split(':'),f=kind==='actor'?s.actors[k].factionId:k;
 return {factionId:f,campId:f===null?null:s.factions[f].campId}
}
function contractValid(ctx,c){
 const {s}=ctx,m=s.war.missions[c.missionId];
 if(s.status!=='active'||c.expiresAt<=s.tick||m?.status!=='open'||!livePlayer(s,c.payer))return false;
 const a=affiliation(s,c.payer);
 return a.factionId===c.payerFactionId&&a.campId===c.payerCampId&&ctx.factionEligible(m.id,a.factionId)
}
function closeContract(ctx,c,reason){
 if(c.status!=='open')return;
 release(ctx,E('contract',c.id),c.source,'contract_release',c.id);
 c.status=c.completed===plan(ctx.e,c.planId).slots?'completed':'closed';c.reason=reason;c.closedAt=ctx.s.tick;
 ctx.emit('contract.closed',{contractId:c.id,missionId:c.missionId,reason,completed:c.completed})
}
export function reconcileEconomy(ctx){
 if(!ctx.e)return;
 for(const c of Object.values(ctx.s.economy.contracts))if(c.status==='open'&&!contractValid(ctx,c))closeContract(ctx,c,'expired_or_authorization_changed')
}
export function beforeFactionTerminate(ctx,factionId){
 if(!ctx.e)return;
 for(const c of Object.values(ctx.s.economy.contracts))if(c.status==='open'&&c.payerFactionId===factionId)closeContract(ctx,c,'faction_terminated')
}
function openContract(ctx,{contractId,missionId,planId,payer},personal=false){
 const e=enabled(ctx),s=ctx.s,p=plan(e,planId),m=get(s.war.missions,missionId,'Mission');
 check(!m.secret,'Restricted mission contracts unavailable','FORBIDDEN');
 check(p&&p.templateId===m.templateId&&m.status==='open'&&m.expiresAt>s.tick,'Contract plan/mission unavailable','CONFLICT');
 check(!own(s.economy.contracts,contractId)&&Object.keys(s.economy.contracts).length<e.maxContracts&&!Object.values(s.economy.contracts).some(c=>c.missionId===m.id),'Contract ID/mission capacity conflict','CONFLICT');
 check(livePlayer(s,payer),'Payer unavailable','FORBIDDEN');
 const a=affiliation(s,payer);
 check(ctx.factionEligible(m.id,a.factionId),'Payer cannot fund this mission','FORBIDDEN');
 if(personal){const h=s.actors[payer.split(':')[1]];check(p.personal&&h.experience>=p.minExperience,'Personal funding not authorized','FORBIDDEN')}
 const source=p.kind==='bounty'?payer:P(p.sourcePoolId),held=escrow(ctx,'contract',contractId);
 if(p.kind==='investment')transferAsset(ctx,payer,'sink','funds',p.cost,'investment_cost',contractId);
 transferAsset(ctx,source,held,'funds',total(p.executorFunds+p.investorFunds,p.slots),'contract_reserve',contractId);
 for(const [k,n] of Object.entries(p.executorStock))transferAsset(ctx,source,held,k,total(n,p.slots),'contract_reserve',contractId);
 const c={id:contractId,missionId,planId,payer,payerFactionId:a.factionId,payerCampId:a.campId,source,openedAt:s.tick,expiresAt:Math.min(m.expiresAt,s.tick+p.ttl),completed:0,payments:[],status:'open',reason:null,closedAt:null};
 s.economy.contracts[c.id]=c;ctx.emit('contract.opened',{contractId,missionId,planId,payer,expiresAt:c.expiresAt});return clone(c)
}
function validateTransfer(a){
 shape(a,['from','to','asset','amount','reason']);accountRef(a.from);playerAccountRef(a.to);identifier(a.asset);positive(a.amount);identifier(a.reason)
}
export const economyCommands={
 'economy.transfer':{validate:validateTransfer,execute:(ctx,a)=>{
  enabled(ctx);check(!['card_authorization_fee','card_authorization_grant','city_card_used','city_repair'].includes(a.reason)&&(!ctx.x||a.reason!=='strategic_operation')&&(!ctx.f?.publicProjects||!['project_contribution','project_refund','project_commit'].includes(a.reason)),'Reserved ledger reason','FORBIDDEN');check((a.from.startsWith('pool:')||livePlayer(ctx.s,a.from))&&livePlayer(ctx.s,a.to),'Account unavailable','FORBIDDEN');
  transferAsset(ctx,a.from,a.to,a.asset,a.amount,a.reason,'authorized');
  ctx.emit('economy.transferred',clone(a))
 }},
 'contract.open':{validate:a=>{shape(a,['contractId','missionId','planId','payer']);for(const k of ['contractId','missionId','planId'])identifier(a[k]);playerAccountRef(a.payer)},execute:(ctx,a)=>openContract(ctx,a)},
 'contract.fund':{actor:true,rule:false,validate:a=>{shape(a,['actorId','contractId','missionId','planId']);for(const v of Object.values(a))identifier(v)},execute:(ctx,a)=>openContract(ctx,{...a,payer:A(a.actorId)},true)},
 'contract.cancel':{actor:true,rule:false,validate:a=>{shape(a,['actorId','contractId']);identifier(a.actorId);identifier(a.contractId)},execute:(ctx,a)=>{
  enabled(ctx);const c=get(ctx.s.economy.contracts,a.contractId,'Contract');
  check(c.payer===A(a.actorId)&&c.status==='open','Contract unavailable','FORBIDDEN');closeContract(ctx,c,'player_canceled')
 }},
 'contract.close':{validate:a=>{shape(a,['contractId']);identifier(a.contractId)},execute:(ctx,a)=>{enabled(ctx);const c=get(ctx.s.economy.contracts,a.contractId,'Contract');check(c.status==='open','Contract closed','CONFLICT');closeContract(ctx,c,'authorized_close')}}
};
// Optional loadout is explicit and never changes the strategic faction.
// For now only mock/simulation use is allowed; external integration has not
// attested compatible loadout capabilities.
function validateMCV(ctx,m,a,mcvId,source){
 const i=item(enabled(ctx),mcvId),t=template(ctx.w,m.templateId);
 const f=ctx.s.factions[a.factionId??m.beneficiaryFactionId];
 check(i&&cardKind(i)==='mcv'&&f&&i.arsenalId!==f.arsenalId&&i.profileIds.includes(t.profileId)&&source!=='external','MCV loadout not supported','CONFLICT');return i
}
export function reserveOrderGear(ctx,o,mcvId){
 if(mcvId===undefined)return;
 const m=ctx.s.war.missions[o.missionId],a=ctx.s.actors[o.botId];
 validateMCV(ctx,m,a,mcvId,'simulated');
 o.mcvId=mcvId;
 transferAsset(ctx,A(o.actorId),escrow(ctx,'order',o.id),mcvId,1,'proxy_reserve',o.id)
}
export function releaseOrderGear(ctx,o){
 if(ctx.e&&own(o,'mcvId'))release(ctx,E('order',o.id),A(o.actorId),'proxy_release',o.id)
}
function payee(a){
 if(a.kind==='human')return {kind:'human',ref:A(a.id)};
 if(a.proxyOf!==null)return {kind:'proxy',ref:A(a.proxyOf)};
 return {kind:'autonomous',ref:F(a.factionId)}
}
function contractFor(ctx,m,a){
 const p=payee(a);
 for(const c of Object.values(ctx.s.economy.contracts))if(c.missionId===m.id&&c.status==='open'&&contractValid(ctx,c)){
  const t=plan(ctx.e,c.planId);
  if(t.executors.includes(p.kind)&&(t.allowSelf||p.ref!==c.payer))return {contractId:c.id,payee:p.ref}
 }
 return null
}
export function prepareBattleEconomy(ctx,request,a,m,{mcvId,orderId,cardIds,optionIds}={}){
 if(!ctx.e){check(mcvId===undefined&&orderId===undefined&&cardIds===undefined&&optionIds===undefined,'Economy not enabled','CONFLICT');return}
 const e=ctx.e,t=template(ctx.w,m.templateId),source=P(e.rewardPoolId);
 check(optionIds===undefined||e.cardRules,'Tactical purchases unavailable','CONFLICT');
 const snapshot={rewardFunds:{win:0,loss:0,draw:0},rewardStock:{win:{},loss:{},draw:{}},mcvId:null,gearOwnerId:null,contract:contractFor(ctx,m,a)};
 if(a.kind==='human'){
  const held=escrow(ctx,'reward',request.battleId);
  const max=Math.min(balance(ctx.s,source,'funds'),Math.max(...Object.values(t.reward)));
  transferAsset(ctx,source,held,'funds',max,'battle_reward_reserve',request.battleId);
  for(const o of outcomes)snapshot.rewardFunds[o]=Math.min(max,t.reward[o]);
  const rewards=at(e.stockRewards,t.id,{win:{},loss:{},draw:{}});
  const keys=new Set(outcomes.flatMap(o=>Object.keys(rewards[o])));
  for(const k of keys){
   const n=Math.min(balance(ctx.s,source,k),Math.max(...outcomes.map(o=>at(rewards[o],k))));
   transferAsset(ctx,source,held,k,n,'battle_reward_reserve',request.battleId);
   for(const o of outcomes)if(Math.min(n,at(rewards[o],k))>0)snapshot.rewardStock[o][k]=Math.min(n,rewards[o][k])
  }
 }
 let selection=null;
 if(cardIds!==undefined){
  check(e.cardRules&&a.kind==='human'&&mcvId===undefined&&orderId===undefined,'Use one authorized card selection','CONFLICT');
  selection=validateCardSelection(e,request,cardIds);mcvId=selection.mcvId;
 }
 let from=null,owner=null;
 if(orderId!==undefined){
  check(ctx.d&&ctx.directing,'Proxy loadout requires director authorization','FORBIDDEN');
  const o=get(ctx.s.director.orders,orderId,'Order');
  check(ctx.directing&&o.status==='executing'&&o.botId===a.id&&o.missionId===m.id&&a.proxyOf===o.actorId,'Invalid proxy loadout authorization','FORBIDDEN');
  if(own(o,'mcvId')){mcvId=o.mcvId;from=E('order',o.id);owner=o.actorId}
 }
 if(mcvId!==undefined){
  check(a.kind==='human'||from!==null,'BOT loadout requires explicit player reservation','FORBIDDEN');
  const i=validateMCV(ctx,m,a,mcvId,request.source);
  owner=owner??a.id;from=from??A(owner);
  transferAsset(ctx,from,escrow(ctx,'gear',request.battleId),mcvId,1,'battle_gear_reserve',request.battleId);
  snapshot.mcvId=mcvId;snapshot.gearOwnerId=owner;request.arsenalId=i.arsenalId
 }
 if(e.cardRules){
  const supportIds=selection?.supportIds??[],quote=deploymentQuote(ctx,a,m),tactical=freezeTactical(ctx,a,m,request,quote,selection?.startingCredits??0,optionIds),fee=quote.fee+(tactical?.extraFee??0),payer=deploymentPayer(a,m);
  if(tactical)request.tactical=tactical;
  snapshot.cards={supportIds,startingCredits:selection?.startingCredits??0,deploymentFee:fee,payer:fee?payer:null,...(quote.regional?{regional:quote.regional}:{})};
  if(supportIds.length){const held=escrow(ctx,'support',request.battleId);for(const k of supportIds)transferAsset(ctx,A(a.id),held,k,1,'battle_card_reserve',request.battleId);}
  if(fee)transferAsset(ctx,payer,escrow(ctx,'deployment',request.battleId),'funds',fee,'battle_fee_reserve',request.battleId);
 }
 request.economy=snapshot
}
export function consumeBattleGear(ctx,b){
 const e=b.request.economy;
 if(ctx.e&&e.mcvId!==null)transferAsset(ctx,E('gear',b.id),'sink',e.mcvId,1,'battle_gear_consumed',b.id);
 if(ctx.e&&e.cards){for(const k of e.cards.supportIds)transferAsset(ctx,E('support',b.id),'sink',k,1,'battle_card_consumed',b.id);if(e.cards.deploymentFee)transferAsset(ctx,E('deployment',b.id),'sink','funds',e.cards.deploymentFee,'battle_fee_consumed',b.id);}
}
export function cancelBattleEconomy(ctx,b){
 if(!ctx.e)return;
 const e=b.request.economy;
 if(e.mcvId!==null&&b.status==='issued')release(ctx,E('gear',b.id),A(e.gearOwnerId),'battle_gear_release',b.id);
 if(e.cards&&b.status==='issued'){
  if(e.cards.supportIds.length)release(ctx,E('support',b.id),A(b.actorId),'battle_card_release',b.id);
  if(e.cards.deploymentFee)release(ctx,E('deployment',b.id),e.cards.payer,'battle_fee_release',b.id);
 }
 if(ctx.s.actors[b.actorId].kind==='human')release(ctx,E('reward',b.id),P(ctx.e.rewardPoolId),'battle_reward_release',b.id)
}
export function settleBattleEconomy(ctx,b,outcome,effective){
 const {s,e}=ctx,a=s.actors[b.actorId];
 if(!e){const reward=a.kind==='human'?b.request.settlementPolicy.reward[outcome]:0;check(int(a.funds+reward),'Wallet overflow');a.funds+=reward;return {reward}}
 const frozen=b.request.economy,reward=frozen.rewardFunds[outcome],stock=clone(frozen.rewardStock[outcome]);
 if(a.kind==='human'){
  const held=E('reward',b.id);
  transferAsset(ctx,held,A(a.id),'funds',reward,'battle_reward',b.id);
  for(const [k,n] of Object.entries(stock))transferAsset(ctx,held,A(a.id),k,n,'battle_reward',b.id);
  release(ctx,held,P(e.rewardPoolId),'battle_reward_release',b.id)
 }
 let contract=null;
 if(effective&&outcome==='win'&&frozen.contract!==null){
  const c=s.economy.contracts[frozen.contract.contractId],p=plan(e,c.planId);
  // The current mission can have completed in this very settlement. Check
  // frozen identity and time, not mission.status after the winning effect.
  if(c.status==='open'&&c.expiresAt>s.tick&&c.completed<p.slots&&livePlayer(s,c.payer)&&canReceive(s,frozen.contract.payee)){
   const held=E('contract',c.id),to=frozen.contract.payee;
   transferAsset(ctx,held,c.payer,'funds',p.investorFunds,'contract_investor_return',b.id);
   transferAsset(ctx,held,to,'funds',p.executorFunds,'contract_executor_reward',b.id);
   for(const [k,n] of Object.entries(p.executorStock))transferAsset(ctx,held,to,k,n,'contract_executor_reward',b.id);
   contract={contractId:c.id,battleId:b.id,payer:c.payer,payee:to,investorFunds:p.investorFunds,executorFunds:p.executorFunds,executorStock:clone(p.executorStock)};
   c.completed++;c.payments.push(clone(contract));ctx.emit('contract.paid',contract);
   if(c.completed===p.slots)closeContract(ctx,c,'slots_completed')
  }
 }
 return {reward,stockReward:stock,contract,mcvConsumed:frozen.mcvId,...(frozen.cards?{deploymentFee:frozen.cards.deploymentFee,cardsConsumed:[...(frozen.mcvId?[frozen.mcvId]:[]),...frozen.cards.supportIds],...awardCardResearch(ctx,b,outcome,effective)}:{})}
}

function frozenPayee(b,s){
 const a=s.actors[b.actorId];
 return a.kind==='human'?{kind:'human',ref:A(a.id)}:b.proxyOf!==null?{kind:'proxy',ref:A(b.proxyOf)}:{kind:'autonomous',ref:F(b.factionId)}
}
const normalized=x=>Object.fromEntries(Object.entries(x??{}).filter(([,v])=>v!==0));
const same=(a,b)=>digest(a)===digest(b);
const isZero=a=>a.funds===0&&!Object.values(a.stock??{}).some(Boolean);
function maxStock(rows){
 const result={};
 for(const o of outcomes)for(const [k,n] of Object.entries(rows[o]))result[k]=Math.max(at(result,k),n);
 return result
}
function validStock(x,e,max=Number.MAX_SAFE_INTEGER){
 return record(x)&&Object.entries(x).every(([k,n])=>!!item(e,k)&&int(n,0,max))
}
export function assertEconomy(s,def,map,factionEligible){
 const e=def.economy;
 if(!e){check(!own(s,'economy'),'Unexpected economy state','INVALID_STATE');return}
 const x=s.economy,ctx={s,e,w:def.war,map,factionEligible:(m,f)=>factionEligible({s,w:def.war,map},m,f)};
 shape(x,['pools','escrows','contracts','sink','ledger'],['research']);
 for(const k of ['pools','escrows','contracts'])check(record(x[k]),'Invalid economy records','INVALID_STATE');
 check(Array.isArray(x.ledger)&&x.ledger.length<=e.maxEntries&&Object.keys(x.contracts).length<=e.maxContracts,'Economy capacity exceeded','INVALID_STATE');
 const accounts=new Map(),expectedEscrows=new Map();
 function add(ref,row,withStock){
  check(record(row)&&int(row.funds)&&(!withStock||validStock(row.stock,e)),'Invalid asset account','INVALID_STATE');
  accounts.set(ref,{funds:row.funds,...(withStock?{stock:normalized(row.stock)}:{})})
 }
 for(const a of Object.values(s.actors))if(a.kind==='human')add(A(a.id),a,true);
 for(const f of Object.values(s.factions))add(F(f.id),f,!!def.facilities);
 check(Object.keys(x.pools).length===e.pools.length&&e.pools.every(p=>own(x.pools,p.id)),'Invalid pool coverage','INVALID_STATE');
 for(const [k,p] of Object.entries(x.pools)){shape(p,['funds','stock']);add(P(k),p,true)}
 shape(x.sink,['funds','stock']);add('sink',x.sink,true);
 for(const [k,h] of Object.entries(x.escrows)){
  check(/^(reward|gear|order|contract|support|deployment|project):[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(k)&&id(k.split(':')[1]),'Invalid escrow ID','INVALID_STATE');
  shape(h,['funds','stock']);add('escrow:'+k,h,true)
 }
 function expect(kind,k,money,stock){
  const ref=E(kind,k);check(!expectedEscrows.has(ref),'Duplicate escrow reference','INVALID_STATE');
  expectedEscrows.set(ref,{funds:money,stock:normalized(stock)})
 }
 // Project escrow is backed by contributions and an approved governance record.
 if(def.facilities?.publicProjects){
  const sums=new Map(),closed=new Map();
  for(const r of x.ledger){
   if(r.reason==='project_contribution'){
    const p=s.governance?.proposals[r.ref];
    check(p?.action.type==='facility.build'&&p.approvedAt!==null&&int(r.tick,p.approvedAt,p.closedAt??s.tick)&&r.asset==='funds'&&r.to===E('project',p.id)&&r.from.startsWith('actor:')&&s.actors[r.from.slice(6)]?.kind==='human','Invalid project contribution','INVALID_STATE');
    if(!sums.has(p.id))sums.set(p.id,new Map());
    const a=sums.get(p.id);a.set(r.from,(a.get(r.from)??0)+r.amount);
   }else if(r.reason==='project_refund'||r.reason==='project_commit'){
    const p=s.governance?.proposals[r.ref];
    check(p?.action.type==='facility.build'&&r.asset==='funds'&&r.from===E('project',p.id)&&r.tick===p.closedAt&&(r.reason==='project_commit'?p.status==='executed'&&r.to===F(p.originFactionId):['canceled','expired','rejected'].includes(p.status)&&r.to.startsWith('actor:')),'Invalid project closing transfer','INVALID_STATE');
    if(!closed.has(p.id))closed.set(p.id,new Map());
    const a=closed.get(p.id);a.set(r.to,(a.get(r.to)??0)+r.amount);
   }
  }
  for(const [k,a] of sums){
   const p=s.governance.proposals[k],t=def.facilities.templates.find(t=>t.id===p.action.args.templateId),total=[...a.values()].reduce((n,v)=>n+v,0),out=closed.get(k)??new Map();
   check(t&&int(total,1,t.buildCost),'Invalid project funding','INVALID_STATE');
   if(p.status==='approved'){check(out.size===0,'Open project paid out','INVALID_STATE');expect('project',k,total,{});}
   else{
    const wanted=p.status==='executed'?new Map([[F(p.originFactionId),total]]):a;
    check(out.size===wanted.size&&[...wanted].every(([ref,n])=>out.get(ref)===n),'Project refund/commit mismatch','INVALID_STATE');expect('project',k,0,{});
   }
  }
  check([...closed.keys()].every(k=>sums.has(k)),'Unfunded project payout','INVALID_STATE');
 }
 const paid=new Set(),missionContracts=new Set();
 for(const [k,c] of Object.entries(x.contracts)){
  const p=plan(e,c.planId),m=s.war.missions[c.missionId];
  check(id(k)&&c.id===k&&p&&m?.templateId===p.templateId&&accounts.has(c.payer)&&/^(actor|faction):/.test(c.payer)&&!missionContracts.has(m.id),'Invalid contract identity','INVALID_STATE');
  missionContracts.add(m.id);
  check(c.source===(p.kind==='bounty'?c.payer:P(p.sourcePoolId))&&own(s.factions,c.payerFactionId)&&own(s.camps,c.payerCampId)&&int(c.openedAt,0,s.tick)&&int(c.expiresAt,c.openedAt+1,Math.min(m.expiresAt,c.openedAt+p.ttl))&&int(c.completed,0,p.slots)&&Array.isArray(c.payments)&&c.payments.length===c.completed&&['open','completed','closed'].includes(c.status),'Invalid contract state','INVALID_STATE');
  check(c.status==='open'?c.closedAt===null&&c.reason===null&&c.completed<p.slots&&contractValid(ctx,c):int(c.closedAt,c.openedAt,s.tick)&&typeof c.reason==='string'&&(c.status==='completed')===(c.completed===p.slots),'Invalid contract lifecycle','INVALID_STATE');
  const left=c.status==='open'?p.slots-c.completed:0;
  expect('contract',k,left*(p.investorFunds+p.executorFunds),Object.fromEntries(Object.entries(p.executorStock).map(([key,n])=>[key,n*left])));
  for(const r of c.payments){
   const b=s.war.battles[r.battleId];
   check(b?.status==='settled'&&b.result.outcome==='win'&&b.settlement.worldApplied&&b.missionId===c.missionId&&!paid.has(b.id)&&b.request.economy?.contract?.contractId===k&&same(r,b.settlement.contract),'Invalid contract payment reference','INVALID_STATE');
   const f=frozenPayee(b,s);
   check(r.contractId===k&&r.payer===c.payer&&r.payee===f.ref&&p.executors.includes(f.kind)&&(p.allowSelf||f.ref!==c.payer)&&r.investorFunds===p.investorFunds&&r.executorFunds===p.executorFunds&&same(r.executorStock,p.executorStock),'Invalid contract payout','INVALID_STATE');
   paid.add(b.id)
  }
 }
 for(const b of Object.values(s.war.battles)){
  const z=b.request.economy,t=template(def.war,s.war.missions[b.missionId].templateId),a=s.actors[b.actorId];
  shape(z,['rewardFunds','rewardStock','mcvId','gearOwnerId','contract'],['cards']);
  shape(z.rewardFunds,outcomes);shape(z.rewardStock,outcomes);
  const rewards=at(e.stockRewards,t.id,{win:{},loss:{},draw:{}});
  const isHuman=a.kind==='human',open=b.status==='issued'||b.status==='running';
  for(const o of outcomes){
   check(int(z.rewardFunds[o],0,isHuman?t.reward[o]:0)&&validStock(z.rewardStock[o],e)&&Object.entries(z.rewardStock[o]).every(([k,n])=>isHuman&&n<=at(rewards[o],k)),'Invalid frozen reward','INVALID_STATE')
  }
  if(isHuman)expect('reward',b.id,open?Math.max(...Object.values(z.rewardFunds)):0,open?maxStock(z.rewardStock):{});
  if(z.mcvId===null)check(z.gearOwnerId===null,'Unexpected gear owner','INVALID_STATE');
  else{
   const i=item(e,z.mcvId);check(i&&cardKind(i)==='mcv'&&b.source!=='external'&&i.profileIds.includes(b.request.profile.id)&&z.gearOwnerId===(isHuman?a.id:b.proxyOf)&&s.actors[z.gearOwnerId]?.kind==='human'&&b.request.arsenalId===i.arsenalId,'Invalid frozen MCV','INVALID_STATE');
   expect('gear',b.id,0,b.status==='issued'?{[i.id]:1}:{})
  }
  check(own(z,'cards')===!!e.cardRules,'Card policy/snapshot mismatch','INVALID_STATE');
  if(z.cards){
   const c=z.cards;shape(c,['supportIds','startingCredits','deploymentFee','payer'],['regional']);
   const selection=validateCardSelection(e,b.request,c.supportIds);
   check(same(selection.supportIds,c.supportIds)&&selection.startingCredits===c.startingCredits&&(!c.supportIds.length||isHuman),'Invalid frozen support cards','INVALID_STATE');
   const fee=assertRegionalQuote(def,map,s,b,c)+assertTactical(def,map,s,b,c),payer=frozenPayee(b,s).ref;
   check(c.deploymentFee===fee&&c.payer===(fee?payer:null),'Invalid frozen deployment fee','INVALID_STATE');
   if(c.supportIds.length)expect('support',b.id,0,b.status==='issued'?Object.fromEntries(c.supportIds.map(k=>[k,1])):{});
   if(fee)expect('deployment',b.id,b.status==='issued'?fee:0,{});
   if(b.status==='settled')check(b.settlement.deploymentFee===fee&&same(b.settlement.cardsConsumed,[...(z.mcvId?[z.mcvId]:[]),...c.supportIds]),'Invalid card settlement','INVALID_STATE');
  }
  if(z.contract!==null){
   shape(z.contract,['contractId','payee']);
   const c=x.contracts[z.contract.contractId],p=c&&plan(e,c.planId),f=frozenPayee(b,s);
   check(c&&c.missionId===b.missionId&&z.contract.payee===f.ref&&p.executors.includes(f.kind)&&(p.allowSelf||c.payer!==f.ref),'Invalid frozen contract','INVALID_STATE')
  }
  if(b.status==='settled'){
   const r=b.settlement,o=b.result.outcome;
   check(r.reward===z.rewardFunds[o]&&same(r.stockReward,z.rewardStock[o])&&r.mcvConsumed===z.mcvId&&(r.contract===null?!paid.has(b.id):paid.has(b.id)),'Invalid economic settlement','INVALID_STATE')
  }
 }
 for(const o of Object.values(s.director?.orders??{}))if(own(o,'mcvId')){
  const i=item(e,o.mcvId);check(i&&s.actors[o.actorId]?.kind==='human','Invalid queued loadout','INVALID_STATE');
  if(o.status==='completed'){const b=s.war.battles[o.battleId];check(b.request.economy.mcvId===o.mcvId&&b.request.economy.gearOwnerId===o.actorId,'Proxy gear mismatch','INVALID_STATE')}
  expect('order',o.id,0,o.status==='queued'?{[o.mcvId]:1}:{})
 }
 check(expectedEscrows.size===Object.keys(x.escrows).length,'Escrow coverage mismatch','INVALID_STATE');
 for(const [ref,value] of expectedEscrows)check(accounts.has(ref)&&same(accounts.get(ref),value),'Unbalanced escrow','INVALID_STATE');
 // Replay all transfers from authored opening balances. Actual balances are
 // held on existing Actor/Faction rows; no duplicate authoritative wallets.
 const replay=new Map([...accounts].map(([ref,row])=>[ref,{funds:0,...(own(row,'stock')?{stock:{}}:{})}]));
 function initialize(ref,row){
  const dest=replay.get(ref);check(dest,'Missing initial account','INVALID_STATE');dest.funds=row.funds;
  if(own(dest,'stock'))dest.stock=normalized(row.stock)
 }
 for(const a of def.initial.actors)if(a.kind==='human')initialize(A(a.id),a);
 for(const f of def.initial.factions)initialize(F(f.id),f);
 for(const p of e.pools)initialize(P(p.id),p);
 let lastTick=0;
 const authorized=new Map(s.history.filter(e=>e.type==='facility.card_authorized').map(e=>[e.payload.actionId,e.payload]));
 for(const [i,r] of x.ledger.entries()){
  shape(r,['sequence','tick','from','to','asset','amount','reason','ref']);
  const from=replay.get(r.from),to=replay.get(r.to);
  check(r.sequence===i+1&&int(r.tick,lastTick,s.tick)&&from&&to&&r.from!==r.to&&int(r.amount,1)&&id(r.reason)&&id(r.ref),'Invalid ledger entry','INVALID_STATE');lastTick=r.tick;
  if(r.asset==='funds'){
   check(from.funds>=r.amount&&int(to.funds+r.amount),'Unfunded ledger transfer','INVALID_STATE');from.funds-=r.amount;to.funds+=r.amount
  }else{
   check(item(e,r.asset)&&record(from.stock)&&record(to.stock)&&at(from.stock,r.asset)>=r.amount&&int(at(to.stock,r.asset)+r.amount),'Unfunded stock transfer','INVALID_STATE');
   if(r.reason==='card_authorization_grant'){
    const auth=authorized.get(r.ref),row=auth&&s.facilities?.instances[auth.facilityId],effect=row&&authorizationEffect(def.facilities.templates.find(t=>t.id===row.templateId));
    check(effect&&r.asset===effect.itemId&&r.amount===1&&at(to.stock,r.asset)<effect.holdLimit,'Historic card holding limit exceeded','INVALID_STATE');
   }
   const left=from.stock[r.asset]-r.amount;if(left)from.stock[r.asset]=left;else delete from.stock[r.asset];
   to.stock[r.asset]=at(to.stock,r.asset)+r.amount
  }
 }
 for(const [ref,row] of accounts)check(same(row,replay.get(ref)),`Ledger balance mismatch: ${ref}`,'INVALID_STATE');
 assertCardResearch(s,e)
}
export function ledgerPage(s,{after=0,limit=100,account:ref=null}={}){
 check(int(after)&&int(limit,1,500),'Invalid ledger query');
 if(ref!==null)accountRef(ref);
 const rows=s.economy.ledger.filter(r=>r.sequence>after&&(ref===null||r.from===ref||r.to===ref)).slice(0,limit+1);
 return {items:rows.slice(0,limit),next:rows.length>limit?rows[limit-1].sequence:null}
}
export function economyView(s,actorId){
 const ref=actorId===null?null:A(actorId),x=s.economy;
 return {contracts:Object.values(x.contracts).map(c=>({...c,held:clone(x.escrows['contract:'+c.id])})),pools:clone(x.pools),ledgerEntries:x.ledger.length,
  reservedStock:actorId===null?null:Object.fromEntries(Object.entries(x.escrows).filter(([key])=>{
   const [kind,k]=key.split(':');
   return kind==='order'&&s.director?.orders[k]?.actorId===actorId||kind==='gear'&&s.war.battles[k]?.request.economy.gearOwnerId===actorId
  }).filter(([,v])=>!isZero(v)).map(([key,v])=>[key,clone(v.stock)]))}
}
