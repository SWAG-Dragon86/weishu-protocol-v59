import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadData } from '../Stronghold-Protocol/server/data.js';
import { makeMatch, legalTileFor } from '../Stronghold-Protocol/test/match/harness.js';
import { createBattleFromSpec, buildBattleSpec } from '../Stronghold-Protocol/server/sim/spec.js';
import { enemyRec } from '../Stronghold-Protocol/test/helpers/battleHarness.js';
import { setGameData } from '../Stronghold-Protocol/server/sim/content/support/index.js';
import { confirmedLoadout } from '../src/v59-confirmed-loadout.mjs';
import { loadSSOT } from '../src/ssot.mjs';

test('Aurora exact first-season identity can be shopped, merged, equipped, deployed and use her known native skill', t => {
  const seed = 20261124;
  const directory = fileURLToPath(new URL('../Stronghold-Protocol/data/versions/act1autochess/', import.meta.url));
  const data = loadData(directory, { log: { warn() {}, info() {}, error() {}, log() {} } });
  setGameData(data);
  t.after(() => setGameData(null));
  const h = makeMatch({ mode:'coop', humans:4, seed, data, instant:true, fake:false, captureFrames:false });
  t.after(() => h.m.dispose());
  h.start();
  assert.ok(h.drive(() => h.m.phase === 'INFO_CHECK'));
  const { m } = h;
  const p = m.order[0];
  const name = '极光';
  const normal = 'chess_char_3_02_a';
  const elite = 'chess_char_3_02_b';
  const locked = loadSSOT().rules.kjerag;
  const entries = confirmedLoadout(m.gd, Object.keys(data.chess), locked);
  assert.equal(entries[normal]?.skill, 1);
  assert.equal(entries[normal]?.module, locked.modules[name]);
  assert.equal(m.setLoadout(p.playerId, { [normal]: entries[normal] }).ok, true);
  h.toPrep(1);
  assert.ok(m.pool.has(normal));
  assert.equal(m.gd.chess(normal).charId, 'char_422_aurora');
  assert.equal(m.gd.chess(elite).charId, 'char_422_aurora');
  assert.equal(m.gd.goldenIdOf(normal), elite);
  assert.equal(m.gd.mergeCount(normal), 3);
  const initialStock = m.pool.left(normal);

  // Controlled purchasing fixture. Each piece still comes from a real roll and deducts actual funds.
  p.addFunds(350, { reason:'test' });
  while(p.shop.level < 3) assert.equal(p.levelUp().ok, true);
  const purchases = [];
  for (let rolls = 0; rolls < 90 && purchases.length < 3; rolls++) {
    for (const [slot, offer] of p.shop.slots.entries()) {
      if (purchases.length === 3) break;
      if (offer?.kind !== 'chess' || offer.id !== normal || offer.sold) continue;
      const price = p.priceOf(offer);
      const before = p.funds;
      assert.equal(p.buy(slot).ok, true);
      assert.equal(before - p.funds, price);
      purchases.push({ roll:rolls, slot, price, id:normal });
    }
    if (purchases.length < 3) assert.equal(p.refresh().ok, true);
  }
  assert.equal(purchases.length, 3);
  assert.equal(m.pool.left(normal), initialStock - 3);
  const merged = p._chessLocations().find(loc => loc.piece.id === elite)?.piece;
  assert.ok(merged);
  const tile = legalTileFor(m, p, elite);
  assert.ok(tile);
  assert.equal(p.move(merged.uid, { area:'board', row:tile[0], col:tile[1], dir:'RIGHT' }).ok, true);
  while (m.gd.shopSlots(p.shop.level).item === 0 && p.shop.level < m.gd.maxShopLevel) {
    assert.equal(p.levelUp().ok, true);
  }
  assert.ok(m.gd.shopSlots(p.shop.level).item > 0);
  assert.equal(p.refresh().ok, true);

  let worn;
  for (let roll = 0; roll < 20 && !worn; roll++) {
    const slot = p.shop.slots.findIndex(offer => {
      if (offer?.kind !== 'item' || offer.sold) return false;
      const def = m.gd.item(offer.id);
      return def?.itemType === 'EQUIP' && !def.kind?.startsWith('consume_on_equip');
    });
    if (slot < 0) { assert.equal(p.refresh().ok, true); continue; }
    const { id } = p.shop.slots[slot];
    const before = new Set(p.itemCards().map(i => i.uid));
    assert.equal(p.buy(slot).ok, true);
    const item = p.itemCards().find(i => i.id === id && !before.has(i.uid));
    assert.ok(item);
    assert.equal(p.equip(item.uid, merged.uid).ok, true);
    worn = { id, uid:item.uid };
  }
  assert.ok(worn);

  const input = p.battleInput();
  const spec = buildBattleSpec({ kind:'normal', version:'act1autochess', seed, timeLimit:30, stageId:m.stageId,
    players:[input], spawns:[], routes:[] });
  const battle = createBattleFromSpec(spec, data, { quiet:true });
  battle.start();
  const op = battle.allyUnits.find(unit => unit.uid === merged.uid);
  assert.equal(op?.def.charId, 'char_422_aurora');
  assert.equal(op.def.loadout.moduleId, locked.modules[name]);
  assert.equal(op.skill.id, locked.skills[name]);
  assert.ok(op.items.includes(worn.id));
  assert.ok(op.skill.activate('test', { free:true }));
  assert.ok(op.skill.ammoLeft > 0);
  const trial = battle.spawnEnemy('enemy_aurora_fixture', { pos:[op.tileR,op.tileC],
    def:enemyRec({ key:'enemy_aurora_fixture', hp:1000000, speed:0 }) });
  assert.ok(trial);
  const hit = () => battle.dealDamage({ source:op, target:trial, amount:1000, type:'phys', isAttack:true, canDodge:false });
  const plain = hit();
  battle.applyStatus(trial, 'cold', { source:op, duration:2 });
  battle.applyStatus(trial, 'cold', { source:op, duration:2 });
  assert.ok(trial.s.flags.freeze);
  const frozen = hit();
  assert.ok(frozen > plain);
  assert.equal(battle.errorCount, 0);
  console.log(JSON.stringify({ status:'PRESET_ACQUISITION', seed, edition:'act1autochess', identity:'char_422_aurora',
    purchases, normal, elite, eliteUid:op.uid, worn, normalHit:plain, frozenHit:frozen,
    skill:op.skill.id, module:op.def.loadout.moduleId, formalAccepted:false }));
});
