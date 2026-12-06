import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {localDataDirectory,localPort} from '../packages/local/paths.mjs';
test('new layout chooses a single save directory without relocating existing saves',()=>{
 const root=mkdtempSync(join(tmpdir(),'owdt-layout-'));
 try{
  assert.equal(localDataDirectory(root,{env:{}}),join(root,'data/local'));
  assert.equal(localDataDirectory(root,{debug:true,env:{}}),join(root,'data/local-debug'));
  mkdirSync(join(root,'data/v2'),{recursive:true});
  assert.equal(localDataDirectory(root,{env:{}}),join(root,'data/v2'));
  mkdirSync(join(root,'data/v2-debug'),{recursive:true});
  assert.equal(localDataDirectory(root,{debug:true,env:{}}),join(root,'data/v2-debug'));
  mkdirSync(join(root,'data/local'),{recursive:true});
  assert.throws(()=>localDataDirectory(root,{env:{}}),/Both current/);
  assert.equal(localDataDirectory(root,{env:{OWDT_V2_DATA_DIR:join(root,'data/v2')}}),join(root,'data/v2'));
  assert.equal(localDataDirectory(root,{env:{OWDT_DATA_DIR:join(root,'data/local'),OWDT_V2_DATA_DIR:join(root,'data/v2')}}),join(root,'data/local'));
  assert.equal(localPort({}),4790);assert.equal(localPort({OWDT_V2_PORT:'4791'}),4791);assert.equal(localPort({OWDT_PORT:'4792',OWDT_V2_PORT:'4791'}),4792);
 }finally{rmSync(root,{recursive:true,force:true})}
});
