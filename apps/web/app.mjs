const $=id=>document.getElementById(id);
const NS='http://www.w3.org/2000/svg';
const dict={
 en:{localMode:'LOCAL DEMO · MOCK ADAPTER',menu:'MENU',major:'MAJOR ORDER',mapTitle:'GLOBAL THEATER',contested:'CONTESTED',region:'REGION INTELLIGENCE',selectSector:'Select a sector',geographic:'Geographic grid · no real-world borders',fit:'FIT',operations:'OPERATIONS',all:'ALL',available:'AVAILABLE FOR DEPLOYMENT',command:'COMMAND CENTER',history:'PERSONAL HISTORY',squad:'SQUAD',alliance:'ALLIANCE',planned:'PLANNED',supply:'STRATEGIC SUPPLY',record:'RECORD',activity:'THEATER ACTIVITY',archive:'VIEW ARCHIVE',broadcast:'HQ BROADCAST',theme:'INTERFACE THEME',language:'LANGUAGE',clockControl:'WORLD CLOCK · LOCAL OWNER',pause:'PAUSE',resume:'RESUME',advance:'+ 1 TICK',refresh:'REFRESH WORLD',console:'WORLD COMMAND CONSOLE',reset:'START NEW CAMPAIGN',demoNote:'Local prototype. Simulated battles only. No LLM, no public authentication, no real-game integration yet.',briefing:'OPERATION BRIEFING',search:'SEARCH',older:'OLDER EVENTS',consoleNote:'Local-owner test console. Validated JSON commands only; no arbitrary code execution.',execute:'EXECUTE COMMAND',
  standard:'STANDARD',reward:'VICTORY REWARD',effect:'WORLD CONTRIBUTION',deadline:'Deadline',tick:'TICK',phase:'PHASE',active:'ACTIVE',paused:'PAUSED',finished:'FINISHED',noOrder:'No active major order',noMissions:'No operations in this view. Select ALL to show available tasks.',noActivity:'No recorded activity.',noHistory:'No completed or issued operations.',defense:'DEFENSE',assault:'ASSAULT',deploy:'ACCEPT OPERATION',locate:'LOCATE ON MAP',win:'SIMULATE WIN',loss:'SIMULATE LOSS',draw:'SIMULATE DRAW',abort:'CANCEL ATTEMPT',issued:'ISSUED',settled:'SETTLED',expired:'EXPIRED',aborted:'ABORTED',rejected:'REJECTED',mock:'MOCK · TEST ONLY',running:'External test process running…',objective:'OBJECTIVE',victory:'Victory',defeat:'Defeat',drawn:'Draw',owner:'Control',attacker:'Attacker',progress:'Contest progress',stable:'No active contest',selection:'SECTOR FILTER',allRegions:'All regions',allEvents:'All event types',allPlayers:'All commanders',capture:'Control changed',open:'Front opened',close:'Front closed',published:'Operation published',orderPublished:'Major order published',orderDone:'Major order complete',campaignDone:'Campaign finished',adminChange:'Control administratively changed',newsNone:'HQ // No current broadcast.',resetConfirm:'Start a new local campaign? This replaces the current saved campaign.',claimed:'Operation accepted. Choose a simulated outcome.',cancelled:'Attempt cancelled.',updated:'World updated.',failed:'Operation failed',battleDone:'Result settled',testOnly:'This launches a local mock process, not RA2/YR. The chosen outcome is only for development.',activeExists:'An operation is already active.',notAvailable:'Operation unavailable',scope:'Current commander',noMore:'No older events.',mapError:'Unable to connect. Check the local server.',orderEmpty:'No active major order',world:'EARTH · GEOGRAPHIC SECTORS',landSectors:'land sectors',contribution:'Contribution',status:'STATUS',balance:'Balance',turn:'Tick',newCampaign:'New campaign initialized.',newsPause:'Pause news',newsResume:'Resume news',timeRemaining:'ticks remaining'},
 zh:{localMode:'本地原型 · 测试适配器',menu:'主菜单',major:'全局命令',mapTitle:'全球战区',contested:'争夺中',region:'地区情报',selectSector:'选择地理区',geographic:'纯地理分区 · 无现实政治边界',fit:'全图',operations:'行动中心',all:'全部',available:'可领取的行动任务',command:'指挥中心',history:'个人战报',squad:'小队',alliance:'联盟',planned:'规划中',supply:'战略资金',record:'战绩',activity:'战区动态',archive:'查看档案',broadcast:'总部广播',theme:'界面主题',language:'语言',clockControl:'世界时钟 · 本地管理',pause:'暂停',resume:'继续',advance:'推进 1 周期',refresh:'刷新世界',console:'世界指令控制台',reset:'开始新战役',demoNote:'本地原型，仅模拟对局。无 LLM、无公开认证，尚未接入真实游戏。',briefing:'行动简报',search:'查询',older:'更早记录',consoleNote:'本地管理测试控制台。仅支持经过验证的 JSON 指令，不执行任意代码。',execute:'执行指令',
  standard:'标准',reward:'胜利奖励',effect:'世界贡献',deadline:'截止',tick:'周期',phase:'阶段',active:'进行中',paused:'已暂停',finished:'已结束',noOrder:'当前没有全局命令',noMissions:'此视图没有任务。点击“全部”查看可领取任务。',noActivity:'暂无战况记录。',noHistory:'尚无对局记录。',defense:'防御',assault:'进攻',deploy:'接受任务',locate:'在地图定位',win:'模拟胜利',loss:'模拟失败',draw:'模拟平局',abort:'取消对局',issued:'已领取',settled:'已结算',expired:'已过期',aborted:'已中止',rejected:'已拒绝',mock:'模拟 · 仅测试',running:'本地测试进程正在运行…',objective:'任务目标',victory:'胜利',defeat:'失败',drawn:'平局',owner:'控制方',attacker:'进攻方',progress:'争夺进度',stable:'当前没有争夺战线',selection:'地区筛选',allRegions:'所有地区',allEvents:'所有事件类型',allPlayers:'所有指挥官',capture:'地区易主',open:'战线开启',close:'战线结束',published:'发布任务',orderPublished:'发布全局命令',orderDone:'全局命令完成',campaignDone:'战役结束',adminChange:'管理操作改变控制权',newsNone:'总部 // 暂无广播。',resetConfirm:'开始新的本地战役？这会替换当前存档。',claimed:'任务已领取。请选择一个模拟结果。',cancelled:'已取消对局。',updated:'世界已更新。',failed:'操作失败',battleDone:'结果已结算',testOnly:'这里调用的是本地模拟进程，不是 RA2/YR；结果由你选择，仅用于开发测试。',activeExists:'你已有一个未结束的对局。',notAvailable:'任务不可用',scope:'当前指挥官',noMore:'没有更早记录。',mapError:'无法连接。请检查本地服务器。',orderEmpty:'当前没有全局命令',world:'地球 · 纯地理分区',landSectors:'含陆地的地理区',contribution:'贡献',status:'状态',balance:'余额',turn:'周期',newCampaign:'新战役已初始化。',newsPause:'暂停新闻',newsResume:'恢复新闻',timeRemaining:'周期后到期'}
};
let lang=localStorage.getItem('owdt-language')==='zh'?'zh':'en',themeId=localStorage.getItem('owdt-theme')||'command-default';
let playerId=localStorage.getItem('owdt-player')||'black-crab',token='',map,themes=[],state,selected=null,filterRegion=null,busy=false,archiveNext=null,toastTimer,newsPaused=false;
let view=[0,0,1600,780],baseView=[...view],drag=null,moved=false;
const regionNodes=new Map(),defs=new Map();
const t=k=>dict[lang][k]??k;
const loc=o=>lang==='zh'?(o?.nameZh??o?.name??''):(o?.name??'');
const fac=id=>loc(state?.factions?.find(f=>f.id===id))||id||'—';
const regionName=id=>loc(state?.scenario?.regionAliases?.[id]??defs.get(id))||id||'—';
const el=(tag,cls='',value='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e};
const svg=(tag,attrs={})=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e};
const fmt=v=>Number(v).toLocaleString(lang==='zh'?'zh-CN':'en-US');
const pad=v=>String(v).padStart(2,'0');
const outLabel=o=>o==='win'?t('victory'):o==='loss'?t('defeat'):t('drawn');
const shortTime=stamp=>{const d=new Date(stamp);return `${pad(d.getHours())}:${pad(d.getMinutes())}`};
async function api(path,{method='GET',body}={}){
 const res=await fetch(path,{method,headers:method==='POST'?{'Content-Type':'application/json','X-OWDT-Token':token}:{},body:body===undefined?undefined:JSON.stringify(body)});
 const value=await res.json();if(!res.ok)throw Error(value.message??`HTTP ${res.status}`);return value;
}
function toast(msg,error=false){
 const e=$('toast');e.textContent=msg;e.style.borderColor=error?'#c98170':'var(--accent)';e.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{e.hidden=true},4500);
}
function reportError(e){toast(`${t('failed')}: ${e.message}`,true)}
function setText(id,v){$(id).textContent=v}
function fillSelect(id,options,value){
 const s=$(id);s.replaceChildren(...options.map(o=>{const opt=el('option','',o.label);opt.value=o.value;return opt}));if(options.some(o=>o.value===value))s.value=value;
}
function button(text,handler,cls=''){const b=el('button',cls,text);b.type='button';b.addEventListener('click',handler);return b}
function show(id){const d=$(id);if(!d.open)d.showModal()}
function close(id){if($(id).open)$(id).close()}
function applyLang(){
 document.documentElement.lang=lang==='zh'?'zh-CN':'en';
 document.querySelectorAll('[data-t]').forEach(e=>e.textContent=t(e.dataset.t));
 $('languageSelect').value=lang;
 $('tickerPause').title=t(newsPaused?'newsResume':'newsPause');
 if(state)render();
}
function applyTheme(){
 const theme=themes.find(x=>x.id===themeId)??themes[0];if(!theme)return;
 themeId=theme.id;
 for(const [k,v] of Object.entries(theme.tokens))if(/^#[0-9a-f]{6}$/i.test(v))document.documentElement.style.setProperty(`--${k}`,v);
 localStorage.setItem('owdt-theme',themeId);
}
function buildMap(){
 baseView=[...map.viewBox];view=[...baseView];setView();
 $('mapOcean').replaceChildren(svg('path',{d:map.outline,fill:'url(#ocean)',stroke:'var(--line)','stroke-width':'.9'}));
 $('mapGrid').replaceChildren(...map.graticule.map(d=>svg('path',{d,fill:'none',stroke:'var(--line)','stroke-opacity':'.32','stroke-width':'.65'})));
 const frag=document.createDocumentFragment();
 for(const r of map.regions){
   defs.set(r.id,r);
   const p=svg('path',{d:r.path,'fill-rule':'evenodd',class:'region','data-region':r.id,tabindex:'0',role:'button','aria-label':r.name});
   const title=svg('title');title.textContent=`${r.name} · ${r.coordinates}`;p.append(title);
   p.addEventListener('click',()=>{if(!moved)selectRegion(r.id,true)});
   p.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectRegion(r.id,true)}});
   regionNodes.set(r.id,p);frag.append(p);
 }
 $('mapRegions').replaceChildren(frag);$('mapLoading').hidden=true;
}
function renderMap(){
 if(!map||!state)return;
 const fcolors=Object.fromEntries(state.factions.map(f=>[f.id,f.color]));
 const contests=[],markers=[];
 for(const r of map.regions){
   const sr=state.regions[r.id],p=regionNodes.get(r.id);if(!sr||!p)continue;
   p.setAttribute('fill',fcolors[sr.ownerFactionId]??'#34494a');p.classList.toggle('selected',selected===r.id);
   p.setAttribute('aria-label',`${regionName(r.id)} · ${fac(sr.ownerFactionId)}`);
   p.firstChild.textContent=`${regionName(r.id)} · ${r.coordinates} · ${fac(sr.ownerFactionId)}`;
   if(sr.contest){
     contests.push(svg('path',{d:r.path,'fill-rule':'evenodd',fill:'url(#hatch)',class:'contest-outline'}));
     const [x,y]=r.labelPoint;
     const g=svg('g',{class:'map-marker',transform:`translate(${x} ${y})`,role:'button',tabindex:'0','aria-label':regionName(r.id)});
     const ring=svg('circle',{r:22,fill:'none',stroke:'var(--accent)','stroke-width':'1.8',class:'marker-ring'});
     const glow=svg('circle',{r:13,fill:'var(--accent)',opacity:'.14',filter:'url(#signalGlow)'});
     const outer=svg('circle',{r:15,fill:'var(--background)','fill-opacity':'.65',stroke:'var(--accent)','stroke-width':'1.2'});
     const diamond=svg('rect',{x:-7,y:-7,width:14,height:14,transform:'rotate(45)',fill:'var(--accent)','fill-opacity':'.3',stroke:'var(--accent)','stroke-width':'1.3'});
     const dot=svg('circle',{r:3,fill:'var(--accent)'});
     const label=svg('text',{x:0,y:-25,'text-anchor':'middle',fill:'var(--accent)',class:'marker-label'});label.textContent=regionName(r.id).toUpperCase();
     g.append(ring,glow,outer,diamond,dot,label);
     g.addEventListener('click',()=>{if(!moved)selectRegion(r.id,true)});
     g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectRegion(r.id,true)}});
     markers.push(g);
   }
 }
 $('mapContests').replaceChildren(...contests);$('mapMarkers').replaceChildren(...markers);
 setText('mapMeta',`${t('world')} / ${map.regions.length} ${t('landSectors')}`);
 const read=$('regionReadout');read.replaceChildren(el('div','micro dim',t('region')));
 if(selected&&state.regions[selected]){
   const r=state.regions[selected],d=defs.get(selected);
   read.append(el('strong','',`${regionName(selected)} · ${selected}`),el('small','',`${d?.coordinates??''} · ${t('owner')}: ${fac(r.ownerFactionId)}`));
   if(r.contest)read.append(el('small','accent',`${t('attacker')}: ${fac(r.contest.attackerFactionId)} · ${fmt(r.contest.progress)}/${fmt(r.contest.target)}`));
   else read.append(el('small','',t('stable')));
 }else read.append(el('strong','',t('selectSector')),el('small','',t('geographic')));
}
function setView(){
 $('worldMap').setAttribute('viewBox',view.join(' '));setText('zoomLabel',`${Math.round(baseView[2]/view[2]*100)}%`);
}
function clampView(){
 view[0]=Math.max(baseView[0]-view[2]*.12,Math.min(baseView[0]+baseView[2]-view[2]*.88,view[0]));
 view[1]=Math.max(baseView[1]-view[3]*.12,Math.min(baseView[1]+baseView[3]-view[3]*.88,view[1]));
}
function zoom(factor,point=null){
 const z=Math.max(1,Math.min(6,baseView[2]/view[2]*factor));
 const w=baseView[2]/z,h=baseView[3]/z;
 const cx=point?.x??view[0]+view[2]/2,cy=point?.y??view[1]+view[3]/2;
 const rx=(cx-view[0])/view[2],ry=(cy-view[1])/view[3];
 view=[cx-rx*w,cy-ry*h,w,h];if(z===1)view=[...baseView];else clampView();setView();
}
function selectRegion(id,filter=false,locate=false){
 if(!defs.has(id))return;selected=id;if(filter)filterRegion=id;
 if(locate){const r=defs.get(id),w=baseView[2]/2.2,h=baseView[3]/2.2;view=[r.labelPoint[0]-w/2,r.labelPoint[1]-h/2,w,h];clampView();setView()}
 renderMap();renderMissions();
}
function formatEvent(e){
 const p=e.payload,where=p.regionId?regionName(p.regionId):'';
 switch(e.type){
  case 'battle.settled':return [ `${lang==='zh'?(p.playerNameZh??p.playerName):p.playerName} · ${outLabel(p.outcome)}`, `${where} · ${t('reward')} +${fmt(p.reward)} · ${t('mock')}` ];
  case 'region.captured':case 'region.owner_changed':return [t(e.type==='region.captured'?'capture':'adminChange'),`${where} · ${fac(p.oldOwner)} → ${fac(p.newOwner)}`];
  case 'contest.opened':return [t('open'),where];
  case 'contest.closed':return [t('close'),`${where} · ${p.reason}`];
  case 'mission.published':return [t('published'),lang==='zh'?(p.nameZh??p.name):p.name];
  case 'order.published':return [t('orderPublished'),lang==='zh'?(p.nameZh??p.name):p.name];
  case 'order.completed':return [t('orderDone'),`${lang==='zh'?(p.nameZh??p.name):p.name} · ${p.progress}/${p.target}`];
  case 'campaign.finished':return [t('campaignDone'),p.outcome];
  default:return [e.type,where];
 }
}
function eventRow(e,archive=false){
 const [title,detail]=formatEvent(e),b=el('button','activity-row');
 b.dataset.event=e.type;b.type='button';
 const a=el('span','event-time',shortTime(e.occurredAt)),info=el('span');
 info.append(el('strong','',title),el('small','',detail));
 if(archive)info.append(el('small','mono',`#${e.sequence} · ${t('tick')} ${e.tick}`));
 b.append(a,info);b.disabled=!e.payload.regionId;
 b.addEventListener('click',()=>{if(archive)close('archiveDialog');selectRegion(e.payload.regionId,true,true)});
 return b;
}
function renderMissions(){
 if(!state)return;
 const missions=state.missions.filter(m=>!filterRegion||m.regionId===filterRegion);
 setText('missionCount',pad(missions.length));
 setText('missionFilter',filterRegion?`${t('selection')} · ${regionName(filterRegion)}`:t('available'));
 const list=$('missionList');list.replaceChildren();
 for(const m of missions){
   const item=el('button',`mission-card${selected===m.regionId?' selected':''}`);item.type='button';
   const first=el('div','mission-meta');first.append(el('span','',m.regionId),el('span','accent',`${t('standard')} · ${t('mock')}`));
   const last=el('div','mission-meta');last.append(el('span','',regionName(m.regionId)),el('span','accent',`+${fmt(m.reward)}`));
   item.append(first,el('strong','',loc(m)),last);
   item.addEventListener('click',()=>{selected=m.regionId;renderMap();openMission(m.id)});
   list.append(item);
 }
 if(!missions.length)list.append(el('div','empty',t('noMissions')));
 renderBattle();
}
function renderBattle(){
 const box=$('battleBox'),b=state.activeBattle;box.replaceChildren();box.hidden=!b;if(!b)return;
 box.append(el('div','micro accent',t('mock')),el('div','',lang==='zh'?b.missionNameZh:b.missionName));
 if(busy){box.append(el('p','tiny dim',t('running')));return}
 const actions=el('div','battle-actions');
 for(const outcome of ['win','loss','draw'])actions.append(button(t(outcome),()=>runBattle(b.id,outcome)));
 actions.append(button(t('abort'),()=>abortBattle(b.id)));
 box.append(actions);
}
function render(){
 if(!state)return;
 const p=state.player,o=state.orders[0];
 setText('callsign',loc(p).toUpperCase());setText('faction',fac(p.factionId).toUpperCase());
 fillSelect('playerSelect',state.players.map(x=>({value:x.id,label:loc(x)+' · '+fac(x.factionId)})),playerId);
 setText('campaignName',loc(state.scenario).toUpperCase());setText('clock',`${t('tick')} ${String(state.tick).padStart(3,'0')}`);
 setText('phase',`${t('phase')} ${pad(state.phase)}`);
 setText('orderTitle',o?loc(o):t('orderEmpty'));setText('orderCount',o?`${fmt(o.progress)} / ${fmt(o.target)}`:'—');
 $('orderProgress').style.width=o?`${o.progress/o.target*100}%`:'0%';
 setText('orderDeadline',o?`${Math.max(0,o.expiresAtTick-state.tick)} ${t('timeRemaining')}`:'—');
 setText('campaignStatus',t(state.status==='finished'?'finished':state.paused?'paused':'active'));
 $('pauseButton').disabled=state.paused||state.status==='finished';$('resumeButton').disabled=!state.paused||state.status==='finished';$('advanceButton').disabled=!state.paused||state.status==='finished';
 setText('supply',fmt(p.supply));setText('record',`${p.stats.wins} W / ${p.stats.losses} L / ${p.stats.draws} D`);
 const feed=$('activityList');feed.replaceChildren(...state.activity.slice(0,5).map(e=>eventRow(e)));if(!feed.children.length)feed.append(el('div','empty',t('noActivity')));
 const news=state.news.map(e=>lang==='zh'?e.payload.textZh:e.payload.text).filter(Boolean);
 setText('tickerText',news.length?news.slice(0,3).join('    ///    '):t('newsNone'));
 fillSelect('themeSelect',themes.map(x=>({value:x.id,label:loc(x)})),themeId);
 renderMap();renderMissions();
}
async function refresh(){
 state=await api(`/api/dashboard?player=${encodeURIComponent(playerId)}`);
 render();
}
async function openMission(id){
 const m=state.missions.find(x=>x.id===id);if(!m)return toast(t('notAvailable'),true);
 const r=state.regions[m.regionId],d=$('missionDetail');d.replaceChildren();
 d.append(el('div','micro accent',`${m.regionId} / ${t('mock')}`),el('h2','',loc(m)),el('p','dim',`${regionName(m.regionId)} · ${r.ownerFactionId===state.player.factionId?t('defense'):t('assault')}`));
 const lines=[[t('objective'),t('victory')],[t('reward'),`+${fmt(m.reward)}`],[t('effect'),`${r.ownerFactionId===state.player.factionId?'−':'+'}${fmt(m.contribution)}`],[t('deadline'),`${t('tick')} ${m.expiresAtTick}`]];
 for(const [k,v] of lines){const row=el('div','detail-line');row.append(el('span','dim',k),el('strong','',v));d.append(row)}
 d.append(el('p','tiny dim',t('testOnly')));
 const accept=button(t('deploy'),()=>claim(m.id));accept.disabled=!!state.activeBattle||busy;
 if(state.activeBattle)d.append(el('p','tiny accent',t('activeExists')));
 d.append(accept,button(t('locate'),()=>{close('missionDialog');selectRegion(m.regionId,true,true)}));
 show('missionDialog');
}
async function claim(offerId){
 if(busy)return;busy=true;
 try{await api('/api/battles',{method:'POST',body:{playerId,offerId,requestId:crypto.randomUUID()}});close('missionDialog');await refresh();toast(t('claimed'))}
 catch(e){reportError(e)}finally{busy=false;renderBattle()}
}
async function runBattle(id,outcome){
 if(busy)return;busy=true;renderBattle();
 try{const result=await api(`/api/battles/${id}/mock-run`,{method:'POST',body:{playerId,outcome}});await refresh();toast(`${t('battleDone')}: ${outLabel(result.outcome)} · +${fmt(result.reward)}`)}
 catch(e){reportError(e);try{await refresh()}catch{}}finally{busy=false;renderBattle()}
}
async function abortBattle(id){
 if(busy)return;busy=true;
 try{await api(`/api/battles/${id}/abort`,{method:'POST',body:{playerId}});await refresh();toast(t('cancelled'))}
 catch(e){reportError(e)}finally{busy=false;renderBattle()}
}
async function command(type,args={}){
 const result=await api('/api/commands',{method:'POST',body:{commandId:crypto.randomUUID(),type,args}});await refresh();return result;
}
function history(){
 const d=$('historyList');d.replaceChildren();
 if(!state.history.length)d.append(el('div','empty',t('noHistory')));
 for(const b of state.history){
   const row=el('div','detail-line'),left=el('div'),right=el('div','mono');
   left.append(el('strong','',lang==='zh'?b.missionNameZh:b.missionName),el('div','tiny dim',`${b.regionId} · ${shortTime(b.issuedAt)} · ${t(b.status)}`));
   right.textContent=b.settlement?`${outLabel(b.settlement.outcome)} / +${fmt(b.settlement.reward)}`:t(b.status);
   row.append(left,right);d.append(row);
 }
 show('historyDialog');
}
const eventTypes=[['battle.settled','victory'],['region.captured','capture'],['region.owner_changed','adminChange'],['contest.opened','open'],['contest.closed','close'],['mission.published','published'],['order.published','orderPublished'],['order.completed','orderDone'],['campaign.finished','campaignDone']];
async function openArchive(){
 fillSelect('archiveRegion',[{value:'',label:t('allRegions')},...map.regions.map(r=>({value:r.id,label:`${r.id} · ${regionName(r.id)}`}))],filterRegion??'');
 fillSelect('archiveType',[{value:'',label:t('allEvents')},...eventTypes.map(([v,k])=>({value:v,label:v==='battle.settled'?(lang==='zh'?'对局结算':'Battle settled'):t(k)}))],'');
 fillSelect('archivePlayer',[{value:'',label:t('allPlayers')},...state.players.map(p=>({value:p.id,label:loc(p)}))],'');
 show('archiveDialog');await loadArchive(false);
}
async function loadArchive(older){
 try{
   const q=new URLSearchParams({limit:'30'});
   if(older&&archiveNext)q.set('before',archiveNext);
   for(const [key,id] of [['region','archiveRegion'],['type','archiveType'],['player','archivePlayer']])if($(id).value)q.set(key,$(id).value);
   const page=await api('/api/activity?'+q);
   const d=$('archiveList');if(!older)d.replaceChildren();
   for(const e of page.items)d.append(eventRow(e,true));
   if(!d.children.length)d.append(el('div','empty',t('noActivity')));
   archiveNext=page.next;$('archiveMore').hidden=!archiveNext;
 }catch(e){reportError(e)}
}
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>close(b.dataset.close)));
$('menuButton').addEventListener('click',()=>show('menuDialog'));
$('themeSelect').addEventListener('change',()=>{themeId=$('themeSelect').value;applyTheme()});
$('languageSelect').addEventListener('change',()=>{lang=$('languageSelect').value;localStorage.setItem('owdt-language',lang);applyLang()});
$('playerSelect').addEventListener('change',async()=>{if(busy){$('playerSelect').value=playerId;return}playerId=$('playerSelect').value;localStorage.setItem('owdt-player',playerId);filterRegion=null;try{await refresh()}catch(e){reportError(e)}});
$('clearFilter').addEventListener('click',()=>{filterRegion=null;selected=null;renderMap();renderMissions()});
$('historyButton').addEventListener('click',history);
$('archiveButton').addEventListener('click',openArchive);
$('archiveSearch').addEventListener('click',()=>loadArchive(false));$('archiveMore').addEventListener('click',()=>loadArchive(true));
for(const [id,type,args] of [['pauseButton','world.pause',{}],['resumeButton','world.resume',{}],['advanceButton','world.advance',{ticks:1}]])$(id).addEventListener('click',async()=>{try{await command(type,args);toast(t('updated'))}catch(e){reportError(e)}});
$('refreshButton').addEventListener('click',async()=>{try{await refresh();toast(t('updated'))}catch(e){reportError(e)}});
$('consoleButton').addEventListener('click',()=>{close('menuDialog');show('consoleDialog')});
$('executeCommand').addEventListener('click',async()=>{try{const value=JSON.parse($('commandInput').value),r=await command(value.type,value.args??{});setText('commandOutput',JSON.stringify(r,null,2));toast(t('updated'))}catch(e){setText('commandOutput',e.message);reportError(e)}});
$('resetButton').addEventListener('click',async()=>{if(!confirm(t('resetConfirm')))return;try{await api('/api/reset',{method:'POST',body:{}});selected=filterRegion=null;view=[...baseView];setView();await refresh();close('menuDialog');toast(t('newCampaign'))}catch(e){reportError(e)}});
$('tickerPause').addEventListener('click',()=>{newsPaused=!newsPaused;document.querySelector('.ticker').classList.toggle('paused',newsPaused);setText('tickerPause',newsPaused?'▶':'Ⅱ');$('tickerPause').title=t(newsPaused?'newsResume':'newsPause')});
$('zoomIn').addEventListener('click',()=>zoom(1.35));$('zoomOut').addEventListener('click',()=>zoom(1/1.35));$('fitMap').addEventListener('click',()=>{view=[...baseView];setView()});
const mapSvg=$('worldMap');
function mapPoint(clientX,clientY){
 const p=mapSvg.createSVGPoint();p.x=clientX;p.y=clientY;return p.matrixTransform(mapSvg.getScreenCTM().inverse());
}
mapSvg.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.15:1/1.15,mapPoint(e.clientX,e.clientY))},{passive:false});
mapSvg.addEventListener('pointerdown',e=>{if(e.button!==0)return;moved=false;drag={x:e.clientX,y:e.clientY,view:[...view]};});
mapSvg.addEventListener('pointermove',e=>{
 if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(Math.abs(dx)+Math.abs(dy)>5){moved=true;mapSvg.classList.add('dragging');try{mapSvg.setPointerCapture(e.pointerId)}catch{}
 const scale=mapSvg.getScreenCTM().a;view=[drag.view[0]-dx/scale,drag.view[1]-dy/scale,drag.view[2],drag.view[3]];clampView();setView()}
});
function endDrag(){drag=null;mapSvg.classList.remove('dragging');setTimeout(()=>moved=false,0)}
mapSvg.addEventListener('pointerup',endDrag);mapSvg.addEventListener('pointercancel',endDrag);mapSvg.addEventListener('pointerleave',()=>{if(!moved)drag=null});
async function init(){
 try{
   const session=await api('/api/session');token=session.token;
   [map,themes]=await Promise.all([api('/api/map'),api('/api/themes')]);
   buildMap();applyTheme();
   try{await refresh()}catch{playerId='black-crab';await refresh()}
   applyLang();setInterval(()=>{if(!busy)refresh().catch(e=>reportError(e))},30000);
 }catch(e){setText('mapLoading',t('mapError'));reportError(e)}
}
init();
