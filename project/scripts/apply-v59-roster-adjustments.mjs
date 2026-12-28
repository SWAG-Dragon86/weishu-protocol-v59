import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { applyRequestedRosterChanges, addRosterAdjustmentTranslations, docShopPatches } from '../rc3/human-roster-adjustments.mjs';

const root = path.resolve(import.meta.dirname,'..');
const runtime = path.join(root,'运行环境');
const defaults = ['v59-rc3-human-playtest-engine/v59-trait-v12-engine','v59-economy-v2-engine','v59-rc3-cloud-r22','v59-rc3-cloud-r22-upload'];
const engines = process.argv.slice(2).length ? process.argv.slice(2).map(dir=>path.resolve(dir)) : defaults.map(dir=>path.join(runtime,dir));
for (const engine of engines) {
  const read = file=>JSON.parse(fs.readFileSync(path.join(engine,file),'utf8'));
  const build = read('rc1-build.json');
  const data = Object.fromEntries(['chess','garrisons','bonds','config','tokens'].map(name=>[name,read(`data/${name}.json`)]));
  assert.equal(build.pin,'55f528e9fc4872388360ee85e13eca8594856204');
  assert.ok(build.humanPlaytest && data.config.weishuHumanPlaytest);
  data.backups=read('data/backups.json');
  const changes = applyRequestedRosterChanges(data);
  const files = new Map(Object.entries(data).filter(([name])=>name!=='backups').map(([name,value])=>[`data/${name}.json`,value]));
  for (const lang of ['en','ko','ja','zh-TW']) {
    const file = `data/i18n/${lang}.json`;
    if (fs.existsSync(path.join(engine,file))) files.set(file,addRosterAdjustmentTranslations(data,read(file),lang));
  }
  for (const [file,value] of files) {
    const dest = path.join(engine,file);
    // Preserve the build's existing newline style for byte-identical desktop/cloud data.
    const previous = fs.readFileSync(dest,'utf8');
    const content = JSON.stringify(value)+(previous.endsWith('\n')?'\n':'');
    fs.writeFileSync(dest,content);
    build.sha256[file] = createHash('sha256').update(content).digest('hex');
  }
  for (const [file, patches] of Object.entries(docShopPatches)) {
    const dest = path.join(engine,file);
    let content=fs.readFileSync(dest,'utf8');
    for (const [before,after] of patches) {
      if (content.includes(after)) continue;
      assert.ok(content.includes(before),file+': '+before);
      content=content.replace(before,after);
    }
    fs.writeFileSync(dest,content);
    build.sha256[file]=createHash('sha256').update(content).digest('hex');
  }
  build.counts.operators=new Set(Object.values(data.chess).filter(card=>card.weishuRC1Id&&!card.isGolden&&!card.isHidden).map(card=>card.weishuRC1Id)).size;
  fs.writeFileSync(path.join(engine,'rc1-build.json'),JSON.stringify(build,null,2)+'\n');
  console.log(JSON.stringify({engine,changedForms:changes.length,tiers:changes.map(({id,tier})=>({id,tier})),economyDigest:build.economyDigest}));
}
