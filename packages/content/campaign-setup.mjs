
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)};
export const DEFAULT_SETUP={schemaVersion:1,defaultDifficulty:'standard',
 difficulties:[{id:'easy',percent:150},{id:'standard',percent:100},{id:'hard',percent:50}],
 strengthOptions:[50,75,100,125,150,200],defaultStrength:100};
export function validateSetup(setup){
 ensure(object(setup)&&setup.schemaVersion===1,'Invalid setup schema');
 ensure(Array.isArray(setup.difficulties)&&setup.difficulties.length>=1&&setup.difficulties.length<=3,'Invalid difficulty choices');
 const ids=new Set();
 for(const d of setup.difficulties){
  ensure(object(d)&&['easy','standard','hard'].includes(d.id)&&!ids.has(d.id)&&Number.isSafeInteger(d.percent)&&d.percent>=25&&d.percent<=200,'Invalid strategic difficulty');
  ids.add(d.id);
 }
 ensure(ids.has(setup.defaultDifficulty),'Invalid default difficulty');
 ensure(Array.isArray(setup.strengthOptions)&&setup.strengthOptions.length>=1&&setup.strengthOptions.length<=7&&new Set(setup.strengthOptions).size===setup.strengthOptions.length&&setup.strengthOptions.every(x=>Number.isSafeInteger(x)&&x>=50&&x<=200),'Invalid strength choices');
 ensure(setup.strengthOptions.includes(setup.defaultStrength)&&setup.defaultStrength===100,'Default strength must be 100');
 return structuredClone(setup);
}
export function createParameters(world,input){
 ensure(world.scenario.campaignMode==='solo','Custom setup is solo only');
 ensure(object(input)&&Object.keys(input).every(k=>['difficulty','factionStrengths'].includes(k)),'Invalid setup parameters');
 const setup=world.setup,d=setup.difficulties.find(x=>x.id===input.difficulty);
 ensure(d,'Unknown difficulty');
 const strengths=input.factionStrengths;
 ensure(object(strengths)&&Object.keys(strengths).length===world.scenario.factions.length&&world.scenario.factions.every(f=>Object.hasOwn(strengths,f.id)&&setup.strengthOptions.includes(strengths[f.id])),'Invalid faction strengths');
 const base=world.scenario.soloContributionMultiplier??10;
 return {policyVersion:1,difficulty:d.id,difficultyPercent:d.percent,baseMultiplier:base,soloMultiplier:Math.min(100,Math.max(1,Math.round(base*d.percent/100))),factionStrengths:Object.fromEntries(world.scenario.factions.map(f=>[f.id,strengths[f.id]]))};
}
export function scenarioForParameters(world,p){
 ensure(world.scenario.campaignMode==='solo'&&object(p)&&p.policyVersion===1&&['easy','standard','hard'].includes(p.difficulty)&&Number.isSafeInteger(p.difficultyPercent)&&p.difficultyPercent>=25&&p.difficultyPercent<=200&&Number.isSafeInteger(p.baseMultiplier)&&p.baseMultiplier>=1&&p.baseMultiplier<=100&&p.soloMultiplier===Math.min(100,Math.max(1,Math.round(p.baseMultiplier*p.difficultyPercent/100))),'Invalid saved setup policy');
 ensure(object(p.factionStrengths)&&Object.keys(p.factionStrengths).length===world.scenario.factions.length&&world.scenario.factions.every(f=>Object.hasOwn(p.factionStrengths,f.id)&&Number.isSafeInteger(p.factionStrengths[f.id])&&p.factionStrengths[f.id]>=50&&p.factionStrengths[f.id]<=200),'Invalid saved strengths');
 return {...world.scenario,soloContributionMultiplier:p.soloMultiplier,factionStrengths:structuredClone(p.factionStrengths)};
}

export function worldForSavedRevision(world,state){
 if(!world||!state||state.scenarioId!==world.scenario.id||state.mapVersion!==world.map.version)return null;
 if(state.scenarioVersion===world.scenario.version)return world;
 const previous=world.revisions?.[state.scenarioVersion];
 if(!previous||previous.id!==state.scenarioId)return null;
 return {...world,scenario:{...previous,campaignMode:world.scenario.campaignMode,clock:{...previous.clock,...(world.scenario.campaignMode==='solo'?{}:{mode:'manual-window'})}}};
}
