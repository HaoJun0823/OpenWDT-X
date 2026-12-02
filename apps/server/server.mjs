import http from 'node:http';
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
import {CampaignEngine,DomainError} from '../../packages/core/engine.mjs';
import {mockAdapter} from '../../packages/adapters/mock/index.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const readJson=p=>JSON.parse(readFileSync(resolve(root,p),'utf8'));
const map=readJson('content/maps/earth.json'),scenario=readJson('content/scenarios/operation-zero.json'),themes=readJson('content/themes/themes.json');
const PORT=Number(process.env.OWDT_PORT??4788),HOST='127.0.0.1';
if(!Number.isInteger(PORT)||PORT<1024||PORT>65535)throw new Error('Invalid OWDT_PORT');
const dataDir=resolve(process.env.OWDT_DATA_DIR??resolve(root,'data')),savePath=resolve(dataDir,'campaign.json');
mkdirSync(dataDir,{recursive:true});
const persist=s=>{const temp=savePath+'.tmp';writeFileSync(temp,JSON.stringify(s),'utf8');renameSync(temp,savePath)};
let engine=new CampaignEngine({map,scenario,persist,saved:existsSync(savePath)?JSON.parse(readFileSync(savePath,'utf8')):null});
const sessionToken=randomBytes(32).toString('hex'),inFlight=new Map();
const assets=new Map([
  ['/','apps/web/index.html'],['/index.html','apps/web/index.html'],['/app.mjs','apps/web/app.mjs'],['/style.css','apps/web/style.css'],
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
const mapBytes=JSON.stringify(map),mapEtag='"'+createHash('sha256').update(mapBytes).digest('hex').slice(0,24)+'"';
const statusFor={INVALID_ARGUMENT:400,FORBIDDEN:403,NOT_FOUND:404,CONFLICT:409,INVALID_STATE:409,RULE_LIMIT:422};
const server=http.createServer(async(req,res)=>{
  try{
    const host=req.headers.host, allowedHosts=[`${HOST}:${PORT}`,`localhost:${PORT}`];
    if(!allowedHosts.includes(host))return send(res,403,{error:'FORBIDDEN',message:'Local host only'});
    if(req.headers['sec-fetch-site']==='cross-site')return send(res,403,{error:'FORBIDDEN',message:'Cross-site request rejected'});
    const url=new URL(req.url,`http://${host}`),path=url.pathname;
    if(req.method==='GET'&&assets.has(path)){
      const file=resolve(root,assets.get(path)),ext=file.slice(file.lastIndexOf('.'));
      res.writeHead(200,{...defaultHeaders,'Content-Type':mime[ext],'Cache-Control':'no-cache'});
      return res.end(readFileSync(file));
    }
    if(req.method==='GET'&&path==='/api/session')return send(res,200,{token:sessionToken,mode:'local-demo',warning:'Local trusted development only; no public authentication.'});
    if(req.method==='GET'&&path==='/api/map'){
      if(req.headers['if-none-match']===mapEtag){res.writeHead(304,{...defaultHeaders,ETag:mapEtag});return res.end()}
      res.writeHead(200,{...defaultHeaders,'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=3600',ETag:mapEtag});return res.end(mapBytes);
    }
    if(req.method==='GET'&&path==='/api/themes')return send(res,200,themes);
    if(req.method==='GET'&&path==='/api/dashboard')return send(res,200,engine.dashboard(url.searchParams.get('player')??scenario.players[0].id));
    if(req.method==='GET'&&path==='/api/activity'){
      const before=url.searchParams.has('before')?Number(url.searchParams.get('before')):Infinity,limit=Number(url.searchParams.get('limit')??50);
      if(!(before===Infinity||Number.isSafeInteger(before)&&before>0))error('INVALID_ARGUMENT','Invalid cursor');
      return send(res,200,engine.activity({before,limit,regionId:url.searchParams.get('region'),type:url.searchParams.get('type'),playerId:url.searchParams.get('player')}));
    }
    if(req.method!=='POST')return send(res,404,{error:'NOT_FOUND',message:'Not found'});
    if(req.headers.origin&&req.headers.origin!==`http://${host}`)error('FORBIDDEN','Origin rejected');
    if(req.headers['x-owdt-token']!==sessionToken)error('FORBIDDEN','Missing local session token');
    const body=await readBody(req);
    if(path==='/api/commands')return send(res,200,engine.command(body,'local-owner'));
    if(path==='/api/battles')return send(res,201,engine.claim(body.playerId,body.offerId,body.requestId));
    const match=path.match(/^\/api\/battles\/([A-Za-z0-9-]+)\/(mock-run|abort)$/);
    if(match){
      const [,id,action]=match;
      const battle=engine.state.battles[id];
      if(!Object.hasOwn(engine.state.battles,id)||!battle)error('NOT_FOUND','Battle not found');
      if(battle.playerId!==body.playerId)error('FORBIDDEN','Battle owner mismatch');
      if(action==='abort'){
        if(inFlight.has(id))error('CONFLICT','Mock process running');
        return send(res,200,engine.abort(body.playerId,id));
      }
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
      if(inFlight.size)error('CONFLICT','Wait for mock processes to finish');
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
const timer=setInterval(()=>{try{engine.tick()}catch(e){console.error('Tick rejected:',e.message)}},scenario.clock.tickSeconds*1000);
timer.unref();
server.on('error',err=>{console.error(err);process.exitCode=1;clearInterval(timer)});
server.listen(PORT,HOST,()=>{console.log(`OpenWDT-X · Operation Zero\nhttp://${HOST}:${PORT}\nLocal development only. Mock battle results; not a public multiplayer server.\nSave: ${savePath}`)});
