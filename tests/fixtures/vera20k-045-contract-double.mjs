#!/usr/bin/env node
// Test-only executable matching the audited 0.4.5 launcher contract.
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const args=process.argv.slice(2),mode=args[0],version='0.4.5:'+'a'.repeat(64),rules='b'.repeat(64);
const config=readFileSync('config.toml','utf8'),retail=JSON.parse(config.match(/^ra2_dir = (.+)$/m)[1]);
assert.match(config,/^settings_dir = "\."$/m);
assert.ok(!Object.keys(process.env).some(k=>k.toUpperCase().startsWith('VERA20K_')));
const kind=existsSync(join(retail,'fixture-outcome.txt'))?readFileSync(join(retail,'fixture-outcome.txt'),'utf8').trim():'won';
const get=k=>args[args.indexOf(k)+1],out=x=>console.log(JSON.stringify(x)),sha=b=>createHash('sha256').update(b).digest('hex');
const modId=args.includes('--mod')?get('--mod'):null;
function verifyMod(){if(modId){assert.equal(modId,'mind-games');assert.ok(existsSync(join('Mods',modId,'mod.ini')));assert.ok(existsSync(join('Mods',modId,'rulesmd.ini')));assert.ok(!args.includes('--no-mod'))}else assert.ok(args.includes('--no-mod'))}
const build_identity={package_version:'0.4.5',network_build:'a'.repeat(64),commit:'bf27f83b39d82c92076d04da758f1a6a201d76a0'};
if(mode==='--probe'&&args[1]==='--version'){
 assert.deepEqual(args,['--probe','--version']);out({version,build_identity})
}else if(mode==='--probe'){
 assert.equal(get('--ares'),'Off');assert.equal(get('--ra2-dir'),retail);verifyMod();
 if(kind==='probe-error')process.exit(1);
 const p={version,build_identity,rules_digest:rules,generate_map:true,countries:[{index:0,side:0,selectable:true},{index:8,side:1,selectable:true},{index:9,side:2,selectable:true}],colors:[{index:2},{index:1},{index:3}],game_modes:[{id:1,rules_digest:rules}]};
 if(args.includes('--map')){const map=readFileSync(get('--map'));p.map={source_sha256:sha(map),byte_length:map.length};p.max_start_waypoints=+map.toString().match(/^Players=(\d+)$/m)[1]}
 out(p)
}else if(mode==='--generate-map'){
 verifyMod();
 const sed=readFileSync(get('--sed'),'utf8'),seed=+sed.match(/^Seed=(\d+)$/m)[1];const players=+sed.match(/^NumPlayers=(\d+)$/m)[1];assert.ok([2,3].includes(players));
 const map=Buffer.from(`[Map]\nTestOnly=yes\nSeed=${seed}\nPlayers=${players}\n`);
 writeFileSync(get('--output'),map,{flag:'wx'});
 out({code:'VR1-TEST-ONLY',sha256:sha(map),byte_length:map.length,seed,players})
}else if(mode==='-SPAWN'){
 verifyMod();assert.deepEqual(args,modId?['-SPAWN','--mod',modId]:['-SPAWN','--no-mod']);
 const ini=readFileSync('spawn.ini','utf8'),request=JSON.parse(readFileSync('request.json','utf8'));
 assert.match(ini,/^SpecialHouseIsAlly=No$/m);assert.match(ini,/^IsSinglePlayer=No$/m);
 assert.match(ini,/^PlayerCount=1$/m);const teamed=request.request.teammates.length===1;
 assert.match(ini,teamed?/^AIPlayers=2$/m:/^AIPlayers=1$/m);
 assert.match(ini,/^Side=0$/m);
 const opponent=request.request.execution?.opponentBinding??'soviet';
 assert.match(ini,new RegExp('^Multi2='+({allied:0,soviet:8,yuri:9}[opponent])+'$','m'));
 if(teamed){
  assert.match(ini,/\[HouseTeams\]\nMulti1=0\nMulti2=1\nMulti3=0\n/);
  assert.match(ini,/\[SpawnLocations\]\nMulti1=0\nMulti2=1\nMulti3=2/);
  assert.match(ini,/\[HouseCountries\]\nMulti2=\d+\nMulti3=0/);
  assert.equal(request.slots.allyActorId,request.request.teammates[0]);
 }
 assert.match(ini,/^ExpectedVersion=0\.4\.5:/m);
 assert.match(ini,/^ExpectedRulesDigest=b{64}$/m);
 assert.ok(ini.includes('ExpectedMapDigest='+sha(readFileSync('spawnmap.ini'))));
 assert.equal((+ini.match(/^Seed=(-?\d+)$/m)[1])>>>0,request.seed);
 if(kind==='hold'){
  console.log('External launch: match on screen at frame 1');
  await new Promise(resolve=>{const timer=setInterval(()=>{if(existsSync(join(retail,'release.txt'))){clearInterval(timer);resolve()}},25)})
 }
 if(kind==='missing')process.exit(0);
 const result=kind==='hold'?'won':kind==='mismatch'?'won':kind;
 const code={won:10,lost:11,draw:12,quit:0,failed:1,disconnected:13}[result];
 const report={result,exit_code:code,mode:'single',match_id:null,source_index:null,frames:kind==='failed'?0:42,duration_seconds:kind==='failed'?0:2,opponents_left:false,reason:kind==='failed'?'fixture pre-match refusal':null,network_quality:null};
 writeFileSync('spawn_result.tmp',JSON.stringify(report),{flag:'wx'});renameSync('spawn_result.tmp','spawn_result.json');
 process.exit(kind==='mismatch'?0:code)
}else process.exit(99)
