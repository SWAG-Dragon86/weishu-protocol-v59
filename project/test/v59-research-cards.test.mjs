import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadData, versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { enemyRec, makeBattle } from '../Stronghold-Protocol/test/helpers/battleHarness.js';
import { makeMatch, legalTileFor } from '../Stronghold-Protocol/test/match/harness.js';
import { buildBattleSpec, createBattleFromSpec } from '../Stronghold-Protocol/server/sim/spec.js';
import { researchCardIds, researchEdition, withResearchCards } from '../src/v59-research-cards.mjs';

const source = loadData(versionDataDir(researchEdition), { expected:['chess','bonds','backups'] });
const data = withResearchCards(source);
const person = {
  rosa:{ tier:4, charId:'char_197_poca', bond:'ursusShip' },
  echo:{ tier:5, charId:'char_x_weishu_echo', bond:'lethaniaShip' },
};

for (const [key, baseId] of Object.entries(researchCardIds)) {
  const { tier, charId, bond } = person[key];
  test(`${key} has native stock, normal and elite purchase paths and real Battle identity`, () => {
    assert.equal(source.chess[baseId], undefined);
    const h = makeMatch({ data, seed:20261120, mode:'coop', humans:4, fake:false, captureFrames:false });
    const { m } = h;
    const p = m.order[0];
    try {
      h.start();
      h.toPrep(1);
      assert.equal(p.gd.chess(baseId).tier, tier);
      assert.ok(p.gd.chess(baseId).bonds.includes(bond));
      const initialStock = m.pool.left(baseId);
      const needed = p.gd.mergeCount(baseId);
      assert.ok(initialStock >= needed);
      p.addFunds(2400, { reason:'test' });
      while (p.shop.level < tier) assert.equal(p.levelUp().ok, true);
      const purchases = [];
      function verifyBattle(piece, elite) {
        const loc = p.find(piece.uid);
        if (loc.area !== 'board') {
          const tile = legalTileFor(m, p, piece.id);
          assert.ok(tile);
          assert.equal(p.move(piece.uid, { area:'board', row:tile[0], col:tile[1], dir:'RIGHT' }).ok, true);
        }
        const spec = buildBattleSpec({ kind:'normal', seed:7, stageId:m.stageId, timeLimit:30, players:[p.battleInput()] });
        const b = createBattleFromSpec(spec, m.gd.raw, { quiet:true });
        b.start();
        const unit = b.allyUnits.find(unit => unit.uid === piece.uid);
        assert.equal(unit.def.charId, charId);
        assert.equal(unit.def.golden, elite);
        assert.ok(unit.alive && unit.deployed);
        assert.equal(unit.def.raw.standInFor, undefined);
        assert.equal(b.errorCount, 0);
        return unit;
      }
      for (let roll = 0; roll < 500 && purchases.length < needed; roll++) {
        for (const [slot, offer] of p.shop.slots.entries()) {
          if (purchases.length >= needed || offer?.id !== baseId || offer.sold) continue;
          const funds = p.funds, price = p.priceOf(offer);
          assert.equal(p.buy(slot).ok, true);
          assert.equal(funds - p.funds, price);
          purchases.push({ roll, price });
          if (purchases.length === 1) {
            const normal = p._chessLocations().find(loc => loc.piece.id === baseId)?.piece;
            assert.ok(normal);
            verifyBattle(normal, false);
          }
        }
        if (purchases.length < needed) assert.equal(p.refresh().ok, true);
      }
      assert.equal(purchases.length, needed);
      assert.equal(m.pool.left(baseId), initialStock - needed);
      const goldenId = p.gd.goldenIdOf(baseId);
      const elite = p._chessLocations().find(loc => loc.piece.id === goldenId)?.piece;
      assert.ok(elite);
      const unit = verifyBattle(elite, true);
      if (key === 'rosa') assert.equal(unit.def.raw.module.id, 'uniequip_002_poca');
      console.log(JSON.stringify({ status:'RESEARCH_NATIVE_ACQUISITION', key, tier, charId, bond, purchases }));
    } finally { m.dispose(); }
  });
}

function solo(baseId, bond, layers, isGolden = false) {
  const chessId = isGolden ? data.chess[baseId].goldenId : baseId;
  return makeBattle({ data, autoFinish:false, flags:{ bondLayerCap:Number.MAX_SAFE_INTEGER },
    players:[{ playerId:'p1', units:[{ uid:1, chessId, row:10,col:4,dir:'RIGHT' }],
      bonds:{ [bond]:{ active:true, count:6, tier:3, layers } } }],
  });
}

test('Rosa locks each enemy once per cast and records permanent native layer gains', () => {
  for (const elite of [false,true]) {
    const h = solo(researchCardIds.rosa, 'ursusShip', 1001, elite);
    h.step();
    const actor = h.unit(1);
    assert.ok(actor?.deployed);
    const def = enemyRec({ key:'poca_trial', hp:1000000, speed:0, mass:6 });
    for (const pos of [[10,6],[11,6]]) assert.ok(h.b.spawnEnemy(def.key, { def, pos }));
    h.step();
    assert.equal(h.b.enemiesInKeys(actor.rangeKeys, actor, { canHitFly:true }).length, 2);
    assert.equal(actor.skill.activate('test', { free:true }), true);
    assert.equal(actor.mem.pocaS3.links.size, 2);
    const layers = () => h.b.result().perPlayer.p1.layerGains.ursusShip;
    assert.equal(layers(), 2);
    h.run(3);
    assert.equal(layers(), 2);
    actor.skill.end('test');
    assert.equal(actor.skill.activate('test', { free:true }), true);
    assert.equal(layers(), 4);
    assert.equal(h.b.getPlayer('p1').bonds.ursusShip.layers, 1005);
    assert.equal(h.b.errorCount, 0);
    const match = makeMatch({ data, seed:20261120, mode:'coop', humans:4, fake:false, captureFrames:false });
    try {
      match.start();
      match.toPrep(1);
      const player = match.m.order[0];
      const initial = player.layers.ursusShip ?? 0;
      match.m.lastResults.set(player.playerId, h.b.result().perPlayer.p1);
      match.m.settle(null, null);
      assert.equal(player.layers.ursusShip, initial + 4);
      console.log(JSON.stringify({ status:'RESEARCH_NATIVE_EFFECT', key:'rosa', elite, locksPerCast:2,
        permanentLayers:player.layers.ursusShip - initial }));
    } finally { match.m.dispose(); }
  }
});

test('Echo healing and arts-only shield settle in Battle and the elite converts more layers', () => {
  const rows = [];
  for (const elite of [false,true]) {
    for (const layers of [200,300,1001,1600]) {
      const h = solo(researchCardIds.echo, 'lethaniaShip', layers, elite);
      h.step();
      const unit = h.unit(1);
      const mods = unit.findBuff('custom:weishu:echo')?.mods;
      assert.equal(mods.hpFlat, layers * (elite ? 6 : 4));
      assert.equal(mods.defFlat, layers * (elite ? 1.2 : 0.8));
      const before = unit.s.maxHp - 900;
      unit.hp = before;
      assert.equal(unit.skill.activate('test', { free:true }), true);
      assert.ok(unit.hp > before);
      const buff = unit.findBuff('custom:weishu:echo:shield');
      assert.ok(buff.shield > 0);
      const raw = buff.shield;
      h.b.dealDamage({ source:null, target:unit, amount:1000, type:'phys' });
      assert.equal(buff.shield, raw);
      h.b.dealDamage({ source:null, target:unit, amount:100, type:'arts' });
      assert.ok(buff.shield < raw);
      h.b.addLayers('p1', 'lethaniaShip', 1, 'test');
      h.step();
      assert.ok(unit.findBuff('custom:weishu:echo').mods.hpFlat > mods.hpFlat);
      assert.equal(h.b.errorCount, 0);
      rows.push({ elite, layers, hp:mods.hpFlat, def:mods.defFlat, shield:raw });
    }
  }
  console.log(JSON.stringify({ status:'RESEARCH_NATIVE_EFFECT', key:'echo', rows }));
});
