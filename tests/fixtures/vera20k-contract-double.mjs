#!/usr/bin/env node
// Test-only executable. Never distributed as or mistaken for the real game.
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const args=process.argv.slice(2),mode=args[0],cwd=process.cwd();
const version='0.4.4:'+('a'.repeat(64)),rules='b'.repeat(64),sha=b=>createHash('sha256').update(b).digest('hex');
const get=k=>args[args.indexOf(k)+1],out=x=>console.log(JSON.stringify(x));
assert.ok(existsSync('config.toml'));
const config=readFileSync('config.toml','utf8');
assert.match(config,/\[paths\]\nra2_dir = "/);
if(mode==='--version'){
 assert.deepEqual(args,['--version']);out({version,build_identity:{package_version:'0.4.4',network_build:'a'.repeat(64)}});
}else if(mode==='--probe'){
 assert.equal(get('--ares'),'Off');assert.ok(args.includes('--no-mod'));assert.ok(get('--ra2-dir'));
 const report={version,rules_digest:rules,generate_map:true,countries:[{index:0,side:0,selectable:true},{index:1,side:1,selectable:true}],colors:[{index:0},{index:1}],game_modes:[{id:1,rules_digest:rules}]};
 if(args.includes('--map')){
  const b=readFileSync(get('--map'));report.map={source_sha256:sha(b),byte_length:b.length};report.max_start_waypoints=2;
 }
 out(report);
}else if(mode==='--generate-map'){
 assert.ok(args.includes('--no-mod'));
 const sed=readFileSync(get('--sed'),'utf8'),seed=+sed.match(/^Seed=(\d+)$/m)[1];assert.match(sed,/NumPlayers=2/);
 const bytes=Buffer.from(`[Map]\nTestOnly=yes\nSeed=${seed}\n`);writeFileSync(get('--output'),bytes,{flag:'wx'});
 out({code:'VR1-TEST-ONLY',sha256:sha(bytes),byte_length:bytes.length,seed,players:2});
}else if(mode==='-SPAWN'){
 assert.deepEqual(args,['-SPAWN','--no-mod']);
 const ini=readFileSync('spawn.ini','utf8'),map=readFileSync('spawnmap.ini');
 assert.match(ini,/IsSinglePlayer=no/);assert.match(ini,/AIPlayers=1/);assert.match(ini,/PlayerCount=1/);
 assert.match(ini,/ExpectedVersion=0\.4\.4:/);assert.match(ini,/ExpectedRulesDigest=b{64}/);assert.ok(ini.includes('ExpectedMapDigest='+sha(map)));
 const cfg=JSON.parse(config.match(/ra2_dir = (.+)/)[1]);
 const kind=existsSync(cfg+'/fixture-outcome.txt')?readFileSync(cfg+'/fixture-outcome.txt','utf8').trim():'won';
 if(kind==='missing')process.exit(0);
 const result=kind==='mismatch'?'won':kind,code={won:10,lost:11,draw:12,quit:0,failed:1,disconnected:13}[result];
 const report={result,exit_code:code,mode:'single',match_id:null,source_index:null,frames:42,duration_seconds:2,opponents_left:false,reason:result==='failed'?'fixture failure':null};
 writeFileSync('spawn_result.tmp',JSON.stringify(report),{flag:'wx'});renameSync('spawn_result.tmp','spawn_result.json');
 process.exit(kind==='mismatch'?0:code);
}else process.exit(99);
