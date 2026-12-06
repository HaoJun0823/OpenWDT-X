import http from 'node:http';
import {gzipSync} from 'node:zlib';
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {probeInstallation,prepareBattle,executePrepared} from '../../packages/adapters/vera20k/index.mjs';
import {fileURLToPath} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
import {CampaignEngine,DomainError} from '../../packages/core/engine.mjs';
import {mockAdapter} from '../../packages/adapters/mock/index.mjs';
import {createLocalGuest,validateLocalGuest,IdentityProviders} from '../../packages/identity/identity.mjs';
import {loadSettings,saveSettings,settingsStatus} from '../../packages/identity/local-settings.mjs';
import {loadScenarioPackages} from '../../packages/content/scenario-packages.mjs';
import {projectEventNotices} from '../../packages/content/event-notices.mjs';
import {projectNews,pageNews} from '../../packages/content/news-articles.mjs';
import {CampaignLibrary} from '../../packages/content/campaign-library.mjs';
import {worldForSavedRevision} from '../../packages/content/campaign-setup.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const readJson=p=>JSON.parse(readFileSync(resolve(root,p),'utf8'));
const {worlds,packages:scenarioPackages,defaultId,catalogs,themes}=loadScenarioPackages(resolve(root,'content'));
let activeKey=defaultId,map=worlds[activeKey].map,scenario=worlds[activeKey].scenario;
const PORT=Number(process.env.OWDT_PORT??4788),HOST='127.0.0.1';
if(!Number.isInteger(PORT)||PORT<1024||PORT>65535)throw new Error('Invalid OWDT_PORT');
const dataDir=resolve(process.env.OWDT_DATA_DIR??resolve(root,'data/legacy'));
mkdirSync(dataDir,{recursive:true});
const accountPath=resolve(dataDir,'local-account.json');
if(!existsSync(accountPath))writeFileSync(accountPath,JSON.stringify(createLocalGuest()),{encoding:'utf8',flag:'wx',mode:0o600});
const localAccount=validateLocalGuest(JSON.parse(readFileSync(accountPath,'utf8')));
const identityProviders=new IdentityProviders();
const settingsPath=resolve(dataDir,'local-settings.json');let localSettings=loadSettings(settingsPath);
let savePath,persist,engine,activeSaveId,activeParameters=null,activeSaveName=null;
const campaignLibrary=new CampaignLibrary(dataDir,worlds);
function activate(slot){activeKey=slot.presetId;map=slot.map;scenario=slot.scenario;savePath=slot.file;persist=slot.persist;engine=slot.engine;activeSaveId=slot.id;activeParameters=slot.parameters;activeSaveName=slot.name;}
function loadWorld(key){
  const item=worlds[key];if(!Object.hasOwn(worlds,key)||!item)throw new DomainError('NOT_FOUND','Planet not found');
  const file=resolve(dataDir,`${key}-v007-campaign.json`);
  const save=s=>{const temp=file+'.tmp';writeFileSync(temp,JSON.stringify(s),'utf8');renameSync(temp,file)};
  const saved=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null;
  const version=saved?worldForSavedRevision(item,saved):item;
  if(!version)throw new DomainError('INVALID_STATE','Save version mismatch');
  const next=new CampaignEngine({map:version.map,scenario:version.scenario,persist:save,saved});
  activeKey=key;map=version.map;scenario=version.scenario;savePath=file;persist=save;engine=next;activeSaveId='legacy:'+key;activeParameters=null;activeSaveName=item.scenario.name;
}
loadWorld(defaultId);
const sessionToken=randomBytes(32).toString('hex'),inFlight=new Map(),veraJobs=new Map();
let probing=false,shuttingDown=false;
const jobsDir=resolve(dataDir,'vera20k-battles');mkdirSync(jobsDir,{recursive:true});
const assets=new Map([
  ['/','legacy/apps/web/index.html'],['/index.html','legacy/apps/web/index.html'],['/app.mjs','legacy/apps/web/app.mjs'],['/i18n.mjs','legacy/packages/i18n/catalog.mjs'],['/geoscape.mjs','apps/web/geoscape.mjs'],['/style.css','legacy/apps/web/style.css'],
]);
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const defaultHeaders={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"};
function send(res,status,body,headers={}){
  res.writeHead(status,{...defaultHeaders,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});
  res.end(JSON.stringify(body));
}
function error(code,msg){throw new DomainError(code,msg)}
async function readBody(req){
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))error('INVALID_ARGUMENT','Expected JSON request body');
  let chunks=[],size=0;
  for await(const chunk of req){size+=chunk.length;if(size>16384)error('INVALID_ARGUMENT','Request too large');chunks.push(chunk)}
  try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value}
  catch{error('INVALID_ARGUMENT','Invalid JSON object')}
}
const payloadCache=new Map();
function fullMapPayload(map){
  let payload=payloadCache.get(map);
  if(!payload){
    const bytes=JSON.stringify(map);
    payload={bytes,gzip:null,etag:'"'+createHash('sha256').update(bytes).digest('hex').slice(0,24)+'"'};
  }
  payloadCache.delete(map);payloadCache.set(map,payload);
  if(payloadCache.size>2)payloadCache.delete(payloadCache.keys().next().value);
  return payload;
}
const renderRoot='content/maps/earth/render-v008';
const renderAtlas=readJson(renderRoot+'/overview.json');
const sourceEarth=readFileSync(resolve(root,'content/maps/earth/planet.json'));
if(renderAtlas.renderVersion!=='svg-tiles-v1'||renderAtlas.sourceHash!==createHash('sha256').update(sourceEarth).digest('hex'))throw Error('Stale display atlas: rebuild render-v008');
const renderTileIds=new Set(renderAtlas.tiles.map(t=>t.id)),renderTileCache=new Map();
const renderBytes=JSON.stringify(renderAtlas),renderGzip=gzipSync(renderBytes,{level:5});
function anonymizeDisplay(map){
 const {theaters,features,...rest}=map;
 return {...rest,presentationVersion:'war-zones-v1',
  regions:map.regions.map(r=>({...r,name:r.domain==='water'?'Maritime zone':map.planet==='moon'?'Surface zone':'Land zone',nameZh:r.domain==='water'?'海上战区':map.planet==='moon'?'地表战区':'陆上战区'})),
  sites:(map.sites??[]).map((site,i)=>({...site,name:`Strategic node ${String(i+1).padStart(2,'0')}`,nameZh:`战略节点 ${String(i+1).padStart(2,'0')}`}))
 };
}
const displayPayloads=new Map();
function warZonePayload(map){
 if(!displayPayloads.has(map)){
  const source=map.id===renderAtlas.id&&map.version===renderAtlas.version?{...renderAtlas,sites:map.sites}:map;
  const bytes=JSON.stringify(anonymizeDisplay(source));
  displayPayloads.set(map,{bytes,gzip:gzipSync(bytes,{level:5})});
  if(displayPayloads.size>4)displayPayloads.delete(displayPayloads.keys().next().value);
 }
 return displayPayloads.get(map);
}
function sendStaticJson(req,res,bytes,gzip,cacheControl='no-store'){
 const gz=/\bgzip\b/i.test(req.headers['accept-encoding']??'');
 res.writeHead(200,{...defaultHeaders,'Content-Type':'application/json; charset=utf-8','Cache-Control':cacheControl,Vary:'Accept-Encoding',...(gz?{'Content-Encoding':'gzip'}:{})});
 return res.end(gz?gzip:bytes);
}
const eventProjectionCache=new WeakMap(),newsProjectionCache=new WeakMap();
function campaignEventProjection(factionId){
 const snapshot=engine.state;
 let cache=eventProjectionCache.get(snapshot);
 if(!cache){cache=new Map();eventProjectionCache.set(snapshot,cache)}
 if(!cache.has(factionId))cache.set(factionId,projectEventNotices(snapshot.events,worlds[activeKey].eventNotices,factionId));
 return cache.get(factionId);
}
const statusFor={PROVIDER_DISABLED:501,INVALID_ARGUMENT:400,FORBIDDEN:403,NOT_FOUND:404,CONFLICT:409,INVALID_STATE:409,RULE_LIMIT:422};
const server=http.createServer(async(req,res)=>{
  try{
    const host=req.headers.host, allowedHosts=[`${HOST}:${PORT}`,`localhost:${PORT}`];
    if(!allowedHosts.includes(host))return send(res,403,{error:'FORBIDDEN',message:'Local host only'});
    if(req.headers['sec-fetch-site']==='cross-site')return send(res,403,{error:'FORBIDDEN',message:'Cross-site request rejected'});
    const url=new URL(req.url,`http://${host}`),path=url.pathname;
    if(req.method==='GET'&&assets.has(path)){
      const file=resolve(root,assets.get(path)),ext=file.slice(file.lastIndexOf('.'));
      res.writeHead(200,{...defaultHeaders,'Content-Type':mime[ext],'Cache-Control':'no-store'});
      return res.end(readFileSync(file));
    }

    if(req.method==='GET'&&path==='/api/session')return send(res,200,{token:sessionToken,mode:'local-demo',account:localAccount,role:'local-owner',warning:'Trusted local development only; no public authentication.'});
    if(req.method==='GET'&&path==='/api/identity/providers')return send(res,200,identityProviders.capabilities());
    if(req.method==='GET'&&path.startsWith('/api/locales/')){
      const locale=path.slice('/api/locales/'.length);
      if(!Object.hasOwn(catalogs,locale))error('NOT_FOUND','Locale not found');
      return send(res,200,catalogs[locale]);
    }
    if(req.method==='GET'&&path==='/api/campaigns')return send(res,200,{activeSaveId,items:campaignLibrary.list()});
    if(req.method==='GET'&&path==='/api/campaigns/history'){
      const id=url.searchParams.get('id'),before=url.searchParams.has('before')?Number(url.searchParams.get('before')):Infinity,limit=Number(url.searchParams.get('limit')??30);
      return send(res,200,campaignLibrary.history(id,{before,limit}));
    }
    if(req.method==='GET'&&path==='/api/scenarios')return send(res,200,{schemaVersion:1,packages:scenarioPackages});
    if(req.method==='GET'&&path==='/api/planets')return send(res,200,{active:activeKey,items:Object.entries(worlds).map(([id,w])=>({id,packageId:w.packageId,packageVersion:w.packageVersion,scenarioVersion:w.scenario.version,themeId:w.scenario.themeId,executionBackend:w.scenario.campaignMode==='solo'&&w.map.planet==='earth'?(localSettings.battleBackend??'mock'):'mock',planet:w.map.planet,mapId:w.map.id,mapVersion:w.map.version,name:w.map.name,nameZh:w.map.nameZh,scenarioName:w.scenario.name,scenarioNameZh:w.scenario.nameZh,campaignMode:w.scenario.campaignMode,contributionMultiplier:w.scenario.campaignMode==='solo'?(w.scenario.soloContributionMultiplier??10):1,regions:w.map.regions.length,defaultPlayerId:w.scenario.players.find(p=>(p.actorKind??'human')==='human')?.id,hasSave:existsSync(resolve(dataDir,`${id}-v007-campaign.json`))}))});

    if(req.method==='GET'&&path.startsWith(renderAtlas.tileBase)){
      const file=path.slice(renderAtlas.tileBase.length),id=file.endsWith('.json')?file.slice(0,-5):'';
      if(!renderTileIds.has(id))error('NOT_FOUND','Unknown display tile');
      let item=renderTileCache.get(id);
      if(!item){const bytes=readFileSync(resolve(root,renderRoot,'tiles',id+'.json'));item={bytes,gzip:gzipSync(bytes,{level:3})}}
      renderTileCache.delete(id);renderTileCache.set(id,item);
      if(renderTileCache.size>48)renderTileCache.delete(renderTileCache.keys().next().value);
      return sendStaticJson(req,res,item.bytes,item.gzip,'private, max-age=31536000, immutable');
    }
    if(req.method==='GET'&&path==='/api/map'){
      const key=url.searchParams.get('planet')??activeKey;
      if(!Object.hasOwn(worlds,key))error('NOT_FOUND','Planet not found');
      const w=worlds[key];
      if(url.searchParams.get('atlas')==='008'&&w.map.id===renderAtlas.id&&w.map.version===renderAtlas.version)return sendStaticJson(req,res,renderBytes,renderGzip);
      if(url.searchParams.get('atlas')==='009'){
        const display=warZonePayload(w.map);

        return sendStaticJson(req,res,display.bytes,display.gzip);
      }
      const full=fullMapPayload(w.map);
      if(req.headers['if-none-match']===full.etag){res.writeHead(304,{...defaultHeaders,ETag:full.etag});return res.end()}
      const gz=/\bgzip\b/i.test(req.headers['accept-encoding']??'');
      res.writeHead(200,{...defaultHeaders,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',ETag:full.etag,Vary:'Accept-Encoding',...(gz?{'Content-Encoding':'gzip'}:{})});if(gz&&!full.gzip)full.gzip=gzipSync(full.bytes,{level:5});return res.end(gz?full.gzip:full.bytes);
    }
    if(req.method==='GET'&&path==='/api/settings')return send(res,200,settingsStatus(localSettings));
    if(req.method==='GET'&&path==='/api/themes')return send(res,200,themes);

    const veraStatusMatch=path.match(/^\/api\/battles\/([A-Za-z0-9-]+)\/vera-status$/);
    if(req.method==='GET'&&veraStatusMatch){
      const job=veraJobs.get(veraStatusMatch[1]);
      if(!job||job.campaignId!==engine.state.campaignId)error('NOT_FOUND','No active runtime job; inspect the local battle directory');
      const {child,controller,...publicJob}=job;return send(res,200,publicJob);
    }
    if(req.method==='GET'&&path==='/api/dashboard'){
      const id=url.searchParams.get('player')??scenario.players.find(p=>(p.actorKind??'human')==='human')?.id;
      if(!Object.hasOwn(engine.state.players,id)||engine.state.players[id].actorKind==='virtual')error('FORBIDDEN','Not a selectable local human commander');
      const dashboard=engine.dashboard(id),job=dashboard.activeBattle?veraJobs.get(dashboard.activeBattle.id):null;
      const templates=new Map(scenario.templates.map(t=>[t.id,t]));
      for(const mission of dashboard.missions){
        const t=templates.get(mission.templateId),bonus=dashboard.factionBonuses[dashboard.player.factionId]['battle.rewardFlat'];
        mission.briefing={objectives:t.objectives,reward:{...t.reward,win:t.reward.win+bonus},siteRewardBonus:bonus,contribution:t.contribution};
      }

      return send(res,200,{...dashboard,eventNotices:campaignEventProjection(dashboard.player.factionId),scenarioVersion:scenario.version,saveId:activeSaveId,saveName:activeSaveName,campaignParameters:activeParameters,presetId:activeKey,executionBackend:engine.campaignMode==='solo'&&map.planet==='earth'?(localSettings.battleBackend??'mock'):'mock',runtimeBattle:job&&inFlight.has(job.battleId)?{id:job.battleId,status:job.status}:null});
    }
    if(req.method==='GET'&&path==='/api/news'){
      const snapshot=engine.state;
      if(url.searchParams.get('campaignId')!==snapshot.campaignId)error('CONFLICT','Campaign changed');
      if(!newsProjectionCache.has(snapshot))newsProjectionCache.set(snapshot,projectNews(snapshot.events,worlds[activeKey].newsArticles));
      const records=newsProjectionCache.get(snapshot);
      let page;
      try{
        page=pageNews(records,{
          before:url.searchParams.has('before')?Number(url.searchParams.get('before')):Infinity,
          limit:Number(url.searchParams.get('limit')??20),
          category:url.searchParams.get('category'),
          cycle:url.searchParams.has('cycle')?Number(url.searchParams.get('cycle')):null
        });
      }catch(e){error('INVALID_ARGUMENT',e.message)}
      return send(res,200,{campaignId:snapshot.campaignId,...page});
    }
    if(req.method==='GET'&&path==='/api/activity'){
      const before=url.searchParams.has('before')?Number(url.searchParams.get('before')):Infinity,limit=Number(url.searchParams.get('limit')??50);
      if(!(before===Infinity||Number.isSafeInteger(before)&&before>0))error('INVALID_ARGUMENT','Invalid cursor');
      return send(res,200,engine.activity({before,limit,regionId:url.searchParams.get('region'),type:url.searchParams.get('type'),playerId:url.searchParams.get('player')}));
    }
    if(req.method!=='POST')return send(res,404,{error:'NOT_FOUND',message:'Not found'});
    if(req.headers.origin&&req.headers.origin!==`http://${host}`)error('FORBIDDEN','Origin rejected');
    if(req.headers['x-owdt-token']!==sessionToken)error('FORBIDDEN','Missing local session token');
    const body=await readBody(req);
    if(path==='/api/settings'){
      if(inFlight.size||probing)error('CONFLICT','Local game operation running');
      try{localSettings=saveSettings(settingsPath,body)}catch(e){error('INVALID_ARGUMENT',e.message)}
      return send(res,200,settingsStatus(localSettings));
    }
    if(path==='/api/vera/probe'){
      if(inFlight.size||probing)error('CONFLICT','Local game operation running');
      probing=true;let dir;
      try{dir=await mkdtemp(join(jobsDir,'probe-'));return send(res,200,await probeInstallation(localSettings,dir))}
      catch(e){error('INVALID_ARGUMENT',String(e.message).slice(0,400))}
      finally{probing=false;if(dir)await rm(dir,{recursive:true,force:true})}
    }
    if(body.campaignId!==undefined&&body.campaignId!==engine.state.campaignId)error('CONFLICT','Active campaign changed; refresh before retrying');
    if(path==='/api/campaigns/create'||path==='/api/campaigns/load'){
      if(inFlight.size||probing)error('CONFLICT','Wait for local game processes to finish');
      const slot=path.endsWith('/create')?campaignLibrary.create(body.presetId,body.name,body.parameters):campaignLibrary.instantiate(campaignLibrary.read(body.id));
      activate(slot);
      return send(res,path.endsWith('/create')?201:200,{ok:true,active:activeKey,saveId:activeSaveId,campaignId:engine.state.campaignId});
    }
    if(path==='/api/planet'){
      if(inFlight.size)error('CONFLICT','Wait for local game processes to finish');
      if(body.planet!==activeKey||activeSaveId!=='legacy:'+activeKey)loadWorld(body.planet);
      return send(res,200,{ok:true,active:activeKey,mapId:map.id,campaignId:engine.state.campaignId});
    }
    if(path==='/api/commands')return send(res,200,engine.command(body,'local-owner'));

    if(path==='/api/battles'){
      if(engine.state.players[body.playerId]?.actorKind==='virtual')error('FORBIDDEN','Virtual actors are internal');
      const real=localSettings.battleBackend==='vera20k'&&engine.campaignMode==='solo'&&map.planet==='earth';
      if(real&&(!localSettings.vera20kPath||!localSettings.ra2Path))error('INVALID_ARGUMENT','Configure both game paths first');
      return send(res,201,engine.claim(body.playerId,body.offerId,body.requestId,real?'vera20k':null));
    }
    const match=path.match(/^\/api\/battles\/([A-Za-z0-9-]+)\/(mock-run|vera-run|abort)$/);
    if(match){
      const [,id,action]=match;
      const battle=engine.state.battles[id];
      if(!Object.hasOwn(engine.state.battles,id)||!battle)error('NOT_FOUND','Battle not found');
      if(battle.playerId!==body.playerId||engine.state.players[battle.playerId]?.actorKind==='virtual')error('FORBIDDEN','Battle owner mismatch');
      if(action==='abort'){
        if(inFlight.has(id))error('CONFLICT','Local game process running');
        return send(res,200,engine.abort(body.playerId,id));
      }
      if(action==='vera-run'){
        if(battle.adapterId!=='vera20k'||engine.campaignMode!=='solo'||map.planet!=='earth')error('FORBIDDEN','Wrong battle backend');
        if(inFlight.has(id))return send(res,202,{battleId:id,status:veraJobs.get(id)?.status??'running'});
        if(battle.status!=='issued'||battle.leaseExpiresAt<=Date.now())error('INVALID_STATE','Battle no longer active');
        if(inFlight.size||probing)error('CONFLICT','Another local operation is running');
        const currentEngine=engine,settings={...localSettings},dir=join(jobsDir,id);
        if(existsSync(dir))error('CONFLICT','Battle work directory already exists; abort this battle and inspect the directory');
        const job={battleId:id,campaignId:engine.state.campaignId,status:'preparing',result:null,message:null,child:null,controller:new AbortController()};
        veraJobs.set(id,job);inFlight.set(id,job);
        // The local game process is long-lived; return a job receipt instead
        // of holding a browser HTTP request open for the entire match.
        (async()=>{
          try{
            const prepared=await prepareBattle(settings,battle,dir,{signal:job.controller.signal});
            if(shuttingDown)throw Error('Local runtime shutting down');
            if(battle.leaseExpiresAt<=Date.now())throw Error('Battle lease expired before launch');
            job.status='running';
            const result=await executePrepared(prepared,{timeout:battle.leaseExpiresAt-Date.now(),onChild:child=>{job.child=child}});
            if(engine!==currentEngine)throw Error('Campaign changed');
            if(result.outcome){
              job.result=currentEngine.settleVera(body.playerId,id,{battleId:id,outcome:result.outcome,trustClass:'vera20k-local',frames:result.frames,durationSeconds:result.durationSeconds});
              job.status='settled';
            }else{
              currentEngine.abort(body.playerId,id);job.status='aborted';job.message=result.status+(result.reason?': '+result.reason:'');
            }
          }catch(e){
            job.status='error';job.message=String(e.message).slice(0,500);
            if(engine===currentEngine&&currentEngine.state.battles[id]?.status==='issued'){
              try{currentEngine.abort(body.playerId,id)}catch{}
            }
          }finally{
            job.child=null;inFlight.delete(id);
            for(const [key,item] of veraJobs)if(veraJobs.size>64&&!inFlight.has(key))veraJobs.delete(key);
          }
        })();
        return send(res,202,{battleId:id,status:job.status});
      }
      if(battle.adapterId!=='mock')error('FORBIDDEN','Mock results disabled for real-game battles');
      if(!['win','loss','draw'].includes(body.outcome))error('INVALID_ARGUMENT','Invalid mock outcome');
      if(battle.status==='settled')return send(res,200,engine.settle(body.playerId,id,{battleId:id,outcome:body.outcome,trustClass:'mock-local'}));
      if(battle.status!=='issued')error('INVALID_STATE','Battle no longer active');
      if(inFlight.has(id))error('CONFLICT','Mock process already running');
      const currentEngine=engine;
      const promise=mockAdapter.execute(battle,body.outcome);inFlight.set(id,promise);
      try{
        const result=await promise;
        if(engine!==currentEngine)error('CONFLICT','Campaign changed');
        return send(res,200,engine.settle(body.playerId,id,result));
      }finally{inFlight.delete(id)}
    }
    if(path==='/api/reset'){
      if(!activeSaveId.startsWith('legacy:'))error('FORBIDDEN','Create a separate campaign instead of resetting a named save');
      if(inFlight.size)error('CONFLICT','Wait for local game processes to finish');
      engine=new CampaignEngine({map,scenario,persist});
      return send(res,200,{ok:true,campaignId:engine.state.campaignId});
    }
    return send(res,404,{error:'NOT_FOUND',message:'Not found'});
  }catch(err){
    if(res.headersSent){res.end();return}
    if(err instanceof DomainError)return send(res,statusFor[err.code]??400,{error:err.code,message:err.message});
    console.error(err);
    return send(res,500,{error:'INTERNAL_ERROR',message:'Local operation failed; see server console.'});
  }
});
server.requestTimeout=15000;server.headersTimeout=10000;

let lastAutoEngine=engine,lastAutoTick=Date.now();
const timer=setInterval(()=>{
  try{
    const now=Date.now();
    if(lastAutoEngine!==engine||engine.state.paused||engine.clockMode!=='interval'){
      lastAutoEngine=engine;lastAutoTick=now;return;
    }
    if(now-lastAutoTick>=scenario.clock.tickSeconds*1000){lastAutoTick=now;engine.tick()}
  }catch(e){console.error('Tick rejected:',e.message)}
},1000);
timer.unref();
server.on('error',err=>{console.error(err);process.exitCode=1;clearInterval(timer)});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
  shuttingDown=true;
  for(const job of veraJobs.values()){job.controller?.abort();if(job.child)job.child.kill()}
  server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),1500).unref();
});
server.listen(PORT,HOST,()=>{console.log(`OpenWDT-X · Operation Zero\nhttp://${HOST}:${PORT}\nLocal development only. Mock / experimental VERA20K battles; not a public multiplayer server.\nSave: ${savePath}`)});
