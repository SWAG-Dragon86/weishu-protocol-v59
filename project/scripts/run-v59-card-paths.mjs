import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSSOT, auditSSOT } from '../src/ssot.mjs';
import { visibleName } from '../src/v56-economy-policy.mjs';
import { confirmedLoadout } from '../src/v59-confirmed-loadout.mjs';
import { getData, loadData } from '../Stronghold-Protocol/server/data.js';
import { makeMatch, legalTileFor } from '../Stronghold-Protocol/test/match/harness.js';
import { createBattleFromSpec, buildBattleSpec } from '../Stronghold-Protocol/server/sim/spec.js';
import { setGameData } from '../Stronghold-Protocol/server/sim/content/support/index.js';
import { versionOfData } from '../Stronghold-Protocol/shared/versions.js';
import { enemyRec } from '../Stronghold-Protocol/test/helpers/battleHarness.js';
import { researchCardIds, withResearchCards } from '../src/v59-research-cards.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = path.join(root, 'Stronghold-Protocol');
const pin = fs.readFileSync(path.join(engine, '.yoshu-source-revision'), 'utf8').trim();
assert.equal(pin, '55f528e9fc4872388360ee85e13eca8594856204');
assert.ok(auditSSOT(root).ok);
const ssot = loadSSOT(root);
const dataDir = path.join(engine, 'data', 'versions');
const quiet = { log() {}, warn() {}, error() {}, info() {} };
const editions = [{ id: null, data: getData() }, ...fs.readdirSync(dataDir).sort()
  .filter(id => fs.existsSync(path.join(dataDir, id, 'chess.json')))
  .map(id => ({ id, data: loadData(path.join(dataDir, id), { log: quiet }) }))];
const out = fs.mkdtempSync(path.join(root, 'results', 'v59-card-paths-'));
const sources = new Map(ssot.cards.cards.map(card => [card.name, []]));
const stock = new Map();
for (const edition of editions) {
  for (const card of Object.values(edition.data.chess)) {
    if (!card.charId || !card.visible || card.isGolden || card.isHidden || card.isDiy) continue;
    sources.get(visibleName(card))?.push({ edition, card });
  }
  const seatStock = new Map();
  for (let seed = 20261119; seed <= 20261135; seed++) {
    const h = makeMatch({ mode:'coop', humans:4, seed, data:edition.data, fake:false, captureFrames:false });
    try {
      h.start();
      h.toPrep(1);
      for (const id of h.m.pool.entries.keys()) if (!seatStock.has(id)) seatStock.set(id, seed);
    } finally { h.m.dispose(); }
  }
  stock.set(edition.id, seatStock);
}

function inspectBattle(m, player, uid, selected) {
  const { data } = selected.edition;
  setGameData(data);
  try {
    const spec = buildBattleSpec({ kind:'normal', version:versionOfData(data), seed:selected.seed, stageId:m.stageId, timeLimit:35,
      players:[player.battleInput()], spawns:[], routes:[] });
    const battle = createBattleFromSpec(spec, data, { quiet:true });
    battle.start();
    const unit = battle.allyUnits.find(u => u.uid === uid);
    assert.ok(unit?.alive && unit.deployed && unit.kind === 'op');
    assert.equal(unit.def.charId, selected.card.charId);
    const target = battle.spawnEnemy('enemy_card_path_target', { pos:[unit.tileR,unit.tileC],
      def:enemyRec({ key:'enemy_card_path_target', hp:10000000, speed:0 }) });
    assert.ok(target?.alive);
    let skillEvents = 0;
    battle.on('skillStart', event => { if (event.unit === unit) skillEvents++; });
    const manuallyActivated = !unit.skill.noSkill && unit.skill.kind !== 'passive'
      ? unit.skill.activate('path-test', { free:true }) : false;
    if (!unit.s.flags.disarm && unit.profile?.dmgType !== 'heal') battle.forceAttack(unit, [target]);
    for (let step = 0; step < 30 && !battle.finished; step++) battle.step();
    assert.equal(battle.errorCount, 0);
    return {
      chessId: unit.defId, charId: unit.def.charId, name: unit.name,
      profession: unit.def.profession,
      hp: unit.s.maxHp, atk: unit.s.atk, def: unit.s.def, res: unit.s.res, interval: unit.s.interval,
      skill: unit.skill.noSkill ? null : unit.skill.id,
      skillKind: unit.skill.noSkill ? null : unit.skill.kind,
      module: unit.def.loadout?.moduleId ?? unit.def.raw?.module?.id ?? null,
      equipment: unit.items,
      standIn: unit.def.loadout?.standIn === true,
      trait: !!unit.def.raw?.trait,
      talents: (unit.def.talents ?? []).map(t => t.index),
      battleSample: { manuallyActivated, skillEvents, damage:unit.stats.dmg, healing:unit.stats.heal,
        attacks:unit.stats.attacks },
    };
  } finally { setGameData(null); }
}

function testCard(row, selected) {
  const { edition, card, seed, diy = false } = selected;
  const seats = diy ? Array.from({ length:4 }, (_, seat) => ({
    seat, playerId:'p_'+seat, name:'P'+seat, isBot:false, connected:true,
    ...(seat === 0 ? { diy:{ [card.chessId]:{ charId:card.charId, skillIndex:0 } } } : {}),
  })) : undefined;
  const h = makeMatch({ mode:'coop', humans:4, seats, seed, data:edition.data, fake:false, captureFrames:false });
  const { m } = h;
  const p = m.order[0];
  try {
    h.start();
    assert.ok(h.drive(() => m.phase === 'INFO_CHECK'));
    const entry = confirmedLoadout(m.gd, [card.chessId], ssot.rules.kjerag)[card.chessId];
    if (entry) assert.equal(m.setLoadout(p.playerId, { [card.chessId]:entry }).ok, true);
    h.toPrep(1);
    const pool = diy ? p.diyStock : m.pool;
    const initialStock = pool.left(card.chessId);
    const expectedElite = p.gd.goldenIdOf(card.chessId);
    const required = p.gd.mergeCount(card.chessId);
    assert.ok(initialStock >= required && expectedElite && required >= 2);
    assert.equal(p.gd.chess(expectedElite).charId, card.charId);
    p.addFunds(2000, { reason:'test' });
    while (p.shop.level < card.tier) assert.equal(p.levelUp().ok, true);
    let ordinaryBattle;
    const purchases = [];
    for (let roll = 0; roll < 500 && purchases.length < required; roll++) {
      for (const [slot, offer] of p.shop.slots.entries()) {
        if (purchases.length >= required) break;
        if (offer?.kind !== 'chess' || offer.sold || offer.id !== card.chessId) continue;
        const funds = p.funds;
        const price = p.priceOf(offer);
        assert.equal(p.buy(slot).ok, true);
        assert.equal(funds - p.funds, price);
        purchases.push({ roll, slot, price });
        if (purchases.length === 1) {
          const piece = p._chessLocations().find(loc => loc.piece.id === card.chessId)?.piece;
          const tile = legalTileFor(m, p, card.chessId);
          assert.ok(piece && tile);
          assert.equal(p.move(piece.uid, { area:'board', row:tile[0], col:tile[1], dir:'RIGHT' }).ok, true);
          ordinaryBattle = inspectBattle(m, p, piece.uid, selected);
        }
      }
      if (purchases.length < required) assert.equal(p.refresh().ok, true);
    }
    assert.equal(purchases.length, required);
    assert.equal(pool.left(card.chessId), initialStock - required);
    const elite = p._chessLocations().find(loc => loc.piece.id === expectedElite);
    assert.ok(elite);
    if (elite.area !== 'board') {
      const tile = legalTileFor(m, p, expectedElite);
      assert.ok(tile);
      assert.equal(p.move(elite.piece.uid, { area:'board', row:tile[0], col:tile[1], dir:'RIGHT' }).ok, true);
    }

    while (m.gd.shopSlots(p.shop.level).item === 0 && p.shop.level < m.gd.maxShopLevel) {
      assert.equal(p.levelUp().ok, true);
    }
    let equipment;
    for (let roll = 0; roll < 25 && !equipment; roll++) {
      const slot = p.shop.slots.findIndex(offer => {
        if (offer?.kind !== 'item' || offer.sold) return false;
        const item = m.gd.item(offer.id);
        return item?.itemType === 'EQUIP' && !item.kind?.startsWith('consume_on_equip');
      });
      if (slot < 0) { assert.equal(p.refresh().ok, true); continue; }
      const { id } = p.shop.slots[slot];
      const price = p.priceOf(p.shop.slots[slot]);
      assert.equal(p.buy(slot).ok, true);
      const item = p.itemCards().find(i => i.id === id);
      if (!item) continue;
      if (p.equip(item.uid, elite.piece.uid)?.ok) equipment = { id, uid:item.uid, price, roll };
    }
    assert.ok(equipment);
    const eliteBattle = inspectBattle(m, p, elite.piece.uid, selected);
    assert.ok(eliteBattle.equipment.includes(equipment.id));
    assert.ok(!ordinaryBattle.standIn && !eliteBattle.standIn);
    return { ...row, status:diy?'NATIVE_DIY_ACQUISITION_PATH':'NATIVE_ACQUISITION_PATH',
      edition:edition.id ?? 'default', seed, tier:card.tier, matchesLockedTier:card.tier===row.lockedTier.value,
      purchases, recipe:required, equipment, ordinaryBattle, eliteBattle };
  } finally { h.m.dispose(); }
}

const cards = [];
for (const card of ssot.cards.cards) {
  const row = { id:card.id, name:card.name, lockedTier:card.tier, approvedNormal:card.customNormal.status,
    approvedElite:card.customElite.status, formalApproved:false, testScope:'PRESET_FUNDS_REAL_STOCK' };
  const definitions = sources.get(card.name);
  const options = definitions.flatMap(definition => {
    const seed = stock.get(definition.edition.id).get(definition.card.chessId);
    return seed == null ? [] : [{ ...definition, seed }];
  }).sort((a,b) => Number(b.card.tier===card.tier.value) - Number(a.card.tier===card.tier.value));
  if (!options.length) {
    const edition = editions[0];
    const backups = edition.data.backups?.diy;
    const charId = backups?.ownedPool.find(id => visibleName(backups.operators[id]) === card.name);
    if (charId) {
      const slots = Object.entries(backups.slots)
        .sort(([,a],[,b]) => Math.abs(a.tier-card.tier.value) - Math.abs(b.tier-card.tier.value));
      for (const [chessId, slot] of slots.slice(0,1)) for (const seed of [20261119,20261120,20261121]) {
        options.push({ edition, card:{ chessId,charId,tier:slot.tier }, seed, diy:true });
      }
    }
  }
  if (!options.length) {
    cards.push({ ...row, status:definitions.length ? 'NO_LEGAL_STOCK_IN_SEEDS' : 'NO_EXACT_BUNDLED_IDENTITY' });
    continue;
  }
  const failures = [];
  let result;
  for (const option of options) {
    try { result = testCard(row, option); break; }
    catch (error) {
      failures.push({ edition: option.edition.id ?? 'default', id:option.card.chessId, seed:option.seed,
        cause:error.message, location:error.stack?.split('\n').find(s => s.includes('testCard'))?.trim() });
    }
  }
  cards.push(result ? { ...result, ...(failures.length ? { priorFailures:failures } : {}) }
    : { ...row, status:'NATIVE_PATH_NOT_VERIFIED', failures });
}
assert.equal(cards.length,122);
if (process.argv.includes('--research-cards')) {
  const base = editions.find(edition => edition.id === 'act3autochess-v3_1');
  const edition = { id:'act3autochess-v3_1-research', data:withResearchCards(base.data) };
  for (const [cardId, chessId] of [['op_063',researchCardIds.rosa],['op_095',researchCardIds.echo]]) {
    const row = cards.find(card => card.id === cardId);
    try {
      row.candidateRuntime = testCard({ id:row.id, name:row.name, lockedTier:row.lockedTier,
        researchOnly:true, formalApproved:false }, { edition, card:edition.data.chess[chessId], seed:20261120 });
    } catch (error) {
      row.candidateRuntimeError = error.stack;
      process.exitCode = 1;
    }
  }
}
const counts = {};
for (const row of cards) counts[row.status] = (counts[row.status] ?? 0) + 1;
const runtimePaths = cards.filter(row => row.candidateRuntime || row.status.startsWith('NATIVE_') &&
  row.ordinaryBattle && row.eliteBattle).length;
fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({ pin, counts, runtimePaths, cards },null,2)+'\n');
console.log(JSON.stringify({ path:out, counts, runtimePaths }));
