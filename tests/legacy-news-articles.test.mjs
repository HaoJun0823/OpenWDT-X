
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {CampaignEngine} from '../legacy/packages/core/engine.mjs';
import {loadScenarioPackages} from '../legacy/packages/content/scenario-packages.mjs';
import {validateNewsArticles,projectNews,pageNews} from '../legacy/packages/content/news-articles.mjs';
const lib=loadScenarioPackages(fileURLToPath(new URL('../content/',import.meta.url)));
const w=lib.worlds['signal-relay-solo'];
test('news is released only by committed world events; ordinary broadcasts remain accessible',()=>{
 const e=new CampaignEngine({map:w.map,scenario:w.scenario});
 let news=projectNews(e.state.events,w.newsArticles);
 assert.equal(news.length,2);assert.equal(news.filter(n=>n.article).length,1);
 assert.equal(news[0].article.id,'opening');assert.equal(news[1].category,'brief');
 for(let i=0;i<5;i++){
  const b=e.claim('black-crab',i<3?'east-aegis':'reserve-aegis','news-test-'+i);
  e.settle('black-crab',b.id,{battleId:b.id,outcome:'win',trustClass:'mock-local'});
 }
 news=projectNews(e.state.events,w.newsArticles);
 assert.equal(news[0].article.id,'conclusion');
 assert.ok(news.some(n=>n.article?.id==='core-transfer'));
 assert.ok(news.some(n=>n.article?.id==='reserve'));
 assert.ok(!news.some(n=>n.article?.id==='crisis'));
 assert.equal(e.state.players['black-crab'].supply,600);
 assert.equal(e.state.status,'finished');
 const restored=new CampaignEngine({map:w.map,scenario:w.scenario,saved:structuredClone(e.state)});
 assert.deepEqual(projectNews(restored.state.events,w.newsArticles),news);
});
test('news pages use a stable exclusive sequence cursor, category and exact cycle',()=>{
 const events=Array.from({length:45},(_,i)=>({id:'E'+(i+1),sequence:i+1,tick:Math.floor(i/5),type:'news.published',occurredAt:'test',payload:{text:'dispatch '+i,textZh:'简讯 '+i}}));
 const records=projectNews(events);
 const pages=[];let before=Infinity;
 do{const page=pageNews(records,{before,limit:20});pages.push(...page.items);before=page.next}while(before!==null);
 assert.deepEqual(pages,records);
 assert.equal(new Set(pages.map(n=>n.id)).size,45);
 assert.equal(pageNews(records,{cycle:0}).items.length,5);
 assert.equal(pageNews(records,{category:'frontline'}).items.length,0);
 assert.throws(()=>pageNews(records,{limit:51}),/Invalid news page/);
 assert.throws(()=>pageNews(records,{cycle:-1}),/Invalid news cycle/);
 assert.throws(()=>pageNews(records,{category:'unknown'}),/Invalid news category/);
});
test('article definitions cannot run commands or refer to unpublished rule keys',()=>{
 const [a]=w.newsArticles;
 assert.equal(validateNewsArticles([a],w.scenario,lib.catalogs.en).length,1);
 assert.throws(()=>validateNewsArticles([{...a,messageKey:'scenario.signal-relay.future'}],w.scenario,lib.catalogs.en),/distinct rule news/);
 assert.throws(()=>validateNewsArticles([{...a,commands:[]}],w.scenario,lib.catalogs.en),/Unexpected/);
 assert.throws(()=>validateNewsArticles([a,a],w.scenario,lib.catalogs.en),/duplicate article/);
});
