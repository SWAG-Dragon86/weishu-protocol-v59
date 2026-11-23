#!/usr/bin/env node
/** One-time additive client/server integration on the user's PRIVATE pinned engine copy.
 * Manifest verified. Does not edit V5.0 SSOT or the shared pinned upstream clone.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const args=process.argv.slice(2);
const val=k=>{const i=args.indexOf(k);return i<0?null:args[i+1];};
if(!val('--engine'))throw Error('--engine private pinned repo is required');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),repo=path.resolve(val('--engine'));
const pin='55f528e9fc4872388360ee85e13eca8594856204';
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
let rev=null;try{if(fs.existsSync(path.join(repo,'.git')))rev=execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim();}catch{}
const marker=path.join(repo,'.yoshu-source-revision');if(!rev&&fs.existsSync(marker))rev=fs.readFileSync(marker,'utf8').trim();
if(rev!==pin||!fs.existsSync(path.join(repo,'.weishu-v57-patch-manifest.json')))throw Error('V5.7 patched pinned PRIVATE engine required');
const match='server/match/Match.js',prot='shared/protocol.js',main='public/js/main.js',index='public/index.html',lobby='server/lobby.js';
const manifestPath=path.join(repo,'.weishu-v58-patch-manifest.json');
const manifestPrev=fs.existsSync(manifestPath)?JSON.parse(fs.readFileSync(manifestPath,'utf8')):null;
const original={};for(const k of [match,prot,main,index,lobby]){const file=path.join(repo,k);if(!fs.existsSync(file))throw Error('Pinned engine source missing '+k);original[k]=fs.readFileSync(file,'utf8');}
if(manifestPrev){
 if(manifestPrev.pin!==pin)throw Error('V58 previous manifest wrong pin');
 for(const [f,sha] of Object.entries(manifestPrev.files||{})){
  if(!fs.existsSync(path.join(repo,f))||digest(fs.readFileSync(path.join(repo,f)))!==sha)throw Error('V58 private engine has untracked edits: '+f);
 }
}
const evolve=(s,old,newText,file)=>{
 if(s.includes(newText))return s;
 if(!s.includes(old))throw Error('Pinned V58 patch anchor changed in '+file+': '+old);
 return s.replace(old,newText);
};
let m=original[match];
m=evolve(m,"import { installV57RouteShell } from './weishuV57.mjs';",
 "import { installV57RouteShell } from './weishuV57.mjs';\nimport { installV58LiveRouteBridge } from './weishuV58.mjs';",match);
m=evolve(m,"if (process.env.SP_WEISHU_V57 === '1') installV57RouteShell(this);",
 "if (process.env.SP_WEISHU_V57 === '1') installV57RouteShell(this);\n    // [V58 live route transport; effect-free when no approved Battle handler]\n    if (process.env.SP_WEISHU_V58 === '1' && this._v57Routes) installV58LiveRouteBridge(this, {researchOnly:process.env.SP_WEISHU_V58_RESEARCH === '1'});",match);
let proto=original[prot];
const routeAnchor="  'g.weishu.route': { routeId: isId },";
const routeProtocol="  'g.weishu.route': { routeId: isId, blessing: isId, itemUid: isUid, $optional: ['blessing','itemUid'] },";
if(proto.includes(routeAnchor))proto=evolve(proto,routeAnchor,routeProtocol,prot);
else proto=evolve(proto,"  'g.refresh': {},","  'g.refresh': {},\n  // [V58 guarded evolution choice; the Match performs the authoritative validation]\n"+routeProtocol,prot);
let ui=original[main];
ui=evolve(ui,"import { net, identity, NetError } from './net.js';",
 "import { net, identity, NetError } from './net.js';\nimport { WeishuRouteHost } from './weishu-routes.js';",main);
ui=evolve(ui,"    <${StatsHost} />","    <${StatsHost} />\n    <${WeishuRouteHost} />",main);
let html=original[index];
html=evolve(html,'  <link rel="stylesheet" href="/css/screens/game.css" />',
 '  <link rel="stylesheet" href="/css/screens/game.css" />\n  <link rel="stylesheet" href="/css/weishu-routes.css" />',index);
let platform=original[lobby];
const answerAnchor='const noopLog = { info() {}, warn() {}, error() {}, debug() {} };';
platform=evolve(platform,answerAnchor,
 "const routeRejections = new Set(['PERMANENT_ROUTE_LOCKED','NEED_6_MAJOR_MEMBERS','NEED_200_MAJOR_LAYERS',\n"+
 "  'PLAYER_NOT_EDITABLE','MAJOR_NOT_ACTIVE','UNKNOWN_PLAYER_OR_BOND','UNIMPLEMENTED_BATTLE_EFFECT','NEED_BLESSING']);\n"+
 "function gameAnswer(res, type) {\n"+
 "  if (type === 'g.weishu.route' && routeRejections.has(res?.error)) return fail(ERR.BAD_TARGET, res.error);\n"+
 "  return matchAnswer(res);\n"+
 "}\n"+answerAnchor,lobby);
platform=evolve(platform,'return Promise.resolve(res).then((r) => matchAnswer(r), (e) => {',
 'return Promise.resolve(res).then((r) => gameAnswer(r, msg.t), (e) => {',lobby);
platform=evolve(platform,'    return matchAnswer(res);','    return gameAnswer(res, msg.t);',lobby);
const changes={
 [match]:m,[prot]:proto,[main]:ui,[index]:html,[lobby]:platform,
 'server/match/weishuV58.mjs':fs.readFileSync(path.join(root,'src/v58-live-route-bridge.mjs'),'utf8'),
 'public/js/weishu-routes.js':fs.readFileSync(path.join(root,'client-v58/weishu-routes.js'),'utf8'),
 'public/css/weishu-routes.css':fs.readFileSync(path.join(root,'client-v58/weishu-routes.css'),'utf8')
};
// Recheck manifests before writing any file. Keep an unmodified private copy for recovery on first application.
const backup=path.join(repo,'.weishu-v58-original');
if(!manifestPrev){
 if(fs.existsSync(backup))throw Error('Untracked V58 backup folder already exists');
 fs.mkdirSync(backup,{recursive:true});
 for(const k of [match,prot,main,index,lobby]){
  const target=path.join(backup,k);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,original[k]);
 }
}
for(const [f,content] of Object.entries(changes)){
 const dest=path.join(repo,f);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,content,'utf8');
}
const result={schema:'weishu.v58.live-evolution-transport/1',pin,files:Object.fromEntries(Object.keys(changes).map(f=>[f,digest(fs.readFileSync(path.join(repo,f)))])),
 addedClientControls:true,officialBattleEffectCount:0,mutatesV50SSOT:false,mode:'strict live (research shell optional, explicitly effect-free)',
 status:'Executable GUI/protocol/server choice integration; unapproved numeric effects intentionally not registered'};
fs.writeFileSync(manifestPath,JSON.stringify(result,null,2)+'\n');
// V54/V57 own the original pinned patch source; update only the *post-additive-patch*
// checksum so a rerun of the same one-folder launcher remains idempotent.
for(const name of ['.weishu-v54-patch-manifest.json','.weishu-v57-patch-manifest.json']){
 const target=path.join(repo,name);
 if(!fs.existsSync(target))continue;
 const obj=JSON.parse(fs.readFileSync(target,'utf8'));
 const current=digest(fs.readFileSync(path.join(repo,match)));
 if(name.includes('v54')){if(!obj.v54OriginalPatchedSha256)obj.v54OriginalPatchedSha256=obj.patchedMatchSha256;
   obj.patchedMatchSha256=current;obj.additivePatch='V57+V58 live choice protocol and UI, no unapproved effects';}
 else {obj.patchedMatchSha256=current;obj.additivePatch='V58 guarded live route transport';}
 fs.writeFileSync(target,JSON.stringify(obj,null,2)+'\n');
}

console.log(JSON.stringify({success:true,...result},null,2));
