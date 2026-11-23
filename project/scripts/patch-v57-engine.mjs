#!/usr/bin/env node
/** Transactional and idempotent V5.7 server-side route shell on PRIVATE pinned Match copy.
 * Doesn't change official V5.0 data, player stats, or any battle effects.
 */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const argv=process.argv.slice(2),get=k=>{const i=argv.indexOf(k);return i<0?null:argv[i+1]};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repo=path.resolve(get('--engine')||'');
const pin='55f528e9fc4872388360ee85e13eca8594856204';
const sum=b=>crypto.createHash('sha256').update(b).digest('hex');
const match=path.join(repo,'server/match/Match.js');
const manifestFile=path.join(repo,'.weishu-v57-patch-manifest.json');
const v54ManifestFile=path.join(repo,'.weishu-v54-patch-manifest.json');
const sources=[['src/v57-catalog.mjs','server/match/v57-catalog.mjs'],
 ['src/v57-route-runtime.mjs','server/match/weishuV57.mjs']];
let rev=null;
try{if(fs.existsSync(path.join(repo,'.git')))rev=execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}
const sourceMarker=path.join(repo,'.yoshu-source-revision');
if(!rev&&fs.existsSync(sourceMarker))rev=fs.readFileSync(sourceMarker,'utf8').trim();
if(rev!==pin||!fs.existsSync(match)||!fs.existsSync(v54ManifestFile))throw Error('Pinned private engine and V5.4 patch required');
const old=fs.readFileSync(match,'utf8');
const marker='// [V57 22-route transaction shell]';
const anchor="import { installWeishuV54 } from './weishuV54.mjs';";
const importLine="import { installV57RouteShell } from './weishuV57.mjs';";
const hook="if (process.env.SP_WEISHU_V54 === '1' || opts.rules?.weishuV54 === true) installWeishuV54(this);";
const added=`    ${marker}\n    if (process.env.SP_WEISHU_V57 === '1') installV57RouteShell(this);`;
if(!old.includes(anchor)||!old.includes(hook))throw Error('V5.4 original Match integration anchors changed');
let next=old;
if(!old.includes(marker)){
 if(old.includes(importLine))throw Error('V57 patch already partially integrated');
 next=next.replace(anchor,anchor+'\n'+importLine);
 next=next.replace(hook,hook+'\n'+added);
}else if(!old.includes(importLine))throw Error('V57 original import missing');
const expected={};for(const [src,dest] of sources){
 const full=path.join(root,src),out=path.join(repo,dest);
 if(!fs.existsSync(full))throw Error('Source missing '+src);
 const data=fs.readFileSync(full);expected[dest]=sum(data);
 if(fs.existsSync(out) && sum(fs.readFileSync(out))!==expected[dest]){
  if(!fs.existsSync(manifestFile))throw Error('Existing V57 module without manifest: '+dest);
  const prev=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
  if(prev.modules?.[dest]!==sum(fs.readFileSync(out)))throw Error('Untracked modification in '+dest);
 }
}
if(fs.existsSync(manifestFile)){
 const prev=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
 if(prev.patchedMatchSha256!==sum(Buffer.from(old)))throw Error('V57 Match.js changed outside manifest');
}
// All validation done. Safe sequential writes in private repo; audit can detect interruption.
for(const [src,dest] of sources)fs.writeFileSync(path.join(repo,dest),fs.readFileSync(path.join(root,src)));
if(next!==old)fs.writeFileSync(match,next,'utf8');
const manifest={schema:'weishu.v57.route-transaction-patch/1',pin,
 patchedMatchSha256:sum(fs.readFileSync(match)),modules:expected,
 builtFromCanonicalRouteCount:22,installedBattleEffectHandlers:0,
 defaultGameplayEffectsRemainDisabled:true,execution:'Only with SP_WEISHU_V57=1; server-side choice shell, no C2S protocol or UI supplied',
 originalEngineFolderUntouched:true};
fs.writeFileSync(manifestFile,JSON.stringify(manifest,null,2)+'\n');
// Keep original V54 patch idempotent after the additive V57 hook, preserving the V54 base checksum separately.
const v54=JSON.parse(fs.readFileSync(v54ManifestFile,'utf8'));
if(!v54.v54OriginalPatchedSha256)v54.v54OriginalPatchedSha256=v54.patchedMatchSha256;
v54.patchedMatchSha256=manifest.patchedMatchSha256;
v54.additivePatch='V57 route selection transaction shell only; no battle mechanics';
fs.writeFileSync(v54ManifestFile,JSON.stringify(v54,null,2)+'\n');
console.log(JSON.stringify({success:true,...manifest},null,2));
