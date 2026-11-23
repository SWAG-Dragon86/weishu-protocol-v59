#!/usr/bin/env node
/** Applies V5.4 P0 strictly to a PRIVATE pinned-engine copy, never to a shared user's upstream folder. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {fileURLToPath} from 'node:url';
const argv=process.argv.slice(2),get=(key)=>{const i=argv.indexOf(key);return i<0?null:argv[i+1]};
const engine=path.resolve(get('--engine')||''),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const pin='55f528e9fc4872388360ee85e13eca8594856204';
const matchFile=path.join(engine,'server/match/Match.js');
const extension=path.join(root,'src/weishu-v54-native.mjs');
const dest=path.join(engine,'server/match/weishuV54.mjs');
const auditFile=path.join(engine,'.weishu-v54-patch-manifest.json');
const sum=b=>crypto.createHash('sha256').update(b).digest('hex');
if(!fs.existsSync(matchFile)||!fs.existsSync(extension))throw Error('Missing original Match.js or V54 extension');
let revision=null;
try{if(fs.existsSync(path.join(engine,'.git')))revision=execFileSync('git',['-C',engine,'rev-parse','HEAD'],{encoding:'utf8'}).trim();}catch{}
if(!revision && fs.existsSync(path.join(engine,'.yoshu-source-revision')))revision=fs.readFileSync(path.join(engine,'.yoshu-source-revision'),'utf8').trim();
if(revision!==pin)throw Error('Engine revision mismatch, expected '+pin+'; got '+revision);
const old=fs.readFileSync(matchFile,'utf8'),src=fs.readFileSync(extension),startMarker='// [V54 P0 engine integration START]';
const hasManifest=fs.existsSync(auditFile);
const priorManifest=hasManifest?JSON.parse(fs.readFileSync(auditFile,'utf8')):null;
const safeImport="import { installWeishuV54 } from './weishuV54.mjs';";
const marker="    // [V54 P0 engine integration END]";
let after=old;
if(!old.includes(startMarker)){
  if(old.includes(safeImport))throw Error('Unexpected pre-existing V54 import; abort');
  const line="import { PlayerState } from './PlayerState.js';";
  if(!after.includes(line))throw Error('Pinned Match.js import anchor changed');
  after=after.replace(line,line+'\n'+startMarker+'\n'+safeImport+'\n// [V54 P0 engine integration IMPORT END]');
  const anchor="    if (this.test && opts.journal !== false) installTestTrace(this, opts);";
  if(!after.includes(anchor))throw Error('Pinned Match.js constructor anchor changed');
  after=after.replace(anchor,anchor+'\n    // Enabled in the V54 game launcher or explicitly via match rule, disabled by default.\n'+
    "    if (process.env.SP_WEISHU_V54 === '1' || opts.rules?.weishuV54 === true) installWeishuV54(this);\n"+marker);
}
else {
  if(!old.includes(safeImport)||!old.includes(marker))throw Error('Existing V54 patch is incomplete');
  if(hasManifest){
    if(priorManifest.patchedMatchSha256!==sum(Buffer.from(old)))throw Error('Patched Match.js diverged from audited version');
  }
}
// Never overwrite another V54 integration silently: the manifest must explain prior engine modifications.
if(fs.existsSync(dest) && hasManifest){
  if(priorManifest.extensionSha256!==sum(fs.readFileSync(dest)))throw Error('Existing custom module has changed; abort');
}
fs.writeFileSync(dest,src);
if(after!==old)fs.writeFileSync(matchFile,after,'utf8');
// Keep the base checksum recorded by additive V5.7/V5.8 patches on a rerun.
const manifest={...priorManifest,schema:'weishu.v54.pinned-engine-patch/1',pin,match:'server/match/Match.js',extension:'server/match/weishuV54.mjs',
 patchedMatchSha256:sum(fs.readFileSync(matchFile)),extensionSha256:sum(fs.readFileSync(dest)),
 integration:'per-Match constructor env SP_WEISHU_V54=1; original disabled unless env or opts.rules.weishuV54=true',
 preservedUpstream:true,originalSourceChanges:['server/match/Match.js: 1 import + 1 guarded constructor hook'],
 dataFilesModified:0};
fs.writeFileSync(auditFile,JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({patched:true,...manifest},null,2));
