import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getData, loadData, versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { makeBattle, enemyRec } from '../Stronghold-Protocol/test/helpers/battleHarness.js';
import { setGameData } from '../Stronghold-Protocol/server/sim/content/support/index.js';
import { withHistoricalOperatorResearch } from '../src/v59-research-cards.mjs';
import { historicalOperatorCandidates } from '../src/v59-research-evolution.mjs';

const pinned = getData();
const custom = withHistoricalOperatorResearch(pinned);
const degen = 'chess_char_6_19';
const mizuki = 'chess_char_4_09';
const record = enemyRec({ key:'enemy_historical_test', hp:1e7, speed:0 });
function battle(chessId, data, bonds, skillIndex = 1) {
  setGameData(data);
  const h = makeBattle({ data, autoFinish:false, hooks:[],
    players:[{ playerId:'p1', bonds,
      units:[{ chessId, skillIndex, uid:1, row:10, col:6, dir:'RIGHT' }] }] });
  h.step();
  const actor = h.unit(1);
  const target = h.b.spawnEnemy(record.key, { def:record, pos:[10,7] });
  h.step();
  assert.ok(actor?.deployed && target?.alive);
  return { ...h, actor, target };
}
const bond = (layers, active = true) => ({ active, layers, count:active ? 6 : 0, tier:1 });

test('confirmed Degen form stops gaining inherited deployment layers and deals more damage from active covenants', () => {
  try {
    for (const suffix of ['a','b']) {
      const id = degen + '_' + suffix;
      assert.ok(pinned.chess[id].garrisonIds.length > 0);
      assert.deepEqual(custom.chess[id].garrisonIds, []);
      const run = (data, layers) => {
        const h = battle(id, data, { kjeragShip:bond(layers), kazimierzShip:bond(900,false) }, 2);
        const hit = h.b.dealDamage({ source:h.actor, target:h.target, isAttack:true,
          type:'true', amount:100, canDodge:false });
        assert.equal(h.b.errorCount, 0);
        return { ...h, hit };
      };
      const low = run(custom, 300);
      const high = run(custom, 1001);
      assert.ok(high.hit > low.hit);
      assert.equal(low.b.result().perPlayer.p1.layerGains?.kjeragShip ?? 0, 0);
      assert.ok((run(pinned, 300).b.result().perPlayer.p1.layerGains?.kjeragShip ?? 0) > 0);
      assert.equal(low.actor.skill.activate('test', { free:true }), true);
      assert.equal(low.actor.skill.id, 'skchr_blkkgt_3');
      const before = low.target.hp;
      assert.equal(low.target.findBuff('cold'), null);
      assert.ok(low.runUntil(() => !low.actor.skill.active, 12));
      assert.ok(low.target.hp < before, JSON.stringify({ unit:[low.actor.tileR,low.actor.tileC],
        target:[low.target.tileR,low.target.tileC], errors:low.b.errors }));
      assert.ok(low.target.findBuff('cold')?.timeLeft > 0, JSON.stringify(low.b.errors));
      assert.equal(low.b.errorCount, 0);
    }
  } finally { setGameData(null); }
});

test('Mizuki restores Skillful membership and modifies one native slow aura at high layers', () => {
  try {
    for (const suffix of ['a','b']) {
      const id = mizuki + '_' + suffix;
      assert.deepEqual(custom.chess[id].bonds, ['egirShip','skillfulShip']);
      assert.ok(pinned.chess[id].bonds.includes('soloShip'));
      for (const layers of [200,300,1001,1600]) {
        const h = battle(id, custom, { egirShip:bond(layers) });
        h.run(0.5);
        const buffs = h.target.buffs.filter(buff => buff.key.startsWith('mizuki:slow:'));
        assert.equal(buffs.length, 1);
        const cfg = historicalOperatorCandidates.mizuki;
        assert.equal(buffs[0].mods.moveMul, 1 - Math.min(cfg.maximumSlow, cfg.baseSlow + layers * cfg.slowPerLayer));
        assert.equal(h.b.errorCount, 0);
      }
    }
  } finally { setGameData(null); }
});

test('SilverAsh extends a single native front-tile layer event without recursive settlement', () => {
  setGameData(custom);
  try {
    for (const suffix of ['a','b']) {
      const holderId = 'chess_char_5_14_' + suffix;
      const h = makeBattle({ data:custom, autoFinish:false, hooks:[],
        players:[{ playerId:'p1', bonds:{ kjeragShip:bond(300), egirShip:bond(300) }, units:[
          { uid:1, chessId:holderId, row:10, col:4, dir:'RIGHT' },
          { uid:2, chessId:mizuki + '_a', row:10, col:5 },
          { uid:3, chessId:mizuki + '_a', row:11, col:5 },
        ] }] });
      h.step();
      assert.ok([1,2,3].every(uid => h.unit(uid)?.deployed));
      assert.deepEqual(custom.chess[holderId].garrisonIds, []);
      let observed = 0;
      h.b.on('layerGain', () => observed++, { priority:-1000 });
      assert.equal(h.b.addLayers('p1','egirShip',1,'outside',{ source:h.unit(3) }), 1);
      assert.equal(h.b.addLayers('p1','egirShip',1,'self',{ source:h.unit(1) }), 1);
      const extra = suffix === 'a' ? 1 : 2;
      assert.equal(h.b.addLayers('p1','egirShip',1,'front',{ source:h.unit(2) }), 1 + extra);
      assert.equal(observed, 3);
      assert.equal(h.b.result().perPlayer.p1.layerGains.egirShip, 3 + extra);
      assert.equal(h.b.errorCount, 0);
    }
  } finally { setGameData(null); }
});

test('both Specter forms switch, tick their native Arts aura, and exit the substitute after 20 seconds', () => {
  try {
    for (const suffix of ['a','b']) {
      const h = battle('chess_char_5_13_' + suffix, pinned, {});
      const hits = [];
      h.b.on('hpChanged', ({ source,target,dmg,hpRemoved }) => {
        if (source === h.actor && target === h.target && dmg?.tags?.includes('embrace')) {
          hits.push({ type:dmg.type, amount:hpRemoved });
        }
      });
      h.b.dealDamage({ source:h.target, target:h.actor, amount:h.actor.s.maxHp * 3, type:'true', canDodge:false });
      assert.ok(h.actor.trait.doll);
      h.run(3);
      assert.ok(hits.length > 0 && hits.every(hit => hit.type === 'arts' && hit.amount > 0));
      assert.equal(h.actor.profile.dollDuration, 20);
      h.run(17.5);
      assert.ok(h.actor.trait.doll);
      h.run(2);
      assert.equal(Boolean(h.actor.trait.doll), false);
      assert.equal(h.b.errorCount, 0);
    }
  } finally { setGameData(null); }
});

test('the opt-in regulation edition keeps the restored operator identities and native aura', () => {
  const raw = loadData(versionDataDir('act3autochess@V3_1'), { expected:['chess','garrisons'] });
  const data = withHistoricalOperatorResearch(raw);
  const find = key => Object.entries(data.chess).find(([, card]) => card.isGolden && card.weishuHistoricalOperator === key);
  const [mid, water] = find('mizuki');
  const [, winter] = find('degen');
  const [, silver] = find('silverash2');
  assert.deepEqual(water.bonds, ['egirShip','skillfulShip']);
  assert.deepEqual(winter.bonds, ['kjeragShip','kazimierzShip','swiftShip']);
  assert.ok(raw.chess[silver.chessId].garrisonIds.length > silver.garrisonIds.length);
  try {
    const h = battle(mid, data, { egirShip:bond(1001) });
    h.run(0.5);
    const buff = h.target.buffs.find(effect => effect.key.startsWith('mizuki:slow:'));
    assert.ok(buff?.mods?.moveMul < 0.6);
    assert.equal(h.b.errorCount, 0);
  } finally { setGameData(null); }
});
