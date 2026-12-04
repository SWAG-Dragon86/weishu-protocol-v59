import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { candidateDigest, rc3Convergence, reportFolder, root } from './prepare-v59-rc1.mjs';

assert.ok(rc3Convergence, 'Use --rc3-convergence');
const seed = Number(process.argv.find(arg => arg.startsWith('--seed='))?.slice(7));
assert.ok(Number.isSafeInteger(seed) && seed > 0, 'Provide an audited seed');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const group = 'v59-rc3-convergence-victoria-' + seed;
const dir = 'reports/' + reportFolder + '/';
const comparison = read(dir + 'admission-' + group + '-audit.json').runs;
assert.equal(comparison.length, 1);
const after = comparison[0];
const before = read(dir + 'admission.json').runs.find(run => run.group === group && run.seed === seed);
assert.ok(before && after.seed === seed && before.reached === 50 && after.reached === 50 && before.native && after.native);
const original = read(before.source);
const observed = read(after.source);
const seat = after.seats.find(row => row.major === '维多利亚');
const originalSeat = before.seats.find(row => row.major === '维多利亚' && row.player === seat.player);
assert.deepEqual(originalSeat.failures, ['ITEM_LEDGER']);
assert.ok(seat.failures.every(reason => reason === 'ROUTE_BATTLE_EVENT'), seat.failures.join(', '));
assert.equal(seat.verifiedItemSources, 16);
assert.equal(observed.candidateDigest, candidateDigest);
assert.equal(original.candidateDigest, candidateDigest);
const gameState = frame => {
  const { actions, ...state } = frame;
  return state;
};
assert.deepEqual(observed.rounds.map(gameState), original.rounds.map(gameState));
assert.deepEqual(observed.moneyLedger, original.moneyLedger);
assert.deepEqual(observed.bossPreview, original.bossPreview);
const recorded = observed.economyEvents.filter(event => event.player === seat.player &&
  event.hook === 'itemUpgrade' && event.source === 'garrison:SERVER_UPGRADE_SELF_EQUIP');
const oldSeat = original.receipts.find(row => row.player === seat.player);
const gear = oldSeat.roster.flatMap(row => row.equipment).flatMap(holder => holder.items);
const verified = recorded.filter(event => gear.some(item => item.uid === event.uid && item.id === event.id) &&
  original.economyEvents.some(row => row.player === seat.player && row.uid === event.uid &&
    row.hook === 'onGain' && row.id === event.from));
assert.ok(verified.length > 0, 'No matched acquisition and natural equipment return');
const sample = { source: after.source, seed, strategy: before.strategy, major: seat.major,
  target: seat.player, bondId: oldSeat.majorLayerBondId, inputs: observed.bossPreview.battleInputs,
  routes: ['legacy_rule_018', 'legacy_rule_019'], seats: after.seats.map(row => ({
    ...row, failures: row.failures.filter(reason => reason !== 'ROUTE_BATTLE_EVENT'),
    bondId: observed.receipts.find(receipt => receipt.player === row.player).majorLayerBondId,
  })) };
fs.writeFileSync(path.join(root, dir, 'victoria-audit-inputs.json'), JSON.stringify([sample]) + '\n');
const report = { passed: true, seed, original: before.source, verification: after.source, verified,
  originalItemCount: originalSeat.verifiedItemSources, verifiedItemCount: seat.verifiedItemSources,
  economyIdentical: true, battleIdentical: true };
fs.writeFileSync(path.join(root, dir, 'victoria-equipment-audit.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
