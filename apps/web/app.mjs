import {rosterIntent,sameRoster} from './deployment.mjs';
import {updateDispatchState,readDispatch,DISPATCH_TOAST_MS} from './dispatch.mjs';
import {PALETTE,WORD_A,WORD_B,EMBLEMS,callsignText,paletteColor} from '../../packages/core/identity-catalog.mjs';
import {AtlasController} from './atlas.mjs';
import {REHEARSAL_SECONDS,rehearsalBlock,visibleFlow} from './flow.mjs';
// Data-driven local terminal: DOM text nodes only for content/user strings.
// HTTP responses are restricted player projections, never raw kernel state.
const $=s=>document.querySelector(s),app=$('#app'),notice=$('#notice'),modal=$('#modal'),modalBody=$('#modalBody');
const RELEASE=$('meta[name=owdt-version]')?.content??'';
let language='zh-CN';try{language=(localStorage.getItem('owdt-language-local')??localStorage.getItem('owdt-v2-language'))==='en'?'en':'zh-CN'}catch{}
const L=(zh,en)=>language==='en'?en:zh;
let library=null,data=null,tab='world',selectedMission=null,selectedRegion=null,busy=false,retry=null,noticeTimer,atlas=null,focusMap=false,launchDraft=null,showDevelopment=false,libraryPage='home';
let hudHidden=false,newsState=null,markerMode='all',sectorVisible=true,taskVisible=true;
let dialogFrame=null,dialogParents=[],dispatchState=null,dispatchOpen=false,dispatchFilter='all',dispatchSelected=null,dispatchToast=null,dispatchTimer=null,dispatchScroll=0;
let inspectorKey='',regionIndex=new Map(),mobilePanel='detail',directoryGroup='',directoryFilter='all',directoryQuery='',directoryPage=0;
let clockState=null,clockPolling=false,clockInitPending=false;
let rehearsalEnabled=false,rehearsalSeconds=8,rehearsalDue=0,flowDelta=null,tacticalProbes={};
const uid=()=>crypto.randomUUID(),token=$('meta[name=owdt-token]').content;
const DEBUG=$('meta[name=owdt-debug]')?.content==='1';showDevelopment=DEBUG;
const fmt=n=>Number(n??0).toLocaleString(language),text=(v)=>String(v??'—');
const titles={world:['世界战况','World'],squad:['代理小队','Squad'],facilities:['设施与军备','Facilities'],politics:['派系治理','Governance'],history:['战局档案','History']};
const stateLabels={normal:['正常','Normal'],awaiting:['待援','Awaiting recovery'],out:['出局','Out'],active:['运行中','Active'],building:['建设中','Building'],disabled:['停用','Disabled'],destroyed:['摧毁','Destroyed'],open:['开放','Open'],approved:['已批准','Approved'],executed:['已执行','Executed'],rejected:['已否决','Rejected'],expired:['已过期','Expired'],canceled:['已取消','Canceled'],completed:['完成','Completed'],closed:['关闭','Closed'],running:['进行中','Running'],issued:['待启动','Issued'],queued:['待执行','Queued'],cooperative:['合作','Cooperative'],hostile:['敌对','Hostile'],ceasefire:['停战','Ceasefire'],neutral:['中立','Neutral'],win:['胜利','Victory'],loss:['失败','Defeat'],draw:['平局','Draw'],junior:['初级军官','Junior'],field:['中级军官','Field'],senior:['高级军官','Senior'],yes:['赞成','Yes'],no:['反对','No'],abstain:['弃权','Abstain'],close:['紧密','Close'],distant:['疏远','Distant'],used:['已使用','Used'],finished:['战役结束','Finished']};
const label=k=>stateLabels[k]?L(...stateLabels[k]):text(k);
const names={'allied-kit':['盟军军备','Allied arsenal'],'soviet-kit':['苏军军备','Soviet arsenal'],'yuri-kit':['尤里军备','Yuri arsenal'],'allied-mcv':['盟军 MCV','Allied MCV'],'soviet-mcv':['苏军 MCV','Soviet MCV'],'yuri-mcv':['尤里 MCV','Yuri MCV'],'phase-array':['传送阵列','Phase array'],'mind-array':['控制增幅器','Control array'],'radar-matrix':['雷达矩阵','Radar matrix'],'special-factory':['军备工厂','Arsenal factory'],'refinery':['炼油基地','Refinery'],'command-post':['指挥中心','Command post'],'relay':['通讯中继','Relay'],'red-mcv':['红方 MCV','Red MCV'],'blue-mcv':['蓝方 MCV','Blue MCV'],'blue-kit':['蓝方军备','Blue arsenal'],'red-kit':['红方军备','Red arsenal'],'neutral-kit':['中立军备','Neutral arsenal'],'field-bounty':['战地悬赏','Field bounty'],'field-investment':['战役投资','Field investment'],'proxy-investment':['代理投资','Proxy investment'],'lab-public-investment':['中立实验投资','Lab public investment']};
const itemName=k=>names[k]?L(...names[k]):text(k);
function E(tag,cls,...children){const n=document.createElement(tag);if(cls)n.className=cls;for(const c of children.flat(Infinity)){if(c===null||c===undefined||c===false)continue;n.append(c instanceof Node?c:document.createTextNode(String(c)))}return n}
const el=E,small=(...c)=>E('span','muted',...c),heading=(t)=>E('h2','',t),row=(...c)=>E('div','row wrap',...c),spread=(...c)=>E('div','spread',...c),stack=(...c)=>E('div','stack',...c),chip=(t)=>E('span','chip',t),empty=t=>E('p','empty',t),line=()=>E('div','divider');
function B(t,fn,cls='',disabled=false){const b=E('button',cls,t);b.type='button';b.disabled=!!disabled||busy;b.addEventListener('click',fn);return b}
function panel(title,body,extra=null,cls=''){return E('section','panel '+cls,E('div','panel-head',heading(title),extra),E('div','panel-body',body))}
function metric(t,v){return E('div','metric-box',small(t),E('div','metric',v))}
function field(t,node){return E('label','',t,node)}
function input(value='',type='text',max=80){const n=E('input');n.type=type;n.value=value;if(type==='text'){n.maxLength=max;n.required=true}return n}
function select(options,value=null){const n=E('select');for(const [v,t] of options){const o=E('option','',t);o.value=v;n.append(o)}if(value!==null)n.value=value;return n}
function numeric(value,min,max){const n=input(value,'number');n.min=min;n.max=max;n.step=1;n.required=true;return n}
function notify(t,error=false){
 clearTimeout(noticeTimer);notice.replaceChildren(document.createTextNode(t));notice.className='show'+(error?' error':'');
 if(modal.open){const prior=modalBody.querySelector('.dialog-feedback');prior?.remove();if(error){const feedback=E('div','dialog-feedback',t);feedback.setAttribute('role','alert');modalBody.querySelector('.dialog-content')?.prepend(feedback)}}
 if(!error)noticeTimer=setTimeout(()=>notice.className='',4000)
}
function paintDialog(){
 if(!dialogFrame)return;
 modal.dataset.kind=dialogFrame.kind;
 const header=E('div','dialog-heading',dialogParents.length?B(L('‹ 返回','‹ Back'),backDialog,'quiet dialog-back'):null,E('div','fill',E('div','eyebrow',dialogFrame.kind==='deployment'?'OPERATION / PREPARATION':dialogFrame.kind==='battle'?'OPERATION / ACTIVE':dialogFrame.kind==='workspace'?'COMMAND / MANAGEMENT':'COMMAND / DETAIL'),heading(dialogFrame.title)));
 modalBody.replaceChildren(header,E('div','dialog-content',dialogFrame.content));
 if(!modal.open)modal.showModal();
 modalBody.querySelector('.dialog-content').scrollTop=dialogFrame.scroll??0;
 for(const {node,top,left} of dialogFrame.innerScroll??[]){if(node.isConnected){node.scrollTop=top;node.scrollLeft=left}}
}
function showDialog(title,content,{kind='standard',replace=false,workspace=null}={}){
 stopRehearsal();
 if(modal.open&&dialogFrame&&!replace){
  dialogFrame.scroll=modalBody.querySelector('.dialog-content')?.scrollTop??0;
  dialogFrame.innerScroll=[...modalBody.querySelectorAll('.deploy-columns,.deploy-brief,.deploy-config,.diplomacy-list,.directory-results')].map(node=>({node,top:node.scrollTop,left:node.scrollLeft}));
  dialogParents.push(dialogFrame)
 }
 dialogFrame={title,content,kind,workspace,scroll:0};paintDialog()
}
function backDialog(){
 if(busy)return;
 if(!dialogParents.length){closeDialog();return}
 dialogFrame=dialogParents.pop();paintDialog()
}
function closeDialog(){
 dialogFrame=null;dialogParents=[];if(modal.open)modal.close()
}
modal.addEventListener('cancel',e=>{e.preventDefault();backDialog()});
modal.addEventListener('close',()=>{if(!modal.open){dialogFrame=null;dialogParents=[];if(data&&!busy)updateNews()}});

function form(fields,submitText,onSubmit){const f=E('form','form-grid',fields),b=E('button','primary',submitText);b.type='submit';f.append(b);f.addEventListener('submit',e=>{e.preventDefault();if(!busy)onSubmit()});return f}
async function api(path,payload){
 const options={headers:{'X-OWDT-Token':token}};if(payload!==undefined){options.method='POST';options.headers['Content-Type']='application/json';options.body=JSON.stringify(payload)}
 let response;try{response=await fetch(path,options)}catch(e){throw Object.assign(new Error(L('无法连接本机服务。请确认服务仍在运行。','Cannot reach the local service. Check that it is running.')),{network:true})}
 let value;try{value=await response.json()}catch{throw Object.assign(new Error(L('服务响应无效','Invalid service response')),{network:true})}
 if(!response.ok)throw Object.assign(new Error(value.message??'Request failed'),{code:value.error});
 return value
}
const errors={FORBIDDEN:['当前身份或授权不允许此操作。','Your current permissions do not allow this action.'],CONFLICT:['当前条件已变化，或资金、容量不足。请刷新后核对。','Conditions changed or funds/capacity are insufficient. Refresh and check.'],NOT_FOUND:['记录或战役不存在。','Record or campaign unavailable.'],INVALID_ARGUMENT:['输入参数无效。','Invalid input.'],INVALID_STATE:['数据或存档不兼容。','Data or save is incompatible.'],BUDGET_EXCEEDED:['当前引擎记录容量或事务预算已满。','Engine record or transaction budget exceeded.']};
async function perform(path,payload,after,{automatic=false,afterSuccess=null,keepContext=true,silent=false}={}){
 if(busy)return;
 const context=dialogParents[0]??dialogFrame,scope=data?.save.id;
 let success=false;
 busy=true;retry=null;notice.className='';modalBody.querySelector('.dialog-feedback')?.remove();
 // Disable existing controls while in flight, without resetting an open form.
 const buttons=[...document.querySelectorAll('button:not(:disabled)')];buttons.forEach(b=>b.disabled=true);
 try{const r=await api(path,payload);await after(r);success=true;if(!automatic){closeDialog();if(!silent)notify(L('操作完成','Action completed'))}}
 catch(e){if(automatic)stopRehearsal();if(e.network&&!automatic){retry=()=>perform(path,payload,after,{automatic,afterSuccess,keepContext,silent})}notify((path.startsWith('/api/tactical/')?e.message:errors[e.code]?L(...errors[e.code]):e.message),true);if(retry){notice.append(E('div','',B(L('重试相同请求','Retry same request'),()=>retry(),'',false)));const feedback=modalBody.querySelector('.dialog-feedback');if(feedback)feedback.append(E('div','',B(L('重试相同请求','Retry same request'),()=>retry(),'',false)))}}
 finally{
  busy=false;buttons.forEach(b=>b.disabled=false);render();
  if(success&&!automatic&&data?.save.id===scope){
   // Mandatory story dialogs take precedence over any automatic reopening.
   const pending=data.experience?.records.some(r=>r.channel==='dialog'&&!r.acknowledged);
   if(!pending){
    if(afterSuccess)afterSuccess();
    else if(data.view.activeBattles.length&&(path.startsWith('/api/tactical/')||['battle.claim','local.mock_start','battle.abort','local.mock_result'].includes(payload?.type)))openBattleDialog();
    else if(keepContext&&context?.workspace)openWorkspace(context.workspace)
   }
  }
  if(retry){for(const b of [notice.querySelector('button'),modalBody.querySelector('.dialog-feedback button')])if(b)b.disabled=false}
 }
}
function stopRehearsal(){rehearsalEnabled=false;rehearsalDue=0}
function applySnapshot(r){
 flowDelta=visibleFlow(data,r)??flowDelta;
 data=r;syncDispatchFeed();
 if(rehearsalBlock({enabled:true,view:r.view,hasPendingEvent:!!r.experience?.records.some(x=>x.channel==='dialog'&&!x.acknowledged)})!==null)stopRehearsal();
}
const quietActions=new Set(['battle.claim','battle.abort','local.mock_start','local.mock_result','world.wait','local.news_read','local.event_ack']);
const command=(type,args={},options={})=>{stopRehearsal();return perform('/api/action',{campaignId:data.save.id,id:uid(),type,args},applySnapshot,{silent:quietActions.has(type),...options})};
async function refresh(){
 if(busy)return;
 busy=true;rehearsalDue=0;
 try{
  if(data)applySnapshot(await api('/api/view?campaignId='+encodeURIComponent(data.save.id)));
  else library=await api('/api/library')
 }catch(e){stopRehearsal();notify(e.message,true)}
 finally{busy=false;render();if(dialogFrame?.kind==='battle'&&modal.open){if(data?.view.activeBattles.length)openBattleDialog(true);else{closeDialog();updateNews()}}}
}
async function activateWorldClock(){
 if(!data||data.tutorial||isFinished())return;
 const scope=data.save.id;
 try{
  clockState=await api('/api/clock');
  if(clockState.campaignId===scope&&clockState.eligible&&!clockState.realtime&&clockState.hold!=='legacy-deployment'&&clockState.hold!=='finished'){
   const r=await api('/api/clock',{campaignId:scope,speed:1});clockState=r.clock;applySnapshot(r.snapshot)
  }else if(clockState.campaignId===scope&&clockState.realtime&&clockInitPending){
   const r=await api('/api/clock',{campaignId:scope,speed:1});clockState=r.clock;applySnapshot(r.snapshot)
  }
 }catch(e){notify(e.message,true)}
 finally{clockInitPending=false}
}
async function setWorldSpeed(speed){
 if(!data||data.tutorial||busy)return;
 busy=true;
 try{const r=await api('/api/clock',{campaignId:data.save.id,speed});clockState=r.clock;applySnapshot(r.snapshot)}
 catch(e){notify(e.message,true)}
 finally{busy=false;render()}
}
function calendarText(calendar,hour){return new Date(Date.parse(calendar.start)+hour*3600000).toISOString().slice(0,16).replace('T',' ')}
function paintWorldClock(){
 const el=$('#realtimeStatus');if(!el)return;
 const x=clockState;
 if(x&&Number.isInteger(x.tick)){
  const seconds=x.tick*30+Math.max(0,30-x.secondsToCycle);
  const display=$('#realtimeElapsed');if(display)display.textContent=x.calendar?calendarText(x.calendar,x.calendar.hour):[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
 }
 el.textContent=!x?L('时钟连接中','Connecting clock'):x.error?L('时钟已保护性停止','Clock stopped safely'):x.hold==='tactical-battle'?L('战术对局期间暂停战略时钟','Strategic clock held during tactical deployment'):x.hold==='story'?L('等待剧情确认','Story briefing'):x.hold==='finished'?L('战役结束','Campaign ended'):x.hold==='commander-out'?L('指挥官出局','Commander out'):x.speed===0?L('已暂停','Paused'):L('下次补给周期 ','Next logistics cycle ')+x.secondsToCycle+'s';
}
async function pollWorldClock(){
 if(!data||data.tutorial||busy||clockPolling||clockInitPending||modal.open&&['deployment','invite','confirm'].includes(dialogFrame?.kind))return;
 const scope=data.save.id;clockPolling=true;
 try{
  const x=await api('/api/clock');if(!data||data.save.id!==scope||busy||x.campaignId!==scope)return;
  const changed=x.revision!==data.view.revision,oldSpeed=clockState?.speed;
  clockState=x;
  if(!x.realtime&&x.eligible&&x.hold!=='legacy-deployment'&&x.hold!=='finished'){
   clockInitPending=true;await activateWorldClock();render();return
  }
  if(changed){await refresh()}else if(oldSpeed!==x.speed){render()}else paintWorldClock()
 }catch(e){/* A disconnected UI must not claim that the server clock stopped. */
  const el=$('#realtimeStatus');if(el)el.textContent=L('连接中断 · 检查本机服务','Connection interrupted · Check service')
 }finally{clockPolling=false}
}
setInterval(pollWorldClock,1200);
function clockBlock(){
 return rehearsalBlock({enabled:rehearsalEnabled,view:data?.view,busy,modalOpen:modal.open||$('#newsDialog').open||dispatchOpen,hidden:document.hidden,worldTab:tab==='world',hasPendingEvent:!!data?.experience?.records.some(r=>r.channel==='dialog'&&!r.acknowledged),retryPending:!!retry})
}
function clockLabel(reason){
 const reasons={off:L('手动周期 · 等待命令','Manual cycle · awaiting orders'),ended:L('本次战役已停止','Campaign stopped'),paused:L('引擎暂停','Engine paused'),deployment:L('部署中 · 不自动推进','Deployment · no auto advance'),recovery:L('接收或待援 · 请手动处理','Recovery · manual decision'),dialog:L('等待事件确认','Awaiting dialog'),hidden:L('页面不可见 · 停止计时','Hidden · clock held'),workspace:L('管理面板 · 暂停快进','Workspace · clock held'),busy:L('同步真实战局…','Synchronizing…')};
 return reason===null?L('下一周期 ','Next cycle in ')+Math.max(0,Math.ceil((rehearsalDue-Date.now())/1000))+'s':reasons[reason]??reason
}
function updateClock(){
 if(data&&!data.tutorial&&data.view.realtime){paintWorldClock();return}
 const reason=clockBlock();
 if(reason!==null)rehearsalDue=0;
 else if(!rehearsalDue)rehearsalDue=Date.now()+rehearsalSeconds*1000;
 const status=$('#rehearsalStatus');if(status)status.textContent=clockLabel(reason);
 if(reason===null&&Date.now()>=rehearsalDue){
  rehearsalDue=0;
  const payload={campaignId:data.save.id,id:uid(),type:'world.wait',args:{},expectedRevision:data.view.revision};
  perform('/api/action',payload,applySnapshot,{automatic:true});
 }
}
function toggleRehearsal(){
 if(rehearsalEnabled)stopRehearsal();
 else{
  const blocked=rehearsalBlock({enabled:true,view:data?.view,busy,modalOpen:modal.open||$('#newsDialog').open||dispatchOpen,hasPendingEvent:!!data?.experience?.records.some(r=>r.channel==='dialog'&&!r.acknowledged)});
  if(blocked){notify(clockLabel(blocked),true);return}
  rehearsalEnabled=true;rehearsalDue=Date.now()+rehearsalSeconds*1000;
 }
 render()
}
setInterval(updateClock,250);
setInterval(()=>{if(activeTactical()?.job?.live&&!busy&&(!modal.open||dialogFrame?.kind==='battle'))refresh()},1800);
app.addEventListener('pointerdown',e=>{if(rehearsalEnabled&&e.target.closest('input,select,textarea,.atlas-host,.map-area')){stopRehearsal();const b=$('#rehearsalButton');if(b){b.textContent=L('演习快进','Rehearsal');b.className='quiet'}updateClock()}});
document.addEventListener('visibilitychange',()=>{rehearsalDue=0;updateClock()});
function nameOf(k){return data?.view.governance.directory.find(f=>f.id===k)?.name??text(k)}
function regionIntel(k){return regionIndex.get(k)}
function regionDefinition(k){return atlas?.renderer.defs?.get(k)}
function groupName(k){return atlas?.renderer.map?.groups?.find(g=>g.id===k)?.[language]??L('未分类','Unclassified')}
function regionName(k){
 const r=regionDefinition(k),observed=regionIntel(k);
 return observed?.nickname??data?.presentation.locations?.find(x=>x.regionId===k)?.name[language]??data?.presentation.regionNames?.[k]?.[language]??(r?groupName(r.groupId)+' · '+r.sectorCode:(k?.startsWith('zone-')?L('战区 ','Zone ')+k.slice(5).toUpperCase():text(k)))
}
function regionCode(k){const r=regionDefinition(k);return r?.sectorCode??k}
function locateRegion(k){
 stopRehearsal();closeDialog();hudHidden=false;tab='world';selectedRegion=k;selectedMission=null;sectorVisible=true;focusMap=true;render()
}
function regionDirectory(filter='all'){
 if(!atlas?.renderer.map){notify(L('地图正在载入，请稍后重试。','Atlas is loading. Try again.'),true);return}
 const map=atlas.renderer.map,v=data.view;
 directoryFilter=filter;directoryPage=0;
 const groups=map.groups??[];
 const group=select([['',L('七大洲 / 四大洋 · 全部','All continents / oceans')],...groups.map(g=>[g.id,g[language]])],directoryGroup);
 const scope=select([['all',L('全部战区','All sectors')],['owned',L('我方领地','My faction')],['build',L('我方空置战区','Owned empty sectors')],['facility',L('已知设施','Known facilities')],['mission',L('可用任务','Available missions')]],directoryFilter);
 const query=input(directoryQuery);query.required=false;query.placeholder=L('昵称、战区编号或坐标','Nickname, sector code or ID');
 const list=E('div','directory-results'),count=E('span','muted'),pages=E('div','row directory-pagination');
 const occupied=new Set(v.ownedFacilities.map(f=>f.regionId)),missions=new Set(v.missions.map(m=>m.regionId));
 function update(reset=true){
  if(reset)directoryPage=0;
  directoryGroup=group.value;directoryFilter=scope.value;directoryQuery=query.value;
  const q=query.value.trim().toLocaleLowerCase(),own=r=>!!v.faction&&r?.level>0&&!r.stale&&r.ownerFactionId===v.faction.id;
  const found=map.regions.filter(r=>{
   if(group.value&&r.groupId!==group.value)return false;
   const intel=regionIntel(r.id);
   if(scope.value==='owned'&&!own(intel)||scope.value==='build'&&(!own(intel)||occupied.has(r.id))||scope.value==='facility'&&!intel?.facility&&!occupied.has(r.id)||scope.value==='mission'&&!missions.has(r.id))return false;
   return !q||[regionName(r.id),r.sectorCode,r.id,`${r.lat.toFixed(1)}, ${r.lon.toFixed(1)}`].some(x=>x.toLocaleLowerCase().includes(q))
  }).sort((a,b)=>Number(!own(regionIntel(a.id)))-Number(!own(regionIntel(b.id)))||a.sectorCode.localeCompare(b.sectorCode));
  const per=30,last=Math.max(0,Math.ceil(found.length/per)-1);directoryPage=Math.min(last,directoryPage);
  count.textContent=L('找到 ','Found ')+fmt(found.length)+L(' 个战区',' sectors');
  list.replaceChildren(...found.slice(directoryPage*per,(directoryPage+1)*per).map(r=>{
   const intel=regionIntel(r.id);
   return B(spread(E('div','directory-label',E('strong','',regionName(r.id)),small(groupName(r.groupId)+' · '+r.sectorCode)),
    chip(own(intel)?L('我方','Own'):!intel||intel.level===0?L('未知','Unknown'):intel.stale?L('陈旧','Stale'):intel.ownerFactionId===null?L('无主','Open'):L('已知','Known'))),()=>locateRegion(r.id),'directory-item')
  }));
  if(!found.length)list.append(empty(L('没有符合条件的战区','No matching sectors')));
  pages.replaceChildren(B('‹',()=>{directoryPage--;update(false)},'quiet',directoryPage===0),small(`${directoryPage+1} / ${last+1}`),B('›',()=>{directoryPage++;update(false)},'quiet',directoryPage===last))
 }
 group.addEventListener('change',()=>update());scope.addEventListener('change',()=>update());query.addEventListener('input',()=>update());
 showDialog(L('全球战区目录','Global sector directory'),E('div','directory',E('div','two',field(L('地理分区','Geographic group'),group),field(L('筛选','Filter'),scope)),field(L('查找','Search'),query),count,list,pages));
 update()
}
function taskName(m){const authored=data?.presentation.missionTitles?.[m.id]?.[language];if(authored)return authored+' · '+regionName(m.regionId);if(m.templateId==='personage-rescue')return L('关键人物营救','Personage rescue')+' · '+regionName(m.regionId);return m.target.kind==='contest'?L(m.target.side==='attack'?'进攻':'防御',m.target.side==='attack'?'Attack':'Defend')+' · '+regionName(m.regionId):m.target.kind==='recovery'?L('撤离与救援','Recovery')+' · '+regionName(m.regionId):m.templateId==='restricted-scout'?L('隐秘行动','Restricted operation'):L('关键地点行动','Site operation')+' · '+regionName(m.regionId)}
const isFinished=()=>data.view.status!=='active'||data.view.commander.status==='out';
function disposeAtlas(){atlas?.dispose();atlas=null}
async function openCampaign(r){resetDispatch();hudHidden=false;sectorVisible=true;taskVisible=true;markerMode='all';newsState=null;if($('#newsDialog').open)$('#newsDialog').close();stopRehearsal();flowDelta=null;disposeAtlas();launchDraft=null;data=r;syncDispatchFeed();tab='world';selectedMission=null;selectedRegion=null;focusMap=false;mobilePanel='detail';directoryGroup='';directoryQuery='';directoryPage=0;clockState=null;clockInitPending=true;await activateWorldClock();clockInitPending=false}
function localizedCallsign(actor){
 return callsignText(actor?.callsignParts,language)??data?.npcs?.[actor?.id]?.callsign?.[language]??actor?.callsign??actor?.id??'—'
}
function localizedName(actor){return data?.npcs?.[actor?.id]?.name?.[language]??actor?.name??actor?.id??'—'}
function callsignEditor(actor=null){
 const mode=select([['words',L('标准词库（双语）','Standard words (bilingual)')],['custom',L('自定义（仅本地）','Custom (local only)')]],actor&&!actor.callsignParts?'custom':'words');
 const aa=select(WORD_A.map(x=>[x.id,x[language]]),actor?.callsignParts?.a??'blue'),bb=select(WORD_B.map(x=>[x.id,x[language]]),actor?.callsignParts?.b??'pine');
 const custom=input(actor&&!actor.callsignParts?actor.callsign:'','text',80),preview=E('div','call-preview');
 const words=E('div','two',field(L('A · 修饰词','A · Modifier'),aa),field(L('B · 名词','B · Noun'),bb)),free=field(L('自定义代号','Custom callsign'),custom);
 function sync(){const isWords=mode.value==='words';words.hidden=!isWords;free.hidden=isWords;custom.disabled=isWords;custom.required=!isWords;preview.textContent=isWords?callsignText({a:aa.value,b:bb.value},language):custom.value||'—'}
 for(const x of [mode,aa,bb,custom])x.addEventListener('input',sync);
 mode.addEventListener('change',sync);sync();
 return {node:stack(field(L('代号方式','Callsign mode'),mode),words,free,preview,small(L('代号只用于展示；角色 ID 是永久锚点。','Callsigns are display labels; actor IDs are permanent anchors.'))),value:()=>mode.value==='words'?{callsign:callsignText({a:aa.value,b:bb.value}),callsignParts:{a:aa.value,b:bb.value}}:{callsign:custom.value.trim()}}
}
const heraldryPaths={
 shield:'M32 10L49 18V34Q49 46 32 55Q15 46 15 34V18Z M24 32L30 39 41 24',
 star:'M32 9L38 24 54 24 41 34 46 50 32 40 18 50 23 34 10 24 26 24Z',
 wing:'M32 45L8 20 25 25 32 36 39 25 56 20 32 45Z M13 33L25 38M51 33L39 38',
 eye:'M9 32Q32 7 55 32Q32 57 9 32Z M32 21A11 11 0 1 0 32 43A11 11 0 1 0 32 21Z',
 orbit:'M32 10A22 22 0 1 0 32 54A22 22 0 1 0 32 10Z M8 44L56 20M8 20L56 44M28 28H36V36H28Z',
 spire:'M32 8L48 49H16Z M32 8V54M16 49H48M26 33H38',
 leaf:'M32 54V12M32 40Q9 40 11 19Q30 19 32 40M32 31Q54 31 53 10Q34 10 32 31',
 compass:'M32 8L40 24 56 32 40 40 32 56 24 40 8 32 24 24Z M32 18V46M18 32H46',
 wave:'M8 23Q20 11 32 23T56 23M8 32Q20 20 32 32T56 32M8 41Q20 29 32 41T56 41',
 chevron:'M12 42L32 18 52 42M12 52L32 28 52 52',
 sun:'M32 18A14 14 0 1 0 32 46A14 14 0 1 0 32 18Z M32 5V13M32 51V59M5 32H13M51 32H59M13 13L19 19M45 45L51 51M51 13L45 19M19 45L13 51',
 crown:'M11 20L21 33 32 13 43 33 53 20 49 47H15Z M15 52H49'
};
function factionEmblem(identity,cls='faction-emblem'){
 const emblem=identity?.emblem??{kind:'preset',id:'shield'};
 const color=paletteColor(identity?.colorId)??'#8cbfb3';
 if(emblem.kind==='png'){const img=E('img',cls);img.src=emblem.data;img.alt=L('派系徽标','Faction emblem');return img}
 const mark=svg('svg',{viewBox:'0 0 64 64',class:cls,'aria-hidden':'true'});
 mark.append(svg('path',{d:'M32 2 59 17V47L32 62 5 47V17Z',stroke:color,'stroke-width':1.5,fill:'#102125'}),
 svg('path',{d:heraldryPaths[emblem.id]??heraldryPaths.shield,stroke:color,'stroke-width':2,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'}));return mark
}
function palettePicker(value='azure'){
 const el=select(PALETTE.map(x=>[x.id,x[language]+' · '+x.hex.toUpperCase()]),value);
 const swatches=E('div','palette-swatches');
 function redraw(){swatches.replaceChildren(...PALETTE.map(c=>{const b=E('button','color-swatch'+(c.id===el.value?' active':''));b.type='button';b.title=c[language]+' '+c.hex;b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(c.id===el.value));const sw=svg('svg',{viewBox:'0 0 24 24','aria-hidden':'true'});sw.append(svg('rect',{x:2,y:2,width:20,height:20,fill:c.hex}));b.append(sw);b.addEventListener('click',()=>{el.value=c.id;el.dispatchEvent(new Event('change'))});return b}))}
 el.addEventListener('change',redraw);redraw();
 return {node:stack(el,swatches),select:el,value:()=>el.value}
}
function identityEditor(initial){
 const palette=palettePicker(initial?.colorId??'azure'),presets=select(EMBLEMS.map(x=>[x.id,x[language]]),initial?.emblem?.id??'shield'),mode=select([['preset',L('标准徽标','Standard emblem')],['png',L('上传图片','Upload image')]],initial?.emblem?.kind??'preset');
 const file=E('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.setAttribute('aria-label',L('选择徽标图片','Choose emblem image'));
 const presetGrid=E('div','emblem-grid'),upload=field(L('PNG / JPG / WebP（自动转换为 PNG）','PNG / JPG / WebP (converted to PNG)'),file),presetField=stack(field(L('徽标图案','Emblem pattern'),presets),presetGrid),preview=E('div','emblem-preview'),message=E('p','muted');
 let png=initial?.emblem?.kind==='png'?initial.emblem.data:null,working=false;
 const value=()=>{if(working||mode.value==='png'&&!png)return null;return {colorId:palette.value(),emblem:mode.value==='png'?{kind:'png',data:png}:{kind:'preset',id:presets.value}}};
 function sync(){upload.hidden=mode.value!=='png';presetField.hidden=mode.value!=='preset';preview.replaceChildren(factionEmblem(value()??{colorId:palette.value(),emblem:{kind:'preset',id:presets.value}},'emblem-large'));
  presetGrid.replaceChildren(...EMBLEMS.map(p=>{const b=B(stack(factionEmblem({colorId:palette.value(),emblem:{kind:'preset',id:p.id}},'emblem-choice-icon'),small(p[language])),()=>{presets.value=p.id;sync()},'emblem-choice'+(p.id===presets.value?' active':''));b.setAttribute('aria-pressed',String(p.id===presets.value));return b}))
 }
 for(const el of [palette.select,presets,mode])el.addEventListener('change',sync);
 file.addEventListener('change',async()=>{
  const f=file.files?.[0];if(!f)return;working=true;png=null;message.textContent=L('正在处理徽标…','Preparing emblem…');
  try{
   if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>4*1024*1024)throw Error(L('请选择 4 MB 以内的 PNG、JPG 或 WebP。','Choose a PNG, JPG or WebP under 4 MB.'));
   const image=await createImageBitmap(f);
   if(image.width>4096||image.height>4096){image.close();throw Error(L('图像尺寸过大','Image dimensions too large'))}
   const canvas=document.createElement('canvas');canvas.width=canvas.height=96;const ctx=canvas.getContext('2d');
   const scale=Math.min(96/image.width,96/image.height),w=image.width*scale,h=image.height*scale;
   ctx.drawImage(image,(96-w)/2,(96-h)/2,w,h);image.close();png=canvas.toDataURL('image/png');
   if(png.length>43714){const smallCanvas=document.createElement('canvas');smallCanvas.width=smallCanvas.height=64;smallCanvas.getContext('2d').drawImage(canvas,0,0,64,64);png=smallCanvas.toDataURL('image/png')}
   if(png.length>43714){png=null;throw Error(L('徽标压缩后仍过大，请选择简单图案。','Emblem remains too large; use a simpler image.'))}
   message.textContent=L('徽标准备完成','Emblem ready')
  }catch(e){message.textContent=e.message;png=null}finally{working=false;sync()}
 });
 sync();return {node:stack(stack(small(L('标准派系颜色','Standard faction color')),palette.node),field(L('徽标来源','Emblem source'),mode),presetField,upload,preview,message),value}
}
function factionIdentityDialog(){
 const f=data.view.faction;if(!f)return;
 const editor=identityEditor(f.identity);
 showDialog(L('派系旗帜与识别色','Faction insignia & color'),form([editor.node],L('应用派系识别','Apply faction identity'),()=>{const v=editor.value();if(v)command('faction.set_identity',{identity:v});else notify(L('请完成徽标选择','Complete the emblem selection'),true)}))
}
function npcDossier(actor){
 const n=data.npcs?.[actor.id];
 showDialog(L('指挥官档案','Commander dossier'),stack(E('div','profile-head',factionEmblem({colorId:'teal',emblem:{kind:'preset',id:n?.portrait??'shield'}},'emblem-large'),E('div','fill',E('h2','',localizedCallsign(actor)),small(localizedName(actor)),small('NPC / '+actor.id))),n?.tags?.length?row(n.tags.map(t=>chip(t[language]))):null,
 n?stack(...Object.values(n.attributes).filter(x=>x.value[language]).map(x=>spread(small(x.label[language]),x.value[language])),n.biography[language]?E('p','story-copy',n.biography[language]):empty(L('档案待补充','Biography not yet authored'))):empty(L('此角色尚无详细资料','No extended record for this actor'))))
}
function personageStatus(p){return p.status==='active'?L('在任','Active'):p.status==='captured'?L('被俘','Captured'):L('失联','Missing')}
function personageDialog(p,rescue=false){
 const v=data.view,own=v.faction?.id;
 const permitted=[own,...partners(true).map(f=>f.id)];
 const options=(data.presentation.locations??[]).filter(x=>{const r=regionIntel(x.regionId);return r?.level>0&&!r.stale&&(rescue?r.ownerFactionId===own:permitted.includes(r.ownerFactionId))&&x.id!==p.siteId});
 const site=select(options.map(x=>[x.id,x.name[language]+' · '+nameOf(regionIntel(x.regionId)?.ownerFactionId)]));
 const f=form([field(L('安全目的地','Safe destination'),site),small(rescue?L('通过派系提案发布营救任务，取得有效胜利后返回安全地点。','A faction proposal publishes a rescue mission. A valid victory returns the personage to safety.'):L('跨势力转移需要双方批准，效果随归属变更。','A cross-faction transfer requires both sides to approve; benefits follow affiliation.'))],L('提交提案','Submit proposal'),()=>{
  const x=options.find(x=>x.id===site.value);if(!x)return;
  rescue?propose('personage.rescue',{factionId:own,personageId:p.id,destinationSiteId:x.id,missionId:uid()}):propose('personage.transfer',{factionId:own,personageId:p.id,destinationFactionId:regionIntel(x.regionId).ownerFactionId,siteId:x.id})
 });
 showDialog(rescue?L('关键人物营救','Rescue personage'):L('关键人物转移','Transfer personage'),formAvailable(f,options.length>0&&!isFinished()))
}
function activityName(x){
 return ({recon:L('侦察','Reconnaissance'),patrol:L('巡逻','Patrol'),logistics:L('后勤整备','Logistics readiness'),training:L('战备训练','Readiness training'),battle:L('任务结算','Mission settled')})[x.kind]??x.kind
}
function activityText(x){
 return activityName(x)+(x.kind==='battle'?' · '+(data?.presentation.missionTitles?.[x.missionId]?.[language]??x.missionId)+' · '+label(x.outcome):'')+' · '+regionName(x.regionId)
}
function commanderRosterDialog(){
 const v=data.view,query=input(''),group=select([['all',L('全部可合作势力','All cooperative factions')],...v.governance.directory.filter(g=>g.campRelation==='cooperative').map(g=>[g.id,g.name])]),list=E('div','stack directory-results');
 query.required=false;query.placeholder=L('姓名、代号、ID','Name, callsign or ID');
 const redraw=()=>{
  const q=query.value.trim().toLowerCase(),rows=(v.commanderRoster??[]).filter(a=>(group.value==='all'||a.factionId===group.value)&&(!q||[a.id,localizedName(a),localizedCallsign(a)].some(x=>String(x).toLowerCase().includes(q))));
  const persons=(v.personages??[]).filter(p=>(group.value==='all'||p.factionId===group.value)&&(!q||[p.id,p.name[language]].some(x=>x.toLowerCase().includes(q))));
  const activities=new Map((data.view.alliedActivity??[]).map(x=>[x.actorId,x]));
  list.replaceChildren(heading(L('固定及通用指挥官','Commanders')+' · '+rows.length),...(rows.length?rows.map(a=>spread(E('div','fill',E('strong','',localizedName(a)),small(localizedCallsign(a)+' · '+nameOf(a.factionId)+' · '+label(a.rankId)),activities.has(a.id)?small(L('本周期：','This cycle: ')+activityText(activities.get(a.id))):null),B(L('档案','Dossier'),()=>npcDossier(a),'quiet'))):[empty(L('没有匹配的指挥官','No matching commanders'))]),heading(L('关键人物','Personages')+' · '+persons.length),...persons.map(p=>E('div','chamber',spread(E('strong','',p.name[language]),chip(personageStatus(p))),small(nameOf(p.factionId)+' · '+p.role[language]+' · '+regionName(p.regionId)),p.biography[language],p.effects.facilityIncomeBps?small(L('设施收入 +','Facility income +')+p.effects.facilityIncomeBps/100+'%'):null,p.effects.simulationCapacity?small(L('模拟容量 +','Simulation capacity +')+p.effects.simulationCapacity):null,p.holderFactionId?small(L('控制方：','Held by: ')+nameOf(p.holderFactionId)):null,row(B(L('定位','Locate'),()=>{closeDialog();locateRegion(p.regionId)},'quiet'),p.factionId===v.faction?.id&&!isFinished()?(p.status==='active'?B(L('提议转移','Propose transfer'),()=>personageDialog(p),'quiet'):p.rescue?chip(L('营救任务已发布','Rescue published')):B(L('提议营救','Propose rescue'),()=>personageDialog(p,true),'primary')):null))))
 };
 group.addEventListener('change',redraw);query.addEventListener('input',redraw);redraw();
 showDialog(L('指挥官与关键人物','Commanders & personages'),stack(v.alliedActivity?small(L('本周期可见自主活动：','Visible autonomous activities this cycle: ')+v.alliedActivity.length+' · '+L('战报是已结算结果，不代表正在运行独立 RTS。','Settled operations are not live RTS sessions.')):null,row(field(L('势力','Faction'),group),field(L('搜索','Search'),query)),list))
}

function profileForm(){
 const name=input(''),editor=callsignEditor();name.placeholder=L('玩家显示名称','Display name');
 showDialog(L('新建本地档案','Create local profile'),form([field(L('显示名称','Display name'),name),editor.node],L('保存档案','Save profile'),()=>perform('/api/users',{id:uid(),name:name.value,...editor.value()},async u=>{library=await api('/api/library');if(launchDraft)launchDraft.userId=u.id})))
}
function tacticalBackends(){return library?.tacticalBackends??[]}
function tacticalStatus(backendId){return data?.tactical?.[backendId]}
function activeTactical(){
 const b=data?.view.activeBattles.find(b=>b.request.source==='external');
 return b?tacticalStatus(b.request.execution?.backendId??'vera20k'):null
}
function tacticalName(id){return tacticalBackends().find(x=>x.id===id)?.label??id}
function tacticalSettingsPanel(){
 const backends=tacticalBackends();
 if(!backends.length)return empty(L('没有安装外部战术环境。战略战役仍可使用现有模拟功能。','No external tactical environment installed. Strategic campaigns retain the simulation path.'));
 return stack(small(L('安装路径与战术偏好属于本机，不写入剧本。战术速度与战略时钟相互独立。','Installation paths and tactical preferences are local, not scenario data. Tactical speed is independent of the strategic clock.')),
  ...backends.map(b=>{
   const inputs=b.fields.map(f=>{
    const current=b.settings[f.key]??f.default??'';
    const control=f.type==='select'?select(f.options.map(x=>[String(x),String(x)]),String(current)):f.type==='choice'?select(f.options.map(x=>[x.value,x.label[language]]),String(current)):input(current,'text',2048);
    if(f.type==='path')control.required=false;
    return {f,control,node:field(f.label[language],control)}
   });
   const settings=()=>Object.fromEntries(inputs.map(({f,control})=>[f.key,f.type==='select'?Number(control.value):control.value.trim()]));
   const path='/api/tactical/'+b.id;
   const saved=async r=>{b.settings=r;delete tacticalProbes[b.id];library=await api('/api/library')};
   const report=tacticalProbes[b.id];
   return E('div','chamber',spread(E('strong','',b.label+' '+b.version),chip(b.configured?L('已配置','Configured'):L('未配置','Not configured'))),
    ...inputs.map(x=>x.node),
    small(L('速度使用战术游戏的选项索引。兼容性检查探测原版；剧本 Mod 在实际部署时另行检查。','Speed is the tactical game option index. Compatibility probe checks stock; scenario Mods are checked during deployment.')),
    row(B(L('保存配置','Save profile'),()=>perform(path+'/settings',settings(),saved),'primary'),
     B(L('保存并检查兼容性','Save & probe'),()=>perform(path+'/settings',settings(),async r=>{await saved(r);tacticalProbes[b.id]=await api(path+'/probe',{})}))),
    report?E('div','notice-block',E('strong','',L('兼容性探测通过（并非实机对局通过）','Compatibility probe passed (not a match test)')),small(report.version??''),report.bindings?small(L('可用军备：','Available sides: ')+report.bindings.join(' / ')):null,report.teamSeats!==undefined?small(report.teamSeats?L('至少三个可用颜色，可准备组队席位','Three distinct colors available for team seats'):L('颜色不足，不能组队','Not enough colors for a team match')):null):null)
  }))
}
function frontHome(){
 const latest=library.saves.find(s=>s.compatible&&s.status==='active');
 const enter=(key)=>{libraryPage=key;render()};
 const nav=E('nav','home-actions',
  latest?B(E('div','home-action-label',E('strong','',L('继续战役','Resume campaign')),small(latest.name+' · '+L('周期 ','Cycle ')+latest.tick)),()=>perform('/api/load',{id:latest.id},openCampaign),'home-resume'):null,
  B(E('div','home-action-label',E('strong','',L('开始游戏','New campaign')),small(L('建立新的战略指挥网络','Establish a new strategic command'))),()=>enter('start'),'home-new'),
  B(L('载入战役','Load campaign'),()=>enter('load'),'quiet'),
  B(L('战争史册','War chronicle'),()=>enter('history'),'quiet'),
  B(L('战术环境','Tactical environments'),()=>enter('tactical'),'quiet'),
  B(L('设置','Settings'),()=>enter('settings'),'quiet'));
 const logo=E('div','home-brand',E('div','home-kicker','WORLD DOMINATION TOUR / STRATEGIC COMMAND'),E('h1','home-logo','OPENWDT-X'),E('div','home-subtitle',L('世界仍在运转。','The world never stands still.')));
 app.replaceChildren(E('section','home-stage',E('div','home-console',logo,nav,E('div','home-foot',small(L('本地离线指挥网络','LOCAL OFFLINE COMMAND NETWORK')),small(RELEASE)))))
}
function renderLibrary(){
 if(!library){app.replaceChildren(E('section','loading',L('正在读取战役档案…','Loading campaigns…')));return}
 if(libraryPage==='home'){frontHome();return}
 const publicPacks=library.packages.filter(p=>p.edition!=='development');
 const choices=(showDevelopment||!publicPacks.length?library.packages:publicPacks).slice().sort((a,b)=>(a.edition==='tutorial'?0:a.edition==='official'?1:a.edition==='community'?2:3)-(b.edition==='tutorial'?0:b.edition==='official'?1:b.edition==='community'?2:3)||a.id.localeCompare(b.id));
 const pack=select(choices.map(p=>[p.id,p.title[language]])),profile=select(library.users.map(u=>[u.id,u.name+' / '+localizedCallsign(u)])),saveName=input(choices[0]?.title[language]??L('新战役','New campaign'), 'text',80);
 const dev=E('input');dev.type='checkbox';dev.checked=showDevelopment;dev.addEventListener('change',()=>{showDevelopment=dev.checked;launchDraft=null;render()});
 const devToggle=DEBUG?E('label','check',dev,L('显示开发测试剧本','Show development packages')):null;
 const movePack=delta=>{const n=choices.length;if(n>1){pack.selectedIndex=(pack.selectedIndex+delta+n)%n;launchDraft=null;saveName.value=choices[pack.selectedIndex].title[language];updatePreview();remember()}};
 const prevPack=B('‹',()=>movePack(-1),'quiet',choices.length<2),nextPack=B('›',()=>movePack(1),'quiet',choices.length<2);
 prevPack.setAttribute('aria-label',L('上一个剧本','Previous package'));nextPack.setAttribute('aria-label',L('下一个剧本','Next package'));
 const preview=E('div','package-preview'),settings=E('div','stack launch-settings');
 let readLaunch=()=>undefined;
 if(launchDraft&&choices.some(p=>p.id===launchDraft.packageId)){pack.value=launchDraft.packageId;profile.value=launchDraft.userId;saveName.value=launchDraft.name}
 function updatePreview(){
  const p=library.packages.find(x=>x.id===pack.value),o=p?.launchOptions;
  preview.replaceChildren(E('span','eyebrow',p?.edition==='tutorial'?L('推荐先玩 · 基础训练','RECOMMENDED FIRST · BASIC TRAINING'):p?.edition==='official'?L('项目正式剧本 · 非官方同人','PROJECT CAMPAIGN · UNOFFICIAL FAN WORK'):p?.edition==='community'?L('社区剧本','COMMUNITY PACKAGE'):L('开发测试包','DEVELOPMENT PACKAGE')),E('h2','',p?.title[language]??L('无可用剧本','No package')),E('p','',p?.description[language]??''),small(p?'PACKAGE '+p.version:''));
  settings.replaceChildren();readLaunch=()=>undefined;
  if(!o){if(p?.edition==='tutorial')settings.append(small(L('固定教学参数 · 两个阵营 · 不需要调整难度或强度。','Fixed training settings · two camps · no difficulty or strength configuration.')));return}
  const previous=launchDraft?.packageId===p.id?launchDraft.launch:null;
  const difficulty=select(Object.entries(o.difficulties).map(([k,d])=>[k,d.title[language]+' · ×'+d.humanContributionMultiplier]),previous?.difficultyId??o.defaultDifficulty);
  const seed=numeric(previous?.seed??o.defaultSeed,0,4294967295);
  const strength=o.camps.map(c=>{
   const n=numeric(previous?.strengthByCamp[c.id]??o.strength.default,o.strength.min,o.strength.max);n.step=o.strength.step;
   return [c.id,field(c.name+' (%)',n),n]
  });
  readLaunch=()=>({difficultyId:difficulty.value,seed:Number(seed.value),strengthByCamp:Object.fromEntries(strength.map(([k,_,n])=>[k,Number(n.value)]))});
  settings.replaceChildren(line(),E('div','eyebrow',L('开局配置','CAMPAIGN CONFIGURATION')),field(L('难度 / 真人战争贡献','Difficulty / human contribution'),difficulty),field(L('导演随机种子','Director seed'),seed),small(L('阵营强度仅调整初始派系的 BOT 模拟权重，不修改领土、个人资产或任务奖励。','Camp strength scales initial factions’ BOT simulation weights, not territory, personal assets or mission rewards.')), ...strength.map(x=>x[1]));
 }
 pack.addEventListener('change',()=>{launchDraft=null;saveName.value=choices[pack.selectedIndex]?.title[language]??'';updatePreview();remember()});updatePreview();
 function remember(){launchDraft={packageId:pack.value,userId:profile.value,name:saveName.value,launch:readLaunch()??null}}
 const create=form([preview,devToggle,row(prevPack,field(L('战役数据包','Campaign package'),pack),nextPack),field(L('本地玩家档案','Local user profile'),profile),B(L('新建档案','New profile'),()=>{remember();profileForm()},'quiet'),field(L('存档名称','Save name'),saveName),settings],L('开始新战役','Start campaign'),()=>{
  remember();const launch=readLaunch();
  perform('/api/campaigns',{id:uid(),name:saveName.value,userId:profile.value,packageId:pack.value,...(launch?{launch}:{})},openCampaign)
 });
 create.addEventListener('input',remember);create.addEventListener('change',remember);create.querySelector('button[type=submit]').disabled=!library.users.length||!choices.length||busy;
 const saved=library.saves.map(s=>E('div','save-row',spread(E('div','fill',E('h3','',s.name),small(s.compatible?L('周期 ','Cycle ')+s.tick+' · '+label(s.status):L('存档无法加载','Save unavailable'))),row(B(L('历史回顾','Review'),()=>openReview(s.id),'quiet',!s.compatible),libraryPage==='history'?null:B(L('继续','Continue'),()=>perform('/api/load',{id:s.id},openCampaign),'',!s.compatible))),small(s.updatedAt?new Date(s.updatedAt).toLocaleString(language):''),small('PACKAGE '+(s.packageVersion??'—')),s.launch?small(L('难度 ','Difficulty ')+(library.packages.find(p=>p.id===s.packageId)?.launchOptions?.difficulties?.[s.launch.difficultyId]?.title[language]??s.launch.difficultyId)+' · '+L('种子 ','Seed ')+s.launch.seed):null));
 const menu=[['start',L('开始游戏','Start game')],['load',L('载入游戏','Load game')],['history',L('战争史册','War chronicle')],['tactical',L('战术环境','Tactical environments')],['settings',L('设置','Settings')]];
 const nav=E('nav','front-nav-buttons',menu.map(([k,t],i)=>B(spread(E('span','mono',String(i+1).padStart(2,'0')),E('strong','fill',t),E('span','','›')),()=>{libraryPage=k;render()},libraryPage===k?'active':'quiet')));
 const left=E('aside','front-navigation',B(L('‹ 返回主界面','‹ Back to title'),()=>{libraryPage='home';render()},'quiet front-back'),E('div','eyebrow','WORLD DOMINATION TOUR / X'),E('h1','front-logo','OPENWDT-X'),E('p','muted',L('一颗星球，无数战斗，一段共同历史。','One world. Countless battles. One shared history.')),nav,E('div','front-account',E('i','signal'),E('div','',E('strong','',L('本地指挥网络','Local command network')),small(L('独立档案 · 离线作战','Independent profiles · Offline campaign')))));
 let content;
 if(libraryPage==='tactical'){
  content=panel(L('战术环境','Tactical environments'),tacticalSettingsPanel());
 }else if(libraryPage==='settings'){
  content=panel(L('本机运行设置','Local runtime'),stack(E('div','chamber',E('strong','',L('世界实时推进','Real-time world')),small(L('正式战役标准速度每30秒处理一次经济与设施周期；BOT 战果按独立时间间隔结算。暂停、1×、2×、4×在战役中切换。退出至主菜单停止计时。教学保留引导步骤。','Campaign logistics run every 30 seconds at 1×; BOT outcomes arrive on separate intervals. Pause/1×/2×/4× in campaign. Returning to the title pauses time. Guided training retains its authored steps.'))),line(),B(L('切换语言','Change language'),()=>$('#language').click(),'quiet')))

 }else if(libraryPage==='load'||libraryPage==='history'){
  content=panel(libraryPage==='history'?L('历史回顾','War chronicle'):L('载入战役','Load campaign'),stack(small(libraryPage==='history'?L('只读回顾，不改变存档。','Read-only review; no save mutation.'):L('继续之前的独立战役。','Resume an independent saved campaign.')),saved.length?saved:empty(L('尚无存档','No saves yet')),B(L('刷新','Refresh'),refresh,'quiet')))
 }else{
  content=E('section','front-content',E('div','eyebrow','01 / LOCAL CAMPAIGN'),E('h2','front-title',L('建立你的指挥网络','Establish your command network')),E('p','muted',L('选择离线剧本。战术后端由剧本声明，并由本机环境提供。','Select an offline campaign. Tactical backends are declared by content and provided by the local environment.')),panel(L('离线战役','Offline campaign'),create),E('div','front-network',E('strong','',L('在线战役','Online campaign')),small(L('公共多人服务尚未开放','Public multiplayer is not available'))))
 }
 app.replaceChildren(E('div','front-layout',left,E('section','front-content',content)))

}
function commanderEmblem(){
 const mark=svg('svg',{viewBox:'0 0 48 48',class:'commander-emblem','aria-hidden':'true'});
 mark.append(svg('path',{d:'M24 3 43 14v20L24 45 5 34V14Z M15 20l-5-7-3 8 7 6m19-7 5-7 3 8-7 6M15 24q9-9 18 0v7H15zM15 31l-5 5m11-5v7m6-7v7m6-7 5 5',fill:'none',stroke:'currentColor','stroke-width':1.35}));return mark
}
function commanderPanel(){
 const v=data.view,a=v.commander;
 return E('div','panel commander',E('div','eyebrow','COMMANDER / '+a.id.toUpperCase()),E('div','profile-head',v.faction?.identity?factionEmblem(v.faction.identity):commanderEmblem(),E('div','fill',E('div','command-name',localizedCallsign(a)),small(a.name+' · '+label(a.rankId)))),E('div','divider'),E('div','stack',spread(small(L('所属派系','Faction')),E('strong','',v.faction?.name??L('无派系','Unaffiliated'))),spread(small(L('身份','Status')),chip(label(a.status))),E('div','metrics',metric(L('个人资金','Personal funds'),fmt(a.funds)),metric(L('代理编制','Proxy slots'),a.proxies.length+'/'+a.proxyCapacity)),spread(small(L('军衔经验','Experience')),E('span','mono',fmt(a.experience))),v.faction?metric(L('派系金库','Faction treasury'),fmt(v.faction.funds)):null,B(L('身份与归属','Identity & affiliation'),identityDialog,'quiet')))
}
function identityDialog(){
 const v=data.view,a=v.commander,name=input(a.name),editor=callsignEditor(a);
 const content=stack(form([field(L('显示名称','Display name'),name),editor.node],L('修改本场身份','Update campaign identity'),()=>command('actor.rename',{name:name.value,...editor.value()})),line(),
 a.status==='awaiting'?E('p','amber',L('待援截止周期：','Recovery deadline: ')+a.recoveryUntil):null,
 ...a.invitations.map(o=>E('div','chamber',E('h3','',nameOf(o.factionId)),small(label(o.kind)+' · '+L('截止 ','Until ')+o.expiresAt+' · '+(o.ready?L('可接受','Ready'):L('需先完成救援','Rescue required'))),row(B(L('接受','Accept'),()=>command('invitation.accept',{invitationId:o.id}),'primary',!o.ready||isFinished()),B(L('拒绝','Decline'),()=>command('invitation.decline',{invitationId:o.id}),'quiet',isFinished())))),
 v.faction?B(L('离开派系','Leave faction'),()=>confirmAction(L('离开后将失去本派系任务和授权。是否继续？','Leave and lose current faction access?'),()=>command('actor.leave')),'danger',isFinished()):null,
 !v.faction&&a.status==='normal'?B(L('创建派系','Found faction'),foundDialog,'quiet',isFinished()):null);
 showDialog(L('身份与归属','Identity & affiliation'),content)
}
function foundDialog(){
 const name=input(''),camp=input(''),arsenal=select(data.view.policy.arsenals.map(k=>[k,itemName(k)])),editor=identityEditor(null);
 showDialog(L('建立新派系','Found faction'),stack(small(L('创建成本：','Creation cost: ')+fmt(data.view.policy.creation.cost)),form([field(L('派系名称','Faction name'),name),field(L('阵营名称','Camp name'),camp),field(L('基础军备','Arsenal'),arsenal),editor.node],L('创建','Found'),()=>{const identity=editor.value();if(!identity){notify(L('请完成徽标选择','Complete the emblem selection'),true);return}command('faction.create',{factionId:uid(),name:name.value,campId:uid(),campName:camp.value,color:paletteColor(identity.colorId),arsenalId:arsenal.value,identity})})))
}
function confirmAction(message,fn){showDialog(L('确认操作','Confirm action'),stack(E('p','',message),row(B(L('取消','Cancel'),backDialog,'quiet'),B(L('确认','Confirm'),fn,'primary'))),{kind:'confirm'})}
function worldBar(){
 const v=data.view;
 if(!data.tutorial&&(v.realtime||clockState?.hold!=='legacy-deployment'&&!v.activeBattles.length)){
  const controls=E('div','speed-controls',[0,1,2,4].map(n=>{
   const b=B(n===0?'Ⅱ':n+'×',()=>setWorldSpeed(n),clockState?.speed===n?'speed-active':'quiet',isFinished());
   b.title=n===0?L('暂停世界时间','Pause world time'):L('世界速度 ','World speed ')+n+'×';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(clockState?.speed===n));return b
  }));
  const status=E('div','clock-status');status.id='realtimeStatus';
  const elapsed=E('div','cycle mono realtime-elapsed','00:00:00');elapsed.id='realtimeElapsed';
  return E('div','worldbar realtime-bar',E('div','clock-main',elapsed,E('div','fill',E('div','eyebrow',L('世界时间','WORLD TIME')),status)),controls)
 }
 const blocked=v.paused||isFinished()||v.activeBattles.length>0;
 const rate=select(REHEARSAL_SECONDS.map(n=>[String(n),n+'s']),String(rehearsalSeconds));
 rate.setAttribute('aria-label',L('演习推进间隔','Rehearsal interval'));rate.addEventListener('change',()=>{rehearsalSeconds=Number(rate.value);rehearsalDue=0;updateClock()});
 const status=E('div','clock-status',clockLabel(clockBlock()));status.id='rehearsalStatus';
 const auto=B(rehearsalEnabled?L('停止快进','Stop rehearsal'):L('演习快进','Rehearsal'),toggleRehearsal,rehearsalEnabled?'rehearsal-on':'quiet',!rehearsalEnabled&&blocked);auto.id='rehearsalButton';
 return E('div','worldbar',E('div','clock-main',E('div','cycle mono',String(v.tick).padStart(3,'0')),E('div','fill',E('div','eyebrow',L('世界周期','WORLD CYCLE')),status)),
  row(B(v.paused?L('恢复','Resume'):L('暂停','Pause'),()=>command(v.paused?'local.resume':'local.pause'),'quiet',isFinished()||v.activeBattles.some(b=>b.request.source==='external')),
   B(L('推进一周期','Advance one cycle'),()=>command('world.wait'),'primary',blocked),
   data.tutorial?null:auto,data.tutorial?null:rate))
}
const ns='http://www.w3.org/2000/svg';
function svg(tag,attrs={},value=null){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(value!==null)n.textContent=value;return n}
async function atlasRequest(path,signal,campaignId){
 const res=await fetch(path+'?campaignId='+encodeURIComponent(campaignId),{headers:{'X-OWDT-Token':token},signal});
 if(!res.ok)throw new Error(L('地图资源暂不可用','Atlas resource unavailable'));
 return res.json()
}
function chooseRegion(k){stopRehearsal();hudHidden=false;sectorVisible=true;tab='world';selectedRegion=k;selectedMission=null;render()}
function earthMapView(){
 if(!atlas){
  const controller=new AtlasController({request:atlasRequest,onSelect:chooseRegion,onError:e=>notify(e.message,true)});
  atlas=controller;
  controller.open(data.save.id,data.presentation).then(()=>{if(atlas===controller&&controller.renderer.map)render()})
 }
 atlas.update(data,selectedRegion,focusMap,markerMode,language);focusMap=false;
 const controls=row(B('−',()=>atlas.zoomBy(1/1.5),'quiet'),B('+',()=>atlas.zoomBy(1.5),'quiet'),B(L('全图','Fit'),()=>atlas.fit(),'quiet'),B(L('定位','Focus'),()=>atlas.focus(selectedRegion),'quiet',!selectedRegion),B(L('网格','Grid'),()=>atlas.grid(),'quiet'),markerModeControl(),B(L('战区目录','Sector directory'),()=>regionDirectory(),'primary',!atlas.renderer.map),B(hudHidden?L('显示面板','Show HUD'):L('隐藏面板','Hide HUD'),()=>{hudHidden=!hudHidden;if(hudHidden){tab='world';closeDispatchDrawer()}render()},'quiet'),atlas.status);
 return E('section','hud-map atlas-map',atlas.host,E('div','atlas-tools',controls),E('div','map-legend',...[[L('已知控制','Known owner'),'known'],[L('未知','Unknown'),'unknown'],[L('无主','Unowned'),'unowned'],[L('任务','Mission'),'objective'],[L('陈旧情报','Stale intel'),'stale']].map(([t,c])=>E('span','',E('i','swatch '+c),t)),E('span','',E('i','facility-swatch','F'),L('设施','Facility')),E('span','',E('i','facility-swatch','◆'),L('已知关键城市','Known city')),E('span','',E('i','facility-swatch','▶'),L('己方行动','Own activity')),small(L('滚轮缩放 · 拖拽平移','Scroll to zoom · Drag to pan'))))
}
function mapView(){
 if(data.presentation.atlasId==='earth')return earthMapView();
 const v=data.view,layout=data.presentation.layout,coords=Object.values(layout),xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]),minX=Math.min(...xs),minY=Math.min(...ys),maxX=Math.max(...xs),maxY=Math.max(...ys);
 const unit=115,pad=68,W=(maxX-minX)*unit+pad*2,H=(maxY-minY)*unit+pad*2;
 const pos=k=>[(layout[k][0]-minX)*unit+pad,(layout[k][1]-minY)*unit+pad];
 const map=svg('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':L('战区拓扑图','Regional topology')});
 const regions=new Map(v.regions.map(r=>[r.regionId,r]));const factions=new Map(v.governance.directory.map(f=>[f.id,f]));
 const grid=svg('g',{stroke:'#2b404a','stroke-width':1});
 for(const r of data.map.regions)for(const n of r.neighbors)if(r.id<n){const [x,y]=pos(r.id),[X,Y]=pos(n);grid.append(svg('line',{x1:x,y1:y,x2:X,y2:Y,'stroke-dasharray':'4 4'}))}map.append(grid);
 for(const r of data.map.regions){
  const o=regions.get(r.id),[x,y]=pos(r.id),known=o.level>0,owned=known&&o.ownerFactionId!==null,c=factions.get(o.ownerFactionId)?.campColor??'#77888e',objective=data.presentation.objectives.includes(r.id),selected=r.id===selectedRegion;
  const fill=known?(owned?c:'#646858'):'#27353d';
  const g=svg('g',{class:'map-region',tabindex:0,role:'button','aria-label':regionName(r.id)+' '+(known?o.ownerFactionId===null?L('无主','Unowned'):nameOf(o.ownerFactionId):L('未知','Unknown'))});
  const points=Array.from({length:6},(_,i)=>{const a=(i*60-30)*Math.PI/180;return `${x+49*Math.cos(a)},${y+49*Math.sin(a)}`}).join(' ');
  g.append(svg('polygon',{points,fill,'fill-opacity':known?0.64:0.65,stroke:selected?'#e3eee9':objective?'#d2ae72':known?c:'#48606a','stroke-width':selected?3:objective?2:1.3,...(o.stale?{'stroke-dasharray':'6 4'}:{})}));
  g.append(svg('text',{x,y:y-6,'text-anchor':'middle',fill:'#f0f4f2','font-size':17,'font-weight':650},r.id.startsWith('zone-')?r.id.slice(5).toUpperCase():r.id.slice(0,8)));
  g.append(svg('text',{x,y:y+12,'text-anchor':'middle',fill:'#d3dfe1','font-size':10},known?o.ownerFactionId===null?'OPEN':o.ownerFactionId.slice(0,12).toUpperCase():'UNKNOWN'));
  const ms=v.missions.filter(m=>m.regionId===r.id);
  if(ms.length)g.append(svg('circle',{cx:x+38,cy:y-35,r:10,fill:'#d2ae72',stroke:'#14232b','stroke-width':2}),svg('text',{x:x+38,y:y-31,'text-anchor':'middle','font-size':10,fill:'#15242c','font-weight':700},ms.length));
  if(o.facility)g.append(svg('rect',{x:x-5,y:y+24,width:10,height:7,rx:1,fill:'#d4e0de'}));
  if(o.contest)g.append(svg('line',{x1:x-22,y1:y+38,x2:x+22,y2:y+38,stroke:'#c5d0d5','stroke-width':3}),svg('line',{x1:x-22,y1:y+38,x2:x-22+44*o.contest.progress/o.contest.target,y2:y+38,stroke:'#78b9b1','stroke-width':3}));
  const click=()=>chooseRegion(r.id);g.addEventListener('click',click);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();click()}});map.append(g)
 }
 return E('section','hud-map schematic-map',E('div','map-area',map),E('div','map-legend',...[[L('已知','Known'),'known'],[L('未知','Unknown'),'unknown'],[L('无主','Unowned'),'unowned'],[L('主要目标','Objective'),'objective'],[L('陈旧情报','Stale intel'),'stale']].map(([t,c])=>E('span','',E('i','swatch '+c),t))))
}
function missionList(){
 const v=data.view,newIds=new Set(flowDelta?.newMissions.map(m=>m.id)??[]);
 return panel(L('前线任务','Frontline missions'),v.missions.length?E('div','task-list',v.missions.map(m=>{
  const progress=m.contest?E('progress','task-meter'):null;
  if(progress){progress.max=m.contest.target;progress.value=m.contest.progress}
  const t=v.templates.find(t=>t.id===m.templateId);
  const n=E('button','task '+(m.id===selectedMission?'selected ':'')+(newIds.has(m.id)?'new-task':''),spread(E('h3','',taskName(m)),chip('T−'+Math.max(0,m.expiresAt-v.tick))),
   row(newIds.has(m.id)?E('span','new-tag',L('新任务','NEW')):null,small(t?.allowBot?L('可委派','Delegable'):L('真人行动','Human action')),small(m.completed+'/'+m.maxCompletions)),
   m.contest?stack(spread(small(m.target.side==='defense'?L('敌方推进','Enemy progress'):L('进攻进度','Attack progress')),E('span','mono',m.contest.progress+'/'+m.contest.target+' WP')),progress):null);
  n.type='button';n.disabled=busy;n.addEventListener('click',()=>selectMission(m.id));return n
 })):empty(L('当前没有合法任务。可推进周期或查看恢复方案。','No eligible missions. Advance time or inspect recovery options.')),chip(String(v.missions.length)),'hud-tasks')
}
function gearSelect(m){
 const v=data.view,t=v.templates.find(t=>t.id===m.templateId);
 const opts=[['',L('使用基础军备（无额外消耗）','Base arsenal (no extra cost)')]];
 for(const i of v.gearItems)if(i.arsenalId!==v.faction?.arsenalId&&i.profileIds.includes(t?.profileId)&&(v.commander.stock[i.id]??0)>0)opts.push([i.id,itemName(i.id)+' ×'+v.commander.stock[i.id]]);
 return select(opts)
}
function tacticalAction(backendId,path,args){
 stopRehearsal();
 return perform('/api/tactical/'+backendId+'/'+path,{campaignId:data.save.id,...args},r=>{
  applySnapshot(r);
  if(path==='claim'&&args.expectedRoster){
   const battle=r.view.activeBattles.find(b=>b.id===args.battleId);
   if(!battle||!sameRoster(battle.request.teammates,args.expectedRoster))throw Error(L('服务端参战名单与确认名单不符。请取消部署后重新选择；不要启动。','Server roster differs from the confirmed roster. Cancel and reselect; do not launch.'));
  }
 },{silent:true})
}
function tacticalBattlePanel(b){
 const backendId=b.request.execution?.backendId??'vera20k',status=tacticalStatus(backendId),j=status?.job,v=data.view,backendName=tacticalName(backendId);
 const phases={preparing:L('检查资源、生成地图…','Checking assets and generating map…'),committing:L('自动保存部署…','Saving deployment…'),committed:L('启动游戏…','Launching game…'),running:L('战术对局进行中','Tactical match running'),decided:L('战果已记录，正在结算','Result recorded, settling'),done:L('已结算','Settled')};
 const recover=()=>confirmAction(b.status==='running'?L('确认旧战术游戏进程已经退出。若没有已验证战果，本次对局将按失败结算。','Confirm the previous tactical game process has closed. Without a verified result this match is a defeat.'):L('确认没有旧游戏正在运行，取消未启动的部署。','Confirm no previous game is running; cancel the unstarted deployment.'),()=>tacticalAction(backendId,'recover',{battleId:b.id,confirmClosed:true}));
 return panel(backendName+' · '+L('真实对局','Tactical match'),stack(
  E('div','notice-block',E('strong','',backendName),E('p','',L('战略进程自动保存。启动后退出、强制关闭或无法核实的中断按失败处理。启动前的技术故障不结算。','Strategy autosaves. Quit or unverified interruption after launch is defeat; pre-match technical refusal does not settle.'))),
  E('h2','',regionName(b.request.regionId)),small(b.id.slice(0,8)+' · '+label(b.status)),
  small((b.request.teammates.length?'2v1':'1v1')+' · '+L('歼灭战 · 基础军备 · 随机地图','Annihilation · Base arsenal · Random map')),
   ...b.request.teammates.map(k=>small(L('友军指挥官：','Allied commander: ')+localizedCallsign({id:k}))),
  j?.launch?E('div','notice-block',E('strong','',L('已写入的战术席位','Prepared tactical seats')+' · '+j.launch.playerCount+' + '+j.launch.aiCount+' AI'),small(j.launch.roster.map(r=>r.slot+' '+(r.role==='ally'?L('友军','Ally'):r.role==='enemy'?L('敌军','Enemy'):L('玩家','Player'))+(r.actorId?' · '+localizedCallsign({id:r.actorId}):'')+' / T'+r.team+' / C'+r.color+' / S'+r.start).join(' | ')),small(L('地图出生点：','Map starts: ')+j.launch.mapPlayers+' · '+(j.launch.modId??'STOCK'))):null,
   j?E('div','flow-summary',E('strong','',phases[j.phase]??j.phase),j.error?small(j.error):null,j.result?small(j.result.reason??j.result.status):null):null,
  j?.live?stack(E('p','muted',L('请在战术游戏窗口进行游戏，结束后返回本页。刷新不影响对局。','Play in the tactical game window. Return here after the match; refresh is safe.')),B(L('刷新状态','Refresh status'),refresh,'quiet')):
   stack(b.status==='issued'&&!j?B(L('启动真实对局','Launch real match'),()=>tacticalAction(backendId,'start',{battleId:b.id,expectedRoster:[...b.request.teammates]}),'primary',v.paused||isFinished()||!status?.configured):null,
    j?.processMayBeAlive?small(L('旧进程可能仍在运行，请先退出该游戏。','Previous game may still be running. Close it first.')):null,
    B(b.status==='issued'?L('取消未启动部署','Cancel unstarted deployment'):L('恢复中断的结算','Recover interrupted match'),recover,'quiet',!!j?.processMayBeAlive),
    B(L('刷新状态','Refresh status'),refresh,'quiet'))
 ),chip('EXTERNAL'),'detail')
}
function veraLastResult(){
 const last=Object.values(data?.tactical??{}).find(x=>x.lastResult?.result)?.lastResult,r=last?.result;
 if(!r)return null;
 return E('div','notice-block',E('strong','',L('上次真实对局','Last real match')+' · '+(r.outcome?label(r.outcome):L('未产生战果','No settlement'))),small(r.status),last.launch?small((last.launch.aiCount===2?'2v1':'1v1')+' · '+last.launch.roster.filter(x=>x.role==='ally').map(x=>localizedCallsign({id:x.actorId})).join(' / ')+' · '+(last.launch.modId??'STOCK')+' · '+last.battleId):null,r.reason?small(r.reason):null)
}
function nicknameDialog(r){
 const n=input(r.nickname??'','text',40);n.required=false;
 showDialog(L('派系战区命名','Faction sector nickname'),stack(small(L('只为本派系控制的战区起昵称。编号、地貌和地图位置保持不变；更换控制方后显示新控制方的昵称。留空可清除。','Name a sector controlled by your faction. Its ID, terrain and location stay unchanged; a new controller uses its own nickname. Clear the field to remove.' )),form([field(L('战区昵称','Nickname'),n)],L('保存','Save'),()=>command('region.nickname',{regionId:r.regionId,nickname:n.value.trim()}))))
}
function battlePanel(){
 const v=data.view,b=v.activeBattles[0];
 if(b){
  if(b.request.source==='external')return tacticalBattlePanel(b);
  const req=b.request,policy=req.economy?.rewardFunds??req.settlementPolicy.reward;
  return panel(L('战斗部署','Battle deployment'),stack(E('div','notice-block',E('h3','',L('MOCK 测试结果','MOCK TEST RESULT')),E('p','',L('此部署是 Mock 测试，不会启动外部游戏。启动后军备按引擎规则消费。','No external game launch. Gear is consumed by the engine on start.'))),E('h2','',regionName(req.regionId)),small(label(b.status)+' · '+req.battleId.slice(0,8)),spread(small(L('基础/选定军备','Selected arsenal')),itemName(req.arsenalId)),spread(small(L('胜利奖励预留','Frozen win reward')),fmt(policy.win)),spread(small(L('战术配置','Battle profile')),req.profile.id),spread(small(L('随队 BOT','Proxy teammates')),req.teammates.length),b.status==='issued'?B(L('确认启动 Mock','Start Mock battle'),()=>command('local.mock_start',{battleId:b.id}),'primary',v.paused||isFinished()):stack(B(L('提交胜利','Submit victory'),()=>command('local.mock_result',{battleId:b.id,outcome:'win'}),'primary'),row(B(L('提交失败','Defeat'),()=>command('local.mock_result',{battleId:b.id,outcome:'loss'})),B(L('提交平局','Draw'),()=>command('local.mock_result',{battleId:b.id,outcome:'draw'})))),B(b.status==='running'?L('放弃对局（失败）','Forfeit match (defeat)'):L('取消部署','Cancel deployment'),()=>confirmAction(b.status==='running'?L('已启动的离线战斗中止按失败结算，消耗军备不返还。','Aborting a started offline battle counts as defeat; spent gear is not refunded.'):L('取消尚未启动的部署，不产生战果。','Cancel the unstarted deployment without a result.'),()=>command('battle.abort',{battleId:b.id,reason:'canceled'})),'danger')),chip('MOCK'),'detail')
 }
 return empty(L('当前没有进行中的部署','No active deployment'))
}
function openBattleDialog(replace=false){
 if(!data?.view.activeBattles.length)return;
 showDialog(L('战斗指挥室','Battle control'),battlePanel(),{kind:'battle',replace})
}
function selectMission(id){
 const m=data.view.missions.find(x=>x.id===id);if(!m)return;
 stopRehearsal();selectedMission=id;selectedRegion=m.regionId;sectorVisible=true;tab='world';hudHidden=false;focusMap=true;render();
 openMissionDialog(id)
}
function missionOverview(m){
 const v=data.view,t=v.templates.find(t=>t.id===m.templateId),contest=m.contest;
 const meter=contest?E('progress','full'):null;
 if(meter){meter.max=contest.target;meter.value=contest.progress}
 return stack(E('div','eyebrow',m.templateId.toUpperCase()),E('h2','',taskName(m)),small(regionName(m.regionId)),
  spread(small(L('剩余周期','Cycles remaining')),chip('T−'+Math.max(0,m.expiresAt-v.tick))),
  spread(small(L('任务受益方','Beneficiary')),nameOf(m.beneficiaryFactionId)),
  contest?stack(spread(small(L('战争点','War points')),contest.progress+'/'+contest.target+' WP'),meter):null,
  t?E('div','metrics',metric(L('基础胜利奖励','Base win reward'),fmt(t.reward.win)),metric(L('胜利贡献','Win contribution'),m.target.kind==='contest'?t.contribution.win*v.policy.soloMultiplier:0)):null,
  small(L('实际奖励、费用与资格以签发时引擎校验为准。','Actual rewards, costs and eligibility are checked by the engine at issuance.')))
}
function inviteCommanderDialog(m,selected,onApply,limit=128){
 const v=data.view,a=v.commander;
 const byId=new Map([...a.proxies,...v.recruitable].map(p=>[p.id,p]));
 const choices=[...a.proxies.map(p=>({id:p.id,kind:'squad',status:a.teammateAvailability?.[p.id]??'ready'})),...(m.guestCandidates??[]).map(p=>({...p,kind:'guest'}))];
 const draft=new Set(selected),list=E('div','invite-list'),summary=E('div','invite-summary');
 const search=input('','text',80);search.required=false;search.placeholder=L('搜索指挥官名称或代号','Search commander name or callsign');
 const group=select([['all',L('全部指挥官','All commanders')],['squad',L('直属小队','Own squad')],['guest',L('独立指挥官','Independent commanders')]],'all');
 const statusText=x=>({ready:L('可参加','Available'),queued:L('已委派','Queued'),deployed:L('部署中','Deployed'),used:L('本周期已行动','Already used'),unavailable:L('不可用','Unavailable')})[x]??x;
 function paint(){
  const q=search.value.trim().toLowerCase(),shown=choices.filter(x=>(group.value==='all'||x.kind===group.value)&&(!q||[x.id,localizedCallsign(byId.get(x.id)??{id:x.id}),localizedName(byId.get(x.id)??{id:x.id})].join(' ').toLowerCase().includes(q)));
  list.replaceChildren(...(shown.length?shown.map(x=>{
   const person=byId.get(x.id)??{id:x.id},check=E('input');check.type='checkbox';check.checked=draft.has(x.id);check.disabled=x.status!=='ready'||m.allowsTeammates===false;
   check.addEventListener('change',()=>{if(check.checked){if(limit===1)draft.clear();draft.add(x.id)}else draft.delete(x.id);if(limit===1){paint();return}summary.textContent=L('本次行动已选 ','Selected for this operation: ')+draft.size});
   return E('div','invite-person',E('label','deploy-pick',check,E('div','fill',E('strong','',localizedCallsign(person)),small((x.kind==='squad'?L('直属小队','Own squad'):L('独立 · 临时协作','Independent · temporary guest'))+' · '+localizedName(person)))),chip(statusText(x.status)),B(L('档案','Dossier'),()=>npcDossier(person),'quiet'))
  }):[empty(L('没有符合条件的指挥官','No matching commanders'))]));
  summary.textContent=L('本次行动已选 ','Selected for this operation: ')+draft.size
 }
 search.addEventListener('input',paint);group.addEventListener('change',paint);
 paint();
 const body=E('div','invite-layout',E('p','muted',L('邀请仅用于这次任务。独立指挥官接受符合资格的临时协作，不改变派系或小队归属。','Invitations apply to this operation only. Eligible independent commanders accept a temporary assignment without changing faction or squad.')),E('div','invite-tools',search,group),list,E('div','invite-footer',summary,B(L('确认邀请名单','Confirm invited commanders'),()=>{if(busy)return;const confirmed=[...draft];backDialog();onApply(confirmed)},'primary')));
 showDialog(L('邀请参战指挥官','Invite commanders'),body,{kind:'invite'})
}
function openMissionDialog(id,draft=null){
 const v=data?.view,m=v?.missions.find(x=>x.id===id);
 if(!m){notify(L('此任务已不可接取，请重新选择。','This mission is no longer available.'),true);return}
 const a=v.commander,t=v.templates.find(x=>x.id===m.templateId);
 const available=Object.values(data.tactical??{}).filter(x=>x.missionIds.includes(id));
 const usable=!v.paused&&!isFinished()&&!v.activeBattles.length;
 const preferred=available.find(x=>x.configured);
 const mode=select([...available.map(x=>[x.id,x.label+' · '+L('真实对局','Real match')]),['mock','Mock · '+L('测试模拟','Test simulation')]],draft?.mode??preferred?.id??'mock');
 if(!mode.value)mode.value='mock';
 const gear=gearSelect(m);if(draft?.gear&&[...gear.options].some(o=>o.value===draft.gear))gear.value=draft.gear;
 const roster=E('div','deploy-roster'),readiness=E('div','deploy-readiness'),selection=new Set(draft?.teammates??[]);
 const formation=select([['solo',L('单独作战 · 1v1','Solo · 1v1')],['team',L('邀请一名指挥官 · 2v1','With a commander · 2v1')]],selection.size?'team':'solo');
 const people=new Map([...a.proxies,...v.recruitable,...(v.commanderRoster??[])].map(p=>[p.id,p]));
 const candidates=()=>mode.value==='mock'?(m.guestCandidates??[]):(m.humanLedGuestCandidates??m.guestCandidates??[]);
 const guestIds=()=>new Set(candidates().filter(x=>x.status==='ready').map(x=>x.id));
 const eligibleIds=()=>new Set([...a.proxies.filter(p=>(a.teammateAvailability?.[p.id]??'ready')==='ready').map(x=>x.id),...guestIds()]);
 const submit=E('button','primary');submit.type='button';
 const currentLimit=()=>mode.value==='mock'?128:(tacticalStatus(mode.value)?.guestLimits?.[id]??0);
 const invite=B(L('＋ 邀请指挥官','+ Invite commanders'),()=>{if(busy)return;inviteCommanderDialog({...m,guestCandidates:candidates()},selection,ids=>{selection.clear();ids.forEach(x=>selection.add(x));if(mode.value!=='mock'&&ids.length)formation.value='team';paintRoster()},currentLimit())},'primary');
 function paintRoster(){
  const external=mode.value!=='mock',status=tacticalStatus(mode.value),limit=currentLimit(),allowed=limit>0&&m.allowsTeammates!==false;
  gear.disabled=external;formation.disabled=!external;formation.hidden=!external;invite.disabled=!allowed||!usable;
  const intent=rosterIntent(external?formation.value:'mock',selection,eligibleIds(),guestIds(),allowed?limit:0);
  roster.replaceChildren(...(allowed&&selection.size?[...selection].map(k=>{
   const person=people.get(k)??{id:k};
   return E('div','deploy-person',E('div','fill',E('strong','',localizedCallsign(person)),small(!eligibleIds().has(k)?L('资格已变化，请重新邀请','Availability changed; reselect'):guestIds().has(k)?L('本次临时协作','Temporary guest'):L('直属小队','Own squad'))),B('×',()=>{selection.delete(k);paintRoster()},'quiet'))
  }):[empty(allowed?L('尚未邀请其他指挥官','No commanders invited yet'):L('此任务不允许随队人员','No companions for this mission'))]));
  const count=allowed?selection.size:0;
  readiness.replaceChildren(spread(small(L('部署人员','Participants')),E('strong','mono',String(1+count))),small(external?(count?'2v1':'1v1')+' · '+L('歼灭战；启动后退出按失败。','Annihilation; quitting after launch is defeat.'):L('Mock 测试战斗；参加者占用本次行动预算。','Mock test battle; participants consume action availability.')));
  submit.textContent=external?L('签发真实对局','Issue real match'):L('签发 Mock 部署','Issue Mock deployment');
  submit.disabled=!usable||!intent||(external&&!status?.configured);
  if(!intent)readiness.append(small(L('参战名单尚未确认或资格已变化。组队模式必须选择一名指挥官，不会自动退回单人战。','Roster incomplete or stale. Team mode requires one confirmed commander; it never falls back to solo.')));
  if(external&&!status?.configured)readiness.append(small(L('请先在主菜单「战术环境」配置该游戏。','Configure this game under Tactical environments first.')))
 }
 submit.addEventListener('click',()=>{
  if(busy)return;
  const backend=mode.value,external=backend!=='mock',intent=rosterIntent(external?formation.value:'mock',selection,eligibleIds(),guestIds(),m.allowsTeammates===false?0:currentLimit());
  if(!intent){notify(L('请重新确认参战名单。','Confirm the participant roster again.'),true);return}
  const {teammates,guestIds:guests,expectedRoster}=intent;
  if(external){
   const payload={id:uid(),battleId:uid(),missionId:id,teammates,guestIds:guests,expectedRoster};
   const rosterText=expectedRoster.map(k=>localizedName(people.get(k)??{id:k})).join('、');
   confirmAction((expectedRoster.length?'2v1':'1v1')+' · '+L('签发歼灭战？','Issue annihilation match?')+' '+(rosterText?L('友军：','Ally: ')+rosterText:L('无友军。','No allied AI.')),()=>tacticalAction(backend,'claim',payload));
  }else command('battle.claim',{battleId:uid(),missionId:id,teammates,...(guests.length?{guestIds:guests}:{}),source:'mock',...(gear.value?{mcvId:gear.value}:{})})
 });
 formation.addEventListener('change',()=>{if(formation.value==='solo')selection.clear();paintRoster()});
 mode.addEventListener('change',()=>{if(mode.value!=='mock'&&selection.size)formation.value='team';paintRoster()});paintRoster();
 const overview=stack(E('div','deploy-section-label','01 / '+L('任务简报','BRIEFING')),missionOverview(m),B(L('在地图中定位','Locate on map'),()=>locateRegion(m.regionId),'quiet'),B(L('其他行动 / 悬赏','Other actions / funding'),()=>sectorActionDialog(m.regionId,'personal',m.id),'quiet',isFinished()));
 const configuration=stack(E('div','deploy-section-label','02 / '+L('部署配置','DEPLOYMENT')),field(L('战术后端','Tactical backend'),mode),field(L('编队','Formation'),formation),field(L('战前军备','Loadout'),gear),spread(E('strong','',L('本次参战名单','Operation roster')),chip(L('仅本次','This operation'))),roster,invite,small(L('邀请不改变小队编制。','Invitations do not change the permanent squad.')));
 showDialog(L('作战筹备','Operation preparation'),E('div','deploy-layout',E('div','deploy-columns',E('section','deploy-brief',overview),E('section','deploy-config',configuration)),E('div','deploy-footer',readiness,submit)),{kind:'deployment'})
}
function markerModeControl(){
 const s=select([['all',L('标记：全部','Markers: all')],['operations',L('标记：行动','Markers: operations')],['places',L('标记：地点','Markers: places')]],markerMode);
 s.setAttribute('aria-label',L('地图标记图层','Map marker layer'));s.addEventListener('change',()=>{markerMode=s.value;render()});return s
}
function sectorActivity(regionId){
 const v=data.view,a=v.commander,people=new Map([[a.id,a],...a.proxies.map(x=>[x.id,x]),...v.recruitable.map(x=>[x.id,x]),...(v.commanderRoster??[]).map(x=>[x.id,x])]);
 const rows=(v.ownActivity??[]).filter(x=>x.regionId===regionId);
 const allied=(v.alliedActivity??[]).filter(x=>x.regionId===regionId);
 return rows.length||allied.length?E('div','sector-activity',...rows.map(x=>E('div','sector-action-row',E('div','fill',E('strong','',x.commanderIds.map(k=>localizedCallsign(people.get(k)??{id:k})).join(' · ')),small(x.status==='queued'?L('待执行委派','Queued assignment'):x.status==='running'?L('正在作战','In battle'):L('已签发 · 待启动','Issued · awaiting start'))),x.status!=='queued'?B(L('指挥室','Control'),()=>openBattleDialog(),'quiet'):null)),...allied.map(x=>E('div','sector-action-row',E('div','fill',E('strong','',localizedCallsign(people.get(x.actorId)??{id:x.actorId})),small(nameOf(x.factionId)+' · '+activityName(x)+(x.kind==='battle'?' · '+label(x.outcome):'')+' · '+L('本周期','This cycle')))))):small(L('没有可见的当前行动','No visible current activity'))
}
function sectorActionDialog(regionId=null,preferred=null,missionId=null){
 const v=data.view,region=v.regions.find(x=>x.regionId===regionId),f=v.faction;
 const owned=!!f&&region?.level>0&&!region.stale&&region.ownerFactionId===f.id;
 const facility=v.ownedFacilities.find(x=>x.regionId===regionId);
 const missions=v.missions.filter(m=>!regionId||m.regionId===regionId);
 const personal=missions.filter(m=>v.publicPlans.some(p=>p.personal&&p.templateId===m.templateId));
 const publicFronts=ownFronts().filter(m=>!regionId||m.regionId===regionId).filter(m=>v.publicPlans.some(p=>p.templateId===m.templateId));
 const rp=v.policy.regionalActions,adjacent=!!f&&!!regionId&&!!data.map.regions.find(r=>r.id===regionId)?.neighbors?.some(k=>{const r=regionIntel(k);return r?.level>0&&!r.stale&&r.ownerFactionId===f.id});
 const projects=(v.publicProjects??[]).filter(p=>p.status==='approved'&&p.held<p.budget&&(!regionId||p.regionId===regionId));
 const enemy=!!f&&v.governance.directory.some(g=>g.id===region?.ownerFactionId&&g.campRelation==='hostile');
 const entries=[
  ['attack',L('发起进攻','Initiate attack'),L('消耗个人资金，建立相邻陆地进攻任务。','Spend personal funds to establish an adjacent land front.'),!!rp&&v.policy.frontsUnlocked&&adjacent&&enemy&&region?.domain==='land',()=>confirmAction(L('确认发动进攻？费用 ','Launch attack? Cost ')+fmt(rp.attackCost),()=>command('region.attack',{regionId,contestId:uid(),attackMissionId:uid(),defenseMissionId:uid()}))],
  ['scout',L('探索侦察','Reconnaissance'),L('消耗个人资金，侦察相邻战区。','Spend personal funds to scout a neighboring sector.'),!!rp&&adjacent,()=>confirmAction(L('确认侦察？费用 ','Reconnaissance? Cost ')+fmt(rp.scoutCost),()=>command('region.scout',{regionId,actionId:uid()}))],
  ['donate',L('捐助建设','Fund construction'),L('向已批准的公共建设项目捐助个人资金。','Contribute personal funds to an approved public project.'),projects.length>0,()=>{const p=select(projects.map(x=>[x.proposalId,itemName(x.templateId)+' · '+regionName(x.regionId)])),n=numeric(1,1,1e9);showDialog(L('捐助建设','Fund construction'),form([field(L('建设项目','Project'),p),field(L('金额','Amount'),n)],L('确认捐助','Contribute'),()=>command('project.contribute',{proposalId:p.value,amount:Number(n.value)})))}],
  ['personages',L('关键人物转移 / 营救','Personage transfer / rescue'),L('通过人物名册发起派系提案。','Submit faction proposals from the personage roster.'),(v.personages??[]).some(x=>x.factionId===f?.id),commanderRosterDialog],
  ['build',L('建设设施','Construct facility'),L('提交派系建设提案，使用公共资金。','Propose construction funded by the faction.'),!!f&&(!regionId||owned&&!facility),()=>buildDialog(regionId)],
  ['public',L('发布行动 / 公共悬赏','Publish operation / public bounty'),L('在现有合法战线上发布资金任务，由治理机制批准。','Fund a task on an eligible front through governance.'),!!f&&publicFronts.length>0,()=>publicContractDialog(regionId)],
  ['personal',L('个人投资 / 悬赏','Personal investment / bounty'),L('使用个人账户为可用任务建立合同。','Fund a contract from personal assets.'),personal.length>0,null],
  ['delegate',L('委派小队行动','Delegate squad operation'),L('安排直属代理执行一项已存在的任务。','Assign an existing mission to a squad proxy.'),missions.some(m=>v.templates.find(t=>t.id===m.templateId)?.allowBot)&&v.commander.proxies.length>0,null],
  ['joint',L('联合行动','Joint operation'),L('与可合作派系建立联合任务。','Authorize a joint task with a cooperative faction.'),!!f&&ownFronts().some(m=>!regionId||m.regionId===regionId)&&partners(true).length>0,()=>jointDialog(regionId)],
  ['facility',L('设施管理','Facility management'),L('加速、恢复、停用或使用已有设施。','Manage the existing facility.'),!!facility,()=>showDialog(L('地区设施','Sector facility'),facilityEntry(facility,false))],
  ['rename',L('战区命名','Name sector'),L('为控制的战区设置派系昵称。','Set a faction nickname for a controlled sector.'),!!owned&&v.canDaily,()=>nicknameDialog(region)],
  ['occupy',L('占领无主战区','Occupy unowned sector'),L('消耗个人资金；需满足相邻领地条件。','Spend personal funds; adjacency is required.'),!!f&&region?.level>0&&!region.stale&&region.ownerFactionId===null&&region.domain==='land',()=>confirmAction(L('确认占领该无主战区？','Occupy this unowned sector?'),()=>command('region.occupy',{regionId}))]
 ];
 const directKinds=new Set(['attack','scout','donate','personal','delegate','occupy']);
  const kind=select(entries.map(x=>[x[0],(directKinds.has(x[0])?L('直接 · ','Direct · '):['rename','facility'].includes(x[0])?L('授权 · ','Authorized · '):L('提案 · ','Proposal · '))+x[1]]),entries.some(x=>x[0]===preferred)?preferred:entries.find(x=>x[3])?.[0]??'build'),desc=E('div','chamber'),mission=select([]),missionField=field(L('任务','Mission'),mission);
 const next=B(L('继续配置','Configure action'),()=>{
  const e=entries.find(x=>x[0]===kind.value);if(!e?.[3])return;
  if(e[4])e[4]();else{const m=missions.find(x=>x.id===mission.value);if(m)kind.value==='personal'?contractDialog(m):delegateDialog(m)}
 },'primary');
 function update(){
  const e=entries.find(x=>x[0]===kind.value),list=kind.value==='personal'?personal:kind.value==='delegate'?missions.filter(m=>v.templates.find(t=>t.id===m.templateId)?.allowBot):[];
  mission.replaceChildren(...list.map(m=>{const o=E('option','',taskName(m));o.value=m.id;return o}));missionField.hidden=!list.length;if(list.some(m=>m.id===missionId))mission.value=missionId;
  desc.replaceChildren(E('strong','',e[1]),small(e[2]),small(e[3]?L('继续后填写具体参数；此处不会提交行动。','Configure before committing; no action is submitted here.'):L('当前战区或指挥官不满足此项前置条件。','Current sector or commander does not meet prerequisites.')));
  next.disabled=!e[3]||isFinished()
 }
 kind.addEventListener('change',update);update();
 showDialog(L('发起行动','Initiate action'),stack(E('div','eyebrow',regionId?regionName(regionId):L('全局行动','GLOBAL ACTION')),field(L('行动类型','Action type'),kind),desc,missionField,next),{kind:'action'})
}
function sectorInspector(){
 const v=data.view,r=v.regions.find(r=>r.regionId===selectedRegion);
 if(!r)return panel(L('战区情报','Sector intelligence'),small(L('选择地图战区','Select a sector on the map')));
 const d=regionDefinition(r.regionId),p=d?.profile,f=v.ownedFacilities.find(x=>x.regionId===r.regionId),owned=!!v.faction&&r.level>0&&!r.stale&&r.ownerFactionId===v.faction.id;
 const terrain=({ocean:L('水域','Ocean'),island:L('岛屿','Island'),coastal:L('沿海','Coastal'),inland:L('内陆','Inland')})[d?.terrain]??r.domain;
 const ms=v.missions.filter(x=>x.regionId===r.regionId);
 const cell=(t,val)=>E('div','sector-stat',small(t),E('strong','mono',val));
 const percent=x=>x===undefined||x===null?'—':x+'%';
 const observed=r.level===0?L('未知','Unknown'):r.stale?L('陈旧 · 周期 ','Stale · cycle ')+r.observedAt:r.sourceKind==='allied'?L('盟友实时情报','Allied live intel'):L('当前情报','Current intelligence');
 const close=B('×',()=>{sectorVisible=false;render()},'quiet sector-close');
 return E('section','panel sector-inspector',E('div','sector-head',E('div','fill',E('div','eyebrow',L('选中战区','SELECTED SECTOR')),E('h2','region-title',regionName(r.regionId))),close),
 E('div','sector-scroll',E('div','sector-meta',small(d?groupName(d.groupId)+' · '+d.sectorCode:r.regionId),chip(observed),r.sourceFactionId&&r.sourceFactionId!==v.faction?.id?small(L('来源：','Source: ')+nameOf(r.sourceFactionId)):null),
  E('div','sector-owner',small(L('控制方','Controller')),E('strong','',r.level===0?'?':r.ownerFactionId===null?L('无主','Unowned'):nameOf(r.ownerFactionId)),row(chip(terrain),d?.coastal?chip(L('临海','Coastal')):null,chip(L('情报 ','Intel ')+r.level))),
  E('div','sector-actions',B(L('＋ 发起行动','+ Initiate action'),()=>sectorActionDialog(r.regionId),'primary',isFinished())),
  p?E('div','sector-section',E('div','sector-section-title',L('地理与发展 · 初始预设','Geography & development · presets')),E('div','sector-grid',cell(L('水面','Water'),percent(p.waterPercent)),cell(L('丘陵','Hills'),percent(p.hillPercent)),cell(L('人口指数','Population'),p.populationDensityIndex),cell(L('繁荣度','Prosperity'),p.prosperity),cell(L('支持度','Support'),percent(p.support)),cell(L('完整度','Integrity'),percent(p.integrity)))):null,
  Object.hasOwn(r,'cityIntegrity')?E('div','sector-section',spread(small(L('关键城市完整度 · 观测','Key city integrity · observed')),E('strong','mono',percent(r.cityIntegrity)))):null,
  E('div','sector-section',E('div','sector-section-title',L('地区设施','Facilities')),f?spread(E('strong','',itemName(f.templateId)),chip(label(f.status))):r.facility?spread(E('strong','',itemName(r.facility.templateId)),chip(label(r.facility.status))):small(r.level===2?L('已确认无设施','Confirmed empty'):L('设施情报不足','Insufficient facility intel')),
  null),
  E('div','sector-section',E('div','sector-section-title',L('当前行动','Current activity')),sectorActivity(r.regionId)),
  E('div','sector-section',spread(E('div','sector-section-title',L('可接任务','Available missions')),chip(String(ms.length))),...ms.map(m=>B(taskName(m),()=>selectMission(m.id),'quiet sector-mission'))),
  E('details','sector-metadata',E('summary','muted',L('数据说明与坐标','Data notes & coordinates')),small(d?d.lat.toFixed(2)+'°, '+d.lon.toFixed(2)+'° · '+r.regionId:r.regionId),small(L('地貌及人口、繁荣、支持与完整度为游戏初始预设，不是实测统计；普通地块实时支持度与完整度尚未启用。','Geography and development are initial game presets, not surveyed statistics; live support/integrity for ordinary sectors is not enabled.')))))
}
function delegateDialog(m){
 const v=data.view,bot=select(v.commander.proxies.filter(p=>!v.orders.some(o=>o.botId===p.id&&o.status==='queued')).map(p=>[p.id,localizedCallsign(p)])),gear=gearSelect(m);
 showDialog(L('安排一次代理行动','Delegate one action'),stack(small(v.realtime?L('在后续导演行动间隔按实际任务资格和预算执行。','Runs at a subsequent director interval if eligible and within budget.'):L('在下一教学周期按真实任务资格和预算执行。','Runs in the next guided cycle if eligible and within budget.')),form([field(L('代理 BOT','Proxy BOT'),bot),field(L('军备储备','Loadout'),gear)],L('加入行动队列','Queue action'),()=>command('proxy.enqueue',{orderId:uid(),botId:bot.value,missionId:m.id,...(gear.value?{mcvId:gear.value}:{})}))))
}
function contractDialog(m){
 const v=data.view,plans=v.publicPlans.filter(p=>p.personal&&p.templateId===m.templateId);
 if(!plans.length){showDialog(L('个人委托','Personal contract'),empty(L('当前模板没有可用个人合同。','No personal contract for this mission.')));return}
 const p=select(plans.map(p=>[p.id,itemName(p.id)+' · '+fmt(p.kind==='investment'?p.cost:p.slots*p.executorFunds)]));
 showDialog(L('个人资金合同','Personal funding'),stack(small(L('按合同规则预留真实资金，不保证投资回报。','Reserves real funds; investment return is not guaranteed.')),form([field(L('合同方案','Contract plan'),p)],L('出资','Fund'),()=>command('contract.fund',{contractId:uid(),missionId:m.id,planId:p.value}))))
}
function squadView(){
 const v=data.view,a=v.commander;
 const proxyRows=a.proxies.map(p=>E('div','chamber',spread(E('div','',E('h3','',localizedName(p)),small(localizedCallsign(p))),chip('BOT')),row(B(L('查看档案','View dossier'),()=>npcDossier(p),'quiet'),B(L('选择任务','Choose mission'),()=>{const ms=v.missions.filter(m=>v.templates.find(t=>t.id===m.templateId)?.allowBot);const sel=select(ms.map(m=>[m.id,taskName(m)]));showDialog(L('代理委派','Proxy order'),form([field(L('任务','Mission'),sel)],L('排队','Queue'),()=>command('proxy.enqueue',{orderId:uid(),botId:p.id,missionId:sel.value})))},'',isFinished()||v.paused||v.orders.some(o=>o.botId===p.id&&o.status==='queued')),B(L('解除代理','Release'),()=>confirmAction(L('解除后 BOT 恢复自主身份。','Release this BOT to autonomous service?'),()=>command('squad.release',{botId:p.id})),'quiet',isFinished()))));
 return stack(panel(L('个人代理小队','Personal proxy squad'),stack(E('div','metrics',metric(L('当前编制','Current roster'),a.proxies.length+'/'+a.proxyCapacity),metric(L('派系本周期模拟','Faction simulations'),v.strategic.simulationsUsed+'/'+v.strategic.simulationCapacity)),proxyRows.length?proxyRows:empty(L('没有代理 BOT','No proxy BOTs')),small(L('小队仅由 BOT 组成；军衔决定编制，不产生额外政治选票。','BOT-only squad; rank determines capacity, not extra political votes.')))),panel(L('可招募指挥官','Recruitable commanders'),v.recruitable.length?stack(v.recruitable.map(b=>spread(E('div','',E('strong','',localizedName(b)),small(' · '+localizedCallsign(b))),row(B(L('档案','Dossier'),()=>npcDossier(b),'quiet'),B(L('招募','Recruit'),()=>command('squad.recruit',{botId:b.id}), '',isFinished()||a.proxies.length>=a.proxyCapacity))))):empty(L('暂无合格招募对象','No eligible recruits'))),panel(L('代理行动队列','Proxy order queue'),v.orders.length?stack([...v.orders].reverse().map(o=>spread(E('div','',E('strong','',localizedCallsign(a.proxies.find(p=>p.id===o.botId)??{id:o.botId})),small(' · '+o.missionId)),row(chip(label(o.status)),o.status==='queued'?B(L('取消','Cancel'),()=>command('proxy.cancel',{orderId:o.id}),'quiet',isFinished()):null)))):empty(L('未安排任何代理行动','No queued actions'))))
}
function propose(type,args){command('proposal.create',{proposalId:uid(),action:{type,args}})}
function facilityAction(type,args){confirmAction(L('将该设施操作提交本派系表决。批准后还需满足资金和控制条件。','Submit to your faction vote. Funds and control are rechecked on execution.'),()=>propose(type,args))}
function buildDialog(regionId=null){
 const v=data.view,f=v.faction,occupied=new Set(v.ownedFacilities.map(x=>x.regionId));
 if(!f)return;
 const regs=v.regions.filter(r=>r.level>0&&!r.stale&&r.ownerFactionId===f.id&&!occupied.has(r.regionId)&&(!regionId||r.regionId===regionId));
 if(!regs.length){notify(L('该战区没有可用建设位置。','No eligible construction site.'),true);return}
 const region=select(regs.map(r=>[r.regionId,regionName(r.regionId)]),regionId),template=select([]),preview=E('p','muted');
 if(regionId)region.disabled=true;
 function update(){const reg=regs.find(r=>r.regionId===region.value);const ts=v.facilityTemplates.filter(t=>reg&&t.domains.includes(reg.domain)&&(!t.requiresPermit||v.buildPermits.includes(t.id))&&(!t.buildArsenalIds.length||t.buildArsenalIds.includes(f.arsenalId)));template.replaceChildren(...ts.map(t=>{const o=E('option','',itemName(t.id));o.value=t.id;return o}));desc()}
 function desc(){const t=v.facilityTemplates.find(t=>t.id===template.value);preview.textContent=t?L('成本 / 工期 / 维护：','Cost / cycles / upkeep: ')+[t.buildCost,t.buildTicks,t.maintenance].join(' / '):L('无可建设模板','No eligible template')}
 region.addEventListener('change',update);template.addEventListener('change',desc);update();
 showDialog(L('提案：建设设施','Proposal: build facility'),form([field(L('自有空置战区','Owned empty region'),region),field(L('设施模板','Template'),template),preview],L('提交提案','Propose'),()=>{if(region.value&&template.value)propose('facility.build',{facilityId:uid(),factionId:f.id,regionId:region.value,templateId:template.value})}))
}
function activateDialog(x,t){
 const v=data.view,targets=select(v.regions.filter(r=>r.level>0||v.missions.some(m=>m.regionId===r.regionId)||v.routes.some(p=>p.targetRegionIds.includes(r.regionId))).map(r=>[r.regionId,regionName(r.regionId)]));
 showDialog(L('提案：战略能力','Proposal: strategic ability'),stack(small(L('引擎检查范围、充能、许可及真实目标，未通过则不消耗充能。','The engine validates range, charge, authorization and actual target; invalid actions do not consume charge.')),form([field(L('目标战区','Target region'),targets)],L('提交提案','Propose'),()=>propose('facility.activate',{facilityId:x.id,targetRegionId:targets.value}))))
}
function remoteDialog(){
 const v=data.view,pol=select(v.routes.map(r=>[r.id,r.id])),origin=select([]),target=select([]),grant=select([]),info=E('p','muted');
 function update(){const r=v.routes.find(r=>r.id===pol.value);if(!r)return;const opts=r.originRegionIds.filter(k=>v.regions.find(z=>z.regionId===k)?.ownerFactionId===v.faction.id);origin.replaceChildren(...opts.map(k=>{const o=E('option','',regionName(k));o.value=k;return o}));target.replaceChildren(...r.targetRegionIds.map(k=>{const o=E('option','',regionName(k));o.value=k;return o}));discount()}
 function discount(){const r=v.routes.find(r=>r.id===pol.value);grant.replaceChildren();const base=E('option','',L('不使用减免','No discount'));base.value='';grant.append(base);for(const g of v.strategic.grants.filter(g=>g.status==='open'&&g.routeId===pol.value&&g.originRegionId===origin.value&&g.targetRegionId===target.value)){const o=E('option','',g.id+' −'+g.discount);o.value=g.id;grant.append(o)}info.textContent=L('标称组织费：','Base organization fee: ')+fmt(r?.cost)}
 pol.addEventListener('change',update);origin.addEventListener('change',discount);target.addEventListener('change',discount);update();
 showDialog(L('提案：远距作战','Proposal: remote operation'),form([field(L('路线政策','Route'),pol),field(L('出发地区','Origin'),origin),field(L('目标地区','Target'),target),field(L('充能减免','Discount grant'),grant),info],L('提交提案','Propose'),()=>propose('strategic.open_operation',{operationId:uid(),policyId:pol.value,factionId:v.faction.id,originRegionId:origin.value,targetRegionId:target.value,grantId:grant.value||null})))
}

function formAvailable(f,ok){const b=f.querySelector('button[type=submit]');b.disabled=!ok||busy;return f}
function partners(cooperative=false){
 const v=data.view;
 return v.governance.directory.filter(g=>g.id!==v.faction?.id&&(cooperative?g.campRelation==='cooperative':g.campRelation!=='hostile'))
}
function ownFronts(){
 const v=data.view,seen=new Set();
 return v.missions.filter(m=>m.target.kind==='contest'&&m.beneficiaryFactionId===v.faction?.id&&m.expiresAt>v.tick).filter(m=>{
  const k=m.target.contestId+':'+m.target.side+':'+m.templateId;
  if(seen.has(k))return false;seen.add(k);return true
 })
}
function shareFacilityDialog(x){
 const candidates=partners(true),recipient=select(candidates.map(g=>[g.id,g.name])),ttl=numeric(5,1,1000);
 const f=form([field(L('接收派系','Recipient faction'),recipient),field(L('有效周期','Duration'),ttl),small(L('仅分享军备使用权限，不转让设施、产出或建造许可。','Shares use authorization only, not ownership, production or construction permits.'))],L('提交双边提案','Propose bilateral agreement'),()=>propose('facility.share',{shareId:uid(),facilityId:x.id,recipientFactionId:recipient.value,ttl:Number(ttl.value)}));
 showDialog(L('共享军备使用权限','Share arsenal capability'),formAvailable(f,candidates.length>0))
}
function permitDialog(){
 const v=data.view,others=partners(),recipient=select(others.map(g=>[g.id,g.name])),template=select(v.shareablePermits.map(k=>[k,itemName(k)]));
 const f=form([field(L('建造许可证','Construction permit'),template),field(L('接收派系','Recipient faction'),recipient),small(L('建造许可独立于军备使用权；仅允许转授数据包指定的许可证。','Construction permits are separate from use rights and must be transferable by package policy.'))],L('提交双边提案','Propose bilateral agreement'),()=>propose('facility.grant_permit',{factionId:recipient.value,templateId:template.value}));
 showDialog(L('转授建造许可','Share construction permit'),formAvailable(f,others.length&&v.shareablePermits.length))
}
function jointDialog(regionId=null){
 const v=data.view,fronts=ownFronts().filter(m=>!regionId||m.regionId===regionId),others=partners(true),mission=select(fronts.map(m=>[m.id,taskName(m)+' / '+m.templateId])),recipient=select(others.map(g=>[g.id,g.name])),ttl=numeric(5,1,1000),completions=numeric(5,1,1000);
 const f=form([field(L('现有本派系战线','Existing own front'),mission),field(L('合作派系','Cooperating faction'),recipient),field(L('有效周期','Duration'),ttl),field(L('最大完成次数','Max completions'),completions),small(L('联合任务的领土受益方不变。合作方提供战果贡献，双方分别批准。','The original territorial beneficiary remains fixed. Both factions approve participation.'))],L('提交双边提案','Propose bilateral agreement'),()=>{
  const m=fronts.find(m=>m.id===mission.value);
  if(!m||!recipient.value)return;
  propose('diplomacy.joint_operation',{factionId:v.faction.id,partnerFactionId:recipient.value,missionId:uid(),templateId:m.templateId,contestId:m.target.contestId,side:m.target.side,ttl:Number(ttl.value),maxCompletions:Number(completions.value)})
 });
 showDialog(L('建立联合任务','Joint operation'),formAvailable(f,fronts.length&&others.length))
}
function publicContractDialog(regionId=null){
 const v=data.view,fronts=ownFronts().filter(m=>!regionId||m.regionId===regionId),mission=select(fronts.map(m=>[m.id,taskName(m)+' / '+m.templateId])),plan=select([]),preview=E('div','chamber'),method=select([['proposal',L('本派系提案','Faction proposal')],...(v.canDaily?[['daily',L('军官日常授权','Officer daily authorization')]]:[])]);
 const cost=p=>p.kind==='investment'?p.cost:p.slots*p.executorFunds;
 const available=()=>v.publicPlans.filter(p=>p.templateId===fronts.find(m=>m.id===mission.value)?.templateId);
 function updatePlans(){
  plan.replaceChildren(...available().map(p=>{const o=E('option','',itemName(p.id)+' · '+fmt(cost(p)));o.value=p.id;return o}));describe()
 }
 function describe(){
  const p=available().find(p=>p.id===plan.value),m=fronts.find(m=>m.id===mission.value);
  preview.replaceChildren(...(p?[spread(small(L('公共支出','Public cost')),fmt(cost(p))),spread(small(L('完成次数 / 有效周期','Slots / duration')),p.slots+' / '+Math.min(p.ttl,m.expiresAt-v.tick)),spread(small(L('每次成功执行奖励','Executor per win')),fmt(p.executorFunds)),spread(small(L('每次投资回款','Investor per win')),fmt(p.investorFunds)),spread(small(L('日常授权剩余','Daily budget remaining')),fmt(Math.max(0,v.policy.dailyBudget-v.dailyUsed))),small(L('投资不保证获利，实际奖励取决于有效战果。','Investment returns require valid outcomes.'))]:[empty(L('没有兼容资金方案','No compatible funding plan'))]))
  const submit=plan.closest('form')?.querySelector('button[type=submit]');
  if(submit)submit.disabled=!p||!m||cost(p)>v.faction.funds||method.value==='daily'&&cost(p)>v.policy.dailyBudget-v.dailyUsed;
 }
 mission.addEventListener('change',updatePlans);plan.addEventListener('change',describe);method.addEventListener('change',describe);
 const f=form([field(L('依托本派系战线','Own front'),mission),field(L('资金方案','Funding plan'),plan),field(L('批准方式','Authorization method'),method),preview],L('发布资金任务方案','Submit funded task'),()=>{
  const m=fronts.find(m=>m.id===mission.value),p=available().find(p=>p.id===plan.value);
  if(!m||!p)return;
  const args={contractId:uid(),planId:p.id,payer:'faction:'+v.faction.id,mission:{missionId:uid(),templateId:p.templateId,target:m.target,factionIds:[v.faction.id],ttl:Math.min(p.ttl,m.expiresAt-v.tick),maxCompletions:p.slots}};
  if(method.value==='daily')command('governance.daily',{action:{type:'contract.publish',args}});else propose('contract.publish',args)
 });
 showDialog(L('发布公共资金任务','Publish publicly funded task'),f);updatePlans()
}
function agreementPanels(){
 const v=data.view,f=v.faction;
 const shared=v.facilityShares.map(g=>E('div','chamber',spread(E('strong','',nameOf(g.ownerFactionId)+' → '+nameOf(g.recipientFactionId)),chip(label(g.status))),small(g.facilityId+' · '+g.capabilityIds.join(', ')),small(L('截止周期：','Expires at: ')+g.expiresAt),g.status==='open'&&g.ownerFactionId===f?.id?B(L('提出撤销','Propose revocation'),()=>propose('facility.revoke_share',{shareId:g.id}),'quiet',isFinished()):null));
 const joints=v.governance.jointOperations.map(g=>E('div','chamber',spread(E('strong','',nameOf(g.factionId)+' + '+nameOf(g.partnerFactionId)),chip(label(g.status))),small(g.id),g.status==='open'?B(L('结束联合授权','End joint authorization'),()=>propose('diplomacy.close_joint',{missionId:g.id}),'quiet',isFinished()):null));
 return [panel(L('军备共享协议','Arsenal agreements'),stack(shared.length?shared:empty(L('暂无军备共享协议','No arsenal agreements')),f?B(L('转授建造许可','Share construction permit'),permitDialog,'quiet',isFinished()||!v.shareablePermits.length||!partners().length):null)),
 panel(L('联合任务协议','Joint operations'),stack(joints.length?joints:empty(L('暂无联合任务','No joint operations')),f?B(L('发起联合行动','Initiate joint operation'),()=>sectorActionDialog(null,'joint'),'primary',isFinished()||!ownFronts().length||!partners(true).length):null))]
}
function fundingPanel(){
 const v=data.view,f=v.faction,contracts=v.contracts.map(c=>{
  const p=v.publicPlans.find(p=>p.id===c.planId);
  const close=c.status!=='open'?null:c.payer==='actor:'+v.commander.id?B(L('取消个人合同','Cancel personal contract'),()=>command('contract.cancel',{contractId:c.id}),'quiet',isFinished()):f&&c.payer==='faction:'+f.id?B(L('提出关闭合同','Propose contract closure'),()=>propose('contract.close',{contractId:c.id}),'quiet',isFinished()):null;
  return E('div','chamber',spread(E('strong','',itemName(c.planId)),chip(label(c.status))),small(c.payer+' · '+c.missionId),spread(small(L('完成 / 配额','Completed / slots')),c.completed+'/'+(p?.slots??'—')),spread(small(L('截止周期','Expires at')),c.expiresAt),close)
 });
 return panel(L('任务投资与悬赏','Mission funding'),stack(contracts.length?contracts:empty(L('暂无相关合同','No relevant contracts')),f?B(L('发起行动','Initiate action'),()=>sectorActionDialog(null,'public'),'primary',isFinished()||!ownFronts().length):null,f?small(L('本周期日常公共预算：','Daily public authorization: ')+fmt(v.dailyUsed)+' / '+fmt(v.policy.dailyBudget)):null))
}
function facilityEntry(x,locate=true){
 const v=data.view;
  const t=v.facilityTemplates.find(t=>t.id===x.templateId),ability=t.effects.find(e=>e.type==='ability');
  return E('div','chamber',spread(E('div','',E('h3','',itemName(t.id)),small(regionName(x.regionId))),chip(label(x.status))),row(small(L('维护 ','Upkeep ')+t.maintenance),x.status==='building'?small(L('剩余工期 ','Remaining ')+x.remaining):null,ability?small(L('充能 ','Charge ')+x.charge+'/'+ability.chargeTicks):null),row(
 x.status==='building'?B(L('投资加速','Accelerate'),()=>facilityAction('facility.accelerate',{facilityId:x.id,ticks:1}),'quiet',isFinished()||x.remaining<=1||x.accelerated>=t.acceleration.maxTicks):null,
 x.status==='disabled'?B(L('恢复','Restore'),()=>facilityAction('facility.restore',{facilityId:x.id}),'',isFinished()):null,
 x.status==='active'?B(L('停用','Disable'),()=>facilityAction('facility.disable',{facilityId:x.id}),'quiet',isFinished()):null,
 x.status==='active'&&t.effects.some(e=>e.type==='unlock')?B(L('共享军备','Share arsenal'),()=>shareFacilityDialog(x),'quiet',isFinished()||!partners(true).length):null,
 ability&&x.status==='active'?B(L('激活','Activate'),()=>activateDialog(x,t),'',isFinished()||x.charge<ability.chargeTicks):null,
 B(L('拆除','Destroy'),()=>facilityAction('facility.destroy',{facilityId:x.id}),'danger',isFinished())))

}
function facilitiesView(){
 const v=data.view,f=v.faction,entries=v.ownedFacilities.map(x=>facilityEntry(x));
 return stack(panel(L('个人后勤库存','Personal logistics'),stack(Object.entries(v.commander.stock).length?Object.entries(v.commander.stock).map(([k,n])=>spread(itemName(k),E('strong','mono',fmt(n)))):empty(L('无消耗军备','No consumable gear')),small(L('跨体系 MCV 在合法启动时消费一次。','Cross-arsenal MCVs are consumed once on valid start.')))),panel(L('派系设施','Faction facilities'),f?stack(entries.length?entries:empty(L('无自有设施','No controlled facilities')),small(L('建造、维护与恢复使用派系公共资金；所有重大操作经过提案。','Construction and upkeep use the public treasury; major actions require approval.')),row(B(L('发起行动','Initiate action'),()=>sectorActionDialog(null,'build'),'primary',isFinished()),B(L('在地图上查找地块','Find sector on map'),()=>regionDirectory('build'),'quiet',isFinished()))):empty(L('当前无派系授权','No faction access'))),panel(L('战略行动','Strategic operations'),stack(v.strategic.operations.map(o=>spread(E('div','',E('strong','',regionName(o.targetRegionId)),small(' · '+o.kind)),chip(label(o.status)))),v.routes.length?B(L('提出远距作战方案','Propose remote operation'),remoteDialog,'',isFinished()):null,v.strategic.controls.filter(c=>c.status==='controlled'&&!c.networkOnline).map(c=>B(L('解放 ','Liberate ')+regionName(c.regionId),()=>{const origin=select(v.regions.filter(r=>r.ownerFactionId===f?.id&&data.map.regions.find(z=>z.id===c.regionId).neighbors.includes(r.regionId)).map(r=>[r.regionId,regionName(r.regionId)]));showDialog(L('解放行动','Liberation'),form([field(L('出发地区','Origin'),origin)],L('提交提案','Propose'),()=>propose('strategic.open_liberation',{operationId:uid(),controlId:c.id,factionId:f.id,originRegionId:origin.value})))} ,'quiet',isFinished()||!f)),v.strategic.grants.length?small(L('充能授权：','Route grants: ')+v.strategic.grants.filter(g=>g.status==='open').length):null)),fundingPanel(),agreementPanels()[0])
}
function proposalDialog(){
 const v=data.view,f=v.faction,others=v.governance.directory.filter(g=>g.id!==f.id&&g.campRelation!=='hostile'),kind=select([['transfer',L('公共资金转移','Treasury transfer')],['allocation',L('个人军备分配','Personal stock allocation')],['intel',L('情报共享','Intelligence sharing')],['relation',L('调整派系关系','Faction relationship')],['ceasefire',L('阵营停战','Camp ceasefire')],['war',L('阵营宣战','Declare hostility')],['appoint',L('任命派系代表','Appoint representative')],['split',L('派系独立','Independence')],['move',L('加入其他阵营','Join other camp')]]),fields=E('div','form-grid');
 let build=()=>null;
 function update(){
  fields.replaceChildren();
  if(kind.value==='transfer'||kind.value==='relation'||kind.value==='intel'){
   const other=select(others.map(g=>[g.id,g.name]));fields.append(field(L('合作方','Counterparty'),other));
   if(kind.value==='transfer'){const n=numeric(30,1,1e9);fields.append(field(L('资金','Funds'),n));build=()=>['economy.transfer',{from:'faction:'+f.id,to:'faction:'+other.value,asset:'funds',amount:Number(n.value),reason:'approved_transfer'}]}
   if(kind.value==='relation'){const n=select(['distant','normal','close'].map(k=>[k,label(k)]));fields.append(field(L('关系等级','Relationship'),n));build=()=>['governance.set_relation',{a:f.id,b:other.value,level:n.value}]}
   if(kind.value==='intel'){const regs=select(v.regions.filter(r=>r.level>0).map(r=>[r.regionId,regionName(r.regionId)])),ttl=numeric(5,1,100);fields.append(field(L('共享地区','Region'),regs),field(L('有效周期','Duration'),ttl));build=()=>['diplomacy.intel_share',{shareId:uid(),fromFactionId:f.id,toFactionId:other.value,regionIds:[regs.value],ttl:Number(ttl.value)}]}
  }else if(kind.value==='allocation'){
   const stock=select(Object.entries(f.stock??{}).filter(([,n])=>n>0).map(([k,n])=>[k,itemName(k)+' ×'+n]));const n=numeric(1,1,100);fields.append(field(L('公共库存','Public stock'),stock),field(L('数量','Quantity'),n));build=()=>['economy.transfer',{from:'faction:'+f.id,to:'actor:'+v.commander.id,asset:stock.value,amount:Number(n.value),reason:'approved_allocation'}]
  }else if(['ceasefire','war','move'].includes(kind.value)){
   const camps=new Map(v.governance.directory.filter(g=>g.campId!==f.campId&&(kind.value!=='move'||g.campRelation!=='hostile')).map(g=>[g.campId,g.campName])),camp=select([...camps]);fields.append(field(L('目标阵营','Target camp'),camp));
   if(kind.value==='move')build=()=>['faction.move',{factionId:f.id,campId:camp.value}];else {const ttl=numeric(5,0,100);if(kind.value==='ceasefire')fields.append(field(L('停战周期，0为不设期限','Ceasefire cycles; 0 indefinite'),ttl));build=()=>['diplomacy.set_relation',{a:f.campId,b:camp.value,status:kind.value==='war'?'hostile':'ceasefire',ttl:kind.value==='war'?0:Number(ttl.value)}]}
  }else if(kind.value==='appoint'){
   build=()=>['governance.appoint',{factionId:f.id,representative:v.commander.id,officers:v.governance.office?.officers??[]}];fields.append(small(L('提议任命当前玩家为代表，保留现有军官。','Propose yourself as representative, preserving officers.')))
  }else if(kind.value==='split'){
   const n=input(''),color=palettePicker('teal');fields.append(field(L('新阵营名称','New camp name'),n),stack(small(L('标准颜色','Standard color')),color.node));build=()=>['faction.independent',{factionId:f.id,campId:uid(),name:n.value,color:paletteColor(color.value())}]
  }
 }
 kind.addEventListener('change',update);update();showDialog(L('创建治理提案','Create proposal'),form([field(L('行动类型','Action type'),kind),fields],L('提交','Submit'),()=>{const [t,a]=build();propose(t,a)}))
}
function politicsView(){
 const v=data.view,f=v.faction,a=v.commander;
 const props=[...v.governance.proposals].reverse().map(p=>{
  const own=p.originFactionId===f?.id;
  return E('div','chamber',spread(E('h3','',p.action.type),chip(label(p.status))),small(p.id.slice(0,16)+' · '+L('截止 ','Deadline ')+p.expiresAt),...p.chambers.map(c=>{
   const yes=c.seats.filter(s=>s.vote==='yes').reduce((n,s)=>n+s.weight,0),total=c.seats.reduce((n,s)=>n+s.weight,0),seat=c.seats.find(s=>s.actorId===a.id);
   const progress=E('progress','full');progress.max=total;progress.value=yes;
   return stack(spread(E('strong','',c.kind==='camp'?c.id:nameOf(c.id)),small(yes+'/'+total+' '+L('赞成票权','yes weight'))),progress,seat&&p.status==='open'&&!seat.revoked&&seat.vote===null?row(...['yes','no','abstain'].map(k=>B(label(k),()=>command('proposal.vote',{proposalId:p.id,chamberKind:c.kind,chamberId:c.id,choice:k}),k==='yes'?'primary':'quiet',isFinished()))):seat?small(seat.vote?label(seat.vote):L('等待表决','Pending')):null)
  }),E('details','',E('summary','muted',L('方案参数','Action parameters')),E('pre','',JSON.stringify(p.action.args,null,2))),p.status==='approved'&&own?B(L('执行获批方案','Execute approved proposal'),()=>command('proposal.execute',{proposalId:p.id}),'primary',isFinished()):null)
 });
 return stack(panel(L('派系治理','Faction governance'),f?stack(spread(small(L('派系代表','Representative')),v.governance.office?.representative??'—'),spread(small(L('个人票权','Vote weight')),a.voteWeight),small(L('重大方案须获严格多数，BOT 随周期表决。','Major actions need a strict majority. BOTs vote during cycles.')),B(L('提出新方案','New proposal'),proposalDialog,'primary',isFinished()),B(L('派系徽标与颜色','Faction emblem & color'),factionIdentityDialog,'quiet',isFinished()||!v.canDaily),props.length?props:empty(L('尚无提案','No proposals'))):empty(L('没有派系治理权限','No faction governance access'))),panel(L('外交关系','Diplomatic relations'),v.governance.directory.length?E('div','stack diplomacy-list',v.governance.directory.map(g=>spread(E('div','faction-row',factionEmblem(g.identity,'emblem-mini'),E('div','fill',E('strong','',g.name),small(' · '+g.campName))),chip(label(g.campRelation))))):empty(L('没有当前外交权限','No current diplomatic access'))),panel(L('情报共享','Intel sharing'),stack(v.alliedVision?E('div','chamber',spread(E('strong','',L('盟友自动共享当前视野','Automatic allied live vision')),chip(String(v.alliedVision.regions)+L(' 战区',' sectors'))),small(v.alliedVision.partners.length?v.alliedVision.partners.map(nameOf).join(' · '):L('暂时没有合作势力','No cooperative partners yet')),small(L('同阵营和合作阵营实时共享。停战不等于结盟；关系终止后停止共享。手动协议独立保留。','Same-camp and cooperative factions share live intel. A ceasefire is not an alliance. Sharing ends on loss of cooperation; explicit agreements remain separate.'))):null,v.governance.intelShares.length?stack(v.governance.intelShares.map(g=>E('div','chamber',spread(nameOf(g.fromFactionId)+' → '+nameOf(g.toFactionId),chip(label(g.status))),small(L('地区数量：','Regions: ')+g.regionIds.length+' · '+L('截止 ','Expires ')+g.expiresAt),g.status==='open'?B(L('提出结束共享','Propose end sharing'),()=>propose('diplomacy.close_intel',{shareId:g.id}),'quiet',isFinished()):null))):empty(L('无额外情报协议','No additional intel agreements')))),...agreementPanels(),fundingPanel())
}
function eventText(e,archived=false){
 const region=archived?(k=>text(k)):regionName, faction=archived?(k=>text(k)):nameOf;
 const p=e.payload;
 if(e.type==='personage.changed')return (data?.view.personages?.find(x=>x.id===p.personageId)?.name[language]??p.personageId)+' · '+({transferred:L('已转移','Transferred'),rescued:L('已营救','Rescued'),recovered:L('已恢复','Recovered'),captured:L('被俘','Captured'),missing:L('失联','Missing'),rescue_published:L('营救任务发布','Rescue published'),rescue_closed:L('营救任务关闭','Rescue closed'),affiliation_inherited:L('归属继承','Affiliation inherited')})[p.reason]+' · '+region(p.regionId);
  if(['mission.closed','mission.expired'].includes(e.type))return (data?.presentation.missionTitles?.[p.missionId]?.[language]??p.missionId)+' · '+L(e.type==='mission.expired'?'任务过期':'任务失效',e.type==='mission.expired'?'Mission expired':'Mission closed')+' · '+region(p.regionId);
  if(e.type==='region.renamed')return region(p.regionId)+' · '+L('派系命名：','Faction nickname: ')+(p.nickname||L('已清除','Cleared'));
 if(e.type==='battle.settled')return (p.callsignLocalized?.[language]??callsignText(p.callsignParts,language)??(!archived?data?.npcs?.[p.actorId]?.callsign?.[language]:null)??p.callsign??p.actorId)+' · '+region(p.regionId)+' · '+label(p.outcome)+' · '+(p.source==='external'?L('真实战术','EXTERNAL'):p.source==='simulated'?'BOT':'MOCK')+(p.appliedWP?' · '+(p.appliedWP>0?'+':'')+p.appliedWP+' WP':'')+(p.worldApplied===false?' · '+L('未影响世界','No world effect'):'');
 if(e.type==='region.captured'||e.type==='region.owner_changed')return region(p.regionId)+' · '+faction(p.fromFactionId)+' → '+faction(p.factionId);
 if(e.type==='camp.relation_changed')return p.a+' / '+p.b+' · '+label(p.oldStatus)+' → '+label(p.status);
 if(e.type==='city.integrity_changed')return region(p.regionId)+' · '+L('完整度 ','Integrity ')+p.before+'% → '+p.after+'%';
 if(e.type==='region.ownership_batch_changed')return L('批量控制变化 ','Territorial changes ')+(p.regionIds?.length??0)+' · '+faction(p.fromFactionId)+' → '+faction(p.factionId);
 if(e.type==='actor.promoted')return L('指挥官晋升：','Promoted: ')+label(p.rankId);
 if(e.type==='strategic.disclosed')return L('隐秘行动已公开：','Restricted result disclosed: ')+p.missionId;
 if(e.type.startsWith('facility.'))return itemName(p.facilityId)+' · '+label(e.type.split('.')[1]);
 if(e.type==='campaign.finished')return L('战役结束：','Campaign ended: ')+p.outcome;
 if(e.type==='campaign.started')return L('战役开始','Campaign started');
 return e.type+' · '+(p.regionId?region(p.regionId):p.factionId?faction(p.factionId):p.actorId??p.operationId??'')
}
function resetDispatch(){
 clearTimeout(dispatchTimer);dispatchState=null;dispatchOpen=false;dispatchFilter='all';dispatchSelected=null;dispatchToast=null;dispatchScroll=0;
 $('#dispatchDrawer').hidden=true;$('#dispatchToast').hidden=true
}
function dispatchItems(){return data?.dispatches?.items??[]}
function syncDispatchFeed(){
 if(!data){resetDispatch();return}
 const scope=data.save.id;
 if(dispatchState&&dispatchState.campaignId!==scope)resetDispatch();
 dispatchState=updateDispatchState(dispatchState,scope,dispatchItems());
 if(dispatchState.fresh.length&&!dispatchOpen){
  dispatchToast={count:dispatchState.fresh.length,record:dispatchState.fresh[0]};
  clearTimeout(dispatchTimer);dispatchTimer=setTimeout(()=>{dispatchToast=null;paintDispatchToast()},DISPATCH_TOAST_MS)
 }
}
function dispatchTitle(r){
 if(r.type==='battle.settled')return L('战斗结算','Battle settled')+' · '+label(r.payload.outcome);
 if(r.type==='region.owner_changed'||r.type==='region.ownership_batch_changed'||r.type==='region.occupied')return L('战区控制变化','Territorial change');
 if(r.type==='camp.relation_changed')return L('外交关系变化','Diplomatic change');
 if(r.type==='campaign.finished')return L('战役结束','Campaign ended');
 if(r.type==='city.integrity_changed')return L('城市完整度变化','City integrity changed');
 return L(...(reviewKinds[r.category]??reviewKinds.other))
}
function paintDispatchToast(){
 const host=$('#dispatchToast');
 host.hidden=!dispatchToast||dispatchOpen||!data;
 if(host.hidden){host.replaceChildren();return}
 const {count,record}=dispatchToast;
 host.replaceChildren(B(E('div','dispatch-toast-copy',E('div','eyebrow',L('新增战报','NEW DISPATCH')+(count>1?' · +'+count:'')),E('strong','',dispatchTitle(record)),small(eventText(record))),()=>{dispatchSelected=record.sequence;openDispatchDrawer();},'dispatch-toast-button'),B('×',()=>{clearTimeout(dispatchTimer);dispatchToast=null;paintDispatchToast()},'quiet toast-dismiss'));
}
function updateDispatchControls(){
 for(const b of document.querySelectorAll('[data-dispatch-toggle]')){
  const n=dispatchState?.unread.size??0;
  b.replaceChildren(...[E('span','',L('战报','Dispatches')),...(n?[E('span','dispatch-count',String(n))]:[])]);
  b.setAttribute('aria-expanded',String(dispatchOpen));b.setAttribute('aria-controls','dispatchDrawer')
 }
}
function openDispatchDrawer(){
 if(!data)return;
 stopRehearsal();dispatchOpen=true;dispatchToast=null;clearTimeout(dispatchTimer);
 if(dispatchSelected!==null)dispatchState=readDispatch(dispatchState,dispatchSelected);
 paintDispatchDrawer();paintDispatchToast();updateDispatchControls();updateClock()
}
function closeDispatchDrawer(){
 dispatchOpen=false;dispatchSelected=null;$('#dispatchDrawer').hidden=true;updateDispatchControls();updateClock()
}
function reportDetail(r){
 const p=r.payload;
 const fields=[];
 const add=(title,value)=>{if(value!==undefined&&value!==null)fields.push(spread(small(title),E('strong','',String(value))))};
 add(L('周期 / 记录编号','Cycle / record'),r.tick+' / '+r.sequence);
 add(L('战区','Sector'),p.regionId?regionName(p.regionId):null);
 if(r.type==='battle.settled'){
  add(L('指挥官','Commander'),p.callsignLocalized?.[language]??callsignText(p.callsignParts,language)??p.callsign??p.actorId);
  add(L('结果','Outcome'),label(p.outcome));if(p.teammates?.length)add(L('协同指挥官','Invited commanders'),p.teammates.map(k=>localizedCallsign({id:k})).join(' · '));add(L('战术来源','Tactical source'),p.source==='external'?L('真实战术','EXTERNAL'):p.source==='simulated'?'BOT':'MOCK');
  add(L('战争点贡献','Applied war points'),p.appliedWP);add(L('影响世界','World effect'),p.worldApplied===false?L('否','No'):p.worldApplied===true?L('是','Yes'):null);
 }else if(r.type==='camp.relation_changed'){
  add(L('关系双方','Parties'),p.a+' / '+p.b);add(L('新关系','New relation'),label(p.status));
 }else if(r.type==='region.owner_changed'||r.type==='region.ownership_batch_changed'){
  add(L('原控制方','Previous controller'),nameOf(p.fromFactionId));add(L('新控制方','New controller'),nameOf(p.factionId));
  if(p.regionIds)add(L('涉及战区','Affected sectors'),p.regionIds.length)
 }else if(r.type==='city.integrity_changed'){add(L('完整度变化','Integrity change'),p.before+'% → '+p.after+'%')}
 return stack(E('div','eyebrow',r.type),E('h2','',dispatchTitle(r)),E('p','story-copy',eventText(r)),E('div','chamber stack',fields),
  p.regionId?B(L('地图定位','Locate on map'),()=>{closeDialog();closeDispatchDrawer();locateRegion(p.regionId)},'primary'):null,
  E('details','',E('summary','muted',L('原始可见记录','Authorized source record')),E('pre','',JSON.stringify(p,null,2))))
}
function paintDispatchDrawer(){
 const host=$('#dispatchDrawer');host.hidden=!dispatchOpen||!data;
 if(host.hidden)return;
 const oldList=host.querySelector('.dispatch-list');if(oldList)dispatchScroll=oldList.scrollTop;
 const items=dispatchItems(),unread=dispatchState?.unread??new Set(),selected=items.find(r=>r.sequence===dispatchSelected);
 const choices=['all','battle','territory','diplomacy','facility','command','campaign','other'];
 const filter=select(choices.map(k=>[k,L(...reviewKinds[k])]),dispatchFilter);
 filter.addEventListener('change',()=>{dispatchFilter=filter.value;dispatchSelected=null;dispatchScroll=0;oldList?.scrollTo(0,0);paintDispatchDrawer()});
 const shown=items.filter(r=>dispatchFilter==='all'||r.category===dispatchFilter);
 const list=E('div','dispatch-list',shown.length?shown.map(r=>{
  const b=B(stack(spread(E('span','eyebrow',dispatchTitle(r)),small(L('周期 ','Cycle ')+r.tick)),E('strong','',eventText(r)),small('#'+r.sequence+(unread.has(r.sequence)?' · '+L('未读','Unread'):''))),()=>{
   dispatchSelected=r.sequence;dispatchState=readDispatch(dispatchState,r.sequence);paintDispatchDrawer();updateDispatchControls()
  },'dispatch-row'+(unread.has(r.sequence)?' unread':'')+(r.sequence===dispatchSelected?' selected':''));
  b.setAttribute('aria-pressed',String(r.sequence===dispatchSelected));return b
 }):empty(L('暂无符合条件的战报','No matching dispatches')));
 const header=E('div','dispatch-header',E('div','fill',E('div','eyebrow','COMMAND / DISPATCHES'),E('h2','',L('战报抽屉','Dispatch log'))),B('×',closeDispatchDrawer,'quiet drawer-close'));
 const toolbar=E('div','dispatch-toolbar',filter,B(L('全部标记已读','Mark all read'),()=>{dispatchState=readDispatch(dispatchState);paintDispatchDrawer();updateDispatchControls()},'quiet',!unread.size));
 const summary=E('div','dispatch-summary',small(L('最近 ','Latest ')+items.length+' / '+fmt(data.dispatches?.total??items.length)+L(' 条 · 本次会话未读 ',' records · Session unread ')+unread.size),B(L('最新状态变化','Latest changes'),()=>showDialog(L('最新状态变化','Latest changes'),stack(veraLastResult(),flowView())),'quiet'));
 const detail=selected?E('div','dispatch-selection',E('strong','',dispatchTitle(selected)),row(B(L('详细战报','Full dispatch'),()=>showDialog(L('战报详情','Dispatch detail'),reportDetail(selected),{kind:'workspace'}),'primary'),selected.payload.regionId?B(L('定位','Locate'),()=>{closeDispatchDrawer();locateRegion(selected.payload.regionId)},'quiet'):null)):E('div','dispatch-selection',small(L('选择一条记录查看详细战报。','Select a record to inspect.')));
 host.replaceChildren(header,toolbar,summary,list,detail,E('div','dispatch-footer',B(L('完整战局档案与报告','Complete archive & report'),()=>openReview(data.save.id),'quiet')));
 list.scrollTop=dispatchScroll
}
function dispatchToggle(){
 const b=B('',()=>dispatchOpen?closeDispatchDrawer():openDispatchDrawer(),'dispatch-toggle');b.dataset.dispatchToggle='1';return b
}
function dispatchDock(){return E('div','dispatch-dock',dispatchToggle())}
function openWorkspace(k){
 if(!data)return;
 stopRehearsal();hudHidden=false;tab='world';
 if(k==='world'){closeDialog();closeDispatchDrawer();render();return}
 if(k==='history'){closeDialog();openDispatchDrawer();return}
 const content=k==='squad'?squadView():k==='facilities'?facilitiesView():politicsView();
 showDialog(L(...titles[k]),content,{kind:'workspace',workspace:k})
}
function flowView(){
 const d=flowDelta;
 if(!d)return E('div','flow-summary',small(L('指挥网络已就绪。完成任务、委派代理或推进周期后，观察实际战况变化。','Command network ready. Complete, delegate or advance to observe actual changes.')));
 const rows=d.fronts.slice(0,4).map(f=>f.kind==='owner'?regionName(f.regionId)+' · '+nameOf(f.from)+' → '+nameOf(f.to):regionName(f.regionId)+' · '+f.from+' → '+f.to+' / '+f.target+' WP');
 return E('div','flow-summary',spread(E('strong','',L('最近一次状态变化','Latest state change')),E('span','mono',d.fromTick+' → '+d.toTick)),
  row(chip(L('新任务 ','New tasks ')+d.newMissions.length),chip(L('不再可接 ','Unavailable ')+d.unavailable.length),d.funds?chip(L('个人资金 ','Funds ')+(d.funds>0?'+':'')+fmt(d.funds)):null),
  ...rows.map(x=>E('p','flow-front',x)),
  !rows.length&&!d.newMissions.length&&!d.unavailable.length&&!d.funds?small(L('本次没有观察到上述变化；不代表隐藏世界没有行动。','No observed changes of these types; hidden activity may exist.')):null)
}
const reviewKinds={all:['全部','All'],battle:['战斗','Battle'],territory:['领土与控制','Territory'],command:['指挥官与小队','Command'],diplomacy:['外交与组织','Diplomacy'],facility:['设施','Facilities'],campaign:['战役','Campaign'],other:['其他','Other']};
function reportBlock(r){
 const a=r.commander;
 function resultGroup(title,x){
  return E('section','chamber stack',E('h3','',title),E('div','metrics',metric(L('已结算','Settled'),fmt(x.settled)),metric(L('战争点绝对值累计','Absolute WP total'),fmt(x.absoluteWP))),
   spread(small(L('胜 / 负 / 平','Win / Loss / Draw')),E('strong','mono',[x.win,x.loss,x.draw].join(' / '))),
   spread(small(L('战果造成攻占','Captures credited')),fmt(x.captures)),
   spread(small(L('未影响世界的结算','Settlements without world effect')),fmt(x.withoutWorldEffect)))
 }
 return stack(
  E('div','review-status',spread(E('div','',E('div','eyebrow','CAMPAIGN REPORT'),E('h2','',localizedCallsign(a))),chip(L('周期 ','Cycle ')+r.tick)),
   spread(small(L('战役状态','Campaign status')),E('strong','',r.campaignStatus==='finished'?L('已结束','Finished'):L('进行中','Active'))),
   spread(small(L('战役结果代码','Outcome code')),text(r.outcome)),spread(small(L('角色状态','Actor status')),label(a.status)),
   spread(small(L('军衔 / 经验','Rank / XP')),label(a.rankId)+' / '+fmt(a.experience)),
   spread(small(L('个人资金 / 代理人数','Personal funds / Proxies')),fmt(a.funds)+' / '+a.proxyCount),
   spread(small(L('未结束部署','Active deployments')),r.activeDeployments)),
  E('div','review-grid',resultGroup(L('本人战斗','Personal battles'),r.personal),resultGroup(L('代理战斗','Proxy battles'),r.proxy)),
  E('section','chamber stack',E('h3','',L('目标区末次可见情报','Last visible objective intelligence')),
   small(L('只显示该角色可见的情报，不据此推断剧本胜败。','Only this actor’s observations; not an inferred campaign outcome.')),
   ...r.objectives.map(o=>spread(E('span','mono',o.regionId),small(o.intel==='unknown'?L('未知','Unknown'):(o.ownerFactionId??L('无主','Unowned'))+' · '+(o.intel==='stale'?L('陈旧','Stale'):L('当前','Current'))+' / '+o.observedAt)))))
}
function openReview(campaignId){
 if(busy)return;
 const host=E('div','stack'),report=E('div','stack'),results=E('div','stack'),status=E('p','muted');
 const kind=select(Object.entries(reviewKinds).map(([k,v])=>[k,L(...v)]),'all'),search=input('','text',120);
 search.required=false;search.placeholder=L('事件类型、战区、代号或周期','Event type, zone, callsign or cycle');
 let loading=false,revision=null,nextBefore=null,currentQuery={category:'all',search:''};
 const submit=form([field(L('记录分类','Category'),kind),field(L('搜索可见战报','Search authorized dispatches'),search)],L('搜索 / 最新','Search / Latest'),()=>{if(!loading){currentQuery={category:kind.value,search:search.value};revision=null;load(null)}});
 const older=B(L('更早记录','Older records'),()=>load(nextBefore),'quiet',true);
 host.append(small(L('只读回顾 · 不切换战役、不推进周期、不修改阅读标记。','Read-only review · No campaign switch, cycle advance or read-marker changes.')),report,line(),submit,status,results,older);
 showDialog(L('战役回顾','Campaign review'),host);
 async function load(before){
  if(loading)return;loading=true;older.disabled=true;submit.querySelector('button').disabled=true;
  status.textContent=L('正在读取档案…','Reading archive…');
  try{
   const q=new URLSearchParams({campaignId,limit:'40',category:currentQuery.category,search:currentQuery.search});
   if(before!==null)q.set('before',String(before));if(revision!==null)q.set('revision',String(revision));
   const r=await api('/api/review?'+q);
   if(!modal.open||!host.isConnected)return;
   revision=r.report.revision;nextBefore=r.history.nextBefore;
   report.replaceChildren(...[E('h2','',r.save.name),small(r.title[language]),r.tutorial?panel(L('训练验收记录','Training record'),stack(...r.tutorial.lessons.map((x,i)=>spread(E('strong','',String(i+1).padStart(2,'0')+' · '+x[language]),chip(i+1<r.tutorial.step?L('已完成','Complete'):L('未完成','Incomplete')))))):null,reportBlock(r.report)].filter(Boolean));
   results.replaceChildren(...(r.history.items.length?r.history.items.map(e=>E('div','event-row',E('time','',String(e.tick).padStart(3,'0')+' / '+e.sequence),stack(eventText(e,true),small(e.type)))):[empty(L('没有匹配的可见记录','No matching authorized records'))]));
   status.textContent=L('匹配记录：','Matching records: ')+fmt(r.history.total);
  }catch(e){
   if(host.isConnected)status.textContent=e.code==='CONFLICT'?L('档案已变化或不兼容，请重新搜索最新记录。','Archive changed or incompatible. Search latest again.'):e.message;
   nextBefore=null;
  }finally{loading=false;older.disabled=nextBefore===null;submit.querySelector('button').disabled=false}
 }
 load(null)
}
const newsCategories={
 all:['全部档案','All files'],headquarters:['司令部','Headquarters'],frontline:['前线战报','Frontline'],correspondence:['战地通讯','Correspondence'],brief:['简讯','Briefs']
};
const newsCategoryName=k=>L(...(newsCategories[k]??newsCategories.brief));
function newsArchive(){
 if(!data?.experience)return;
 stopRehearsal();closeDialog();
 newsState={campaignId:data.save.id,category:'all',cycle:'',unread:false,query:'',page:0,selected:null,reading:false};
 renderNewsDossier();$('#newsDialog').showModal()
}
function renderNewsDossier(){
 if(!newsState||!data?.experience||newsState.campaignId!==data.save.id)return;
 const d=$('#newsDialog'),host=$('#newsDossier'),state=newsState,records=data.experience.records;
 const oldList=host.querySelector('.dossier-list')?.scrollTop??0,oldArticle=host.querySelector('.dossier-article')?.scrollTop??0;
 const match=r=>(state.category==='all'||r.category===state.category)&&(state.cycle===''||String(r.cycle)===state.cycle)&&(!state.unread||!r.read)&&(!state.query||[r.text[language].title,r.text[language].body,r.text[language].article?.summary??''].join(' ').toLocaleLowerCase().includes(state.query.toLocaleLowerCase()));
 const found=[...records].reverse().filter(match),size=25,last=Math.max(0,Math.ceil(found.length/size)-1);state.page=Math.min(last,state.page);
 const selected=records.find(r=>r.id===state.selected)??null;
 function filterChange(){state.page=0;state.selected=null;state.reading=false;renderNewsDossier()}
 const categories=E('div','dossier-tabs',Object.keys(newsCategories).map(k=>{
  const b=B(newsCategoryName(k),()=>{state.category=k;filterChange()},state.category===k?'active':'quiet');b.setAttribute('aria-pressed',String(state.category===k));return b
 }));
 const cycle=input(state.cycle,'number');cycle.min='0';cycle.step='1';cycle.required=false;cycle.placeholder=L('全部','All');
 const q=input(state.query,'text',100);q.required=false;q.placeholder=L('搜索标题或正文','Search titles or text');
 const unread=E('input');unread.type='checkbox';unread.checked=state.unread;
 function applyFilters(){if(!cycle.checkValidity()){cycle.reportValidity();return}state.cycle=cycle.value;state.query=q.value.trim();state.unread=unread.checked;filterChange()}
 q.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();applyFilters()}});
 cycle.addEventListener('change',applyFilters);unread.addEventListener('change',applyFilters);
 const filters=E('div','dossier-filters',field(L('战局周期','Cycle'),cycle),field(L('档案检索','Search files'),q),E('label','check',unread,L('仅未读','Unread only')),B(L('查找','Find'),applyFilters,'quiet'));
 const list=E('div','dossier-list',found.slice(state.page*size,(state.page+1)*size).map(r=>{
  const t=r.text[language],b=B(stack(spread(E('span','eyebrow',newsCategoryName(r.category)),small(L('周期 ','Cycle ')+r.cycle)),E('strong','',t.title),small(t.article?.summary??t.body),spread(chip(r.channel==='dialog'?L('剧情事件','Story event'):L('报道','Dispatch')),chip(r.read?L('已读','Read'):L('未读','Unread')))),()=>{
   state.selected=r.id;state.reading=true;renderNewsDossier();
   host.querySelector('.dossier-article')?.scrollTo(0,0);
   if(!r.read&&!busy)command('local.news_read',{recordId:r.id})
  },'dossier-entry'+(state.selected===r.id?' current':''));
  b.setAttribute('aria-pressed',String(state.selected===r.id));return b
 }));
 if(!found.length)list.append(empty(L('没有符合条件的档案','No matching files')));
 const pagebar=E('div','dossier-page',small(L('共 ','Total ')+fmt(found.length)+L(' 份档案',' files')),row(B('‹',()=>{state.page--;renderNewsDossier()},'quiet',state.page===0),small((state.page+1)+' / '+(last+1)),B('›',()=>{state.page++;renderNewsDossier()},'quiet',state.page===last)));
 const article=E('article','dossier-article');
 if(selected){
  const t=selected.text[language],detail=t.article;
  article.append(B(L('‹ 返回目录','‹ Back to files'),()=>{state.reading=false;renderNewsDossier()},'quiet dossier-back'),
   E('div','eyebrow',newsCategoryName(selected.category)+' / '+String(selected.seq).padStart(6,'0')),
   E('h2','dossier-title',t.title),...(selected.channel==='dialog'?[eventArt(selected)]:[]),E('div','dossier-byline',L('世界周期 ','WORLD CYCLE ')+selected.cycle+' · '+(detail?.author??L('战地通讯网络','Field dispatch network'))),
   ...(detail?[E('p','dossier-summary',detail.summary)]:[]));
  if(detail){
   article.append(E('div','dossier-rule'),...detail.paragraphs.map(p=>E('p','dossier-paragraph',p)),
    E('div','dossier-source',E('div','eyebrow',L('原始通讯','Source dispatch')),E('p','',t.body)))
  }else article.append(E('p','dossier-paragraph',t.body));
  if(selected.regionId)article.append(B(L('在世界地图定位','Locate on world map')+' · '+regionName(selected.regionId),()=>{d.close();locateRegion(selected.regionId)},'primary'));
  if(selected.channel==='dialog'&&!selected.acknowledged)article.append(B(L('确认剧情事件','Acknowledge story event'),()=>command('local.event_ack',{recordId:selected.id}),'primary'));
  article.append(E('div','dossier-disclaimer',L('虚构战地出版物 · 来自当前指挥官有权查看的战局记录','Fictional campaign publication · Based on authorized campaign records')+' / #'+selected.seq))
 }else article.append(E('div','dossier-empty',E('div','eyebrow','CORRESPONDENCE / ARCHIVE'),E('h2','',L('选择一份战地档案','Select a dispatch')),E('p','muted',L('在左侧目录阅读司令部命令、战报、通讯与简讯。','Read headquarters orders, frontline reports, correspondence and briefs.'))));
 host.replaceChildren(E('div','dossier-header',E('div','fill',E('div','eyebrow','WDT / CORRESPONDENCE NETWORK'),E('h2','',L('战地通讯资料夹','War correspondence dossier'))),chip(fmt(data.experience.unread)+L(' 未读',' unread')),B(L('刷新','Refresh'),refresh,'quiet'),B('×',()=>d.close(),'quiet dossier-close')),
  E('div','dossier-context',small(data.save.name+' · '+L('周期 ','Cycle ')+data.view.tick),small(L('虚构战地出版物','Fictional publications'))),categories,
  E('div','dossier-columns'+(state.reading?' reading':''),E('aside','dossier-sidebar',filters,list,pagebar),article));
 list.scrollTop=oldList;article.scrollTop=oldArticle
}

function eventArt(r){
 const image=E('img','event-signal-image');image.src='/art/event-signal.svg';image.alt=L('原始战地信号情报插图','Original signal-intelligence illustration');
 return E('div','event-art',image,E('div','event-art-meta',E('span','',L('战地通讯','FIELD DISPATCH')),E('span','','WDT / SIGNAL INTELLIGENCE')))
}
function storyDialog(r){
 showDialog(r.text[language].title,E('div','story-event-layout',eventArt(r),E('div','story-event-body',E('span','eyebrow','CAMPAIGN EVENT / '+String(r.cycle).padStart(3,'0')),E('h2','',r.text[language].title),E('p','story-copy',r.text[language].body)),E('div','story-event-actions',B(L('确认','Acknowledge'),()=>command('local.event_ack',{recordId:r.id}),'primary'))),{kind:'event'})
}
function updateNews(){
 const footer=$('#newsTicker');
 if(!data||!data.experience){footer.hidden=true;footer.replaceChildren();if($('#newsDialog').open)$('#newsDialog').close();newsState=null;return}
 footer.hidden=false;
 const x=data.experience,latest=x.records.at(-1);
 footer.replaceChildren(E('span','ticker-label',L('战地通讯','FIELD DISPATCH')),E('div','ticker-copy',latest?E('span','ticker-line',latest.text[language].title+' — '+latest.text[language].body):L('等待战地报道','Awaiting dispatches')),B(L('展开新闻','News archive')+' · '+x.unread,newsArchive,'quiet'));
 if($('#newsDialog').open){renderNewsDossier();return}
 const pending=x.records.find(r=>r.channel==='dialog'&&!r.acknowledged);
 if(pending&&!modal.open&&!busy)storyDialog(pending)
}
function recoveryPanel(){
 const v=data.view,a=v.commander;
 if(v.status!=='active')return E('div','notice-block',E('strong','',L('本场战役已结束','Campaign ended')),E('p','',v.outcome),B(L('查看终局报告','Final report'),()=>openReview(data.save.id),'quiet'));
 if(a.status==='out')return E('div','notice-block',E('strong','',L('当前指挥官已出局','Commander out')),E('p','',L('本角色已结束，战役尚未被判定结束。','This actor is out; the campaign itself has not ended.')),B(L('查看角色战绩','Commander report'),()=>openReview(data.save.id),'quiet'));
 if(a.status==='awaiting'){
  const missions=v.missions.filter(m=>m.target.kind==='recovery');
  return E('div','notice-block recovery-panel',E('strong','',L('指挥官待援','Commander awaiting recovery')),E('p','',L('恢复期限：周期 ','Recovery deadline: cycle ')+a.recoveryUntil+' · '+L('当前周期 ','Current cycle ')+v.tick),
   small(L('接收邀请与救援任务由引擎决定。暂无邀请时可等待至恢复期限。','Invitations and rescue missions are authorized by the engine. If none are available, wait until the recovery deadline.')),
   row(B(L('查看接收邀请','Inspect invitations')+' · '+a.invitations.length,identityDialog),B(L('推进一周期','Advance one cycle'),()=>command('world.wait'),'primary',v.paused||v.activeBattles.length>0)),
   ...missions.map(m=>B(taskName(m),()=>selectMission(m.id),'quiet')))
 }
 if(v.faction?.status==='crisis')return E('div','notice-block',E('strong','',L('派系危机','Faction crisis')),E('p','',L('指挥链仍在运作，请检查现有任务和接收邀请。','The command network is still operational. Review current missions and invitations.')),B(L('身份与归属','Identity & affiliation'),identityDialog))
 return null
}
function restartTutorial(){
 if(!data?.tutorial||data.view.activeBattles.length)return;
 const userId=data.save.userId,packageId=data.save.packageId,name=data.presentation.title[language];
 confirmAction(L('新建一场训练，旧存档会保留。是否开始？','Create a fresh training run and keep the old save?'),()=>perform('/api/campaigns',{id:uid(),userId,packageId,name},openCampaign))
}
function tutorialGuide(){
 const t=data.tutorial;
 if(!t)return null;
 const steps=data.presentation.tutorial.steps,done=t.step>t.total,failed=data.view.status==='finished'&&!done;
 const progress=E('progress','campaign-meter');progress.max=t.total;progress.value=Math.min(t.total,t.step-1);
 if(done||failed)return E('section','tutorial-guide',E('div','eyebrow',done?'TRAINING COMPLETE':'TRAINING INCOMPLETE'),E('strong','',done?L('基础训练完成','Basic training complete'):L('训练未完成 · 可新建重试','Training incomplete · Start again')),progress,row(B(L('查看训练报告','Review training report'),()=>openReview(data.save.id),'quiet'),B(L('重新训练','Restart training'),restartTutorial,'primary',!!data.view.activeBattles.length)));
 const lesson=steps[t.step-1];
 const go=()=>{
  stopRehearsal();
  closeDialog();tab='world';
  if(lesson.regionId){selectedRegion=lesson.regionId;selectedMission=data.view.missions.find(m=>m.id===lesson.missionId&&m.regionId===lesson.regionId)?.id??data.view.missions.find(m=>m.regionId===lesson.regionId)?.id??null;focusMap=true}
  render();if(lesson.tab!=='world')openWorkspace(lesson.tab);else if(selectedMission)openMissionDialog(selectedMission)
 };
 return E('section','tutorial-guide',spread(E('div','eyebrow','BASIC TRAINING'),chip(t.step+' / '+t.total)),E('strong','',lesson.title[language]),
  progress,row(B(L('前往本关','Go to lesson'),go,'primary'),B(L('本关说明','Lesson guide'),()=>showDialog(lesson.title[language],stack(E('p','story-copy',lesson.body[language]),B(L('前往本关','Go to lesson'),go,'primary'))),'quiet'),B(L('全部课程','All lessons'),()=>showDialog(L('基础训练课程','Training lessons'),stack(...steps.map((x,i)=>spread(E('span','',String(i+1).padStart(2,'0')+' · '+x.title[language]),chip(i+1<t.step?L('已完成','Complete'):i+1===t.step?L('当前','Current'):L('未解锁','Upcoming')))))),'quiet')),
  E('p','lesson-copy',lesson.body[language]))
}
function campaignHeader(){
 const v=data.view,m=data.presentation.objectives.map(k=>v.missions.find(m=>m.regionId===k&&m.target.kind==='contest')).find(Boolean)??v.missions.find(m=>m.target.kind==='contest')??v.missions.find(m=>m.id===selectedMission)??v.missions[0];
 const meter=m?.contest?E('progress','campaign-meter'):null;
 if(meter){meter.max=m.contest.target;meter.value=m.contest.progress}
 return E('section','panel campaign-hud',
  E('div','campaign-heading',spread(E('div','eyebrow','WORLD KERNEL'),chip(L('真人贡献 ×','Human WP ×')+v.policy.soloMultiplier)),E('h1','',data.save.name)),
  E('div','campaign-briefing',data.tutorial?tutorialGuide():m?stack(spread(E('strong','',taskName(m)),chip('T−'+Math.max(0,m.expiresAt-v.tick))),m.target.kind==='contest'?small(L('已完成 / 任务上限 ','Completed / mission limit ')+m.completed+'/'+m.maxCompletions):null,meter,meter?small((m.target.side==='defense'?L('敌方压力 ','Enemy pressure '):L('战线推进 ','Front progress '))+m.contest.progress+'/'+m.contest.target+' WP'):null):small(label(v.status)),recoveryPanel()),
  worldBar())
}
function commandIcon(k){
 const p={world:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3q-8 9 0 18M12 3q8 9 0 18',squad:'M9 5a3 3 0 1 0 0 6 3 3 0 1 0 0-6M3 20v-3q0-4 6-4t6 4v3M16 5a3 3 0 0 1 0 6M18 14q3 1 3 4v2',facilities:'M3 21V9l6 3V6l6 4V3h6v18ZM7 17h2m4 0h2m3 0h1',politics:'M12 3 22 8H2Zm-9 8h18M5 11v7m5-7v7m4-7v7m5-7v7M3 21h18',history:'M4 4h12l4 4v12H4ZM16 4v5h4M8 12h8m-8 4h8'}[k];
 const icon=svg('svg',{viewBox:'0 0 24 24',class:'command-icon','aria-hidden':'true'});icon.append(svg('path',{d:p,fill:'none',stroke:'currentColor','stroke-width':1.5,'stroke-linecap':'round','stroke-linejoin':'round'}));return icon
}
function render(){
 document.documentElement.lang=language;$('#language').textContent=language==='en'?'中文':'EN';$('#libraryButton').textContent=L('主菜单','Main menu');$('#footerText').textContent=L('离线战略战役 · Mock / VERA20K','Offline campaign · Mock / VERA20K');
 document.body.classList.toggle('in-campaign',!!data);
 $('#hudToggle').hidden=!data;$('#hudToggle').textContent=hudHidden?L('显示面板','Show HUD'):L('纯地图','Map only');$('#hudToggle').setAttribute('aria-pressed',String(hudHidden));
 $('.mode-label').textContent=DEBUG?'DEBUG / LOCAL':data?.view.activeBattles.some(b=>b.request.source==='external')?'LOCAL / TACTICAL':data?.view.activeBattles.length?'LOCAL / MOCK':'LOCAL / COMMAND';
 document.body.classList.toggle('map-mode',!!data);
 document.body.classList.toggle('tutorial-mode',!!data?.tutorial);
 if(!data){resetDispatch();disposeAtlas();renderLibrary();updateNews();return}
 const v=data.view;
 if(!dispatchState||dispatchState.campaignId!==data.save.id)syncDispatchFeed();
 if(selectedMission&&!v.missions.some(m=>m.id===selectedMission))selectedMission=null;
 regionIndex=new Map(v.regions.map(r=>[r.regionId,r]));
 if(!selectedRegion){selectedRegion=data.presentation.focusRegionId??v.missions[0]?.regionId??null}
 // Preserve scroll positions across snapshot refreshes, not across intentional tab changes.
 const priorTab=app.querySelector('.campaign-shell')?.dataset.workspace;
 const nextInspectorKey=selectedRegion??'objectives';
 const savedScroll=priorTab===tab?new Map([...app.querySelectorAll('[data-scroll-slot]')].map(e=>[e.dataset.scrollSlot,e.scrollTop])):new Map();
 if(inspectorKey!==nextInspectorKey){savedScroll.delete('sector-detail');inspectorKey=nextInspectorKey}
 const nav=E('nav','command-shortcuts',Object.entries(titles).map(([k,t],i)=>{
  const b=B(E('span','command-shortcut-inner',commandIcon(k),E('span','command-shortcut-name',L(...t)),E('span','command-shortcut-short',({world:L('战况','World'),squad:L('小队','Squad'),facilities:L('设施','Arsenal'),politics:L('治理','Policy'),history:L('档案','Log')})[k]),E('kbd','command-key',String(i+1).padStart(2,'0'))),()=>openWorkspace(k),'command-shortcut');
  b.setAttribute('aria-label',L(...t));return b
 }));
 nav.setAttribute('aria-label',L('指挥快捷入口','Command shortcuts'));
 const commander=v.commander,profileButton=B(E('div','command-identity',v.faction?.identity?factionEmblem(v.faction.identity,'emblem-mini'):commanderEmblem(),E('div','fill',E('strong','',localizedCallsign(commander)),small(label(commander.rankId)))),()=>showDialog(L('指挥官资料','Commander profile'),commanderPanel()),'quiet command-profile');
 const stat=(t,n)=>E('div','command-resource',small(t),E('strong','mono',n));
 const resources=E('div','command-resources',stat(L('个人资金','Funds'),fmt(commander.funds)),stat(L('派系金库','Treasury'),v.faction?fmt(v.faction.funds):'—'),stat(L('经验','XP'),fmt(commander.experience)),stat(L('小队','Squad'),commander.proxies.length+'/'+commander.proxyCapacity));
 const goal=data.tutorial?null:B(E('span','top-goal',small(L('战役目标','Campaign objective')),E('strong','',v.missions.find(m=>m.id==='defend-command')?L('保卫最后的指挥部','Hold the last command'):data.presentation.title[language])),()=>showDialog(L('战役简报','Campaign briefing'),stack(E('h2','',data.presentation.title[language]),E('p','story-copy',data.presentation.description[language]),...data.presentation.objectives.map(k=>B(regionName(k),()=>locateRegion(k),'quiet')),recoveryPanel())),'quiet objective-button');
  if(goal)resources.append(goal);
  const top=E('div','command-top',E('div','command-status-band',profileButton,resources,worldBar()),E('div','command-menu-band',nav,B(L('指挥官名册','Commander roster'),commanderRosterDialog,'quiet roster-control'),B(L('刷新','Refresh'),refresh,'quiet refresh-control')));
 const objectives=data.tutorial?tutorialGuide():E('div','compact-objective',E('div','eyebrow',L('当前战役','CAMPAIGN')),E('strong','',data.save.name),B(L('战役目标','Objectives'),()=>showDialog(L('战役简报','Campaign briefing'),stack(E('h2','',data.presentation.title[language]),E('p','story-copy',data.presentation.description[language]),...data.presentation.objectives.map(k=>B(regionName(k),()=>locateRegion(k),'quiet')),recoveryPanel())),'quiet'));
 const brief=data.tutorial||v.commander.status!=='normal'?E('div','command-brief panel',data.tutorial?objectives:null,recoveryPanel()):null;
 const taskCount=v.missions.length,active=v.activeBattles[0];
 const tasks=E('aside','command-outliner',brief,active?panel(L('正在部署','Active deployment'),stack(E('strong','',regionName(active.request.regionId)),small(label(active.status)),B(L('打开战斗指挥室','Open battle control'),()=>openBattleDialog(),'primary'))):null,
  E('div','task-dock panel',spread(E('strong','',L('前线任务','Frontline missions')+' · '+taskCount),B(taskVisible?'−':'+',()=>{taskVisible=!taskVisible;render()},'quiet')),taskVisible?missionList():null));
 const sector=E('aside','sector-dock',sectorVisible?sectorInspector():B(L('选中战区','Selected sector')+' · '+regionName(selectedRegion),()=>{sectorVisible=true;render()},'quiet'));
 sector.querySelector('.sector-scroll')?.setAttribute('data-scroll-slot','sector-detail');
 tasks.querySelector('.task-list')?.setAttribute('data-scroll-slot','missions');
 const worldMap=mapView();worldMap.classList.add('world-backdrop');
 const bottom=E('div','command-bottom-dock',dispatchDock());
 const shell=E('div','campaign-shell strategy-hud'+(hudHidden?' hud-hidden':''),worldMap,top,sector,tasks,bottom);
 shell.dataset.workspace=tab;
 app.replaceChildren(shell);
 for(const e of app.querySelectorAll('[data-scroll-slot]'))if(savedScroll.has(e.dataset.scrollSlot))e.scrollTop=savedScroll.get(e.dataset.scrollSlot);

 if(atlas)atlas.renderer.resize();
 paintDispatchDrawer();paintDispatchToast();updateDispatchControls();updateNews();updateClock();
 const progress=app.querySelector('.detail progress');const c=v.missions.find(m=>m.id===selectedMission)?.contest;if(progress&&c){progress.max=c.target;progress.value=c.progress}
}
$('#hudToggle').addEventListener('click',()=>{if(!data)return;stopRehearsal();hudHidden=!hudHidden;if(hudHidden){tab='world';closeDispatchDrawer()}render()});
$('#language').addEventListener('click',()=>{stopRehearsal();language=language==='en'?'zh-CN':'en';try{localStorage.setItem('owdt-language-local',language)}catch{}closeDialog();render()});
$('#libraryButton').addEventListener('click',async()=>{if(busy)return;stopRehearsal();busy=true;try{if(data&&!data.tutorial&&data.view.realtime)await api('/api/clock',{campaignId:data.save.id,speed:0});clockState=null;library=await api('/api/library');resetDispatch();data=null;flowDelta=null;libraryPage='home';closeDialog()}catch(e){notify(e.message,true)}finally{busy=false;render()}});
document.addEventListener('keydown',e=>{if(data&&!modal.open&&!$('#newsDialog').open&&!e.target.closest('input,select,textarea,button')&&/^[1-5]$/.test(e.key)&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();openWorkspace(Object.keys(titles)[Number(e.key)-1]);return}if(e.key==='Escape'&&dispatchOpen&&!modal.open&&!$('#newsDialog').open){e.preventDefault();closeDispatchDrawer()}});
$('#newsDialog').addEventListener('close',()=>{newsState=null;if(data&&!busy)updateNews()});
try{library=await api('/api/library');if(library.activeId){data=await api('/api/view?campaignId='+library.activeId);await activateWorldClock()}render()}catch(e){app.replaceChildren(E('section','loading',E('h2','',L('本机服务连接失败','Local service unavailable')),E('p','',e.message),B(L('重试','Retry'),()=>location.reload())))}
