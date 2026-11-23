import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const sum=s=>crypto.createHash('sha256').update(s).digest('hex');
test('V57: pinned private-engine patch is exact, additive and idempotent',()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'weishu-v57-patch-'));
 const dir=path.join(temp,'server/match');fs.mkdirSync(dir,{recursive:true});
 const minimal=`import { installWeishuV54 } from './weishuV54.mjs';\nexport class Match { constructor(opts){ if (process.env.SP_WEISHU_V54 === '1' || opts.rules?.weishuV54 === true) installWeishuV54(this); } }\n`;
 const original=path.join(dir,'Match.js');fs.writeFileSync(original,minimal);
 fs.writeFileSync(path.join(dir,'weishuV54.mjs'),'export const installWeishuV54=()=>{};\n');
 fs.writeFileSync(path.join(temp,'.yoshu-source-revision'),'55f528e9fc4872388360ee85e13eca8594856204\n');
 fs.writeFileSync(path.join(temp,'.weishu-v54-patch-manifest.json'),JSON.stringify({patchedMatchSha256:sum(minimal)}));
 try{
  const runner=()=>spawnSync(process.execPath,[path.join(root,'scripts/patch-v57-engine.mjs'),'--engine',temp],{encoding:'utf8'});
  const a=runner();assert.equal(a.status,0,a.stderr);
  const after=fs.readFileSync(original,'utf8');assert.ok(after.includes('installV57RouteShell(this)'));
  assert.equal(after.split('installV57RouteShell(this)').length,2);
  const b=runner();assert.equal(b.status,0,b.stderr);
  assert.equal(fs.readFileSync(original,'utf8'),after);
  const manifest=JSON.parse(fs.readFileSync(path.join(temp,'.weishu-v57-patch-manifest.json'),'utf8'));
  assert.equal(manifest.installedBattleEffectHandlers,0);
  assert.equal(manifest.patchedMatchSha256,sum(after));
  assert.equal(JSON.parse(fs.readFileSync(path.join(temp,'.weishu-v54-patch-manifest.json'),'utf8')).patchedMatchSha256,sum(after));
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
