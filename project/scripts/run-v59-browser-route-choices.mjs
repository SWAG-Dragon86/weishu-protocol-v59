import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { getData, loadData, versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { makeMatch } from '../Stronghold-Protocol/test/match/harness.js';
import { loadSSOT } from '../src/ssot.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = path.join(root, 'Stronghold-Protocol');
const pin = fs.readFileSync(path.join(engine,'.yoshu-source-revision'), 'utf8').trim();
assert.equal(pin, '55f528e9fc4872388360ee85e13eca8594856204');
const out = fs.mkdtempSync(path.join(root, 'results', 'v59-browser-route-choices-'));
const catalog = loadSSOT().routes.routes;
const marketOnly = process.argv.includes('--market-only');
const replaceMarketGear = marketOnly && process.argv.includes('--replacement');
const nativeMarket = marketOnly && process.argv.includes('--server-frames');
const requestedPort = Number(process.env.WEISHU_V59_MARKET_PORT);
const marketOperator = { base:'chess_char_3_19_a', elite:'chess_char_3_19_b',
  skill:0, module:'uniequip_003_vigil', gear:'chess_item_1_01_e_a' };
process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { Client, startRealServer } = await import('../Stronghold-Protocol/test/e2e/client.mjs');
const puppeteer = createRequire(path.join(engine, 'package.json'))('puppeteer-core');
const study = { pin, scope:marketOnly ? 'BROWSER_MARKET_TEST_FIXTURE' : 'RESEARCH_PRESET_BROWSER_CLICKS', cases:[], passed:false };

function findGroups() {
  const candidates = [];
  const regulation = loadData(versionDataDir('act3autochess@V3_1'), { expected:[] });
  for (const [edition, data] of [['default',getData()], ['regulation',regulation]]) {
    for (let seed = 20261119; seed < 20261130; seed++) {
      const h = makeMatch({ data, seed, mode:'coop', humans:4, fake:false });
      try {
        const m = h.m;
        const off = new Set([...m.disabledBonds,...m.staticInactiveBonds]);
        const routes = [];
        for (const route of catalog) {
          const bondId = m.gd.bondIds.find(id => m.gd.bond(id)?.name === route.covenant);
          if (!bondId || off.has(bondId)) continue;
          if (route.id === 'legacy_rule_021' && m.gd.bond(bondId)?.effectId !== 'bondeffect_sargon_2') continue;
          const ids = m.gd.visibleChess.filter(id => m.pool.has(id) && m.gd.chess(id).bonds.includes(bondId))
            .map(id => m.gd.goldenIdOf(id)).filter(Boolean).slice(0, 7);
          if (ids.length >= 6) routes.push({ ...route, bondId, ids,
            button:route.id === 'legacy_rule_015' ? '武道' : route.name,
            alternative:catalog.find(other => other.covenant === route.covenant && other.id !== route.id).id });
        }
        candidates.push({ edition, seed, routes });
      } finally { h.m.dispose(); }
    }
  }
  const remaining = new Set(catalog.map(route => route.id));
  const groups = [];
  while (remaining.size) {
    const next = candidates.map(candidate => ({
      ...candidate, routes:candidate.routes.filter(route => remaining.has(route.id)).slice(0, 4),
    })).sort((a,b) => b.routes.length - a.routes.length)[0];
    assert.ok(next?.routes.length, 'No browser cohort for ' + [...remaining]);
    groups.push(next);
    for (const route of next.routes) remaining.delete(route.id);
  }
  return groups;
}

const ask = (client, type, data = {}) => client.page.evaluate((type, data) =>
  globalThis.__SP__.net.request(type, data), type, data);
const wait = async (client, predicate, ...args) => {
  const handle = await client.page.waitForFunction(predicate, { timeout:30000 }, ...args);
  await handle.dispose();
};

async function verifyMarket(client) {
  const { base, elite, skill, module, gear } = marketOperator;
  const read = () => client.page.evaluate(() => globalThis.__SP__.store.get().match.private);
  const initial = await read();
  const { chess, item } = initial.shop.layout;
  const slots = [...Array.from({ length:chess }, () => ({ kind:'chess', id:base })),
    ...Array.from({ length:item }, () => ({ kind:'item', id:gear }))];
  await ask(client, 'g.test', { cmd:'shop', args:{ slots } });
  await ask(client, 'g.refresh');
  await wait(client, id => globalThis.__SP__.store.get().match.private.shop.slots[0]?.id === id, base);
  const purchases = [];
  for (let index = 0; index < 3; index++) {
    const current = await read();
    const selector = `.shopbar__cards button[data-shop-slot="${index}"]`;
    await client.click(selector);
    await client.page.waitForSelector(selector + '.is-armed');
    await client.click(selector + '.is-armed');
    await wait(client, i => globalThis.__SP__.store.get().match.private.shop.slots[i]?.sold === true, index);
    purchases.push({ slot:index, paid:current.funds - (await read()).funds });
  }
  const promoted = [...(await read()).hand, ...(await read()).temp].find(piece => piece?.id === elite);
  assert.ok(promoted?.golden);
  assert.ok(purchases.every(row => row.paid > 0));
  const tile = await client.freeTileFor(promoted.uid, { prefer:'back' });
  assert.ok(tile);
  await ask(client, 'g.move', { uid:promoted.uid, to:{ area:'board', ...tile, dir:'RIGHT' } });
  const itemSlot = slots.findIndex(row => row.kind === 'item');
  if (itemSlot >= 0) await ask(client, 'g.buy', { slot:itemSlot });
  else await ask(client, 'g.test', { cmd:'item', args:{ id:gear } });
  await wait(client, gear => {
    const view = globalThis.__SP__.store.get().match.private;
    return [...view.hand, ...view.temp].some(piece => piece?.id === gear);
  }, gear);
  const after = await read();
  let worn = [...after.hand, ...after.temp].find(piece => piece?.id === gear);
  await ask(client, 'g.equip', { itemUid:worn.uid, targetUid:promoted.uid });
  let replacement;
  if (replaceMarketGear) {
    const added = [];
    for (const id of ['chess_item_1_02_e_b', 'chess_item_2_01_e_b']) {
      await ask(client, 'g.test', { cmd:'item', args:{ id } });
      await wait(client, id => {
        const view = globalThis.__SP__.store.get().match.private;
        return [...view.hand, ...view.temp].some(piece => piece?.id === id);
      }, id);
      const view = await read();
      added.push([...view.hand, ...view.temp].find(piece => piece?.id === id));
    }
    const [shield, newItem] = added;
    await ask(client, 'g.equip', { itemUid:shield.uid, targetUid:promoted.uid });
    await ask(client, 'g.equip', { itemUid:newItem.uid, targetUid:promoted.uid, replaceUid:worn.uid });
    await wait(client, (operator, removed, first, last) => {
      const items = globalThis.__SP__.store.get().match.private.board.find(piece => piece.uid === operator)?.items ?? [];
      return items.length === 2 && !items.some(item => item.uid === removed) &&
        items.some(item => item.uid === first) && items.some(item => item.uid === last);
    }, promoted.uid, worn.uid, shield.uid, newItem.uid);
    replacement = { removed:worn.uid, kept:shield.uid, equipped:newItem.uid };
    worn = newItem;
  }
  let wolf, wolfTile;
  for (const dir of ['RIGHT','LEFT','UP','DOWN']) {
    await ask(client, 'g.move', { uid:promoted.uid, to:{ area:'board', ...tile, dir } });
    await wait(client, (uid, dir) => globalThis.__SP__.store.get().match.private.board
      .some(piece => piece.uid === uid && piece.dir === dir), promoted.uid, dir);
    const current = await read();
    wolf = [...current.hand, ...current.temp].find(piece => piece?.kind === 'token' && piece.ownerUid === promoted.uid);
    assert.ok(wolf, 'Native promotion did not expose a summon');
    wolfTile = await client.freeTileFor(wolf.uid);
    if (wolfTile) break;
  }
  assert.ok(wolfTile);
  await ask(client, 'g.move', { uid:wolf.uid, to:{ area:'board', ...wolfTile, dir:'RIGHT' } });
  const owner = (await client.st()).me;
  const persisted = (owner, base, skill, module, eliteUid, gearUid, wolfUid) => {
    const store = globalThis.__SP__?.store.get();
    const view = store?.match.private;
    if (!view || store.me.playerId !== owner) return false;
    return view.loadout[base]?.skill === skill && view.loadout[base]?.module === module &&
      view.board.some(piece => piece.uid === eliteUid && piece.golden && piece.items.some(item => item.uid === gearUid)) &&
      view.board.some(piece => piece.uid === wolfUid && piece.kind === 'token' && piece.ownerUid === eliteUid);
  };
  const params = [owner, base, skill, module, promoted.uid, worn.uid, wolf.uid];
  await wait(client, persisted, ...params);
  await client.page.reload({ waitUntil:'domcontentloaded' });
  await wait(client, persisted, ...params);
  return { owner, purchases, eliteUid:promoted.uid, equipmentUid:worn.uid, gear:worn.id, tokenUid:wolf.uid, tokenId:wolf.id, skill, module,
    confirmedAfterReconnect:true, ...(replacement ? { replacement } : {}) };
}

async function verifyMarketBattle(host, clients, market) {
  await host.page.evaluate(async () => {
    const { battleRunner } = await import('/js/battle/runner.js');
    const net = globalThis.__SP__.net;
    globalThis.__marketBattle = { specs:[], fields:[], spawns:[], nativeFrames:[] };
    net.on('b.start', message => {
      if (message.spec?.players) globalThis.__marketBattle.specs.push(message.spec);
    });
    net.on('m.field', field => globalThis.__marketBattle.fields.push(field));
    net.on('b.snap', frame => globalThis.__marketBattle.nativeFrames.push({ fieldId:frame.fieldId, units:frame.units }));
    battleRunner.on('field', field => globalThis.__marketBattle.fields.push(field));
    battleRunner.on('ev', frame => {
      for (const [type, unit] of frame.ev) {
        if (type === 'spawn' && unit?.side === 'ally') globalThis.__marketBattle.spawns.push(unit);
      }
    });
  });
  await Promise.all(clients.map(async client => {
    const view = await client.page.evaluate(() => globalThis.__SP__.store.get().match.private);
    for (const piece of view.temp.filter(Boolean)) {
      if (piece.kind === 'chess') await ask(client, 'g.sell', { uid:piece.uid });
      else if (piece.kind === 'item') await ask(client, 'g.destroy', { uid:piece.uid });
    }
    if (view.personalChoice) await ask(client, 'g.choice', { idx:0, choiceId:view.personalChoice.id });
    await ask(client, 'g.ready', { ready:true });
  }));
  await wait(host, ({ owner, eliteUid, tokenUid, tokenId, module, skill, gear }, serverFrames) => {
    const { specs, fields, spawns, nativeFrames } = globalThis.__marketBattle;
    const elite = unit => unit.uid === eliteUid && unit.ownerId === owner && unit.skillIndex === skill &&
      unit.moduleId === module && unit.items?.includes(gear);
    const token = unit => unit.kind === 'token' && unit.uid === tokenUid && unit.ownerId === owner && unit.defId === tokenId;
    if (serverFrames) return fields.some(field => {
      if (!field.live || field.prep) return false;
      const operator = field.units?.find(elite);
      const summoned = field.units?.find(token);
      return operator && summoned && nativeFrames.some(frame => frame.fieldId === field.fieldId &&
        frame.units.some(unit => unit[0] === operator.id) && frame.units.some(unit => unit[0] === summoned.id));
    });
    const spec = specs.some(spec => spec.players.some(player => player.playerId === owner &&
      player.units.some(row => row.uid === eliteUid && row.skillIndex === skill && row.moduleId === module && row.items.includes(gear)) &&
      player.units.some(row => row.uid === tokenUid && row.tokenId === tokenId && row.ownerUid === eliteUid)));
    const units = spawns.concat(fields.flatMap(field => field.live ? field.units ?? [] : []));
    return spec && units.some(token) && units.some(elite);
  }, market, nativeMarket);
  return { browserSummon:true, ...(nativeMarket?{nativeFieldAndSnapshots:true}:{nativeSpecAndBrowserSummon:true}),
    phase:(await host.st()).phase };
}

async function runGroup(group) {
  const report = { seed:group.seed, edition:group.edition, planned:group.routes.map(route => route.id), clicks:[] };
  study.cases.push(report);
  const first = group.routes[0].ids;
  const server = await startRealServer({ port:Number.isInteger(requestedPort)?requestedPort:undefined,
    env:{ SP_VERSION_DEFAULT:'act2autochess', SP_VERSIONS:'act2autochess',
    SP_WEISHU_V54:'1', SP_WEISHU_V57:'1', SP_WEISHU_V58:'1', SP_WEISHU_V59_ROUTES:'research',
    SP_TEST_MODE:'1', SP_V59_TEST_SEED:String(group.seed), SP_V59_TEST_ROUTE_BONDS:group.routes.map(r=>r.bondId).join(','),
    SP_V59_TEST_ROUTE_EDITION:group.edition, SP_ASSET_INDEX:'0', SP_STUDIO:'off', SP_COMBAT:nativeMarket?'server':'client',
  }, fast:{ startRound:1, autoPlace:true, ...(marketOnly ? { level:3 } : {}),
    kits:Array.from({length:4}, (_, seat) => seat === 0 && marketOnly ? first.slice(0,4) : group.routes[seat]?.ids ?? first) } });
  const clients = Array.from({ length:4 }, (_, seat) => new Client(puppeteer, server.base, 'Matrix' + seat,
    { prefix:'route-matrix', w:1280, h:800 }));
  try {
    const [host,...friends] = clients;
    await host.open();
    await host.enter(host.label);
    await ask(host, 'room.create', { mode:'coop', difficulty:'NORMAL', test:true });
    const { room } = await host.waitFor(state => state.room?.code, 'test room');
    for (const client of friends) {
      await client.open();
      await client.enter(client.label);
      await ask(client, 'room.join', { code:room.code, testAck:true });
      await client.waitFor(state => state.room?.code === room.code, 'joined');
      await ask(client, 'room.ready', { ready:true });
    }
    if (marketOnly) await ask(host, 'room.loadout', { entries:{ [marketOperator.base]:{
      skill:marketOperator.skill, module:marketOperator.module,
    } } });
    await ask(host, 'room.start');
    for (const client of clients) {
      await client.waitFor(state => state.phase === 'INFO_CHECK', 'briefing');
      await ask(client, 'g.infoReady');
    }
    const drafted = new Set();
    const deadline = Date.now() + 40000;
    while (drafted.size < 4) {
      const states = await Promise.all(clients.map(client => client.st()));
      if (states.every(state => ['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(state.phase))) break;
      const turn = states.findIndex(state => state.phase === 'BAND_DRAFT' && state.draft?.turn === state.me && !drafted.has(state.me));
      if (turn < 0) {
        if (Date.now() >= deadline) throw Error('No browser draft turn');
        await new Promise(resolve => setTimeout(resolve, 140));
        continue;
      }
      const client = clients[turn];
      await client.click('.dband:not(.is-taken)');
      await client.click('.draft-detail__btns .btn--primary', '确认选择');
      drafted.add(states[turn].me);
    }
    await Promise.all(clients.map(async client => {
      const state = await client.waitFor(s => ['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase), 'after draft');
      if (state.phase === 'CUSTOM_CHECK') await ask(client, 'g.diyBring', { slots:[] });
      const minimum = marketOnly && client === host ? 4 : 6;
      await client.waitFor(s => s.phase === 'PREP' && s.board >= minimum, 'native deployed fixture');
    }));
    if (marketOnly) {
      report.market = await verifyMarket(host);
      report.marketBattle = await verifyMarketBattle(host, clients, report.market);
      return;
    }
    for (const [seat, route] of group.routes.entries()) {
      const client = clients[seat];
      await wait(client, route => globalThis.__SP__.store.get().match.private.weishuEvolution.majors
        .some(row => row.major === route.covenant && row.routes.some(r => r.id === route.id && r.selectable)), route);
      await client.hookRequests();
      await client.click('.ws58-open');
      await client.click('.ws58-picks button:not(:disabled)', route.button);
      const requests = await client.requests('g.weishu.route');
      assert.equal(requests[0]?.[1]?.routeId, route.id);
      const player = (await client.st()).me;
      await Promise.all(clients.map(other => wait(other, (player, id) =>
        globalThis.__SP__.store.get().match.public.weishuEvolution.choices.some(row => row.player === player && row.id === id),
      player, route.id)));
      const refusal = await client.page.evaluate(async id => {
        try { await globalThis.__SP__.net.request('g.weishu.route', { routeId:id }); }
        catch (error) { return error.detail; }
        return null;
      }, route.alternative);
      assert.equal(refusal, 'PERMANENT_ROUTE_LOCKED');
      report.clicks.push({ route:route.id, player, synchronizedClients:4, refusal, requests });
      console.log(route.id + ' clicked and locked in four browsers');
    }
  } finally {
    if (marketOnly) {
      report.combatReadout = await clients[0]?.page?.evaluate(() => {
        const match = globalThis.__SP__?.store.get().match;
        const observed = globalThis.__marketBattle;
        return { phase:match?.public?.phase ?? null, spawns:observed?.spawns ?? [], nativeFrameCount:observed?.nativeFrames?.length??0,
          fields:observed?.fields?.map(field => ({
          fieldId:field.fieldId, tokens:field.units?.filter(unit => unit.kind === 'token'),
        })) ?? [], specs:observed?.specs?.map(spec => ({
          fieldId:spec.fieldId, players:spec.players.map(player => ({ playerId:player.playerId, units:player.units })),
        })) ?? [] };
      }).catch(() => null);
    }
    report.problems = clients.map(client => ({ label:client.label, problems:client.problems.slice(0,10) }));
    await Promise.all(clients.map(client => client.close()));
    await server.stop();
  }
}

try {
  const groups = findGroups();
  const scenarios = replaceMarketGear ? [groups[0], groups[0]] : marketOnly ? groups.slice(0,1) : groups;
  for (const group of scenarios) await runGroup(group);
  if (marketOnly) {
    assert.ok(study.cases.every(row => row.market?.confirmedAfterReconnect && row.marketBattle?.browserSummon));
  }
  else assert.equal(new Set(study.cases.flatMap(row => row.clicks.map(click => click.route))).size, catalog.length);
  study.passed = true;
} catch (error) {
  study.error = error.stack;
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(out,'report.json'), JSON.stringify(study,null,2) + '\n');
  console.log(JSON.stringify({ path:out, passed:study.passed, error:study.error }));
}
