import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = path.join(root,'运行环境/v59-rc3-human-assets');
const index = JSON.parse(fs.readFileSync(path.join(bundle,'asset-bundle.json'),'utf8'));
assert.equal(index.pin,'55f528e9fc4872388360ee85e13eca8594856204');
let verified = 0;
let bytes = 0;
for (const [relative,file] of Object.entries(index.inventory)) {
  const full = path.resolve(bundle,relative);
  assert.ok(full.startsWith(bundle + path.sep),relative);
  const data = fs.readFileSync(full);
  assert.equal(data.length,file.bytes,relative);
  assert.equal(createHash('sha256').update(data).digest('hex'),file.sha256,relative);
  verified++;
  bytes += data.length;
}
assert.ok(verified>0);
assert.deepEqual(index.supplement.filter(row=>row.id==='char_4109_baslin').map(row=>row.side).sort(),['Back','Front']);
console.log(JSON.stringify({pin:index.pin,verified,bytes}));
