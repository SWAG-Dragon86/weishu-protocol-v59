import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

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
