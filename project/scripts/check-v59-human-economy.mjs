import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = path.join(root, '运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const out = path.join(root, 'reports/v59-rc3-human-playtest');
process.env.SP_WEISHU_V54 = '1';
process.env.SP_WEISHU_V57 = '1';
process.env.SP_WEISHU_V58 = '1';
const { GameData } = await import(pathToFileURL(path.join(engine, 'server/match/gamedata.js')));
const { DATA, makeMatch, checkInvariants } = await import(pathToFileURL(path.join(engine, 'test/match/harness.js')));
const { ERR } = await import(pathToFileURL(path.join(engine, 'shared/constants.js')));

const matrix = [5, 8, 11, 12, 13];
const modes = Object.keys(DATA.config.modes);
const economyByMode = Object.fromEntries(modes.map(id => {
  const gd = new GameData(DATA, id);
  const income = Array.from({length:50}, (_, index) => {
    const round = index + 1;
    const result = gd.income(round);
    assert.equal(result, Math.min(5 + round, 19), `${id} R${round}`);
    return result;
  });
  assert.deepEqual(gd.upgradePrices(), matrix);
  assert.equal(gd.refreshPrice, 1);
  return [id, income];
}));

function purchaseTwice(h) {
  return h.m.order.map(player => {
    const { playerId } = player;
    const slots = player.privateView().shop.slots.flatMap((slot,index) =>
      slot?.kind === 'chess' && !slot.sold && slot.price === 3 ? [index] : []);
    assert.ok(slots.length >= 2, `${playerId} must have at least two common offers`);
    const funds = [player.funds];
    assert.equal(funds[0], 6);
    for (const slot of slots.slice(0,2)) {
      assert.deepEqual(h.m.handle(playerId, {t:'g.buy',slot}), {ok:true});
      funds.push(player.privateView().funds);
    }
    assert.deepEqual(funds, [6,3,0]);
    assert.equal(player.round.buys, 2);
    assert.equal(player.round.spent, 6);
    return { playerId, mode:h.m.gd.modeId, band:player.bandId, funds, operators:player.hand.filter(p => p?.kind === 'chess').map(p=>p.id) };
  });
}

const roundOne = {};
for (const difficulty of ['FUNNY','NORMAL','HARD','ABYSS']) {
  const h = makeMatch({mode:'coop',difficulty,humans:4,seed:6}).start();
  try {
    h.toPrep(1);
    roundOne[difficulty] = purchaseTwice(h);
    checkInvariants(h.m);
  } finally { h.m.dispose(); }
}
const h = makeMatch({mode:'coop',difficulty:'NORMAL',humans:4,seed:6}).start();
try {
  h.toPrep(1);
  const [player, other] = h.m.order;
  const send = (t, extra) => h.m.handle(player.playerId, {t,...extra});
  const load = () => player.privateView();
  assert.equal(load().shop.upgradePrice, 5);
  const [slot] = load().shop.slots.flatMap((row,index) => row?.kind === 'chess' && row.price === 3 ? [index] : []);
  assert.deepEqual(send('g.buy',{slot}), {ok:true});
  const [piece] = player.hand.filter(p => p?.kind === 'chess');
  assert.equal(load().funds, 3);
  assert.deepEqual(send('g.sell',{uid:piece.uid}), {ok:true});
  assert.equal(load().funds, 4);
  assert.equal(send('g.levelUp').error, ERR.NO_FUNDS);
  assert.equal(load().shop.level, 1);
  assert.deepEqual(send('g.refresh'), {ok:true});
  assert.equal(load().funds, 3);
  assert.deepEqual(send('g.freeze'), {ok:true});
  assert.equal(load().funds, 3);
  assert.equal(load().shop.frozen, true);
  h.toPrep(2);
  assert.equal(load().funds, 7);
  assert.equal(load().shop.upgradePrice, 4);
  assert.deepEqual(send('g.levelUp'), {ok:true});
  assert.equal(load().funds, 3);
  assert.equal(load().shop.upgradePrice, 8);
  assert.equal(other.privateView().shop.upgradePrice, 4);
  assert.equal(other.privateView().funds, 7);

  // Isolated native cost fixture for same-round upgrades. No grant is used in the four-seat purchases.
  player.funds = 50;
  const upgrades = [{ from:1, to:2, paid:4, next:8, round:2 }];
  for (let level = 2; level <= 5; level++) {
    const before = load().funds;
    assert.equal(load().shop.upgradePrice, matrix[level-1]);
    assert.deepEqual(send('g.levelUp'), {ok:true});
    assert.equal(load().funds, before - matrix[level-1]);
    assert.equal(load().shop.upgradePrice, matrix[level] ?? 0);
    upgrades.push({ from:level, to:level+1, paid:before-load().funds, next:load().shop.upgradePrice, round:2 });
  }
  assert.equal(send('g.levelUp').error, ERR.MAX_LEVEL);
  checkInvariants(h.m);

  // Exercise the actual round and refresh hooks without waiting for empty boards to survive to R16.
  const free = (() => {
    other.endPrep();
    assert.equal(other.funds, 0);
    other.shop.freeRefreshes = 2;
    h.m.round = 15;
    other.startRound(15);
    assert.equal(other.shop.freeRefreshes, 7);
    assert.equal(other.funds, 19);
    const steps = [];
    for (let i = 0; i < 8; i++) {
      const start = other.funds;
      other.refresh();
      const cost = start - other.funds;
      assert.equal(cost, i === 7 ? 1 : 0);
      steps.push({cost,remaining:other.shop.freeRefreshes});
    }
    other.endPrep();
    other.shop.upgradePrice = 1;
    other.startRound(16);
    assert.equal(other.shop.upgradePrice, 0);
    other.startRound(17);
    assert.equal(other.shop.upgradePrice, 0);
    assert.equal(other.shop.freeRefreshes, 5);
    return {initialBase:5, initialSpecial:2, steps, nextRound:other.shop.freeRefreshes};
  })();
  fs.mkdirSync(out,{recursive:true});
  const report = {scope:'INTERNAL_PLAYTEST', modes, roundOne, approvedBasePrices:matrix,
    priorModePrices:{FUNNY:[1,1,5,8,10],NORMAL:matrix}, R2:{funds:7,price:4}, upgrades, free, formalAccepted:0};
  fs.writeFileSync(path.join(out,'economy.json'),JSON.stringify(report,null,2)+'\n');
  fs.writeFileSync(path.join(out,'economy-R1-R50.csv'),
    ['round,'+modes.join(','),...Array.from({length:50},(_,i)=>[i+1,...modes.map(id=>economyByMode[id][i])].join(','))].join('\n')+'\n');
  console.log(JSON.stringify({modes:modes.length,roundOnePlayers:Object.values(roundOne).flat().length,upgrades:upgrades.length,free}));
} finally { h.m.dispose(); }
