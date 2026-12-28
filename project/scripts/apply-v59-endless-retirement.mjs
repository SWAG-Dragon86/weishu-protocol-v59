import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { endlessRetirementPatches } from '../rc3/human-endless-retirement.mjs';

const runtime = path.resolve(import.meta.dirname, '../运行环境');
const engines = ['v59-rc3-human-playtest-engine/v59-trait-v12-engine','v59-economy-v2-engine','v59-rc3-cloud-r22','v59-rc3-cloud-r22-upload'];
const plans = [];
for (const name of engines) {
  const engine = path.join(runtime, name);
  const metadata = path.join(engine, 'rc1-build.json');
  const build = JSON.parse(fs.readFileSync(metadata, 'utf8'));
  assert.equal(build.pin, '55f528e9fc4872388360ee85e13eca8594856204');
  assert.ok(build.humanPlaytest);
  const changes = [];
  for (const [file, patches] of Object.entries(endlessRetirementPatches)) {
    const dest = path.join(engine, file);
    let content = fs.readFileSync(dest, 'utf8');
    for (const [before, after] of patches) {
      if (content.includes(after)) continue;
      assert.ok(content.includes(before), name + '/' + file + ': ' + before);
      content = content.replace(before, after);
    }
    changes.push([dest, content]);
    build.sha256[file] = createHash('sha256').update(content).digest('hex');
  }
  plans.push({name, changes, metadata, build});
}
for (const {name, changes, metadata, build} of plans) {
  for (const [file, content] of changes) fs.writeFileSync(file, content);
  fs.writeFileSync(metadata, JSON.stringify(build, null, 2) + '\n');
  console.log(name + ': ' + changes.length + ' files verified');
}

