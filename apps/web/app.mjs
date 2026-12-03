import {Geoscape} from './geoscape.mjs?v=015';
import {translate,localizedRecord} from './i18n.mjs?v=015';
const $=id=>document.getElementById(id);
const NS='http://www.w3.org/2000/svg';
let dict={en:{},zh:{}};

let lang=localStorage.getItem('owdt-language')??(navigator.language?.startsWith('zh')?'zh':'en'),themeId=localStorage.getItem('owdt-theme')||'command-default';
let playerId='black-crab',token='',map,themes=[],state,selected=null,filterRegion=null,busy=false,archiveNext=null,toastTimer,newsPaused=false;
let geoscape=null,planets=[],scenarioPackages=[],activePlanet=null,selectedCoop=null;
const defs=new Map(),displayMaps=new Map();
let selectorMap=null,selectorLang=null,sectorOptions=[],archiveSelectorMap=null,archiveSelectorLang=null,lastMapStatus=null;
let viewEpoch=0;
let eventReadKey='',eventRead=new Set(),displayedEvent=null,replayingEvent=false,eventPumpQueued=false;
let frontTab='start',selectedPreset=null,localSettings=null,ready=false,entering=false,settingsBusy=false,probeReport=null;
let campaignSaves=[],setupDraft=null,historySaveId=null,historyData=null,historySerial=0,historyLoading=false;
let showDevelopment=false,carouselReveal=false;
const catalogs=()=>({en:dict.en,'zh-CN':dict.zh});
const locale=()=>lang==='zh'?'zh-CN':'en';
const t=(k,p)=>translate(catalogs(),locale(),k,p);
const loc=(o,field='name')=>localizedRecord(catalogs(),locale(),o,field);
const fac=id=>loc(state?.factions?.find(f=>f.id===id))||id||'—';
const zoneType=r=>t(r?.domain==='water'?'navalZone':map?.planet==='moon'?'surfaceZone':'landZone');
const regionName=id=>{const r=defs.get(id);return r?`${zoneType(r)} ${r.sectorCode??r.id}`:'—'};
const sectorLabel=r=>`${regionName(r.id)} · ${r.coordinateLabel??''}`;
const nodeLabel=s=>s?`${t('strategicNode')} ${String((map?.sites??[]).findIndex(x=>x.id===s.id)+1).padStart(2,'0')}`:'—';
const el=(tag,cls='',value='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e};
const svg=(tag,attrs={})=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e};
const fmt=v=>Number(v).toLocaleString(lang==='zh'?'zh-CN':'en-US');
const pad=v=>String(v).padStart(2,'0');
const requestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
const outLabel=o=>o==='win'?t('victory'):o==='loss'?t('defeat'):t('drawn');
const shortTime=stamp=>{const d=new Date(stamp);return `${pad(d.getHours())}:${pad(d.getMinutes())}`};
async function api(path,{method='GET',body}={}){
 const res=await fetch(path,{method,cache:'no-store',headers:method==='POST'?{'Content-Type':'application/json','X-OWDT-Token':token}:{},body:body===undefined?undefined:JSON.stringify({...body,...(state?.campaignId&&path!=='/api/settings'?{campaignId:state.campaignId}:{})})});
 const value=await res.json();if(!res.ok){const e=Error(value.message??`HTTP ${res.status}`);e.code=value.error;throw e}return value;
}
function toast(msg,error=false){
 const e=$('toast');e.textContent=msg;e.style.borderColor=error?'#c98170':'var(--accent)';e.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{e.hidden=true},4500);
}
function reportError(e){const key='error.'+e.code,msg=`${t('failed')}: ${dict[lang]?.[key]??e.message}`;if(!$('frontScreen').hidden)setText('frontMessage',msg);else toast(msg,true)}
function setText(id,v){$(id).textContent=v}
function fillSelect(id,options,value){
 const s=$(id);s.replaceChildren(...options.map(o=>{const opt=el('option','',o.label);opt.value=o.value;return opt}));if(options.some(o=>o.value===value))s.value=value;
}
function button(text,handler,cls=''){const b=el('button',cls,text);b.type='button';b.addEventListener('click',handler);return b}
function show(id){const d=$(id);if(!d.open)d.showModal()}
function close(id){if($(id).open)$(id).close()}
function syncEventReads(){
 const key=state?`owdt-events-read:${state.campaignId}:${state.player.id}`:'';
 if(key===eventReadKey)return;
 eventReadKey=key;eventRead=new Set();
 if(key)try{const saved=JSON.parse(localStorage.getItem(key)??'[]');if(Array.isArray(saved))eventRead=new Set(saved.filter(x=>typeof x==='string'))}catch{}
}
function eventItems(){return state?.eventNotices??[]}
function unreadEvents(){syncEventReads();return eventItems().filter(e=>!eventRead.has(e.id))}
function queueEventPump(){
 if(eventPumpQueued)return;eventPumpQueued=true;
 queueMicrotask(()=>{
  eventPumpQueued=false;
  if(!state||entering||busy||$('shell').hidden||document.querySelector('dialog[open]'))return;
  const item=unreadEvents()[0];if(item)openCampaignEvent(item);
 });
}
function renderCampaignEvent(){
 const item=displayedEvent;if(!item)return;
 const dialog=$('campaignEventDialog');
 dialog.dataset.kind=item.kind;
 setText('eventSequence',item.id);
 setText('eventKind',t('eventKind.'+item.kind));
 setText('eventMeta',`${loc(state?.scenario)} · ${t('warCycle')} ${String(item.tick).padStart(3,'0')}`);
 setText('eventTitle',t(item.titleKey,item.params));
 setText('eventText',t(item.bodyKey,item.params));
 const region=$('eventRegion');region.hidden=!item.regionId;
 if(item.regionId)region.textContent=`${t('eventRelatedZone')}: ${regionName(item.regionId)}`;
 setText('eventQueueCount',replayingEvent?t('eventFromArchive'):t('eventUnreadCount',{count:unreadEvents().length}));
 setText('eventAcknowledge',replayingEvent?t('eventBackToArchive'):t(item.acknowledgeKey,item.params));
}
function openCampaignEvent(item,replay=false){
 if(!state)return;
 displayedEvent=item;replayingEvent=replay;renderCampaignEvent();show('campaignEventDialog');
}
function acknowledgeCampaignEvent(){
 const item=displayedEvent,replay=replayingEvent;if(!item)return;
 if(!replay){
  syncEventReads();eventRead.add(item.id);
  try{localStorage.setItem(eventReadKey,JSON.stringify([...eventRead]))}catch{}
 }
 displayedEvent=null;replayingEvent=false;close('campaignEventDialog');
 if(replay){renderEventArchive();show('eventArchiveDialog')}else queueEventPump();
}
function renderEventArchive(){
 syncEventReads();const list=$('eventArchiveList');list.replaceChildren();
 for(const item of [...eventItems()].reverse()){
  const b=el('button','event-archive-row');b.type='button';
  const info=el('div','');info.append(el('strong','',t(item.titleKey,item.params)),el('small','dim',`${t('eventKind.'+item.kind)} · ${t('warCycle')} ${item.tick}${item.regionId?' · '+regionName(item.regionId):''}`));
  b.append(info,el('span','micro accent',eventRead.has(item.id)?t('eventRead'):t('eventUnread')));
  b.addEventListener('click',()=>{close('eventArchiveDialog');openCampaignEvent(item,true)});list.append(b);
 }
 if(!list.children.length)list.append(el('p','dim',t('noCampaignEvents')));
}
let newsRecords=[],newsNext=null,newsSelected=null,newsReadKey='',newsRead=new Set(),newsRequest=0,newsLoading=false,newsError='',newsQuery={category:'',cycle:''};
let receipt=null,receiptFromHistory=false;
const newsTitle=n=>n.article?t(n.article.titleKey,n.params):newsMessage(n);
const newsMessage=n=>n.messageKey&&Object.hasOwn(dict.en,n.messageKey)?t(n.messageKey,n.params):loc(n,'text');
function syncNewsReads(){
 const key=state?`owdt-news-read:${state.campaignId}:${state.player.id}`:'';
 if(key===newsReadKey)return;newsReadKey=key;newsRead=new Set();
 if(key)try{const v=JSON.parse(localStorage.getItem(key)??'[]');if(Array.isArray(v))newsRead=new Set(v.filter(x=>typeof x==='string'))}catch{}
}
function renderNewsReader(){
 if(!state)return;syncNewsReads();
 setText('newsCampaign',`${state.campaignParameters?state.saveName:loc(state.scenario)} / ${t('warCycle')} ${state.tick}`);
 const sel=$('newsCategory'),category=sel.value||newsQuery.category;
 fillSelect('newsCategory',[{value:'',label:t('all')},...['headquarters','frontline','correspondence','brief'].map(k=>({value:k,label:t('newsCategory.'+k)}))],category);
 const list=$('newsList');list.replaceChildren();
 const shown=newsRecords.filter(n=>!$('newsUnreadOnly').checked||!newsRead.has(n.id));
 for(const n of shown){
  const b=el('button','news-entry'+(newsSelected?.id===n.id?' current':''));
  b.type='button';b.setAttribute('aria-pressed',String(newsSelected?.id===n.id));
  const meta=el('div','news-entry-meta');meta.append(el('span','',`${t('newsCategory.'+n.category)} · ${t('tick')} ${n.tick}`),el('span',newsRead.has(n.id)?'dim':'accent',newsRead.has(n.id)?t('eventRead'):t('eventUnread')));
  b.append(meta,el('strong','',newsTitle(n)));
  if(n.article)b.append(el('small','dim',t(n.article.summaryKey,n.params)));
  b.addEventListener('click',()=>{newsSelected=n;newsRead.add(n.id);try{localStorage.setItem(newsReadKey,JSON.stringify([...newsRead]))}catch{}renderNewsReader();$('newsArticle').scrollTop=0});
  list.append(b);
 }
 if(!list.children.length)list.append(el('p','empty',newsLoading?t('newsLoading'):t('newsNoRecords')));
 setText('newsLoadStatus',newsError|| (newsLoading?t('newsLoading'):t('newsLoaded',{count:newsRecords.length})));
 $('newsMore').hidden=newsNext===null;$('newsMore').disabled=newsLoading;
 $('newsReload').disabled=newsLoading;$('newsFilter').disabled=newsLoading;
 const body=$('newsArticle'),n=newsSelected;body.replaceChildren();
 if(!n){
  body.append(el('div','news-reader-empty',t('newsChooseArticle')));return;
 }
 body.append(el('div','micro accent',`${t('newsCategory.'+n.category)} / ${n.id}`),
  el('h2','news-title',newsTitle(n)),
  el('div','news-byline',`${t('warCycle')} ${n.tick} · ${n.article?t(n.article.authorKey,n.params):t('broadcast')}`));
 if(n.article){
  body.append(el('p','news-summary',t(n.article.summaryKey,n.params)));
  const rule=el('div','news-rule');body.append(rule);
  for(const key of n.article.paragraphKeys)body.append(el('p','news-paragraph',t(key,n.params)));
  const source=el('div','news-source');source.append(el('span','micro accent',t('newsSource')),el('p','',newsMessage(n)));body.append(source);
 }else body.append(el('p','news-paragraph',newsMessage(n)));
 if(n.regionId)body.append(button(`${t('locate')} · ${regionName(n.regionId)}`,()=>{close('newsDialog');selectRegion(n.regionId,true,true)},'news-locate'));
 body.append(el('div','news-disclaimer tiny dim',t('newsFictionNote')));
}
async function fetchNews(reset=false){
 if(!state)return;
 if(reset){newsRecords=[];newsNext=null;newsSelected=null}
 else if(newsLoading||newsNext===null)return;
 const serial=++newsRequest,epoch=viewEpoch,campaign=state.campaignId;
 const query=new URLSearchParams({campaignId:campaign,limit:'20'});
 if(newsQuery.category)query.set('category',newsQuery.category);
 if(newsQuery.cycle!=='')query.set('cycle',newsQuery.cycle);
 if(!reset)query.set('before',String(newsNext));
 newsLoading=true;newsError='';renderNewsReader();
 try{
  const data=await api('/api/news?'+query.toString());
  if(serial!==newsRequest||epoch!==viewEpoch||state?.campaignId!==campaign||!$('newsDialog').open)return;
  const byId=new Map(newsRecords.map(n=>[n.id,n]));
  for(const n of data.items)byId.set(n.id,n);
  newsRecords=[...byId.values()];newsNext=data.next;
 }catch(e){if(serial===newsRequest)newsError=`${t('failed')}: ${e.message}`}
 finally{if(serial===newsRequest){newsLoading=false;if($('newsDialog').open)renderNewsReader()}}
}
function openNewsReader(){
 if(!state)return;
 newsQuery={category:'',cycle:''};$('newsCycle').value='';$('newsCategory').value='';$('newsUnreadOnly').checked=false;
 newsRecords=[];newsNext=null;newsSelected=null;newsLoading=false;newsError='';
 show('newsDialog');fetchNews(true);
}
function applyNewsFilter(){
 if(!$('newsCycle').checkValidity()){$('newsCycle').reportValidity();return}
 newsQuery={category:$('newsCategory').value,cycle:$('newsCycle').value};fetchNews(true);
}
const signed=v=>`${v>0?'+':v<0?'−':''}${fmt(Math.abs(v))}`;
function receiptLine(host,label,value){
 const row=el('div','detail-line');row.append(el('span','dim',label),el('strong','mono',value));host.append(row);
}
function renderReceipt(){
 if(!receipt)return;
 const {battle:b,result:r,currentTick}=receipt,d=$('receiptBody');d.replaceChildren();
 const head=el('div','receipt-heading');head.dataset.outcome=r.outcome;
 head.append(el('div','micro accent',`${t(b.adapterId==='vera20k'?'backendVera':'mock')} / ${regionName(b.regionId)}`),el('h2','',outLabel(r.outcome)),el('p','',loc(b,'missionName')));
 head.querySelector('h2').id='receiptTitle';d.append(head);
 const metrics=el('div','receipt-metrics');
 for(const [label,value] of [[t('receiptFunds'),signed(r.reward)],[t('receiptContribution'),fmt(r.contribution)],[t('receiptApplied'),signed(r.appliedContestDelta)]]){
  const item=el('div','receipt-metric');item.append(el('strong','mono',value),el('small','dim',label));metrics.append(item);
 }
 d.append(metrics);
 receiptLine(d,t('baseWarContribution'),`${fmt(r.baseContribution)} × ${r.contributionMultiplier}`);
 receiptLine(d,t('receiptNodeBonus'),signed(r.siteRewardBonus??0));
 receiptLine(d,t('receiptActionCycle'),fmt(r.actionCycle));
 receiptLine(d,t('receiptSettledCycle'),fmt(r.tick));
 if(currentTick!==undefined)receiptLine(d,t('receiptWorldCycle'),fmt(currentTick));
 d.append(el('p','tiny dim',t('receiptDirectionNote')),el('p','tiny dim',t('receiptSource')+': '+r.trustClass));
 const actions=el('div','button-row');
 actions.append(button(t(receiptFromHistory?'receiptBackHistory':'receiptContinue'),()=>close('battleReceiptDialog')));
 d.append(actions);
}
function openReceipt(b,r,fromHistory=false,currentTick){
 if(!b||!r)return;receipt={battle:b,result:r,currentTick};receiptFromHistory=fromHistory;renderReceipt();show('battleReceiptDialog');
}
function relationLabel(status){return t('relation.'+status)}
function renderRelations(host,relations,factions){
 if(!relations?.length)return;
 const names=id=>loc(factions.find(f=>f.id===id));
 const list=el('div','force-relations');
 list.append(el('div','micro accent',t('factionRelations')));
 for(const r of relations){
  const row=el('div','force-relation');row.dataset.relation=r.status;
  row.append(el('span','',names(r.a)),el('span','relation-tag',relationLabel(r.status)),el('span','',names(r.b)));list.append(row);
 }
 host.append(list);
}
function renderForces(){
 if(!state)return;
 const host=$('forcesBody');host.replaceChildren();
 const forces=state.forces,regions=Object.values(state.regions),counts={},landCounts={},sites={};
 for(const r of regions){
  counts[r.ownerFactionId]=(counts[r.ownerFactionId]??0)+1;
  if(defs.get(r.regionId)?.domain==='land')landCounts[r.ownerFactionId]=(landCounts[r.ownerFactionId]??0)+1;
 }
 for(const n of Object.values(state.siteControl??{}))sites[n.ownerFactionId]=(sites[n.ownerFactionId]??0)+1;
 const intro=el('div','forces-intro');
 intro.append(el('span','micro accent',`${t('warCycle')} ${pad(state.tick)} / ${loc(state.scenario)}`),el('p','tiny dim',t(forces?'forceOverviewNote':'forceLegacyNote')));
 host.append(intro);
 const grid=el('div','forces-grid');
 for(const f of state.factions){
  const card=el('section','force-card'),stat=forces?.stats[f.id],heading=el('div','force-card-heading'),dot=el('i','faction-swatch');
  dot.style.background=f.color;card.style.setProperty('--faction-color',f.color);
  heading.append(dot,el('strong','',loc(f)));card.append(heading);
  const control=el('div','force-count');
  control.append(el('strong','mono',fmt(counts[f.id]??0)),el('span','tiny dim',`${t('sectors')} · ${regions.length?(100*(counts[f.id]??0)/regions.length).toFixed(1):'0.0'}%`));card.append(control);
  receiptLine(card,t('forceLandZones'),fmt(landCounts[f.id]??0));
  receiptLine(card,t('strategicNode'),fmt(sites[f.id]??0));
  receiptLine(card,t('factionStrength'),`${state.campaignParameters?.factionStrengths[f.id]??100}%`);
  if(stat){
   receiptLine(card,t('forceHuman'),fmt(stat.humans));
   receiptLine(card,t('forceVirtual'),fmt(stat.virtuals));
   receiptLine(card,t('forceBattleRecord'),`${fmt(stat.wins)} / ${fmt(stat.losses)} / ${fmt(stat.draws)}`);
  }
  grid.append(card);
 }
 host.append(grid);
 const middle=el('div','forces-middle');
 renderRelations(middle,forces?.relations,state.factions);
 const fronts=el('div','forces-fronts');
 fronts.append(el('div','micro accent',t('forceActiveFronts')));
 const active=regions.filter(r=>r.contest);
 for(const r of active){
  const c=r.contest,row=el('button','force-front-row');row.type='button';
  const left=el('div','');
  left.append(el('strong','',regionName(r.regionId)),el('small','dim',`${fac(c.attackerFactionId)} → ${fac(r.ownerFactionId)}`));
  row.append(left,el('span','mono accent',`${fmt(c.progress)} / ${fmt(c.target)} WP`));
  row.addEventListener('click',()=>{close('forcesDialog');selectRegion(r.regionId,true,true)});fronts.append(row);
 }
 if(!active.length)fronts.append(el('p','tiny dim',t('forceNoFronts')));
 middle.append(fronts);host.append(middle);
 if(!forces)return;
 const roster=el('div','forces-roster');
 const total=forces.roster.filter(p=>p.actorKind==='virtual').reduce((sum,p)=>sum+p.stats.wins+p.stats.losses+p.stats.draws,0);
 const top=el('div','force-roster-heading');
 top.append(el('div','micro accent',t('forceCommands')),el('span','tiny dim',t('forceSimulatedCount',{count:total})));
 roster.append(top);
 if(forces.simulation?.enabled)roster.append(el('p','tiny dim',t('forceScheduleNote',{cycles:forces.simulation.everyTicks,count:forces.simulation.maxActionsPerTick})));
 for(const g of forces.commands){
  const item=el('div','force-group'),head=el('div','force-group-heading');
  head.append(el('strong','',loc(g)),el('span','tiny dim',fac(g.factionId)));item.append(head);
  for(const id of g.memberIds){
   const actor=forces.roster.find(p=>p.id===id);if(!actor)continue;
   const row=el('div','force-member'),name=el('div','');
   name.append(el('strong','',loc(actor)),el('small','dim',actor.actorKind==='virtual'?t(actor.active?'forceAssigned':'forceWaiting'):t('forceHuman')));
   row.append(name,el('span','tiny dim',actor.actorKind==='virtual'?t('actorVirtual'):t('forceHuman')),el('span','mono',`${fmt(actor.stats.wins)} / ${fmt(actor.stats.losses)} / ${fmt(actor.stats.draws)}`));item.append(row);
  }
  roster.append(item);
 }
 host.append(roster,el('p','tiny dim',t('forceSimulationNote')));
}
function applyLang(){
 document.documentElement.lang=lang==='zh'?'zh-CN':'en';
 document.querySelectorAll('[data-t]').forEach(e=>e.textContent=t(e.dataset.t));
 $('languageSelect').value=lang;$('frontLanguage').value=lang;$('hudToggle').textContent=t($('shell').classList.contains('atlas-only')?'showHud':'hideHud');
 $('tickerPause').title=t(newsPaused?'newsResume':'newsPause');
 if(state){render();if($('newsDialog').open)renderNewsReader();if($('battleReceiptDialog').open)renderReceipt();if($('campaignEventDialog').open)renderCampaignEvent();if($('eventArchiveDialog').open)renderEventArchive();if($('campaignBriefingDialog').open)packageBriefing($('campaignBriefingBody'),planets.find(p=>p.id===activePlanet),{live:true})}if(lastMapStatus)renderMapStatus(lastMapStatus);if(ready)renderFront();
}
function applyTheme(){
 const theme=themes.find(x=>x.id===themeId)??themes[0];if(!theme)return;
 themeId=theme.id;
 for(const [k,v] of Object.entries(theme.tokens))if(/^#[0-9a-f]{6}$/i.test(v))document.documentElement.style.setProperty(`--${k}`,v);
 localStorage.setItem('owdt-theme',themeId);$('frontTheme').value=themeId;geoscape?.schedule();
}
function buildMap(){
 defs.clear();for(const r of map.regions)defs.set(r.id,r);
 if(!geoscape)geoscape=new Geoscape($('geoscapeHost'),{onSelect:id=>selectRegion(id,true),onZoom:z=>setText('zoomLabel',`${Math.round(z*100)}%`),getLabel:r=>regionName(r.id),getSiteLabel:nodeLabel,onStatus:renderMapStatus,onError:reportError});
 geoscape.setMap(map);lastMapStatus=null;
 $('mapLoading').hidden=true;
}
function refreshMapSelectors(){
 const dropdown=$('regionSelect');
 if(selectorMap!==map||selectorLang!==lang){
  selectorMap=map;selectorLang=lang;
  sectorOptions=map.regions.map(r=>({value:r.id,label:sectorLabel(r)})).sort((a,b)=>a.label.localeCompare(b.label,lang));
  const sites=map.sites??[];
  fillSelect('regionSelect',[{value:'',label:t('locateRegion')},...sites.map(s=>({value:'site:'+s.id,label:nodeLabel(s)})),...sectorOptions],selected??'');
 }else{
  const current=dropdown.value;
  const site=current.startsWith('site:')?map.sites?.find(s=>s.id===current.slice(5)):null;
  if(!site||site.regionId!==selected){const value=selected??'';if(current!==value)dropdown.value=value}
 }
}
function renderMapStatus(status){
 lastMapStatus=status;
 const label=$('mapDetailStatus');if(!label)return;
 const message=status.failed?t('mapDetailFailed'):status.pending?t('mapDetailLoading',{count:status.pending}):t('mapLod.'+status.level);
 if(label.textContent!==message)label.textContent=message;
 label.classList.toggle('accent',!!status.pending||!!status.failed);
}
async function loadDisplayMap(key){
 const preset=planets.find(p=>p.id===key);
 const cacheKey=preset?`${preset.packageId}:${preset.packageVersion}:${preset.mapId}:${preset.mapVersion??''}`:key;
 if(displayMaps.has(cacheKey))return displayMaps.get(cacheKey);
 const value=await api('/api/map?atlas=009&planet='+encodeURIComponent(key));
 // Do not retain multiple copies of the same static atlas for solo/co-op.
 displayMaps.set(cacheKey,value);return value;
}
function renderMap(){
 if(!map||!state||!geoscape)return;
 geoscape.setState(state,selected);
 setText('mapMeta',`${loc(map).toUpperCase()} / ${fmt(map.regions.length)} ${t('sectors')} / ${t('projection.'+map.projection)} / SVG`);
 const read=$('regionReadout');read.replaceChildren(el('div','micro dim',t('region')));
 if(selected&&state.regions[selected]){
  const r=state.regions[selected],d=defs.get(selected);
  const lat=`${Math.abs(d.lat).toFixed(1)}°${d.lat>=0?'N':'S'}`,lon=`${Math.abs(d.lon).toFixed(1)}°${d.lon>=0?'E':'W'}`;
  const area=Math.round(d.areaSteradians*map.radiusKm**2);
  read.append(el('strong','',regionName(selected)),el('small','',`${lat} / ${lon} · ${t('owner')}: ${fac(r.ownerFactionId)}`));
  read.append(el('small','',`${t('sectorArea')}: ${t('approx')} ${fmt(area)} km²`));
  for(const site of (map.sites??[]).filter(s=>s.regionId===selected)){
   const info=state.siteControl?.[site.id],capacity=info?.effects?.filter(e=>e.type==='strategic.capacity').reduce((a,e)=>a+e.value,0)??0;
   const bonus=info?.effects?.filter(e=>e.type==='battle.rewardFlat').reduce((a,e)=>a+e.value,0)??0;
   read.append(el('small','accent',`${t('strategicNode')} · ${nodeLabel(site)} · ${fac(info?.ownerFactionId)}${capacity?` · ${t('capacity')} +${capacity}`:''}${bonus?` · ${t('reward')} +${bonus}`:''}`));
  }
  if(r.contest){
   const c=r.contest;
   read.append(el('small','accent',`${t('attacker')}: ${fac(c.attackerFactionId)} · ${fmt(c.progress)}/${fmt(c.target)} ${t('warPoints')}`));
   if(state.player.factionId===c.attackerFactionId)read.append(el('small','',t('remainingCapture',{points:fmt(c.target-c.progress)})));
  }
  else read.append(el('small','',t('stable')));
 }else read.append(el('strong','',t('selectSector')),el('small','',t('geographic')));
 const legend=$('mapLegend');legend.replaceChildren();
 for(const f of state.factions){const entry=el('span'),dot=el('i','legend-dot');dot.style.background=f.color;entry.append(dot,document.createTextNode(fac(f.id)));legend.append(entry)}
 const sea=el('span');sea.append(el('i','legend-dot sea-zone'),document.createTextNode(t('navalZone')));if(map.planet==='earth')legend.append(sea);
 const core=el('span');core.append(el('i','legend-dot strategic-node'),document.createTextNode(t('strategicNode')));legend.append(core);
 const contested=el('span');contested.append(el('i','legend-dot contested'),document.createTextNode(t('contested')));legend.append(contested);
 refreshMapSelectors();
}
function selectRegion(id,filter=false,locate=false){
 if(!defs.has(id))return;selected=id;if(filter)filterRegion=id;
 if(locate)geoscape?.focus(id);
 renderMap();renderMissions();queueEventPump();
}
function formatEvent(e){
 const p=e.payload,where=p.regionId?regionName(p.regionId):'';
 switch(e.type){
  case 'battle.settled':return [ `${loc(p,'playerName')} · ${outLabel(p.outcome)}`, `${where} · ${t('appliedWarPoints')} ${signed(p.appliedContestDelta??0)} · ×${p.contributionMultiplier??1} · ${t(p.trustClass==='simulated'?'actorVirtual':p.trustClass==='vera20k-local'?'backendVera':'mock')}` ];
  case 'faction.relation_changed':return [t('factionRelationChanged'),`${fac(p.a)} / ${fac(p.b)} · ${relationLabel(p.oldStatus)} → ${relationLabel(p.status)}`];
  case 'region.captured':case 'region.owner_changed':return [t(e.type==='region.captured'?'capture':'adminChange'),`${where} · ${fac(p.oldOwner)} → ${fac(p.newOwner)}`];
  case 'site.control_changed':return [t('siteControlChanged'),`${nodeLabel(map?.sites?.find(s=>s.id===p.siteId))} · ${fac(p.oldOwner)} → ${fac(p.newOwner)}`];
  case 'contest.opened':return [t('open'),where];
  case 'contest.closed':return [t('close'),`${where} · ${dict[lang]?.['reason.'+p.reason]??p.reason}`];
  case 'mission.published':return [t('published'),loc(p)];
  case 'order.published':return [t('orderPublished'),loc(p)];
  case 'order.completed':return [t('orderDone'),`${loc(p)} · ${p.progress}/${p.target}`];
  case 'campaign.finished':return [t('campaignDone'),dict[lang]?.['outcome.'+p.outcome]??p.outcome];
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
   const first=el('div','mission-meta');first.append(el('span','',regionName(m.regionId)),el('span','accent',`${t('standard')} · ${t(state.executionBackend==='vera20k'?'backendVera':'mock')}`));
   const last=el('div','mission-meta');last.append(el('span','',`${t('warPoints')} ${fmt(m.contribution)} · ×${m.contributionMultiplier}`),el('span','accent',`+${fmt(m.reward)}`));
   item.append(first,el('strong','',loc(m)),last);
   item.addEventListener('click',()=>{selected=m.regionId;geoscape?.focus(m.regionId);renderMap();openMission(m.id)});
   list.append(item);
 }
 if(!missions.length)list.append(el('div','empty',t('noMissions')));
 renderBattle();
}
function renderBattle(){
 if(!state)return;
 const box=$('battleBox'),b=state.activeBattle;box.replaceChildren();box.hidden=!b;if(!b)return;
 box.append(el('div','micro accent',t(b.adapterId==='vera20k'?'backendVera':'mock')),el('div','',loc(b,'missionName')));
 if(busy){box.append(el('p','tiny dim',t('running')));return}
 const actions=el('div','battle-actions');
 if(b.adapterId==='vera20k'){
  if(state.runtimeBattle?.id===b.id)actions.append(button(t('trackVera'),()=>runVera(b.id,true)));
  else actions.append(button(t('launchVera'),()=>runVera(b.id)));
 }else for(const outcome of ['win','loss','draw'])actions.append(button(t(outcome),()=>runBattle(b.id,outcome)));
 if(state.runtimeBattle?.id!==b.id)actions.append(button(t('abort'),()=>abortBattle(b.id)));
 box.append(actions);
}
function render(){
 if(!state)return;
 const p=state.player,o=state.orders[0];
 setText('callsign',loc(p).toUpperCase());setText('faction',fac(p.factionId).toUpperCase());
 setText('commanderTime',String(state.tick).padStart(3,'0'));setText('commanderFaction',fac(p.factionId));
 const group=state.forces?.commands.find(g=>g.memberIds.includes(p.id));$('commanderCommandRow').hidden=!group;setText('commanderCommand',group?loc(group):'—');
 if($('forcesDialog').open)renderForces();
 setText('commanderAlliance',loc(p.alliance)||t('unassigned'));setText('commanderSquad',loc(p.squad)||t('unassigned'));
 setText('campaignName',state.campaignParameters?state.saveName:loc(state.scenario).toUpperCase());setText('clock',`${t('warCycle')} ${String(state.tick).padStart(3,'0')}`);
 setText('phase',`${t('phase')} ${pad(state.phase)}`);
 const m=!o?state.missions.find(m=>state.regions[m.regionId]?.contest?.id===m.contestId):null;
 const c=m?state.regions[m.regionId].contest:null;
 const progress=o??c;
 setText('orderKind',o?t('major'):c?t('currentFront'):t('major'));
 setText('orderTitle',o?loc(o):m?loc(m):t('orderEmpty'));
 setText('orderCount',progress?`${fmt(progress.progress)} / ${fmt(progress.target)}${c?' WP':''}`:'—');
 $('orderProgress').style.width=progress?`${100*progress.progress/progress.target}%`:'0%';
 setText('orderDeadline',o||m?`${Math.max(0,(o??m).expiresAtTick-state.tick)} ${t('timeRemaining')}`:'—');
 setText('campaignStatus',t(state.status==='finished'?'finished':state.paused?'paused':'active'));
 $('pauseButton').disabled=state.paused||state.status==='finished';$('resumeButton').disabled=!state.paused||state.status==='finished';$('advanceButton').disabled=!state.paused||state.status==='finished';
 setText('supply',fmt(p.supply));setText('record',`${p.stats.wins} ${t('winsShort')} / ${p.stats.losses} ${t('lossesShort')} / ${p.stats.draws} ${t('drawsShort')}`);
 setText('personalCycle',`${t('actionCycle')}: ${p.actionCycle??0}`);
 setText('coreCapacity',`${t('capacity')}: ${fmt(state.factionBonuses?.[p.factionId]?.['strategic.capacity']??0)}`);
 setText('modeLabel',`${t('mode.'+state.campaignMode)} · ${t(state.campaignParameters?'baseStrategicMultiplier':'warMultiplier')} ×${state.contributionMultiplier}`);
 $('gridToggle').textContent=t(geoscape?.grid?'hideGrid':'showGrid');
 $('gridToggle').setAttribute('aria-pressed',String(!!geoscape?.grid));

 const feed=$('activityList');feed.replaceChildren(...state.activity.slice(0,5).map(e=>eventRow(e)));if(!feed.children.length)feed.append(el('div','empty',t('noActivity')));
 const news=state.news.map(e=>{const p=e.payload;return p.messageKey&&Object.hasOwn(dict.en,p.messageKey)?t(p.messageKey,p.params??{}):loc(p,'text')}).filter(Boolean);
 setText('tickerText',news.length?news.slice(0,3).join('    ///    '):t('newsNone'));
 fillSelect('themeSelect',themes.map(x=>({value:x.id,label:loc(x)})),themeId);
 renderMap();renderMissions();queueEventPump();
}
async function refresh(){
 const epoch=viewEpoch;
 const next=await api(`/api/dashboard?player=${encodeURIComponent(playerId)}`);
 if($('shell').hidden||epoch!==viewEpoch)return;
 if(next.mapId!==map?.id||next.presetId!==activePlanet){
  const list=await api('/api/planets');planets=list.items;activePlanet=next.presetId??list.active;
  const nextMap=await loadDisplayMap(activePlanet);if(epoch!==viewEpoch||$('shell').hidden)return;map=nextMap;selected=filterRegion=null;buildMap();
 }
 if($('shell').hidden||epoch!==viewEpoch)return;
 if(state?.campaignId===next.campaignId&&state?.revision===next.revision&&state?.presetId===next.presetId&&JSON.stringify(state?.runtimeBattle??null)===JSON.stringify(next.runtimeBattle??null))return;
 state=next;render();
}
async function openMission(id){
 const m=state.missions.find(x=>x.id===id);if(!m)return toast(t('notAvailable'),true);
 const r=state.regions[m.regionId],d=$('missionDetail');d.replaceChildren();
 const defending=r.ownerFactionId===state.player.factionId,contest=r.contest;
 d.append(el('div','micro accent',`${regionName(m.regionId)} / ${t(state.executionBackend==='vera20k'?'backendVera':'mock')}`),el('h2','',loc(m)),el('p','dim',`${t(defending?'defense':'assault')} · ${fac(state.player.factionId)} / ${fac(defending?contest?.attackerFactionId:r.ownerFactionId)}`));
 if(contest){
  const panel=el('div','mission-front-preview'),heading=el('div','detail-line');
  heading.append(el('span','dim',t('receiptAttackerProgress')),el('strong','mono',`${fmt(contest.progress)} / ${fmt(contest.target)} WP`));
  const track=el('div','mission-front-track'),bar=el('span');bar.style.width=`${Math.min(100,100*contest.progress/contest.target)}%`;track.append(bar);
  panel.append(heading,track);d.append(panel);
 }
 const brief=m.briefing;
 const objectives=brief?.objectives??['victory'];
 receiptLine(d,t('objective'),objectives.map(x=>Object.hasOwn(dict.en,'objectiveId.'+x)?t('objectiveId.'+x):x).join(' / '));
 receiptLine(d,t('missionDifficulty'),Object.hasOwn(dict.en,m.difficulty)?t(m.difficulty):m.difficulty);
 receiptLine(d,t('deadline'),`${t('tick')} ${m.expiresAtTick} · ${fmt(Math.max(0,m.expiresAtTick-state.tick))} ${t('timeRemaining')}`);
 if(brief){
  const table=el('table','outcome-table'),head=el('thead'),row=el('tr');
  for(const k of ['receiptOutcome','receiptFunds','receiptExpectedDelta'])row.append(el('th','',t(k)));head.append(row);table.append(head);
  const body=el('tbody');
  for(const outcome of ['win','loss','draw']){
   const tr=el('tr');tr.append(el('td','',outLabel(outcome)),el('td','mono',signed(brief.reward[outcome])),el('td','mono',signed(brief.contribution[outcome]*m.contributionMultiplier*(defending?-1:1))));body.append(tr);
  }
  table.append(body);d.append(table);
  receiptLine(d,t('warMultiplier'),`×${m.contributionMultiplier}`);
  if(brief.siteRewardBonus)receiptLine(d,t('receiptNodeBonus'),signed(brief.siteRewardBonus));
 }else receiptLine(d,t('reward'),`+${fmt(m.reward)}`);
 d.append(el('p','tiny dim',t('receiptDirectionNote')),el('p','tiny dim',t('contributionNote')),el('p','tiny dim',t(state.executionBackend==='vera20k'?'veraCampaignNote':'testOnly')));
 const accept=button(t('deploy'),()=>claim(m.id));accept.disabled=!!state.activeBattle||busy;
 if(state.activeBattle)d.append(el('p','tiny accent',t('activeExists')));
 const actions=el('div','mission-footer button-row');actions.append(accept,button(t('locate'),()=>{close('missionDialog');selectRegion(m.regionId,true,true)}));d.append(actions);
 show('missionDialog');
}
async function claim(offerId){
 if(busy)return;busy=true;
 try{await api('/api/battles',{method:'POST',body:{playerId,offerId,requestId:requestId()}});close('missionDialog');await refresh();toast(t('claimed'))}
 catch(e){reportError(e)}finally{busy=false;renderBattle();queueEventPump()}
}
async function runBattle(id,outcome){
 if(busy)return;const battle=state.activeBattle;busy=true;renderBattle();
 try{const result=await api(`/api/battles/${id}/mock-run`,{method:'POST',body:{playerId,outcome}});await refresh();openReceipt(battle,result,false,state.tick)}
 catch(e){reportError(e);try{await refresh()}catch{}}finally{busy=false;renderBattle();queueEventPump()}
}
async function runVera(id,trackOnly=false){
 if(busy)return;const battle=state.activeBattle;busy=true;renderBattle();
 try{
  if(!trackOnly)await api(`/api/battles/${id}/vera-run`,{method:'POST',body:{playerId}});
  for(;;){
   const job=await api(`/api/battles/${id}/vera-status`);
   if(job.status==='settled'){
    await refresh();openReceipt(battle,job.result,false,state.tick);break;
   }
   if(job.status==='error'||job.status==='aborted'){
    await refresh();toast(`${t('veraNoSettlement')}: ${job.message??job.status}`,true);break;
   }
   $('battleBox').replaceChildren(el('div','micro accent',t('backendVera')),el('p','tiny dim',t(job.status==='preparing'?'veraPreparing':'veraRunning')));
   await new Promise(r=>setTimeout(r,1500));
  }
 }catch(e){reportError(e);try{await refresh()}catch{}}
 finally{busy=false;renderBattle();queueEventPump()}
}
async function abortBattle(id){
 if(busy)return;busy=true;
 try{await api(`/api/battles/${id}/abort`,{method:'POST',body:{playerId}});await refresh();toast(t('cancelled'))}
 catch(e){reportError(e)}finally{busy=false;renderBattle();queueEventPump()}
}
async function command(type,args={}){
 const result=await api('/api/commands',{method:'POST',body:{commandId:requestId(),type,args}});await refresh();return result;
}
function history(){
 const d=$('historyList');d.replaceChildren();
 if(!state.history.length)d.append(el('div','empty',t('noHistory')));
 for(const b of state.history){
   const row=el('div','detail-line'),left=el('div'),right=el('div','mono');
   left.append(el('strong','',loc(b,'missionName')),el('div','tiny dim',`${regionName(b.regionId)} · ${shortTime(b.issuedAt)} · ${t(b.status)}`));
   right.textContent=b.settlement?`${outLabel(b.settlement.outcome)} / +${fmt(b.settlement.reward)}`:t(b.status);
   row.append(left,right);if(b.settlement)row.append(button(t('battleReceipt'),()=>{close('historyDialog');openReceipt(b,b.settlement,true)}));d.append(row);
 }
 show('historyDialog');
}
const eventTypes=[['battle.settled','victory'],['region.captured','capture'],['region.owner_changed','adminChange'],['site.control_changed','siteControlChanged'],['contest.opened','open'],['contest.closed','close'],['mission.published','published'],['order.published','orderPublished'],['order.completed','orderDone'],['campaign.finished','campaignDone'],['faction.relation_changed','factionRelationChanged']];
async function openArchive(){
 if(archiveSelectorMap!==map||archiveSelectorLang!==lang){archiveSelectorMap=map;archiveSelectorLang=lang;fillSelect('archiveRegion',[{value:'',label:t('allRegions')},...sectorOptions],filterRegion??'')}else $('archiveRegion').value=filterRegion??'';
 fillSelect('archiveType',[{value:'',label:t('allEvents')},...eventTypes.map(([v,k])=>({value:v,label:v==='battle.settled'?(lang==='zh'?'对局结算':'Battle settled'):t(k)}))],'');
 fillSelect('archivePlayer',[{value:'',label:t('allPlayers')},...(state.forces?.roster??state.players).map(p=>({value:p.id,label:loc(p)+(p.actorKind==='virtual'?' · '+t('actorVirtual'):'')}))],'');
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
$('newsOpen').addEventListener('click',openNewsReader);
$('newsReload').addEventListener('click',()=>fetchNews(true));
$('newsFilter').addEventListener('click',applyNewsFilter);
$('newsCategory').addEventListener('change',applyNewsFilter);
$('newsUnreadOnly').addEventListener('change',renderNewsReader);
$('newsMore').addEventListener('click',()=>fetchNews());
$('newsDialog').addEventListener('close',()=>{newsRequest++;newsLoading=false});
$('battleReceiptDialog').addEventListener('close',()=>{const back=receiptFromHistory;receipt=null;receiptFromHistory=false;if(back&&state&&!$('shell').hidden)history()});

document.querySelectorAll('dialog').forEach(d=>d.addEventListener('close',queueEventPump));
$('eventAcknowledge').addEventListener('click',acknowledgeCampaignEvent);
$('campaignEventDialog').addEventListener('cancel',e=>{e.preventDefault();acknowledgeCampaignEvent()});
$('eventArchiveButton').addEventListener('click',()=>{close('menuDialog');renderEventArchive();show('eventArchiveDialog')});

$('menuButton').addEventListener('click',()=>show('menuDialog'));
$('themeSelect').addEventListener('change',()=>{themeId=$('themeSelect').value;applyTheme()});
$('languageSelect').addEventListener('change',()=>{lang=$('languageSelect').value;localStorage.setItem('owdt-language',lang);applyLang()});
$('clearFilter').addEventListener('click',()=>{filterRegion=null;selected=null;renderMap();renderMissions()});
$('historyButton').addEventListener('click',history);
$('forcesButton').addEventListener('click',()=>{renderForces();show('forcesDialog')});
$('archiveButton').addEventListener('click',openArchive);
$('archiveSearch').addEventListener('click',()=>loadArchive(false));$('archiveMore').addEventListener('click',()=>loadArchive(true));
for(const [id,type,args] of [['pauseButton','world.pause',{}],['resumeButton','world.resume',{}],['advanceButton','world.advance',{ticks:1}]])$(id).addEventListener('click',async()=>{try{await command(type,args);toast(t('updated'))}catch(e){reportError(e)}});
$('refreshButton').addEventListener('click',async()=>{try{await refresh();toast(t('updated'))}catch(e){reportError(e)}});
$('consoleButton').addEventListener('click',()=>{close('menuDialog');show('consoleDialog')});
$('executeCommand').addEventListener('click',async()=>{try{const value=JSON.parse($('commandInput').value),r=await command(value.type,value.args??{});setText('commandOutput',JSON.stringify(r,null,2));toast(t('updated'))}catch(e){setText('commandOutput',e.message);reportError(e)}});
$('tickerPause').addEventListener('click',()=>{newsPaused=!newsPaused;document.querySelector('.ticker').classList.toggle('paused',newsPaused);setText('tickerPause',newsPaused?'▶':'Ⅱ');$('tickerPause').title=t(newsPaused?'newsResume':'newsPause')});
$('zoomIn').addEventListener('click',()=>geoscape?.setZoom(geoscape.zoom*1.3));
$('zoomOut').addEventListener('click',()=>geoscape?.setZoom(geoscape.zoom/1.3));
$('fitMap').addEventListener('click',()=>geoscape?.fit());
$('regionSelect').addEventListener('change',()=>{
 const id=$('regionSelect').value;if(!id)return;
 if(id.startsWith('site:')){const site=map.sites?.find(s=>s.id===id.slice(5));if(site){selectRegion(site.regionId,true,true);geoscape?.focusSite(site.id);$('regionSelect').value=id}}else selectRegion(id,true,true);
});
$('hudToggle').addEventListener('click',()=>{
 const hidden=$('shell').classList.toggle('atlas-only');$('hudToggle').setAttribute('aria-pressed',String(hidden));$('hudToggle').textContent=t(hidden?'showHud':'hideHud');
 geoscape?.resize();
});
$('gridToggle').addEventListener('click',()=>{if(!geoscape)return;geoscape.setGrid(!geoscape.grid);$('gridToggle').textContent=t(geoscape.grid?'hideGrid':'showGrid');$('gridToggle').setAttribute('aria-pressed',String(geoscape.grid))});
const packageFor=preset=>scenarioPackages.find(p=>p.id===preset?.packageId);
const modeText=mode=>t(mode==='solo'?'singlePlayer':mode==='coop'?'localCoopTest':'futurePvp');
function scenarioSymbol(icon){
 const symbol=svg('svg',{viewBox:'0 0 100 64','aria-hidden':'true'});
 symbol.append(svg('circle',{cx:50,cy:32,r:23,fill:'none',stroke:'currentColor','stroke-width':'.8'}));
 if(icon==='orbit'){
  symbol.append(svg('circle',{cx:42,cy:23,r:6,fill:'currentColor',opacity:'.25'}),svg('circle',{cx:56,cy:40,r:10,fill:'currentColor',opacity:'.14'}),svg('ellipse',{cx:50,cy:32,rx:33,ry:13,transform:'rotate(-29 50 32)',fill:'none',stroke:'currentColor','stroke-width':'.7'}));
 }else if(icon==='shield'){
  symbol.append(svg('path',{d:'M50 13L67 20V36Q62 46 50 51Q38 46 33 36V20Z M50 21V43 M42 31H58',fill:'none',stroke:'currentColor','stroke-width':'1.4'}));
 }else{
  symbol.append(svg('ellipse',{cx:50,cy:32,rx:12,ry:23,fill:'none',stroke:'currentColor','stroke-width':'.7'}),svg('path',{d:'M27 32H73M31 19Q50 27 69 19M31 45Q50 37 69 45',fill:'none',stroke:'currentColor','stroke-width':'.8'}));
  for(const [cx,cy] of [[38,21],[61,32],[45,45]])symbol.append(svg('rect',{x:cx-2,y:cy-2,width:4,height:4,fill:'currentColor'}));
 }
 symbol.append(svg('path',{d:'M4 32H22M78 32H96M50 3V6M50 58V61',stroke:'currentColor','stroke-width':'.65'}));return symbol;
}
function packageBriefing(host,preset,{live=false}={}){
 host.replaceChildren();const current=packageFor(preset);if(!current)return;
 const historical=live?current.previousPlans?.[state.scenarioVersion]:null;
 const pkg=historical?{...current,...historical,forceModule:null}:current;
 const b=pkg.briefing,header=el('div','briefing-header'),title=el('div','');
 title.append(el('div','micro accent',t(b.tagKey)),el('h2','briefing-title',loc(pkg)));
 header.append(title,el('span','package-version mono',historical?`REV ${state.scenarioVersion}`:`PKG ${pkg.packageVersion}`));host.append(header);
 if(historical)host.append(el('p','tiny dim',t('forceLegacyNote')));
 host.append(el('p','briefing-summary',t(b.backgroundKey)));
 const metrics=el('div','briefing-metrics');
 for(const [value,label] of [[fmt(pkg.regions),t('sectors')],[fmt(pkg.strategicNodes),t('strategicNode')],[fmt(pkg.fronts.filter(f=>f.initial).length),t('initialFronts')],[`×${live?(state?.contributionMultiplier??preset.contributionMultiplier):preset.contributionMultiplier}`,t(live&&state?.campaignParameters?'baseStrategicMultiplier':'scenarioDefaultMultiplier')]]){
  const m=el('div','briefing-metric');m.append(el('strong','mono',value),el('small','dim',label));metrics.append(m);
 }
 host.append(metrics);
 const control=el('div','briefing-control');
 control.append(el('span','micro accent',t(live?'reviewControl':'initialZoneControl')));
 const counts=live?Object.values(state.regions).reduce((acc,r)=>(acc[r.ownerFactionId]=(acc[r.ownerFactionId]??0)+1,acc),Object.create(null)):pkg.initialControl;
 const total=Object.values(counts).reduce((n,v)=>n+v,0),bar=el('div','control-bar');
 const legend=el('div','briefing-control-legend');
 for(const f of pkg.factions){
  const count=counts[f.id]??0,percent=total?100*count/total:0,piece=el('span');
  piece.style.width=percent+'%';piece.style.background=f.color;bar.append(piece);
  const line=el('div','control-line'),dot=el('i','faction-swatch');dot.style.background=f.color;
  line.append(dot,el('span','',loc(f)),el('span','mono',`${fmt(count)} · ${percent.toFixed(1)}%`));legend.append(line);
 }
 control.append(bar,legend,el('small','tiny dim',t('zoneCountNote')));host.append(control);
 const commander=live?state?.player:pkg.defaultCommander;
 if(commander){
  const affiliation=pkg.factions.find(f=>f.id===commander.factionId);
  host.append(el('div','briefing-commander',`${t('assignedCommander')}: ${loc(commander)} / ${loc(affiliation)}`));
 }
 const factionGrid=el('div','briefing-factions');
 for(const f of pkg.factions){
  const item=el('div','briefing-faction'),name=el('div','briefing-faction-name'),dot=el('i','faction-swatch');dot.style.background=f.color;
  name.append(dot,el('strong','',loc(f)));item.append(name);
  if(f.descriptionKey)item.append(el('p','tiny dim',t(f.descriptionKey)));
  factionGrid.append(item);
 }
 host.append(factionGrid);
 renderRelations(host,live?state.forces?.relations:pkg.forceModule?.relations,pkg.factions);
 const fronts=el('div','briefing-fronts');fronts.append(el('h3','micro accent',t(live?'frontPlan':'openingPlan')));
 for(const f of pkg.fronts){
  const row=el('div','briefing-front'),meta=el('div','front-information'),isLive=live&&state?.regions?.[f.regionId]?.contest?.id===f.id,contest=isLive?state.regions[f.regionId].contest:null;
  const flag=el('span','front-status',t(live?(isLive?'frontActive':'frontInactive'):(f.initial?'frontInitial':'frontReserve')));
  const progress=contest?.progress??f.initialProgress,target=contest?.target??f.target;
  meta.append(el('strong','',loc(f)),el('small','dim',`${f.sectorCode} · ${loc(pkg.factions.find(x=>x.id===(contest?.attackerFactionId??f.attackerFactionId)))} → ${loc(pkg.factions.find(x=>x.id===(isLive?state.regions[f.regionId].ownerFactionId:f.defenderFactionId)))}${f.orderTarget!==null?' · '+t('defenseOrderTarget',{count:f.orderTarget}):''}`));
  row.append(flag,meta,el('div','mono front-strength',live&&!isLive?'—':`${fmt(progress)} / ${fmt(target)} WP`));
  fronts.append(row);
 }
 host.append(fronts,el('div','briefing-completion',t(b.completionKey)));if(!live||state?.campaignParameters)host.append(el('p','tiny dim',t('defaultPlanNote')));
 const mods=el('div','briefing-mods');
 mods.append(el('span','micro accent',t('scenarioMods')));
 if(pkg.mods?.length)for(const mod of pkg.mods){
  const row=el('div','mod-reference');
  row.append(el('span','',`${loc(mod)} · ${mod.backendId} / ${mod.version}`),el('span','tiny dim',t('modStatus.'+mod.status)));mods.append(row);
 }else mods.append(el('span','tiny dim',t('noModReferences')));
 mods.append(el('small','tiny dim',t('modExecutionPending')));host.append(mods);

 if(!live){
  const note=el('div','briefing-footer');
  note.append(el('span','tiny dim',`${t(preset.executionBackend==='vera20k'?'veraCampaignNote':'mockCampaignNote')} · ${t('newSaveNote')}`));
  const theme=themes.find(x=>x.id===pkg.themeId);
  if(theme)note.append(button(`${t('applyPackageTheme')} · ${loc(theme)}`,()=>{themeId=theme.id;applyTheme()}));
  host.append(note);
 }
}
const dateLabel=s=>s?new Date(s).toLocaleString(locale(),{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
const saveTitle=s=>lang==='zh'?(s.nameZh??s.name):s.name;
const saveStatus=s=>!s.compatible?t('saveIncompatible'):s.status==='finished'?t('finished'):t('saveInProgress');
const saveScenario=s=>lang==='zh'?s.scenarioNameZh:s.scenarioName;
const difficultyLabel=id=>t('setupDifficulty.'+id);
function makeDraft(p){
 const pkg=packageFor(p),setup=pkg.setup;
 return {presetId:p.id,name:loc(pkg),difficulty:setup.defaultDifficulty,factionStrengths:Object.fromEntries(pkg.factions.map(f=>[f.id,setup.defaultStrength]))};
}
function renderSetup(p){
 if(!p)return;
 const pkg=packageFor(p),cfg=pkg.setup;
 if(setupDraft?.presetId!==p.id)setupDraft=makeDraft(p);
 $('campaignSaveName').value=setupDraft.name;
 fillSelect('campaignDifficulty',cfg.difficulties.map(d=>({value:d.id,label:difficultyLabel(d.id)})),setupDraft.difficulty);
 const diff=cfg.difficulties.find(d=>d.id===setupDraft.difficulty),mult=Math.min(100,Math.max(1,Math.round(p.contributionMultiplier*diff.percent/100)));
 setText('difficultyPreview',`${t('baseStrategicMultiplier')}: ×${mult} (${diff.percent}%)`);
 const host=$('factionStrengths');host.replaceChildren();
 for(const f of pkg.factions){
  const row=el('label','strength-row'),dot=el('i','faction-swatch');dot.style.background=f.color;
  const name=el('span','strength-name');name.append(dot,el('span','',loc(f)));
  if(!pkg.fronts.some(front=>front.attackerFactionId===f.id||front.defenderFactionId===f.id))name.append(el('small','dim',t('noScriptedFront')));
  const select=el('select');select.setAttribute('aria-label',loc(f));select.dataset.faction=f.id;
  for(const v of cfg.strengthOptions){const opt=el('option','',v+'%');opt.value=String(v);select.append(opt)}
  select.value=String(setupDraft.factionStrengths[f.id]);
  select.addEventListener('change',()=>{setupDraft.factionStrengths[f.id]=Number(select.value);renderSetupPreview(p)});
  row.append(name,select);host.append(row);
 }
 renderSetupPreview(p);
}
function renderSetupPreview(p){
 const pkg=packageFor(p),d=pkg.setup.difficulties.find(d=>d.id===setupDraft.difficulty);
 const base=Math.min(100,Math.max(1,Math.round(p.contributionMultiplier*d.percent/100)));
 const me=pkg.defaultCommander?.factionId,opponents=pkg.factions.filter(f=>f.id!==me&&pkg.fronts.some(front=>(front.attackerFactionId===me&&front.defenderFactionId===f.id)||(front.defenderFactionId===me&&front.attackerFactionId===f.id)));
 setText('difficultyPreview',`${t('baseStrategicMultiplier')}: ×${base} · ${t('relativePreview')}: ${opponents.map(f=>`${loc(f)} ×${Math.max(1,Math.round(base*setupDraft.factionStrengths[me]/setupDraft.factionStrengths[f.id]))}`).join(' / ')}`);
}
function renderSaveLibrary(){
 const host=$('saveList');host.replaceChildren();
 setText('saveCount',t('saveCount',{count:campaignSaves.length}));
 const resume=$('startResume');resume.replaceChildren();
 const recent=campaignSaves.find(s=>s.compatible&&s.status!=='finished'&&(!s.legacy||s.tick>0||s.battles>0));
 if(recent){
  const r=el('div','resume-info');r.append(el('div','micro accent',t('recentCampaign')),el('strong','',saveTitle(recent)),el('small','dim',`${saveScenario(recent)} · ${t('warCycle')} ${recent.tick} · ${dateLabel(recent.updatedAt)}`));
  resume.append(r,button(t('continueCampaign'),()=>enterSaved(recent.id)));
 }else resume.append(el('p','tiny dim',t('noSaves')));
 for(const s of campaignSaves){
  const row=el('div','save-row'),info=el('div','save-info'),meta=el('div','save-meta');
  meta.append(el('span','micro accent',saveStatus(s)),el('span','tiny dim',s.legacy?t('legacySave'):dateLabel(s.updatedAt)));
  info.append(meta,el('strong','save-title',saveTitle(s)));
  info.append(el('small','dim',s.compatible?`${saveScenario(s)} · ${t('warCycle')} ${s.tick} · ${t('saveBattles',{count:s.battles})}${s.parameters?' · '+difficultyLabel(s.parameters.difficulty):''}`:(s.error??t('saveIncompatible'))));
  if(s.player)info.append(el('small','dim',`${loc(s.player)} · ${s.player.stats.wins}W / ${s.player.stats.losses}L / ${s.player.stats.draws}D`));
  const actions=el('div','save-actions'),load=button(t('loadGame'),()=>enterSaved(s.id));
  load.disabled=!s.compatible||entering;const review=button(t('historyReview'),()=>{historySaveId=s.id;showFrontTab('history')});review.disabled=!!s.error;actions.append(load,review);
  row.append(info,actions);host.append(row);
 }
 if(!campaignSaves.length)host.append(el('p','empty',t('noSaves')));
}
async function refreshSaveLibrary(){
 const value=await api('/api/campaigns');campaignSaves=value.items;renderSaveLibrary();
}
function historyEventText(e,factions){
 const p=e.payload??{},name=id=>loc(factions.find(f=>f.id===id))||id||'—';
 const zone=p.regionId?' · '+p.regionId:'';
 switch(e.type){
  case 'faction.relation_changed':return [t('factionRelationChanged'),`${name(p.a)} / ${name(p.b)} · ${relationLabel(p.oldStatus)} → ${relationLabel(p.status)}`];
  case 'battle.settled':return [t(p.trustClass==='simulated'?'actorVirtual':'battleReceipt')+' · '+outLabel(p.outcome),`${loc(p,'playerName')||p.playerId} · ${t('receiptFunds')} ${signed(p.reward)} · ${t('receiptApplied')} ${signed(p.appliedContestDelta)}${zone}`];
  case 'news.published':return [t('broadcast'),newsMessage(p)];
  case 'region.captured':case 'region.owner_changed':return [t('reviewControlChanged'),`${name(p.oldOwner)} → ${name(p.newOwner)}${zone}`];
  case 'contest.opened':return [t('frontActive'),`${p.contestId}${zone}`];
  case 'contest.closed':return [t('reviewFrontClosed'),`${p.contestId} · ${p.reason??''}${zone}`];
  case 'order.completed':return [t('reviewOrderCompleted'),loc(p)||p.orderId];
  case 'site.control_changed':return [t('strategicNode'),`${name(p.oldOwner)} → ${name(p.newOwner)}${zone}`];
  case 'campaign.started':return [t('createCampaign'),t('reviewStart')];
  case 'campaign.finished':return [t('finished'),t('campaignOutcome.'+p.outcome)];
  default:return [e.type,zone];
 }
}
function renderHistoryReview(){
 const select=$('historySave'),body=$('historyReviewBody');body.replaceChildren();
 if(!campaignSaves.some(s=>s.id===historySaveId&&!s.error))historySaveId=campaignSaves.find(s=>!s.error)?.id??null;
 fillSelect('historySave',campaignSaves.filter(s=>!s.error).map(s=>({value:s.id,label:`${saveTitle(s)} · ${t('warCycle')} ${s.tick??'—'}`})),historySaveId??'');
 $('historyReviewMore').hidden=true;
 if(!historyData||historyData.summary.id!==historySaveId){body.append(el('p','empty',historyLoading?t('newsLoading'):t('noSaves')));return}
 const data=historyData,s=data.summary,overview=el('div','chronicle-overview');
 const header=el('div','chronicle-header');header.append(el('span','micro accent',`${saveStatus(s)} · ${dateLabel(s.updatedAt)}`),el('h3','',saveTitle(s)),el('small','dim',saveScenario(s)));overview.append(header);
 const metrics=el('div','chronicle-metrics');
 for(const [value,label] of [[s.tick,t('warCycle')],[s.battles,t('reviewBattleCount')],[s.player?.stats?.wins??0,t('victory')],[s.player?.supply??0,t('receiptFunds')]]){
  const item=el('div','briefing-metric');item.append(el('strong','mono',fmt(value)),el('small','dim',label));metrics.append(item);
 }
 overview.append(metrics);
 if(s.simulatedBattles)overview.append(el('p','tiny dim',t('forceSimulatedCount',{count:s.simulatedBattles})));
 if(s.player)overview.append(el('p','tiny dim',`${t('victory')} ${fmt(s.player.stats.wins)} · ${t('defeat')} ${fmt(s.player.stats.losses)} · ${t('drawn')} ${fmt(s.player.stats.draws)}`));
 if(!s.compatible)overview.append(el('p','tiny accent',t('reviewNoCompatibility')));
 if(s.outcome)overview.append(el('p','briefing-completion',t('campaignOutcome.'+s.outcome)));
 if(s.parameters){
  const box=el('div','chronicle-config');
  box.append(el('div','micro accent',t('campaignSetup')),el('p','tiny dim',`${difficultyLabel(s.parameters.difficulty)} · ${t('baseStrategicMultiplier')} ×${s.parameters.soloMultiplier}`));
  for(const f of data.factions){const row=el('div','detail-line');row.append(el('span','',loc(f)),el('strong','mono',`${s.parameters.factionStrengths[f.id]}%`));box.append(row)}
  overview.append(box);
 }
 const control=el('div','chronicle-control');control.append(el('div','micro accent',t('reviewControl')));
 const total=Object.values(data.control).reduce((n,v)=>n+v,0),bar=el('div','control-bar');
 for(const f of data.factions){
  const v=data.control[f.id]??0,piece=el('span');piece.style.width=`${total?100*v/total:0}%`;piece.style.background=f.color;bar.append(piece)
 }
 control.append(bar);
 for(const f of data.factions){const line=el('div','control-line'),dot=el('i','faction-swatch');dot.style.background=f.color;line.append(dot,el('span','',loc(f)),el('span','mono',`${fmt(data.control[f.id]??0)} ${t('sectors')}${s.compatible?' · '+fmt(data.nodeControl[f.id]??0)+' '+t('strategicNode'):''}`));control.append(line)}
 overview.append(control);
 const journal=el('div','chronicle-journal');journal.append(el('div','micro accent',t('reviewTimeline')));
 for(const e of data.events){const [title,detail]=historyEventText(e,data.factions),row=el('div','chronicle-event');row.append(el('span','mono dim',pad(e.tick)),el('div',''));row.lastChild.append(el('strong','',title),el('small','dim',detail));journal.append(row)}
 const columns=el('div','chronicle-columns');columns.append(overview,journal);body.append(columns);$('historyReviewMore').hidden=data.next===null;$('historyReviewMore').disabled=historyLoading;
}
async function fetchHistory(reset=true){
 if(!historySaveId)return;
 const id=historySaveId,serial=++historySerial;
 if(reset)historyData=null;
 historyLoading=true;renderHistoryReview();
 try{
  const params=new URLSearchParams({id,limit:'30'});if(!reset&&historyData?.next)params.set('before',String(historyData.next));
  const data=await api('/api/campaigns/history?'+params);
  if(serial!==historySerial||id!==historySaveId)return;
  historyData=reset||!historyData?data:{...data,events:[...historyData.events,...data.events]};
 }catch(e){if(serial===historySerial)reportError(e)}
 finally{if(serial===historySerial){historyLoading=false;renderHistoryReview()}}
}
async function openSavedCampaign(response,preset){
 activePlanet=response.active;playerId=preset.defaultPlayerId??'black-crab';
 [map,state]=await Promise.all([loadDisplayMap(activePlanet),api('/api/dashboard?player='+encodeURIComponent(playerId))]);
 if(state.presetId!==activePlanet||state.campaignId!==response.campaignId)throw Error(t('error.CONFLICT'));
 selected=filterRegion=null;$('shell').classList.remove('atlas-only');$('hudToggle').setAttribute('aria-pressed','false');
 $('frontScreen').hidden=true;$('shell').hidden=false;
 buildMap();applyTheme();applyLang();setText('frontMessage','');
}
async function openCampaignRequest(path,body,preset){
 if(entering||settingsBusy||!ready||!preset)return;
 entering=true;viewEpoch++;setText('frontMessage',t('loadingCampaign'));renderFront();
 try{state=null;const response=await api(path,{method:'POST',body});await openSavedCampaign(response,preset)}
 catch(e){state=null;$('shell').hidden=true;$('frontScreen').hidden=false;reportError(e)}
 finally{entering=false;renderFront();queueEventPump()}
}
async function enterSaved(id){
 const save=campaignSaves.find(s=>s.id===id);
 if(!save?.compatible)return;
 return openCampaignRequest('/api/campaigns/load',{id},planets.find(p=>p.id===save.presetId));
}
async function createNewCampaign(){
 const p=planets.find(p=>p.id===selectedPreset);if(!p||!setupDraft)return;
 if(!setupDraft.name.trim()){$('campaignSaveName').focus();setText('frontMessage',t('nameRequired'));return}
 return openCampaignRequest('/api/campaigns/create',{presetId:p.id,name:setupDraft.name,parameters:{difficulty:setupDraft.difficulty,factionStrengths:setupDraft.factionStrengths}},p);
}
function updateScenarioArrows(){
 const track=$('scenarioCards'),right=track.scrollWidth-track.clientWidth;
 $('scenarioPrev').disabled=track.scrollLeft<=2;
 $('scenarioNext').disabled=right<=2||track.scrollLeft>=right-2;
}
function moveScenarioTrack(direction){
 const track=$('scenarioCards'),card=track.querySelector('.scenario-card');
 const step=(card?.getBoundingClientRect().width??track.clientWidth)+10;
 track.scrollBy({left:direction*step,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
function renderFront(){
 const allSolos=scenarioPackages.flatMap(pkg=>planets.filter(p=>p.packageId===pkg.id&&p.campaignMode==='solo'));
 const solos=allSolos.filter(p=>showDevelopment||packageFor(p)?.edition!=='development');
 if(!solos.some(p=>p.id===selectedPreset)){
  selectedPreset=solos.find(p=>packageFor(p)?.edition==='official')?.id??solos[0]?.id??null;setupDraft=null;carouselReveal=true;
 }
 const cards=$('scenarioCards'),oldScroll=cards.scrollLeft;cards.replaceChildren();
 for(const p of solos){
  const pkg=packageFor(p);if(!pkg)continue;
  const b=el('button','scenario-card');b.type='button';b.dataset.preset=p.id;b.setAttribute('aria-pressed',String(p.id===selectedPreset));b.disabled=entering||settingsBusy;
  const info=el('div','scenario-card-info');
  const edition=el('div','micro accent',t('packageEdition.'+pkg.edition));
  info.append(edition,el('strong','',loc(pkg)),el('small','',t(pkg.briefing.summaryKey)),el('small','package-card-meta',`${pkg.variants.map(v=>modeText(v.mode)).join(' / ')} · v${pkg.packageVersion}`));
  b.append(scenarioSymbol(pkg.icon),info);
  b.addEventListener('click',()=>{if(selectedPreset!==p.id){selectedPreset=p.id;setupDraft=null;carouselReveal=true;renderFront()}});cards.append(b);
 }
 cards.classList.toggle('single-package',solos.length===1);
 $('showDevelopmentPackages').checked=showDevelopment;
 setText('scenarioLibraryCount',t('scenarioLibraryCount',{count:solos.length}));
 cards.scrollLeft=oldScroll;
 requestAnimationFrame(()=>{
  if(carouselReveal&&!$('frontSolo').hidden){
   const active=cards.querySelector('.scenario-card[aria-pressed=true]');
   if(active){
    const outer=cards.getBoundingClientRect(),inner=active.getBoundingClientRect();
    if(inner.left<outer.left)cards.scrollLeft-=outer.left-inner.left;
    else if(inner.right>outer.right)cards.scrollLeft+=inner.right-outer.right;
   }
   carouselReveal=false;
  }
  updateScenarioArrows();
 });
 const p=solos.find(p=>p.id===selectedPreset);
 packageBriefing($('frontSummary'),p);
 renderSetup(p);
 $('enterCampaign').textContent=t('createCampaign');$('enterCampaign').disabled=!p||entering||settingsBusy;
 renderSaveLibrary();if(frontTab==='history')renderHistoryReview();
 const coops=scenarioPackages.flatMap(pkg=>planets.filter(p=>p.packageId===pkg.id&&p.campaignMode==='coop'));
 if(!coops.some(p=>p.id===selectedCoop))selectedCoop=coops[0]?.id??null;
 fillSelect('coopScenario',coops.map(p=>({value:p.id,label:loc(packageFor(p))})),selectedCoop??'');
 const coop=coops.find(p=>p.id===selectedCoop);
 $('coopScenario').disabled=!coop||entering||settingsBusy;
 setText('coopSummary',coop?`${t(packageFor(coop).briefing.summaryKey)} · ×${coop.contributionMultiplier}`:t('noCoopPackage'));
 $('enterCoop').disabled=entering||settingsBusy||!coop;
 fillSelect('frontTheme',themes.map(x=>({value:x.id,label:loc(x)})),themeId);
 if(localSettings)setText('veraPathStatus',`${t('pathStatus')}: ${t('path.'+localSettings.pathStatus)}`);
 $('saveSettings').disabled=settingsBusy;$('probeVera').disabled=settingsBusy;
 if(probeReport)setText('veraProbeStatus',`${t('probePassed')} · ${probeReport.version} · ${probeReport.countries} / ${probeReport.colors}`);
}
function showFrontTab(tab){
 if(entering||settingsBusy)return;
 frontTab=tab;
 for(const [key,id] of [['start','frontStart'],['solo','frontSolo'],['online','frontOnline'],['load','frontLoad'],['history','frontHistory'],['settings','frontSettings']])$(id).hidden=key!==tab;
 const rootTab=['solo','online'].includes(tab)?'start':tab;
 document.querySelectorAll('[data-front-tab]').forEach(b=>{const active=b.dataset.frontTab===rootTab;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
 setText('frontMessage','');renderFront();
 if(tab==='load'||tab==='start')refreshSaveLibrary().catch(reportError);
 if(tab==='history'){
  refreshSaveLibrary().then(()=>{if(frontTab!=='history')return;if(!campaignSaves.some(s=>s.id===historySaveId&&!s.error))historySaveId=campaignSaves.find(s=>!s.error)?.id??null;fetchHistory(true)}).catch(reportError);
 }
}
async function enterPreset(key){
 if(entering||settingsBusy||!ready)return;
 const preset=planets.find(p=>p.id===key);if(!preset)return;
 entering=true;viewEpoch++;setText('frontMessage',t('loadingCampaign'));renderFront();
 try{
  state=null;const response=await api('/api/planet',{method:'POST',body:{planet:key}});
  activePlanet=response.active;playerId=preset.defaultPlayerId??'black-crab';
  // Load the authoritative dashboard and map after preset selection.
  [map,state]=await Promise.all([loadDisplayMap(key),api('/api/dashboard?player='+encodeURIComponent(playerId))]);
  if(state.presetId!==key)throw Error(t('error.CONFLICT'));
  selected=filterRegion=null;$('shell').classList.remove('atlas-only');$('hudToggle').setAttribute('aria-pressed','false');
  $('frontScreen').hidden=true;$('shell').hidden=false;
  buildMap();applyTheme();applyLang();setText('frontMessage','');
 }catch(e){state=null;$('shell').hidden=true;$('frontScreen').hidden=false;reportError(e)}
 finally{entering=false;renderFront();queueEventPump()}
}
async function returnMain(){
 if(busy||entering)return;
 viewEpoch++;newsRequest++;newsLoading=false;receiptFromHistory=false;close('newsDialog');close('battleReceiptDialog');displayedEvent=null;replayingEvent=false;close('campaignEventDialog');close('eventArchiveDialog');geoscape?.suspend();close('menuDialog');$('shell').hidden=true;$('frontScreen').hidden=false;state=null;selected=filterRegion=null;
 showFrontTab('start');try{const list=await api('/api/planets');planets=list.items;await refreshSaveLibrary();renderFront()}catch(e){reportError(e)}
}
document.querySelectorAll('[data-front-tab]').forEach(b=>b.addEventListener('click',()=>showFrontTab(b.dataset.frontTab)));
$('showDevelopmentPackages').addEventListener('change',()=>{showDevelopment=$('showDevelopmentPackages').checked;carouselReveal=true;renderFront()});
$('scenarioPrev').addEventListener('click',()=>moveScenarioTrack(-1));
$('scenarioNext').addEventListener('click',()=>moveScenarioTrack(1));
$('scenarioCards').addEventListener('scroll',updateScenarioArrows,{passive:true});
$('scenarioCards').addEventListener('keydown',e=>{
 if(e.target!==$('scenarioCards'))return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();moveScenarioTrack(e.key==='ArrowLeft'?-1:1)}
});
if(typeof ResizeObserver!=='undefined')new ResizeObserver(updateScenarioArrows).observe($('scenarioCards'));

$('frontLanguage').addEventListener('change',()=>{lang=$('frontLanguage').value;localStorage.setItem('owdt-language',lang);applyLang()});
$('frontTheme').addEventListener('change',()=>{themeId=$('frontTheme').value;applyTheme()});
$('chooseOffline').addEventListener('click',()=>showFrontTab('solo'));
$('chooseOnline').addEventListener('click',()=>showFrontTab('online'));
$('backToStart').addEventListener('click',()=>showFrontTab('start'));
$('backFromOnline').addEventListener('click',()=>showFrontTab('start'));
$('enterCampaign').addEventListener('click',createNewCampaign);
$('campaignSaveName').addEventListener('input',()=>{if(setupDraft)setupDraft.name=$('campaignSaveName').value});
$('campaignDifficulty').addEventListener('change',()=>{if(setupDraft){setupDraft.difficulty=$('campaignDifficulty').value;renderSetupPreview(planets.find(p=>p.id===selectedPreset))}});
$('resetSetup').addEventListener('click',()=>{const p=planets.find(p=>p.id===selectedPreset);if(p){const name=setupDraft.name;setupDraft=makeDraft(p);setupDraft.name=name;renderSetup(p)}});
$('reloadSaves').addEventListener('click',()=>refreshSaveLibrary().catch(reportError));
$('historySave').addEventListener('change',()=>{historySaveId=$('historySave').value;fetchHistory(true)});
$('reloadHistory').addEventListener('click',()=>fetchHistory(true));
$('historyReviewMore').addEventListener('click',()=>{if(!historyLoading&&historyData?.next)fetchHistory(false)});

$('coopScenario').addEventListener('change',()=>{selectedCoop=$('coopScenario').value;renderFront()});
$('enterCoop').addEventListener('click',()=>enterPreset(selectedCoop));
$('returnFront').addEventListener('click',returnMain);
$('campaignBriefingButton').addEventListener('click',()=>{
 const preset=planets.find(p=>p.id===activePlanet);close('menuDialog');
 packageBriefing($('campaignBriefingBody'),preset,{live:true});show('campaignBriefingDialog');
});
function settingsForm(){
 return {vera20kPath:$('veraPath').value,ra2Path:$('ra2Path').value,battleBackend:$('battleBackend').value};
}
function loadSettingsForm(){
 $('veraPath').value=localSettings.vera20kPath;$('ra2Path').value=localSettings.ra2Path??'';$('battleBackend').value=localSettings.battleBackend??'mock';
}
async function saveRuntimeSettings(probe=false){
 if(settingsBusy)return;settingsBusy=true;probeReport=null;setText('veraProbeStatus',probe?t('veraPreparing'):'');renderFront();
 try{
  localSettings=await api('/api/settings',{method:'POST',body:settingsForm()});loadSettingsForm();
  const list=await api('/api/planets');planets=list.items;
  if(probe)probeReport=await api('/api/vera/probe',{method:'POST',body:{}});
  setText('frontMessage',t('settingsSaved'));
 }catch(e){setText('veraProbeStatus',`${t('failed')}: ${e.message}`);reportError(e)}
 finally{settingsBusy=false;renderFront()}
}
$('saveSettings').addEventListener('click',()=>saveRuntimeSettings());
$('probeVera').addEventListener('click',()=>saveRuntimeSettings(true));
async function init(){
 try{
   const session=await api('/api/session');token=session.token;
   [dict.en,dict.zh]=await Promise.all([api('/api/locales/en'),api('/api/locales/zh-CN')]);
   if(!['en','zh'].includes(lang))lang='en';
   if(session.account){$('accountLabel').title=`${t('accountId')}: ${session.account.id}`;}
   const [list,themeList,settings,library]=await Promise.all([api('/api/planets'),api('/api/themes'),api('/api/settings'),api('/api/scenarios')]);
   scenarioPackages=library.packages;
   planets=list.items;activePlanet=list.active;themes=themeList;localSettings=settings;loadSettingsForm();
   ready=true;applyTheme();showFrontTab('start');applyLang();
   setInterval(()=>{if(!busy&&!entering&&!$('shell').hidden)refresh().catch(e=>reportError(e))},30000);
 }catch(e){reportError(e)}
}
init();
