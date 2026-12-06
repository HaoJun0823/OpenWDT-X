
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {CampaignEngine} from '../legacy/packages/core/engine.mjs';
import {loadScenarioPackages} from '../legacy/packages/content/scenario-packages.mjs';
import {createParameters,scenarioForParameters} from '../legacy/packages/content/campaign-setup.mjs';
import {projectEventNotices} from '../legacy/packages/content/event-notices.mjs';
import {projectNews} from '../legacy/packages/content/news-articles.mjs';
const lib=loadScenarioPackages(fileURLToPath(new URL('../content/',import.meta.url)));
const w=lib.worlds['yr-solo'],pkg=lib.packages.find(p=>p.id==='yuris-revenge');
const make=(difficulty='standard',allied=100,soviet=100,yuri=100)=>new CampaignEngine({
 map:w.map,scenario:scenarioForParameters(w,createParameters(w,{difficulty,factionStrengths:{allied,soviet,yuri}}))
});
function play(e,i,outcome){
 const m=e.dashboard('black-crab').missions[0];
 assert.ok(m,'Campaign stalled at tick '+e.state.tick);
 const b=e.claim('black-crab',m.id,'test-yr-'+i);
 const r=e.settle('black-crab',b.id,{battleId:b.id,outcome,trustClass:'mock-local'});
 return {m,r};
}
test('one official project package; legacy demo presets remain installed and unchanged in identity',()=>{
 assert.deepEqual(lib.packages.filter(p=>p.edition==='official').map(p=>p.id),['yuris-revenge']);
 assert.deepEqual(lib.packages.filter(p=>p.edition==='development').map(p=>p.id),['signal-relay','operation-zero','lunar-watch']);
 assert.deepEqual(pkg.factions.map(f=>f.id),['allied','soviet','yuri']);
 assert.deepEqual(pkg.initialControl,{allied:66,soviet:50,yuri:4007});
 assert.equal(w.map.regions.length,4123);
 assert.equal(w.map.sites.length,15);
 assert.ok(w.map.regions.filter(r=>r.lat<-60||r.lat>66).every(r=>w.scenario.initialOwners[r.id]==='yuri'));
 assert.ok(w.map.regions.filter(r=>r.domain==='land'&&r.lon>=-125&&r.lon<=-67&&r.lat>=25&&r.lat<=49).every(r=>w.scenario.initialOwners[r.id]==='yuri'));
 assert.equal(w.scenario.players.filter(p=>p.actorKind==='human').length,1);
 assert.equal(w.scenario.players.filter(p=>p.actorKind==='virtual').length,4);
 assert.equal(w.scenario.players[0].factionId,'allied');
 assert.equal(w.map.regions,lib.worlds.earth.map.regions);
});
test('YR chapter opens with defense, then unlocks the adjacent psychic relay; eight-win default path is authoritative',()=>{
 const e=make();
 const second=pkg.fronts.find(f=>f.id==='psychic-relay');
 const eastern=pkg.fronts.find(f=>f.id==='eastern-relay');
 assert.equal(e.state.forces.relations['allied:soviet'],'ceasefire');
 assert.ok(w.map.regions.find(r=>r.id===second.regionId).neighbors.some(n=>w.scenario.initialOwners[n]==='allied'));
 assert.deepEqual(projectEventNotices(e.state.events,w.eventNotices,'allied').map(n=>n.definitionId),['opening']);
 for(let i=0;i<8;i++){
  const {m,r}=play(e,i,'win');
  assert.equal(m.id,i<3?'defend-command':'strike-relay');
  assert.equal(r.contribution,10);
  if(i===2){assert.equal(e.state.flags.phase,2);assert.equal(e.state.forces.relations['allied:soviet'],'cooperative')}
 }
 assert.equal(e.state.status,'finished');
 assert.equal(e.state.outcome,'victory');
 assert.equal(e.state.regions[second.regionId].ownerFactionId,'allied');
 assert.ok(['soviet','yuri'].includes(e.state.regions[eastern.regionId].ownerFactionId));
 assert.ok(Object.values(e.state.battles).some(b=>b.settlement?.trustClass==='simulated'));
 assert.equal(e.state.players['black-crab'].stats.wins,8);
 assert.deepEqual(projectEventNotices(e.state.events,w.eventNotices,'allied').map(n=>n.definitionId),['opening','contact','victory']);
 assert.ok(projectNews(e.state.events,w.newsArticles).some(n=>n.article?.id==='victory'));
 assert.ok(!projectNews(e.state.events,w.newsArticles).some(n=>n.article?.id==='defeat-command'));
});
test('failure ends the chapter without a fake rescue or a stalled mission',()=>{
 for(const [difficulty,allied,yuri] of [['standard',100,100],['hard',50,200]]){
  const e=make(difficulty,allied,100,yuri);
  for(let i=0;i<60&&e.state.status==='active';i++)play(e,i,'loss');
  assert.equal(e.state.status,'finished');
  assert.equal(e.state.outcome,'defeat');
  assert.equal(e.state.flags.phase,1);
  assert.deepEqual(projectEventNotices(e.state.events,w.eventNotices,'allied').map(n=>n.definitionId),['opening','defeat-command']);
 }
});
test('counterattack deadline yields a distinct defeat if no relay is secured',()=>{
 const e=make();
 for(let i=0;i<3;i++)play(e,i,'win');
 for(let i=3;i<70&&e.state.status==='active';i++)play(e,i,'loss');
 assert.equal(e.state.outcome,'defeat');
 assert.deepEqual(projectEventNotices(e.state.events,w.eventNotices,'allied').map(n=>n.definitionId),['opening','contact','defeat-relay']);
});
