import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { applyConvergence, frozenConvergence, openConvergence } from '../rc3/convergence.mjs';
import { anchorAdjustment } from '../rc3/curve.mjs';
import { observeNativeEquipmentReturns } from '../src/v59-rc1-economy.mjs';

const profile = JSON.parse(fs.readFileSync(new URL('../rc3/convergence.json', import.meta.url), 'utf8'));

test('RC3 convergence retains all twelve frozen routes and existing mature growth derivatives', () => {
  const ids = [...frozenConvergence, ...openConvergence];
  const baseline = { routes: Object.fromEntries(ids.map(id => [id, { perLayer: 0.1, rc3: { anchorDelta: 1 } }])) };
  assert.equal(new Set(ids).size, 22);
  const updated = structuredClone(baseline);
  applyConvergence(updated, profile);
  for (const id of frozenConvergence) assert.deepEqual(updated.routes[id], baseline.routes[id], id);
  for (const [id, entry] of Object.entries(profile.routes)) {
    const prior = baseline.routes[id];
    const candidate = updated.routes[id];
    assert.equal(anchorAdjustment(candidate, 200, prior.perLayer), 0);
    assert.deepEqual(candidate.rc3, { ...prior.rc3, ...entry });
    assert.equal(anchorAdjustment(candidate, 10000, prior.perLayer), anchorAdjustment(candidate, 300, prior.perLayer));
  }
});

test('RC3 candidate loader rejects edits to frozen routes and unrelated mechanism fields', () => {
  const balance = { routes: { legacy_rule_012: { perLayer: 0.1 } } };
  assert.throws(() => applyConvergence(balance, { routes: { legacy_rule_022: { anchorDelta: 32 } } }), /legacy_rule_022/);
  assert.throws(() => applyConvergence(balance, { routes: { legacy_rule_012: { bossDamageMultiplier: 12 } } }),
    /bossDamageMultiplier/);
});

test('equipment observation records only a same-instance native upgrade and return', () => {
  const upgraded = { uid: 7, id: 'normal' };
  const untouched = { uid: 8, id: 'other' };
  const holder = { uid: 3, items: [upgraded, untouched] };
  const source = { piece: holder, garrisonId: 'upgrade-trait' };
  const player = { playerId: 'p0', find: uid => uid === upgraded.uid ?
    { area: 'hand', piece: upgraded } : { area: 'equipped', piece: untouched } };
  const match = { round: 22, dispatcher: { _call() {
    upgraded.id = 'elite';
    return true;
  } } };
  const events = [];
  observeNativeEquipmentReturns(match, events);
  assert.equal(match.dispatcher._call(player, 'garrison:SERVER_UPGRADE_SELF_EQUIP', null, 'onPrepStart', source), true);
  assert.deepEqual(events, [{ round: 22, player: 'p0', hook: 'itemUpgrade', kind: 'item',
    uid: 7, from: 'normal', id: 'elite', source: 'garrison:SERVER_UPGRADE_SELF_EQUIP',
    garrisonId: 'upgrade-trait', holderUid: 3 }]);
});
