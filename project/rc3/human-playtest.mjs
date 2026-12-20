import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const HUMAN_PLAYTEST_REVISION = 22;

export function applyHumanPlaytestEconomy(data, root) {
  const read = file => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
  const rules = read('data/rules.json').economy;
  const receipt = read('user-approval.json');
  const priceId = 'economy.shopTierUpgradeCostMatrix';
  assert.equal(receipt.decision, 'APPROVED');
  assert.equal(receipt.packageId, 'package.v59.seed-20261127.first-boss');
  assert.ok(receipt.approvedIds.includes(priceId));
  const approved = read('reports/v59-integration/pending-approval.json').decisions.find(row => row.id === priceId);
  const normal = data.config.modes.mode_multi_normal;
  const prices = normal.upgradePrices;
  assert.deepEqual(prices, [5, 8, 11, 12, 13]);
  assert.deepEqual(prices, approved.recommended);
  const income = Array.from({ length: 51 }, (_, round) => round === 0 ? 0 :
    Math.min(rules.goldPerRound.cap, rules.goldPerRound.start + (round - 1) * rules.goldPerRound.incrementPerRound));
  for (const mode of Object.values(data.config.modes)) {
    const economy = { ...mode.economy, income, incomeCap: rules.goldPerRound.cap, refreshPrice: rules.refresh,
      leftoverFundsKeptByBands: [] };
    for (const key of ['chessPrice', 'chessSell']) {
      economy[key] = Object.fromEntries(Object.entries(economy[key] ?? {}).map(([tier, {normal: ignored, ...prices}]) => [tier, prices]));
    }
    mode.economy = economy;
    mode.upgradePrices = prices;
  }
  const settings = { income, upgradePrices: prices, upgradePriceApprovalId: priceId,
    approvedPackage: receipt.packageId, freeRefreshFromRound: rules.endlessFreeRefreshFromRound };
  data.config.weishuHumanPlaytest = { ...settings,
    economyDigest: createHash('sha256').update(JSON.stringify(settings)).digest('hex') };
}

export function applyHumanAbyssDifficulty(data) {
  const shared = data.config.bossHpScale;
  for (const mode of Object.values(data.config.modes)) {
    if (mode.difficulty !== 'ABYSS') continue;
    mode.enemyScale = Object.fromEntries(Object.entries(mode.enemyScale).map(([round, scale]) => {
      const [hp, atk] = Number(round) <= 3 ? [1.1,1.1] : Number(round) <= 8 ? [1.25,1.15] : [1.5,1.2];
      return [round, { ...scale, hp:scale.hp*hp, atk:scale.atk*atk }];
    }));
    mode.bossHpScale = { ...mode.bossHpScale,
      solo:(mode.bossHpScale?.solo ?? shared.solo ?? 1)*1.5,
      coop:(mode.bossHpScale?.coop ?? shared.coop ?? 1)*1.5,
    };
    mode.weishuEndlessGrowth = { hpPerCycle:0.12, atkPerCycle:0.05 };
  }
}

export function addHumanCovenantCatalog(data, root) {
  const read = file => JSON.parse(readFileSync(path.join(root, 'data', file), 'utf8'));
  const routes = read('routes.json').routes;
  const majors = Object.fromEntries(Object.entries(data.config.weishuRC1.bonds).map(([id]) => {
    const name = data.bonds[id].name;
    return [id, { name, routes:routes.filter(route=>route.covenant===name).map(route=>route.id) }];
  }));
  const minors = Object.fromEntries(read('minor-covenants.json').minor.map(row => {
    const record = Object.values(data.bonds).find(bond => bond.name === row.name);
    return [record?.bondId ?? row.id, {
      name:row.name, mechanism:row.mechanism, disabled:row.name==='罗德岛', registered:Boolean(record),
    }];
  }));
  assert.equal(Object.keys(majors).length,11);
  assert.ok(Object.values(majors).every(major=>major.routes.length===2));
  assert.equal(Object.keys(minors).length,16);
  data.config.weishuHumanPlaytest.information = {
    majors, minors, routes:Object.fromEntries(routes.map(({id,name,mechanism})=>[id,{name,mechanism}])),
  };
}

function removeWitheredApostle(data) {
  const enemyKey = 'enemy_1321_wdarft';
  data.choices = structuredClone(data.choices);
  const { cards, bountyDrafts } = data.choices;
  const bounty = cards.bounty.find(card => card.enemyKey === enemyKey);
  assert.equal(bounty?.effectId, 'enemyeffect_10_8');
  cards.bounty = cards.bounty.filter(card => card.effectId !== bounty.effectId);
  const { rule, groups } = bountyDrafts.hunter;
  rule.cards = rule.cards.filter(id => id !== bounty.effectId);
  for (const group of groups) {
    const index = group.cards.indexOf(bounty.effectId);
    if (index < 0) continue;
    group.cards.splice(index, 1);
    group.weights.splice(index, 1);
    // 原生悬赏按同系列互斥规则补足空位，保留每组的候选总数。
    group.open = (group.open ?? 0) + 1;
  }
  delete data.effects[bounty.effectId];
  delete data.enemies[enemyKey];
}

export function applyHumanPlaytestFeedback(data, regulation) {
  removeWitheredApostle(data);
  const cardBonds = {
    // Restore the three historical covenant decisions that had drifted in playtest.
    op_001: ['lethaniaShip','soloShip'],
    op_037: ['lethaniaShip','swiftShip'],
    op_108: ['raidShip','indomShip'],
    op_009: ['iberiaShip'],
    op_044: ['skillfulShip','iberiaShip'],
    op_051: ['sargonShip'],
    op_084: ['sargonShip','skillfulShip'], // 佩佩
    // 2026-12-12: the user's 19 playtest covenant decisions, in review order.
    op_006: ['ursusShip','steadShip','indomShip'],
    op_011: ['sargonShip','soloShip'],
    op_013: ['kazimierzShip','deputShip'],
    op_034: ['siracusaShip','miraShip'],
    op_036: ['kjeragShip','swiftShip'],
    op_041: ['egirShip','steadShip','raidShip'],
    op_046: ['egirShip','steadShip'],
    op_048: ['lateranoShip','preciShip'],
    op_049: ['kjeragShip','miraShip'],
    op_060: ['sargonShip','arcaneShip'],
    op_065: ['sargonShip','indomShip'],
    op_070: ['kjeragShip','swiftShip'],
    op_086: ['kjeragShip','skillfulShip'],
    op_096: ['kazimierzShip','swiftShip'],
    op_097: ['lethaniaShip','docShip'],
    op_104: ['siracusaShip','emptyShip'],
    op_112: ['iberiaShip','swiftShip','miraShip'],
    op_115: ['egirShip','docShip'],
    op_116: ['yanShip','swiftShip'],
  };
  const regulationBondCards = new Set(['op_029', 'op_056', 'op_067']);
  const reference = new Map(Object.values(regulation.chess)
    .filter(card => card.visible && !card.isGolden && !card.isDiy)
    .map(card => [card.charId, card]));
  const passengerForms = Object.values(regulation.chess).filter(card => card.charId === 'char_472_pasngr' && card.visible && !card.isDiy);
  assert.equal(passengerForms.length, 2);
  const passengerPool = 'pool_equip_pasngr';
  const regulationPool = regulation.choices.pools[passengerPool];
  const items = Object.values(data.items);
  const equipmentIds = new Map(items.filter(item => item.regulationId).map(item => [item.regulationId, item.id]));
  // RC1 imported these gifts with raw item IDs from another season. Resolve the original named gift.
  const fixedGifts = { op_039:'乌萨斯呼吸器', op_054:'莱塔尼亚小鼓' };
  data.choices.pools[passengerPool] = {
    ...regulationPool,
    weighted: regulationPool.weighted.map(([id, weight]) => {
      const local = equipmentIds.get(id);
      assert.ok(local, id);
      return [local, weight];
    }),
  };
  const settings = data.config.weishuHumanPlaytest;
  settings.miracleRefreshChance = 0.10;
  settings.shopWeights = { investor:0.6, activeMajor:1.25, sixMembers:1.6 };
  const miracle = data.bonds.miraShip;
  const desc = '刷新调度中心时，有10%概率使本次刷新不消耗资金。整备区的【奇迹】干员也可用于激活盟约。';
  data.bonds.miraShip = { ...miracle, noStack:true, layerMilestones:[], desc, descRaw:desc,
    effectDesc:desc, effectDescRaw:desc, effectDescParams:[], buffs:[], bb:{}, baseParams:[], perStackParams:[],
    spec:{ tiers:[{need:'2 distinct (board + bench)', effect:desc}] } };
  data.effects[miracle.effectId] = { ...data.effects[miracle.effectId], desc, descRaw:desc, buffs:[], params:{} };
  const investor = data.bonds.investShip;
  const investorDesc = '场上部署1名【投资人】后，获得时类特性额外触发1次，不随层数变化。';
  data.bonds.investShip = { ...investor, countMode:'BOARD', countsHand:false,
    desc:investorDesc, descRaw:investorDesc, effectDesc:investorDesc, effectDescRaw:investorDesc,
    spec:{ ...investor.spec, tiers:[{need:'1 on board',effect:investorDesc}], formulas:{gainTraitRepeat:'2 while active'} } };
  const investorEffect = data.effects[investor.effectId];
  data.effects[investor.effectId] = { ...investorEffect, desc:investorDesc, descRaw:investorDesc };
  const majorBonds = new Set(Object.keys(data.config.weishuRC1.bonds));
  settings.fixedChessPrices = {};
  settings.fixedChessBuyPrices = {};
  for (const [id,card] of Object.entries(data.chess)) {
    const original = regulationBondCards.has(card.weishuRC1Id) ? reference.get(card.charId) : null;
    if (regulationBondCards.has(card.weishuRC1Id)) assert.equal(original?.name, card.name, card.weishuRC1Id);
    const bonds = original?.bonds ?? cardBonds[card.weishuRC1Id] ?? card.bonds ?? [];
    const ordered = [...bonds.filter(bond=>majorBonds.has(bond)), ...bonds.filter(bond=>!majorBonds.has(bond))];
    const changed = ordered.length !== (card.bonds?.length ?? 0) || ordered.some((bond,index)=>bond!==card.bonds[index]);
    if (changed) data.chess[id] = { ...card, bonds: ordered };
    if (card.weishuRC1Id === 'op_060') {
      const original = passengerForms.find(form => form.isGolden === card.isGolden);
      const garrison = regulation.garrisons[original.garrisonIds[0]];
      const garrisonId = `weishu_playtest_passenger_${card.isGolden ? 'b' : 'a'}`;
      assert.equal(garrison.bbStr.pool, passengerPool);
      data.garrisons[garrisonId] = { ...structuredClone(garrison), garrisonId, owners:[id] };
      data.chess[id] = { ...data.chess[id], garrisonIds:[garrisonId] };
    }
    const giftName = fixedGifts[card.weishuRC1Id];
    if (giftName) {
      const item = items.find(row => row.name === giftName && !row.isGolden);
      const traitId = card.garrisonIds.find(key => data.garrisons[key]?.effectKey === 'SERVER_GAIN_EQUIP');
      assert.ok(item && traitId, giftName);
      const trait = data.garrisons[traitId];
      data.garrisons[traitId] = { ...trait, bbStr:{ ...trait.bbStr, chess:item.id } };
    }
    if (card.weishuRC1Id === 'op_051') {
      data.chess[id] = { ...data.chess[id], price:1, sellPrice:1 };
      settings.fixedChessPrices[card.chessId] = 1;
    }
    if (card.weishuRC1Id === 'op_130' && !card.isGolden) {
      data.chess[id] = { ...data.chess[id], price:2 };
      settings.fixedChessBuyPrices[id] = 2;
    }
    if (card.weishuRC1Id === 'op_050') {
      for (const traitId of card.garrisonIds) {
        const trait = data.garrisons[traitId];
        if (trait.effectKey !== 'SERVER_ONCE_GOLD') continue;
        const desc = '<获得时>下个休整期额外获得1资金';
        data.garrisons[traitId] = { ...trait, desc, descRaw:desc, bb:{ ...trait.bb, count:1 } };
      }
    }
    // Keep the other part of each trait's description when 奇迹 no longer gains layers.
    for (const traitId of card.garrisonIds ?? []) {
      const trait = data.garrisons[traitId];
      if (!trait?.desc?.includes('奇迹')) continue;
      const desc = trait.desc.replace(/、奇迹\+\d+/g, '').replace(/各最多(\d+)\/\d+/, '最多$1')
        .replaceAll('/【奇迹】', '').replace(/层数\+(\d+)层数\+\d+/, '层数+$1')
        .replaceAll('【乌萨斯】【奇迹】', '【乌萨斯】');
      if (desc !== trait.desc) data.garrisons[traitId] = { ...trait, desc, descRaw:desc };
    }
  }
  // The playable catalogue must describe the same base cards the active RC3 pool uses.
  const base = Object.values(data.chess).filter(card =>
    card.weishuRC1Id && card.visible && !card.isGolden && !card.isDiy && !card.isHidden);
  for (const [id,bond] of Object.entries(data.bonds)) {
    bond.visibleMembers = base.filter(card=>card.bonds.includes(id)).map(card=>card.chessId);
    const actual = (bond.members ?? []).filter(chessId=>data.chess[chessId]?.bonds.includes(id));
    bond.members = [...new Set([...actual,...bond.visibleMembers])];
  }
  for (const mode of Object.values(data.config.modes)) {
    if (!mode.inactiveBondIds?.includes('arcaneShip')) continue;
    mode.inactiveBondIds = mode.inactiveBondIds.filter(id=>id!=='arcaneShip');
    mode.weishuPartialBondBans = ['arcaneShip'];
  }
  settings.feedbackRevision = HUMAN_PLAYTEST_REVISION;
}
