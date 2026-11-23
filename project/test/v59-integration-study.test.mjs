import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getData, loadData, versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { chessRec, enemyRec, makeBattle } from '../Stronghold-Protocol/test/helpers/battleHarness.js';
import { makeMatch } from '../Stronghold-Protocol/test/match/harness.js';
import { loadSSOT } from '../src/ssot.mjs';
import { measureBattle } from '../src/v59-battle-measurement.mjs';
import { selectAvailableRosters, withResearchAurora } from '../src/v59-natural-rosters.mjs';

test('adaptive study keeps native seed bans and opens Aurora stock under its exact identity', () => {
  const locked = loadSSOT();
  const majors = Object.fromEntries(locked.covenants.major.map(row => [row.name, row]));
  const original = getData();
  const copy = withResearchAurora(original, loadData(versionDataDir('act1autochess'), { expected:[] }));
  const h = makeMatch({ seed:20261126, data:copy, mode:'coop', humans:4, fake:false });
  try {
    const m = h.m;
    const result = selectAvailableRosters(m, majors, locked.rules, ['谢拉格','拉特兰','叙拉古','阿戈尔']);
    assert.ok(m.disabledBonds.includes('lateranoShip'));
    assert.equal(result.candidates.find(row => row.major === '拉特兰').active, false);
    assert.deepEqual(result.selected.map(row => row.major), ['谢拉格','萨尔贡','叙拉古','阿戈尔']);
    assert.ok(result.selected.every(row => row.active && row.chosen.length === 8));
    const aurora = result.selected[0].chosen.find(row => row.name === '极光');
    const rec = m.gd.chess(aurora.id);
    assert.equal(rec.charId, 'char_422_aurora');
    assert.equal(copy.chess[rec.goldenId].charId, rec.charId);
    assert.equal(original.chess[aurora.id], undefined);
    assert.equal(m.pool.cap(aurora.id), m.gd.poolCopies(aurora.id));
  } finally { h.m.dispose(); }
});

test('native measurement separates tagged route HP and preserves actual timestamps', () => {
  const op = 'test_measure_operator', enemy = 'test_measure_target';
  const h = makeBattle({ hooks:[], autoFinish:false, units:[{ chessId:op, row:10, col:3 }],
    defs:{ chess:{ [op]:chessRec({ id:op, stats:{ bat:100 } }) }, enemies:{ [enemy]:enemyRec({ key:enemy, hp:10000, speed:0 }) } } });
  const read = measureBattle(h.b);
  h.step();
  const source = h.unit(op), target = h.spawn(enemy, { pos:[10,8] });
  h.run(2);
  assert.equal(h.b.dealDamage({ source, target, amount:100, type:'true' }), 100);
  h.b.addBuff(source, { key:'study-shield', shield:150, duration:2 });
  h.run(2);
  assert.equal(h.b.dealDamage({ source:null, target, amount:150, type:'true', tags:['custom:evolution:test'] }), 150);
  h.run(2);
  const row = read();
  assert.equal(row.damage, 250);
  assert.equal(row.taggedRouteDamage, 150);
  assert.equal(row.damageEvents, 2);
  assert.equal(row.burstDps, 50);
  assert.equal(row.counts['shield:study-shield'], 1);
  assert.equal(row.nestedExtra, 0);
  assert.equal(row.cycleDps, null);
  assert.equal(row.errors, 0);
});

test('native measurement captures immediate onStart damage and separates elemental gauge from HP', () => {
  const op = 'test_skill_measurement', enemy = 'test_skill_target';
  let target;
  const h = makeBattle({ hooks:[], autoFinish:false, units:[{ chessId:op, row:10, col:3 }],
    defs:{ chess:{ [op]:chessRec({ id:op, stats:{ bat:100 } }) } },
    kits:{ [op]:() => ({ skill:{ kind:'duration', duration:2, onStart({ unit, battle }) {
      battle.dealDamage({ source:unit, target, amount:100, type:'true', isSkill:true });
      battle.dealElementDamage({ source:null, credit:unit, target, element:'burn',
        amount:25, tags:['custom:evolution:scorch'] });
    } } }) } });
  const read = measureBattle(h.b);
  h.step();
  target = h.b.spawnEnemy(enemy, { pos:[10,8], def:enemyRec({ key:enemy, hp:10000, speed:0 }) });
  assert.equal(h.unit(op).skill.activate('test', { free:true }), true);
  h.run(3);
  const counters = read();
  assert.equal(counters.damage, 100);
  assert.equal(counters.skillWindowDamage, 100);
  assert.ok(counters.skillWindowSeconds > 1.9 && counters.skillWindowSeconds < 2.1);
  assert.equal(counters.elementalGauge['route:burn'], 25);
  assert.equal(counters.errors, 0);
});
