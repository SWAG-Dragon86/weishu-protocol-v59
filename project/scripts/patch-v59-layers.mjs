import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const engine = fileURLToPath(new URL('../Stronghold-Protocol/', import.meta.url));
const pin = '55f528e9fc4872388360ee85e13eca8594856204';
assert.equal(fs.readFileSync(path.join(engine, '.yoshu-source-revision'), 'utf8').trim(), pin);
const edits = {
  "shared/constants.js": [
    [
      "export function layerGainRoom(before, n) {",
      "export function layerGainRoom(before, n, layerCap = BOND_LAYER_CAP) {"
    ],
    [
      "  const cap = BOND_LAYER_CAP > 0 ? BOND_LAYER_CAP : Infinity;\n  const b = Number.isFinite(before)",
      "  const cap = layerCap > 0 ? layerCap : Infinity;\n  const b = Number.isFinite(before)"
    ]
  ],
  "server/match/player/economy.js": [
    [
      "const add = layerGainRoom(before, Math.floor(n));",
      "const add = layerGainRoom(before, Math.floor(n), this.m._v54?.bondLayerCap);"
    ]
  ],
  "server/match/bondsMeta.js": [
    [
      "export function bondsWithGains(bonds, gains) {",
      "export function bondsWithGains(bonds, gains, layerCap = undefined) {"
    ],
    [
      "const add = layerGainRoom(b.layers, Math.floor(Number(n) || 0));",
      "const add = layerGainRoom(b.layers, Math.floor(Number(n) || 0), layerCap);"
    ]
  ],
  "server/match/player/round.js": [
    [
      "return bondsWithGains(this.bonds, this.pendingLayerGains);",
      "return bondsWithGains(this.bonds, this.pendingLayerGains, this.m._v54?.bondLayerCap);"
    ]
  ],
  "server/match/match/settle.js": [
    [
      "const add = layerGainRoom(before, Math.floor(n));",
      "const add = layerGainRoom(before, Math.floor(n), this._v54?.bondLayerCap);"
    ]
  ],
  "server/match/unite.js": [
    [
      "layerGainRoom(stored, Math.floor(gain))",
      "layerGainRoom(stored, Math.floor(gain), m._v54?.bondLayerCap)"
    ]
  ],
  "server/match/invariants.js": [
    [
      "    // the official per-bond layer cap (shared/constants.js): no writer may pass it\n    for",
      "    const layerCap = m._v54?.bondLayerCap ?? BOND_LAYER_CAP;\n    for"
    ],
    [
      "(!(BOND_LAYER_CAP > 0) || v <= BOND_LAYER_CAP)",
      "(!(layerCap > 0) || v <= layerCap)"
    ]
  ],
  "server/match/match/combat.js": [
    [
      "flags: { layerGainsEnabled: true, ...this.gd.dp },",
      "flags: { layerGainsEnabled: true, ...this.gd.dp, ...(this._v54 ? { bondLayerCap: this._v54.bondLayerCap } : {}) },"
    ]
  ],
  "server/match/match/intents.js": [
    [
      "flags: { layerGainsEnabled: !bossRound, ...this.gd.dp }, fieldId:",
      "flags: { layerGainsEnabled: !bossRound, ...this.gd.dp, ...(this._v54 ? { bondLayerCap: this._v54.bondLayerCap } : {}) }, fieldId:"
    ]
  ],
  "server/match/match/testCommands.js": [
    [
      "layerGainRoom(cur, delta)",
      "layerGainRoom(cur, delta, this._v54?.bondLayerCap)"
    ]
  ],
  "server/match/fields.js": [
    [
      "layerGainRoom(own.startLayers.get(bondId) || 0, Infinity)",
      "layerGainRoom(own.startLayers.get(bondId) || 0, Infinity, spec.flags?.bondLayerCap)"
    ]
  ],
  "server/sim/battle/economy.js": [
    [
      "layerGainRoom(live, Infinity)",
      "layerGainRoom(live, Infinity, this.flags.bondLayerCap)"
    ],
    [
      "layerGainRoom(live, ctx.n)",
      "layerGainRoom(live, ctx.n, this.flags.bondLayerCap)"
    ]
  ],
  "public/js/ui/watchBonds.js": [
    [
      "export function withLiveLayers(bonds, live) {",
      "export function withLiveLayers(bonds, live, layerCap = BOND_LAYER_CAP) {"
    ],
    [
      "const cap = BOND_LAYER_CAP > 0 ? BOND_LAYER_CAP : Infinity;",
      "const cap = layerCap > 0 ? layerCap : Infinity;"
    ],
    [
      "isObj(live) ? live[ownerId] : null);",
      "isObj(live) ? live[ownerId] : null, pub?.weishuEvolution?.bondLayerCap);"
    ]
  ]
};
const sha256 = value => createHash('sha256').update(value).digest('hex');
const manifestPath = path.join(engine, '.weishu-v59-layer-manifest.json');
const prior = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
const files = {};
const pending = [];

for (const [file, changes] of Object.entries(edits)) {
  const target = path.join(engine, file);
  const original = fs.readFileSync(target, 'utf8');
  const hash = sha256(original);
  if (prior) {
    assert.equal(prior.files[file]?.after, hash, 'Unexpected edit to patched file: ' + file);
    files[file] = prior.files[file];
    continue;
  }
  const ending = original.includes('\r\n') ? '\r\n' : '\n';
  let patched = original;
  for (const [from, to] of changes) {
    const anchor = from.replaceAll('\n', ending);
    const count = patched.split(anchor).length - 1;
    const expected = file === 'public/js/ui/watchBonds.js' && from.startsWith('isObj(live)') ? 2 : 1;
    assert.equal(count, expected, 'Unexpected V5.9 anchor count: ' + file + ' ' + from);
    patched = patched.replaceAll(anchor, to.replaceAll('\n', ending));
  }
  files[file] = { before: hash, after: sha256(patched) };
  pending.push({ target, patched });
}
for (const { target, patched } of pending) fs.writeFileSync(target, patched);
const manifest = { schema: 'weishu.v59.match-layer-policy/1', pin, files };
if (!prior) fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({ applied: pending.length, verified: Object.keys(files).length, pin }));
