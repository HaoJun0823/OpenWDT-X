import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,mkdirSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {localDataDirectory,localPort} from '../../packages/local/paths.mjs';
import {LocalSession} from '../../packages/local/session.mjs';
import {RealtimeClock} from '../../packages/local/realtime.mjs';
import {TacticalRuntime} from '../../packages/runtime/index.mjs';
import {veraAdapter} from '../../packages/adapters/vera20k/descriptor.mjs';
import {requireThat as check,shape,int} from '../../packages/core/model.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const release=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
const assets={'/':'index.html','/app.mjs':'app.mjs','/deployment.mjs':'deployment.mjs','/style.css':'style.css','/atlas.mjs':'atlas.mjs','/flow.mjs':'flow.mjs','/dispatch.mjs':'dispatch.mjs','/map-markers.mjs':'map-markers.mjs','/art/event-signal.svg':'art/event-signal.svg','/art/command-earth.svg':'art/command-earth.svg','/geoscape.mjs':'geoscape.mjs','/web/geoscape.mjs':'geoscape.mjs','/packages/core/identity-catalog.mjs':'../../packages/core/identity-catalog.mjs'};
const mime={'index.html':'text/html; charset=utf-8','app.mjs':'text/javascript; charset=utf-8','deployment.mjs':'text/javascript; charset=utf-8','style.css':'text/css; charset=utf-8','atlas.mjs':'text/javascript; charset=utf-8','flow.mjs':'text/javascript; charset=utf-8','dispatch.mjs':'text/javascript; charset=utf-8','map-markers.mjs':'text/javascript; charset=utf-8','art/event-signal.svg':'image/svg+xml; charset=utf-8','art/command-earth.svg':'image/svg+xml; charset=utf-8','geoscape.mjs':'text/javascript; charset=utf-8','../../packages/core/identity-catalog.mjs':'text/javascript; charset=utf-8'};
const actorErrors={INVALID_ARGUMENT:400,FORBIDDEN:403,NOT_FOUND:404,CONFLICT:409,INVALID_STATE:409,BUDGET_EXCEEDED:409};
const body=async req=>{
 let size=0;const chunks=[];
 for await(const b of req){size+=b.length;check(size<=128*1024,'Request too large');chunks.push(b)}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{check(false,'Invalid JSON')}
};
export function createLocalServer({debug=false,dataDir=localDataDirectory(root,{debug}),packageDir=resolve(root,'content/packages'),atlasRoot,adapters=[veraAdapter]}={}){
 const session=new LocalSession({dataDir,packageDir,atlasRoot}),token=randomBytes(32).toString('hex');
 const tactical=new TacticalRuntime({dataDir,session,adapters}),clock=new RealtimeClock(session);
 const timer=setInterval(()=>clock.pump(),250);timer.unref();
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))};
  try{
   const port=server.address().port,host=req.headers.host;
   check(host===`127.0.0.1:${port}`||host===`localhost:${port}`,'Loopback Host required','FORBIDDEN');
   check(!req.headers.origin||req.headers.origin===`http://${host}`,'Cross-origin access denied','FORBIDDEN');
   check(req.headers['sec-fetch-site']!=='cross-site','Cross-site request denied','FORBIDDEN');
   const u=new URL(req.url,`http://${host}`),path=u.pathname;
   if(req.method==='GET'&&Object.hasOwn(assets,path)){
    const name=assets[path];let data=readFileSync(join(root,'apps/web',name));
    if(name==='index.html')data=data.toString().replace('__LOCAL_TOKEN__',token).replace('__DEBUG_MODE__',debug?'1':'0').replaceAll('__APP_VERSION__',release);
    res.writeHead(200,{'Content-Type':mime[name]});res.end(data);return
   }
   const supplied=req.headers['x-owdt-token'];
   check(typeof supplied==='string'&&/^[a-f0-9]{64}$/.test(supplied)&&timingSafeEqual(Buffer.from(supplied),Buffer.from(token)),'Local token required','FORBIDDEN');
   if(req.method==='GET'){
    const atlas=path.match(/^\/api\/atlas\/(earth)(?:\/tiles\/(t[0-9]{2}-[0-9]{2})\.json)?$/);
    if(atlas){
     const value=session.atlas(u.searchParams.get('campaignId'),atlas[1],atlas[2]??null);
     if(Buffer.isBuffer(value)){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});res.end(value);return}
     return send(200,value)
    }
    if(path==='/api/review'){
     const q=u.searchParams,allowed=new Set(['campaignId','before','limit','category','search','revision']);
     check([...q.keys()].every(k=>allowed.has(k)&&q.getAll(k).length===1),'Invalid review query');
     const num=k=>{const v=q.get(k);if(v===null)return null;check(/^(0|[1-9][0-9]*)$/.test(v),'Invalid review cursor');return Number(v)};
     return send(200,session.review(q.get('campaignId'),{before:num('before'),limit:num('limit')??50,category:q.get('category')??'all',search:q.get('search')??''},num('revision')))
    }
    if(path==='/api/clock')return send(200,clock.status());
    if(path==='/api/library')return send(200,tactical.library(session.library()));
    if(path==='/api/tactical/backends')return send(200,tactical.descriptors());
    if(path==='/api/vera/settings')return send(200,tactical.get('vera20k').settings());
    if(path==='/api/view')return send(200,tactical.view(session.view(u.searchParams.get('campaignId'))));
    if(path==='/api/history')return send(200,session.history(u.searchParams.get('campaignId'),Number(u.searchParams.get('after')??0),Number(u.searchParams.get('limit')??100)))
   }
   if(req.method==='POST'){
    check(req.headers['content-type']?.split(';')[0]==='application/json','JSON required');
    const a=await body(req);
    if(path==='/api/clock'){shape(a,['campaignId','speed']);const state=clock.configure(a);return send(200,{clock:state,snapshot:tactical.view(session.view(a.campaignId))})}
    if(path==='/api/users')return send(200,session.createUser(a));
    if(path==='/api/campaigns')return send(200,tactical.view(session.create(a)));
    if(path==='/api/load'){shape(a,['id']);return send(200,tactical.view(session.load(a.id)))}
    if(path==='/api/action')return send(200,tactical.view(session.action(a)));
    const route=path.match(/^\/api\/tactical\/([A-Za-z0-9_-]+)\/(settings|probe|claim|start|recover)$/);
    if(route)return send(200,await tactical.command(route[1],route[2],a));
    const legacy=path.match(/^\/api\/vera\/(settings|probe|claim|start|recover)$/);
    if(legacy)return send(200,await tactical.command('vera20k',legacy[1],a))
   }
   send(404,{error:'NOT_FOUND',message:'Route unavailable'})
  }catch(e){
   const status=actorErrors[e.code]??500;
   if(status===500)console.error(e);
   if(!res.headersSent)send(status,{error:e.code??'INTERNAL',message:status===500?'Local service error':e.message});else res.end()
  }
 });
 server.on('close',()=>clearInterval(timer));
 server.shutdownTactical=()=>{clearInterval(timer);return tactical.shutdown()};
 server.shutdownVera=server.shutdownTactical;
 return server
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const debug=process.argv.includes('--debug');
 check(process.argv.slice(2).every(a=>a==='--debug'),'Unknown startup argument');
 const dataDir=localDataDirectory(root,{debug});
 // Prevent two local service processes writing the same campaign directory.
 mkdirSync(dataDir,{recursive:true});
 const lock=join(dataDir,'.writer-lock');
 let fd;try{fd=openSync(lock,'wx',0o600);closeSync(fd)}catch{console.error('Local data directory is locked. Stop the other service; after a crash remove .writer-lock only after confirming no writer remains.');process.exit(1)}
 process.on('exit',()=>{try{unlinkSync(lock)}catch{}});

 const port=localPort();
 check(int(port,1,65535),'Invalid port');
 const server=createLocalServer({dataDir,debug});
 let stopping=false;
 const stop=async()=>{
  if(stopping)return;
  stopping=true;
  server.close();
  await server.shutdownTactical();
  process.exit(0)
 };
 process.on('SIGINT',stop);process.on('SIGTERM',stop);
 server.listen(port,'127.0.0.1',()=>console.log(`OpenWDT-X ${release}${debug?' / DEBUG':''}: http://127.0.0.1:${port}`))
}
