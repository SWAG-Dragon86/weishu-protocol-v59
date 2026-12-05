import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, reportFolder, rc3Playtest } from './prepare-v59-rc1.mjs';
import { levels } from '../rc3/curve.mjs';
import { covenants } from '../src/v59-rc1-data.mjs';

assert.ok(rc3Playtest);
const dest = path.join(root, 'reports', reportFolder);
const base = 'reports/v59-rc3-convergence/';
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const raw = new Map();
const ledgers = new Map();
const bondId = new Map(covenants.map(row => [row.covenant, row.bondId]));
const fixed = new Set(['legacy_rule_017', 'legacy_rule_025', 'legacy_rule_027']);
const old = read(base + 'validation.json');
const evidence = read(base + 'layer-evidence.json');
function csv(name) {
  const [header, ...lines] = fs.readFileSync(path.join(dest, 'calculation', name), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  return lines.map(line => Object.fromEntries(header.split(',').map((key, i) => [key, line.split(',')[i]])));
}
const forecast = csv('直接机制_逐样本条件预测.csv');
const growth = new Map(csv('11盟约_成长计算.csv').map(row => [row.id, Number(row.layers_per90_recalc)]));
assert.equal(growth.size, 11);
function record(id, major, blessing, evidence, group, extra = {}) {
  if (!raw.has(evidence.log)) raw.set(evidence.log, fs.readFileSync(path.join(root, evidence.log), 'utf8')
    .trim().split('\n').filter(Boolean).map(JSON.parse));
  const archived = raw.get(evidence.log).find(row => row.route === id && row.blessing === blessing &&
    row.source === evidence.source && row.seed === evidence.seed && row.layers === evidence.layers &&
    row.credit === evidence.credit && (row.layout ?? null) === evidence.facing);
  assert.ok(archived, JSON.stringify([id, blessing, group, evidence.source, evidence.layers]));
  if (!ledgers.has(archived.source)) ledgers.set(archived.source, read(archived.source));
  const ledger = ledgers.get(archived.source);
  const seats = ledger.receipts.map(receipt => ({
    player: receipt.player, bondId: receipt.majorLayerBondId,
    lp: ledger.rounds.find(row => row.round === 50 && row.player === receipt.player).lp, failures: [],
  }));
  return { seed: archived.seed, source: archived.source, strategy: archived.strategy, target: archived.target, major,
    bondId: bondId.get(major), inputs: ledger.bossPreview.battleInputs, seats, routes: [id],
    group, expected: { credit: archived.credit, seconds: archived.seconds, sameHistory: archived.sameHistory,
      log: evidence.log, layers: archived.layers }, trial: { route: id, layers: archived.layers,
      layout: archived.layout, blessing, ...extra } };
}
const comparisons = [];
const detail = [];
const timeGrowth = [];
for (const route of old.routes.filter(route => fixed.has(route.id) || !route.passed)) {
  for (const variant of route.variants) {
    for (const group of ['calibration', 'independent']) for (const sample of variant[group]) {
      const row = record(route.id, route.major, variant.blessing, sample, group);
      if (fixed.has(route.id)) {
        const prediction = forecast.find(entry => entry.id === route.id && entry.group === group && Number(entry.seed) === sample.seed);
        assert.ok(prediction && Math.abs(Number(prediction.current_credit) - sample.credit) < 0.001);
        comparisons.push({ ...row, prediction });
      } else detail.push(row);
    }
  }
}
assert.equal(comparisons.length, 21);
for (const variant of evidence) {
  const spec = old.routes.find(route => route.id === variant.id);
  const at300 = variant.rows.find(row => row.layers === 300);
  const baseRow = record(variant.id, spec.major, variant.blessing, at300, 'growth');
  const rate = growth.get(baseRow.bondId);
  assert.ok(rate > 0);
  timeGrowth.push({ ...baseRow, rate, layersAdded: Math.round(rate) },
    { ...baseRow, rate, layersAdded: Math.round(rate), trial: { ...baseRow.trial, layers: 300 + Math.round(rate) } });
  if (fixed.has(variant.id)) for (const layer of levels) {
    comparisons.push(record(variant.id, spec.major, variant.blessing, variant.rows.find(row => row.layers === layer), 'curve'));
  }
}
const devour = detail.find(row => row.trial.route === 'legacy_rule_022' && row.group === 'independent' && row.seed === 20261211);
assert.ok(devour);
detail.push({ ...devour, group: 'devour-23-research', trial: { ...devour.trial,
  probe: { family: 'routes', id: 'legacy_rule_022', anchorDelta: 23 } } });
for (const [name, cases] of [['fixed', comparisons], ['detail', detail], ['growth', timeGrowth]]) {
  fs.writeFileSync(path.join(dest, name + '-inputs.json'), JSON.stringify(cases) + '\n');
}
console.log(JSON.stringify({ fixed: comparisons.length, detail: detail.length, timeGrowth: timeGrowth.length }));
