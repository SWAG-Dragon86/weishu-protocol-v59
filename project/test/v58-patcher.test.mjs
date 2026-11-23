import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function setup(){
 const repo=fs.mkdtempSync(path.join(os.tmpdir(),'ws58-patch-'));
 const put=(p,t)=>{const file=path.join(repo,p);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,t);};
 put('.yoshu-source-revision','55f528e9fc4872388360ee85e13eca8594856204');
 put('.weishu-v57-patch-manifest.json',JSON.stringify({pin:'55f528e9fc4872388360ee85e13eca8594856204',patchedMatchSha256:'pre'}));
 put('.weishu-v54-patch-manifest.json',JSON.stringify({pin:'55f528e9fc4872388360ee85e13eca8594856204',patchedMatchSha256:'pre'}));
 put('server/match/Match.js',`import { installV57RouteShell } from './weishuV57.mjs';\nif (process.env.SP_WEISHU_V57 === '1') installV57RouteShell(this);`);
 put('shared/protocol.js',`  'g.refresh': {},\n`);
 put('public/js/main.js',`import { net, identity, NetError } from './net.js';\n    <\${StatsHost} />\n`);
 put('public/index.html',`  <link rel="stylesheet" href="/css/screens/game.css" />`);
 put('server/lobby.js', `const noopLog = { info() {}, warn() {}, error() {}, debug() {} };
function respond(res, msg) {
    if (res.then) return Promise.resolve(res).then((r) => matchAnswer(r), (e) => { throw e; });
    return matchAnswer(res);
}`);
 return repo;
}
test('private pinned engine additive patch is idempotent and preserves old route hook',()=>{
 const dir=setup();try{
  const run=()=>JSON.parse(execFileSync(process.execPath,[path.join(root,'scripts/patch-v58-engine.mjs'),'--engine',dir],{encoding:'utf8'}));
  assert.equal(run().success,true);
  const man=JSON.parse(fs.readFileSync(path.join(dir,'.weishu-v58-patch-manifest.json')));
  assert.equal(Object.keys(man.files).length,8);
  assert.equal(fs.readFileSync(path.join(dir,'shared/protocol.js'),'utf8').includes("'g.weishu.route'"),true);
  assert.equal(fs.readFileSync(path.join(dir,'public/js/main.js'),'utf8').includes('WeishuRouteHost'),true);
  assert.equal(fs.readFileSync(path.join(dir,'server/match/Match.js'),'utf8').includes('installV57RouteShell(this)'),true);
  const lobby=fs.readFileSync(path.join(dir,'server/lobby.js'),'utf8');
  assert.match(lobby, /routeRejections\.has\(res\?\.error\).*ERR\.BAD_TARGET/);
  assert.match(lobby, /gameAnswer\(res, msg\.t\)/);
  assert.deepEqual(run().files,man.files);
  const backup=fs.readFileSync(path.join(dir,'.weishu-v58-original','server/match/Match.js'),'utf8');
  assert.equal(backup.includes('installV58LiveRouteBridge'),false);
  fs.appendFileSync(path.join(dir,'public/js/main.js'),'// untracked change');
  assert.throws(run, {message:/untracked edits/});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
