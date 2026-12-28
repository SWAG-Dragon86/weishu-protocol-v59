import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

Object.assign(process.env, {
  SP_WEISHU_V54: '1',
  SP_WEISHU_V57: '1',
  SP_WEISHU_V58: '1',
  SP_WEISHU_V59_ROUTES: 'research',
});
const engine = new URL('../运行环境/v59-economy-v2-engine/', import.meta.url);
const plan = JSON.parse(fs.readFileSync(new URL('../rc3/v1-tier-balance.json', import.meta.url), 'utf8'));
const { DATA, makeMatch, give, checkInvariants } = await import(new URL('test/match/harness.js', engine));
const { makeBattle, enemyRec } = await import(new URL('test/helpers/battleHarness.js', engine));
const { gainLayers } = await import(new URL('server/sim/content/support/index.js', engine));
const { GameData } = await import(new URL('server/match/gamedata.js', engine));

const lookup = (name, elite = false) => Object.values(DATA.chess).find(card =>
  card.weishuRC1Id && !card.isHidden && card.name === name && card.isGolden === elite);

function shopMatch(t, card) {
  for (let seed = 20261227; seed < 20261240; seed++) {
    const h = makeMatch({ mode: 'solo', seed }).start();
    h.toPrep(1);
    const player = h.m.order[0];
    if (h.m.pool.has(card.chessId)) {
      t.after(() => h.m.dispose());
      player.bandId = null;
      player.shop.level = card.tier;
      // An isolated purchase fixture; the real shop controls availability, payment and merging.
      player.funds += 5000;
      return { match: h.m, player };
    }
    h.m.dispose();
  }
  throw new Error('Card missing from every fixture stock: ' + card.chessId);
}

function buyCopies(match, player, id, count) {
  let bought = 0;
  for (let refreshes = 0; bought < count && refreshes < 1500; refreshes++) {
    assert.equal(match.handle(player.playerId, { t: 'g.refresh' }).ok, true);
    for (const [slot, offer] of player.shop.slots.entries()) {
      if (bought === count || offer?.kind !== 'chess' || offer.id !== id || offer.sold) continue;
      const price = player.priceOf(offer);
      const funds = player.funds;
      assert.equal(match.handle(player.playerId, { t: 'g.buy', slot }).ok, true);
      assert.equal(funds - player.funds, price);
      bought++;
    }
  }
  assert.equal(bought, count, id);
}

test('V1 tier balance: 132 shop operators and 24 original balance records are playable', () => {
  const gd = new GameData(DATA, 'mode_multi_normal');
  assert.equal(gd.visibleChess.length, 127+5);
  for (const id of ['chess_x_weishu_playtest_chnut_a','chess_char_2_02_a','chess_char_2_14_a','chess_x_weishu_playtest_cqbw_a','chess_char_5_11_a']) assert.ok(gd.visibleChess.includes(id),id);
  assert.ok(!gd.visibleChess.includes('chess_char_5_21_a'));
  assert.equal(plan.cards.length, 12);
  assert.equal(new Set(plan.cards.flatMap(card => card.forms.map(form => form.id))).size, 24);
  for (const id of gd.visibleChess) assert.ok(DATA.chess[DATA.chess[id].goldenId]?.isGolden, id);
});

for (const card of plan.cards) {
  test(card.name + ': native purchase, elite merge and deployed parameters', t => {
    const [normal, elite] = card.forms.map(form => DATA.chess[form.id]);
    assert.equal(normal.tier, card.tier);
    assert.equal(elite.tier, card.tier);
    const { match, player } = shopMatch(t, normal);
    buyCopies(match, player, normal.chessId, 3);
    assert.ok(player.allChess().some(piece => piece.id === elite.chessId && piece.poolCopies === 3));
    assert.equal(match.errorCount, 0);
    checkInvariants(match);

    for (const form of card.forms) {
      const h = makeBattle({ data: DATA, units: [{ chessId: form.id, uid: 1, row: 10, col: 6, dir: 'RIGHT' }],
        autoFinish: false, recordEvents: false, hooks: [] });
      h.step();
      const unit = h.unit(1);
      assert.ok(unit?.alive && unit.deployed);
      for (const change of form.diff) {
        if (change.kind === 'stat') assert.equal(unit.base[change.key], change.to, form.id + ' ' + change.key);
        if (change.kind === 'skill') assert.equal(unit.def.skill.bb[change.key], change.to, form.id + ' ' + change.key);
        if (change.kind === 'token') assert.equal(DATA.tokens[change.tokenId].variants[form.id].skill.bb[change.key], change.to);
      }
      assert.equal(h.b.errorCount, 0);
    }
  });
}

test('黑键 S2: native remnants actually use the updated damage ratio', () => {
  for (const elite of [false, true]) {
    const c = lookup('黑键', elite);
    const h = makeBattle({ data: DATA, units: [{ chessId: c.chessId, uid: 1, row: 10, col: 6, dir: 'RIGHT' }],
      timeLimit: 60, autoFinish: false, recordEvents: false, hooks: [], seed: 20261227 });
    const hits = [];
    h.b.on('hpChanged', e => {
      if (e.dmg?.tags?.includes('ebnhlz:flashback')) hits.push({ raw: e.dmg.amount, atk: h.unit(1).s.atk });
    });
    h.step();
    const target = enemyRec({ key: 'tier_balance_remnant_target', hp: 1e8, def: 0, res: 0, speed: 0, atk: 0, mass: 3 });
    h.b.spawnEnemy(target.key, { def: target, pos: [10, 7] });
    h.run(60);
    assert.ok(hits.length > 0, c.chessId);
    for (const hit of hits) assert.ok(Math.abs(hit.raw - hit.atk * c.skill.bb.atk_scale) < 1e-6);
    assert.equal(h.b.errorCount, 0);
  }
});

test('永久叠层反馈: 凛御银灰正常/精锐的前格加成、取消和封顶正确', () => {
  for (const elite of [false, true]) {
    const silver = lookup('凛御银灰', elite);
    const source = lookup('耶拉', elite);
    const h = makeBattle({ data: DATA, units: [
      { uid: 1, chessId: silver.chessId, row: 10, col: 6, dir: 'RIGHT' },
      { uid: 2, chessId: source.chessId, row: 10, col: 7, dir: 'RIGHT' },
    ], bonds: { kjeragShip: { active: true, count: 3, tier: 1, layers: 300 } },
    flags: { bondLayerCap: 310 }, autoFinish: false });
    h.step();
    const events = [];
    h.b.on('weishuLayerSettled', e => events.push([e.source?.uid, e.amount, e.reason]));
    const before = h.b.getPlayer('p1').bonds.kjeragShip.layers;
    const ratio = DATA.garrisons[silver.garrisonIds[0]].bb.ratio;
    assert.equal(gainLayers(h.b, { playerId: 'p1', source: h.unit(2), bonds: ['kjeragShip'], n: 4, reason: 'balance-probe' }), 4);
    assert.equal(h.b.getPlayer('p1').bonds.kjeragShip.layers, before + 4 + Math.floor(4 * ratio));
    assert.equal(events.filter(e => e[2] === 'trait-v12:copy').length, 1);
    h.b.on('layerGain', e => { if (e.reason === 'cancel-probe') e.n = 0; });
    const length = events.length;
    assert.equal(h.b.addLayers('p1', 'kjeragShip', 4, 'cancel-probe', { source: h.unit(2) }), 0);
    assert.equal(events.length, length);
    h.b.addLayers('p1', 'kjeragShip', 99, 'cap-probe', { source: h.unit(2) });
    assert.equal(h.b.getPlayer('p1').bonds.kjeragShip.layers, 310);
    assert.equal(h.b.errorCount, 0);
  }
});

test('至简实际买卖均为1，凯瑟琳保留奇数回合装备收益', t => {
  const h = makeMatch({ mode: 'solo', seed: 20261227 }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1);
  const m = h.m, p = m.order[0];
  const c = lookup('至简'), k = lookup('凯瑟琳');
  assert.equal(p.priceOf({ kind: 'chess', id: c.chessId, basePrice: m.gd.chessPrice(c.chessId) }), 1);
  assert.equal(m.gd.sellPrice(c.chessId), 1);
  give(m, p, k.chessId, 'board', [10, 5]);
  const items = () => [...p.hand, ...p.temp].filter(piece => piece?.kind === 'item').length;
  const before = items();
  m.round = 3;
  m.dispatch(p, 'onPrepStart', { round: 3 });
  assert.equal(items(), before + 1);
  m.round = 4;
  m.dispatch(p, 'onPrepStart', { round: 4 });
  assert.equal(items(), before + 1);
  assert.equal(m.errorCount, 0);
});

test('缪尔赛思原生购买仍产生变形同构体', t => {
  const c = lookup('缪尔赛思');
  const { match, player } = shopMatch(t, c);
  buyCopies(match, player, c.chessId, 1);
  assert.ok([...player.hand, ...player.temp].some(piece => piece?.kind === 'item' && piece.id === 'chess_item_6_09_e_a'));
  assert.equal(match.errorCount, 0);
  checkInvariants(match);
});



test('修改的技能说明在四种本地化语言均实际应用', async () => {
  const { applyFileOverlay } = await import(new URL('shared/i18nData.js', engine));
  for (const lang of ['en', 'ko', 'ja', 'zh-TW']) {
    const overlay = JSON.parse(fs.readFileSync(new URL('data/i18n/' + lang + '.json', engine), 'utf8'));
    const result = applyFileOverlay(DATA.chess, overlay.files.chess);
    assert.equal(result.stale, 0, lang);
    for (const card of plan.cards) for (const form of card.forms) for (const change of form.diff) {
      if (change.kind !== 'skill') continue;
      const pattern = new RegExp('(?<![0-9.])' + Math.round(change.to * 100) + '\\s*[%％]');
      assert.ok(pattern.test(result.value[form.id].skill.desc), lang + ' ' + form.id);
    }
  }
});
