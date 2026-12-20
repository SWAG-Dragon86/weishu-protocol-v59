import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { atlasInfo, normalizeAtlas } from '../Stronghold-Protocol/tools/assets/atlas.mjs';
import { pngSize } from '../Stronghold-Protocol/tools/assets/formats.mjs';
import { localSpineMeta } from '../Stronghold-Protocol/tools/assets/spine.mjs';
import { spineEntry } from '../Stronghold-Protocol/public/js/assets.js';

import { mergeAlchemyAssets, mergeCombatFxAssets, mergeRosterFxAssets, mergeSummonEnemyFxAssets, mergeRemainingShaderFxAssets, mergeAllShaderFxAssets, mergeUnitMetadataFxAssets, recordFxAssets } from './merge-v59-human-alchemy-assets.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const stage = path.join(root,'运行环境/v59-rc3-asset-stage');
const bundle = path.join(root,'运行环境/v59-rc3-human-assets');
const engine = path.join(root,'运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const out = path.join(root,'reports/v59-rc3-human-playtest');
const read = (dir,file) => JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
const json = (file,value) => fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n');
const rawHash = bytes => createHash('sha256').update(bytes).digest('hex');

for (const folder of ['data','public']) fs.mkdirSync(path.join(bundle,folder),{recursive:true});
const folders = process.argv.includes('--local-only') ? ['public/assets/local'] : ['public/assets','public/fonts'];
for (const folder of folders) {
  fs.cpSync(path.join(stage,folder),path.join(bundle,folder),{recursive:true});
}
for (const name of ['local-assets','local-fx']) {
  const file = `data/${name}.json`;
  if (fs.existsSync(path.join(stage,file))) fs.copyFileSync(path.join(stage,file),path.join(bundle,file));
}
const manifest = read(stage,'data/assets.json');
const supplement = [];
for (const id of ['char_4109_baslin','char_291_aglina','char_1012_skadi2']) {
  for (const side of id === 'char_4109_baslin' ? ['Front','Back'] : ['Back']) {
    const family = path.join(stage,'supplement',id,side);
    const required = ['atlas','png','skel'];
    if (!required.every(ext=>fs.existsSync(path.join(family,`${id}.${ext}`)))) continue;
    const dir = `/assets/spine/op/${id}/${side.toLowerCase()}/`;
    const publicDir = path.join(bundle,'public');
    fs.mkdirSync(path.join(publicDir,dir),{recursive:true});
    const sources = {};
    for (const ext of required) {
      const name = `${id}.${ext}`;
      const bytes = fs.readFileSync(path.join(family,name));
      sources[ext] = {bytes:bytes.length,sha256:rawHash(bytes)};
      fs.writeFileSync(path.join(publicDir,dir,name),bytes);
    }
    const atlas = dir+`${id}.atlas`, skel = dir+`${id}.skel`;
    const originalAtlas = fs.readFileSync(path.join(publicDir,atlas),'utf8');
    const pages = atlasInfo(originalAtlas).pages;
    assert.deepEqual(pages,[`${id}.png`]);
    const normalized = normalizeAtlas(originalAtlas,{pageSize:name=>pngSize(fs.readFileSync(path.join(publicDir,dir,name)))});
    assert.deepEqual(normalized.missingSize,[]);
    fs.writeFileSync(path.join(publicDir,atlas),normalized.text);
    const {meta,problems} = await localSpineMeta(publicDir,{[id]:{dir,atlas,skel}});
    assert.ok(meta[id], problems.join('\n'));
    const spine = {...meta[id],atlas,skel,textures:meta[id].textures.map(page=>dir+page)};
    const entry = manifest.chars[id] ??= {};
    (entry.spine ??= {})[side.toLowerCase()] = spine;
    supplement.push({id,side,source:`https://github.com/fexli/ArknightsResource/tree/main/spine/${id}/${id}/${side}`,
      sources, atlasRuntimeSha256:rawHash(normalized.text), animationNames:Object.keys(spine.animations),problems});
  }
}
assert.equal(supplement.filter(row=>row.id==='char_4109_baslin').length,2);
// The local-client operators exporter supplies these default models and portraits.
const december = path.join(stage,'december-operator-art');
if (fs.existsSync(path.join(december,'local-assets.json'))) {
  const {chars,skills = {}} = read(december,'local-assets.json');
  function copyLocal(file) {
    assert.ok(file.startsWith('/assets/local/'),file);
    const bytes = fs.readFileSync(path.join(december,'public',file));
    const destination = path.join(bundle,'public',file);
    fs.mkdirSync(path.dirname(destination),{recursive:true});
    fs.writeFileSync(destination,bytes);
    return {bytes:bytes.length,sha256:rawHash(bytes)};
  }
  for (const [id,art] of Object.entries(chars)) {
    const files = [art.avatar,art.avatarE2,art.portrait,art.portraitE2];
    for (const side of ['front','back']) {
      const spine = art.spine[side];
      assert.ok(Object.keys(spine.animations).length,id);
      files.push(spine.atlas,spine.skel,...spine.textures);
    }
    const sources = Object.fromEntries(files.map(file=>[file,copyLocal(file)]));
    manifest.chars[id] = {...manifest.chars[id],...art};
    supplement.push({id,source:`local-client:chararts/${id}.ab and spritepack`,sources});
  }
  for (const [id,file] of Object.entries(skills)) {
    supplement.push({id,source:'local-client:spritepack/skill_icons',sources:{[file]:copyLocal(file)}});
    manifest.skills[id] = file;
  }
}
manifest.stats.chars = Object.keys(manifest.chars).length;
manifest.stats.charsWithBack = Object.values(manifest.chars).filter(row=>row.spine?.back).length;
manifest.hash = rawHash(JSON.stringify({...manifest,hash:null})).slice(0,12);
json(path.join(bundle,'data/assets.json'),manifest);

const local = fs.existsSync(path.join(bundle,'data/local-assets.json')) ? read(bundle,'data/local-assets.json') : null;
const fileExists = file => typeof file==='string' && file.startsWith('/') &&
  fs.existsSync(path.join(bundle,'public',file)) && fs.statSync(path.join(bundle,'public',file)).size>0;
function checkSpine(entry) {
  if (!entry) return {state:'not-indexed',files:[],animations:[]};
  const files = [entry.atlas,entry.skel,...(entry.textures ?? [])];
  const missing = files.filter(f=>!fileExists(f));
  return {state:missing.length || files.length<3?'missing-file':'present',files,missing,
    animations:Object.keys(entry.animations ?? {}),roles:entry.anims ?? null};
}
const lookup = kind => read(engine,`data/${kind}.json`);
const operators = Object.values(lookup('chess')).filter(card=>card.weishuRC1Id).map(card => {
  const id = card.assets?.spine || card.charId;
  const art = manifest.chars[id] ?? manifest.chars[card.charId];
  return { cardId:card.weishuRC1Id, chessId:card.chessId, name:card.name, elite:card.isGolden, artId:id,
    avatar:fileExists(art?.[card.isGolden?'avatarE2':'avatar']) || fileExists(art?.avatar),
    skillIcon:fileExists(manifest.skills[card.skill?.iconId || card.skill?.skillId]),
    front:checkSpine(art?.spine?.front), back:checkSpine(art?.spine?.back) };
});
const expectedOperators = read(engine,'rc1-build.json').counts.operators;
assert.equal(operators.length,expectedOperators*2);
assert.equal(new Set(operators.map(row=>row.cardId)).size,expectedOperators);

function mapUnit(record,type) {
  const id = record.spine || record.assets?.spine || record.key || record.tokenId;
  const table = manifest[type];
  const art = table[id] ?? manifest.chars[id] ?? manifest.enemies[id];
  const onlineEntry = spineEntry(manifest,id);
  const currentEntry = spineEntry(manifest,id,{local});
  const isLocal = currentEntry?.skel.startsWith('/assets/local/');
  return {id:record.key || record.tokenId,name:record.name,artId:id,alias:art?.spineAliasOf ?? null,
    displayType:record.displayType ?? null, icon:fileExists(art?.icon || art?.avatar),
    web:checkSpine(onlineEntry),local:isLocal ? checkSpine(currentEntry) : null};
}
const enemies = Object.values(lookup('enemies')).map(row=>mapUnit(row,'enemies'));
const tokens = Object.values(lookup('tokens')).map(row=>mapUnit(row,'tokens'));
const bosses = Object.values(lookup('bosses')).map(row=>({id:row.bossId,name:row.name,hidden:row.hidden,
  enemyKey:row.enemyKey, asset:enemies.find(e=>e.id===row.enemyKey) ?? null}));
const shell = {id:'enemy_9016_acstmr', source:'Stronghold-Protocol/server/sim/content/bosses.js:fireShell',
  render:'Native flying part spawned by the leader with helmShell FX, no independent web Spine in the pinned manifest.',
  asset:enemies.find(row=>row.id==='enemy_9016_acstmr')};
const icons = Object.fromEntries(['skills','items','bonds','ui','modules'].map(kind => {
  const rows = Object.entries(manifest[kind] ?? {}).filter(([,value])=>typeof value==='string');
  const missing = rows.filter(([,value])=>!fileExists(value)).map(([id,url])=>({id,url}));
  return [kind,{indexed:rows.length,present:rows.length-missing.length,missing}];
}));
const alchemy = mergeAlchemyAssets(stage, bundle);
const combatFx = mergeCombatFxAssets(stage, bundle);
const rosterFx = mergeRosterFxAssets(stage, bundle);
const summonEnemyFx = mergeSummonEnemyFxAssets(stage, bundle);
const remainingShaderFx = mergeRemainingShaderFxAssets(stage, bundle);
const allShaderFx = mergeAllShaderFxAssets(stage, bundle);
const unitMetadataFx = mergeUnitMetadataFxAssets(stage, bundle);
const inventory = {};
for (const dir of ['data','public']) {
  const files = fs.readdirSync(path.join(bundle,dir),{recursive:true,withFileTypes:true});
  for (const file of files.filter(entry=>entry.isFile())) {
    const absolute = path.join(file.parentPath,file.name);
    const relative = path.relative(bundle,absolute).replaceAll('\\','/');
    const bytes = fs.readFileSync(absolute);
    inventory[relative] = {bytes:bytes.length,sha256:rawHash(bytes)};
  }
}
const receipt = {version:1,
  pin:fs.readFileSync(path.join(stage,'.yoshu-source-revision'),'utf8').trim(),supplement,inventory};
recordFxAssets(bundle, receipt, 'alchemy', alchemy);
recordFxAssets(bundle, receipt, 'combatFx', combatFx);
recordFxAssets(bundle, receipt, 'rosterFx', rosterFx);
recordFxAssets(bundle, receipt, 'summonEnemyFx', summonEnemyFx);
recordFxAssets(bundle, receipt, 'remainingShaderFx', remainingShaderFx);
recordFxAssets(bundle, receipt, 'allShaderFx', allShaderFx);
recordFxAssets(bundle, receipt, 'unitMetadataFx', unitMetadataFx);
json(path.join(bundle,'asset-bundle.json'),receipt);
const localCoverage = rows => rows.filter(row=>row.local?.state==='present' || row.web.state==='present').length;
const summary = {assets:Object.keys(inventory).length,bytes:Object.values(inventory).reduce((sum,row)=>sum+row.bytes,0),
  operators:operators.length,front:operators.filter(row=>row.front.state==='present').length,
  back:operators.filter(row=>row.back.state==='present').length,enemies:enemies.length,enemySpine:localCoverage(enemies),
  tokens:tokens.length,tokenSpine:localCoverage(tokens),hiddenTokens:tokens.filter(row=>row.displayType==='HIDDEN').length,
  bosses:bosses.length, officialScenes:Object.keys(local?.groups ?? {}).filter(key=>key.startsWith('scene/')&&key!=='scene/tex')};
json(path.join(out,'asset-coverage.json'),{summary,operators,enemies,tokens,bosses,icons,shell,supplement});
const quote = value => '"'+String(value ?? '').replaceAll('"','""')+'"';
const csv = (name,rows) => fs.writeFileSync(path.join(out,name),rows.map(row=>row.map(quote).join(',')).join('\n')+'\n');
csv('operators.csv',[['card','form','name','artId','front','back','avatar','skillIcon'],
  ...operators.map(r=>[r.cardId,r.chessId,r.name,r.artId,r.front.state,r.back.state,r.avatar,r.skillIcon])]);
csv('battle-models.csv',[['type','id','name','sourceId','web','local','alias'],
  ...enemies.map(r=>['enemy',r.id,r.name,r.artId,r.web.state,r.local?.state,r.alias]),
  ...tokens.map(r=>['token',r.id,r.name,r.artId,r.web.state,r.local?.state,r.alias]),
  ...bosses.map(r=>['boss',r.id,r.name,r.enemyKey,r.asset?.web.state,r.asset?.local?.state,r.asset?.alias])]);
console.log(JSON.stringify(summary));
