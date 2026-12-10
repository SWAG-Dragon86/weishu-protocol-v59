import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = path.join(root, 'Stronghold-Protocol');
const pin = fs.readFileSync(path.join(engine, '.yoshu-source-revision'), 'utf8').trim();
assert.equal(pin, '55f528e9fc4872388360ee85e13eca8594856204');
const envChrome = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(file => fs.existsSync(file));
assert.ok(envChrome && fs.existsSync(envChrome), 'Set CHROME_PATH to an installed browser');
process.env.CHROME_PATH = envChrome;
const { Client, startRealServer } = await import(pathToFileURL(path.join(engine, 'test/e2e/client.mjs')));
const puppeteer = createRequire(path.join(engine, 'package.json'))('puppeteer-core');
const out = fs.mkdtempSync(path.join(root, 'results', 'v59-browser-'));
const combatMode = process.env.WEISHU_V59_COMBAT_MODE ?? 'server';
const soakSeconds = Number(process.env.WEISHU_V59_SOAK_SECONDS ?? 0);
const stressMarket = process.env.WEISHU_V59_STRESS === '1';
const resultReplay = process.env.WEISHU_V59_RESULT_REPLAY === '1';
const humanPlaytest = process.argv.includes('--human-economy');
assert.ok(['server', 'client'].includes(combatMode), 'WEISHU_V59_COMBAT_MODE must be server or client');
assert.ok(Number.isSafeInteger(soakSeconds) && soakSeconds >= 0 && soakSeconds <= 1800);
assert.ok(!stressMarket || soakSeconds >= 60, 'Stress mode needs at least 60 seconds');
const resultRound = stressMarket ? 3 : 2;
const report = { schema: 'weishu.v59.coop-ui/1', pin, combatMode, passed: false, steps: [], clients: [], error: null };
let server;
const clients = [];
const waitState = (client, fn, ...args) => client.page.waitForFunction(fn, { timeout: 20000 }, ...args);
const step = (name, evidence = {}) => {
  report.steps.push({ name, ...evidence });
  console.log(name);
};

async function observeRejections(client) {
  function install() {
    window.addEventListener('unhandledrejection', event => {
      const reason = event.reason;
      const source = reason?.target?.currentSrc || reason?.target?.src || null;
      console.error('[v59 rejection]', JSON.stringify({ name:reason?.name ?? null, type:reason?.type ?? null,
        target:reason?.target?.constructor?.name ?? null, source, message:reason?.message ?? null }));
    });
  }
  await client.page.evaluateOnNewDocument(install);
  await client.page.evaluate(install);
}

async function readyRoom(client) {
  await client.click('.room-bar__right button', '准备就绪');
  await waitState(client, () => {
    const s = globalThis.__SP__.store.get();
    return s.room.seats.some(seat => seat?.playerId === s.me.playerId && seat.ready);
  });
}

async function buy(client, slot = null) {
  const before = await client.st();
  const selector = slot === null ? '.shopbar__cards .scard:not(.scard--sold):not(.is-disabled)' :
    `.shopbar__cards .scard[data-shop-slot="${slot}"]:not(.scard--sold):not(.is-disabled)`;
  await client.click(selector);
  await client.page.waitForSelector('.scard.is-armed');
  assert.equal((await client.st()).funds, before.funds);
  await client.click('.scard.is-armed');
  const after = await client.waitFor(s => s.funds < before.funds && s.hand > before.hand, 'purchase paid and delivered', 12000);
  return { player: after.me, price: before.funds - after.funds, hand: after.hand };
}

async function checkRoundOneMarket(client, index) {
  const read = () => client.page.evaluate(() => {
    const { funds, shop } = globalThis.__SP__.store.get().match.private;
    const slots = shop.slots.flatMap((slot, i) => slot?.kind === 'chess' && slot.price === 3 && !slot.sold ? [i] : []);
    return {funds, slots, price:shop.upgradePrice};
  });
  const before = await read();
  assert.equal(before.funds,6);
  assert.equal(before.price,5);
  assert.ok(before.slots.length>=2);
  if (!index) {
    await client.page.screenshot({path:path.join(out,'round-one-shop.png')});
    await client.click(`.shopbar__cards .scard[data-shop-slot="${before.slots[0]}"]`,null,{button:'right'});
    await client.page.waitForSelector('.dpanel--chess');
    await client.page.screenshot({path:path.join(out,'operator-detail.png')});
    await client.click('.dpanel__close');
    if (await client.click('.shopbar__item .scard--item',null,{button:'right',optional:true,timeout:1200})) {
      await client.page.waitForSelector('.dpanel--item');
      await client.page.screenshot({path:path.join(out,'equipment-detail.png')});
      await client.click('.dpanel__close');
    }
    await client.click('.lvcard:not(.is-disabled)');
    await client.page.waitForSelector('.lvcard.is-armed');
    await client.page.screenshot({path:path.join(out,'round-one-upgrade.png')});
    await client.page.keyboard.press('Escape');
    assert.equal((await read()).funds,6);
  }
  const records = [];
  for (const slot of before.slots.slice(0,2)) {
    records.push({...await buy(client,slot), funds:(await read()).funds});
  }
  assert.deepEqual(records.map(row=>[row.price,row.funds]),[[3,3],[3,0]]);
  step('round-one-two-ordinary-purchases',{ player:records[0].player, initial:before.funds, records });
}

async function deploy(client) {
  const [piece] = await client.handPieces('chess');
  assert.ok(piece, 'No purchased operator to deploy');
  const tile = await client.freeTileFor(piece.uid);
  assert.ok(tile, 'No legal deployment tile');
  const rendered = await waitState(client, (uid, row, col) => {
    const view = globalThis.__SP_VIEW__;
    return Boolean(view?.pieceScreenRect(uid) &&
      (view.raw?.tileScreen?.(row, col) || view.raw?.debug?.cam));
  }, piece.uid, tile.row, tile.col);
  await rendered.dispose();
  const from = await client.piecePoint(piece.uid);
  const to = await client.tilePoint(tile.row, tile.col);
  assert.ok(from && to, 'Could not locate the purchased operator or tile on screen');
  await client.drag(from, to, { retarget: () => client.tilePoint(tile.row, tile.col) });
  const wheel = await client.page.waitForSelector('.fwheel__dia', { timeout: 8000 });
  const box = await wheel.boundingBox();
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await client.drag(center, { x: center.x + box.width * 0.35, y: center.y }, { steps: 10 });
  await waitState(client, uid => globalThis.__SP__.store.get().match.private.board.some(row => row.uid === uid), piece.uid);
  const placed = (await client.boardPieces()).find(row => row.uid === piece.uid);
  assert.deepEqual([placed.row, placed.col], [tile.row, tile.col]);
  return { uid: piece.uid, row: placed.row, col: placed.col };
}

async function sell(client, uid, { shortcut = false } = {}) {
  const before = await client.st();
  const selection = await waitState(client, targetUid => {
    const view = globalThis.__SP_VIEW__;
    const rect = view?.pieceScreenRect(targetUid);
    if (!rect) return null;
    const x = rect.left + rect.width / 2;
    for (const fraction of [0.72, 0.85, 0.55, 0.95]) {
      const y = rect.top + rect.height * fraction;
      if (view.pieceAtClientPoint?.(x,y) === targetUid) return { x,y };
    }
    return null;
  },uid);
  const point = await selection.jsonValue();
  await selection.dispose();
  await client.page.mouse.click(point.x, point.y);
  const button = `.uframe[data-uid="${uid}"] .uframe__btn--sell`;
  if (shortcut) {
    await client.page.waitForSelector(button);
    await client.page.keyboard.press('KeyX');
  } else {
    await client.click(button);
  }
  const removed = await waitState(client, (soldUid,round) => {
    const { public:state,private:view } = globalThis.__SP__.store.get().match;
    return state?.round === round && view &&
      ![...view.board,...view.hand,...view.temp].some(piece => piece?.uid === soldUid);
  },uid,before.round);
  await removed.dispose();
  const after = await client.st();
  assert.ok(after.funds >= before.funds,'Successful sale cannot spend funds');
  return { uid, refund: after.funds - before.funds };
}

async function soak() {
  const start = Date.now(), samples = [], readies = [];
  const commerce = [], reconnects = [], observedRounds = new Map();
  const collectHeaps = () => Promise.all(clients.map(async client => {
    const devtools = await client.page.createCDPSession();
    try {
      await devtools.send('HeapProfiler.collectGarbage');
      return { label:client.label, bytes:(await client.page.metrics()).JSHeapUsedSize };
    } finally { await devtools.detach(); }
  }));
  const heapAfterWarmup = await collectHeaps();
  for (const client of clients) await client.page.evaluate(() => {
    globalThis.__v59SoakNet = [];
    globalThis.__SP__.net.on('status', status => globalThis.__v59SoakNet.push(status.status));
  });
  while (Date.now() - start < soakSeconds * 1000) {
    const players = await Promise.all(clients.map(async client => {
      const [state, metrics] = await Promise.all([client.st(), client.page.metrics()]);
      if (stressMarket && state.phase === 'PREP' && state.alive && !state.ready &&
          state.round !== observedRounds.get(state.me)) {
        observedRounds.set(state.me, state.round);
        const enabled = await client.exists('.shopbar__cards .scard:not(.scard--sold):not(.is-disabled)');
        if (enabled) {
          const previous = new Set((await client.handPieces('chess')).map(piece => piece.uid));
          const purchase = await buy(client);
          const fresh = (await client.handPieces('chess')).find(piece => !previous.has(piece.uid));
          assert.ok(fresh, 'No newly purchased bench operator');
          commerce.push({ round:state.round, player:state.me, purchase, sale:await sell(client,fresh.uid) });
        }
        const before = await client.page.evaluate(() => {
          const { store, net } = globalThis.__SP__;
          const priv = store.get().match.private;
          const snapshot = { funds:priv.funds, board:priv.board, hand:priv.hand, effects:priv.effects };
          globalThis.__v59FreshPrivate = false;
          const off = net.on('m.private', () => { globalThis.__v59FreshPrivate = true; off(); });
          globalThis.__v59OldSocket = net.ws;
          net.reconnectNow();
          return snapshot;
        });
        const returned = await waitState(client, (player, round) => {
          const { store, net } = globalThis.__SP__;
          const s = store.get();
          return net.ws !== globalThis.__v59OldSocket && net.ws?.readyState === WebSocket.OPEN &&
            globalThis.__v59FreshPrivate && s.me.playerId === player && s.match.public?.round === round && !!s.match.private;
        }, state.me, state.round);
        await returned.dispose();
        const after = await client.page.evaluate(() => {
          const priv = globalThis.__SP__.store.get().match.private;
          return { funds:priv.funds, board:priv.board, hand:priv.hand, effects:priv.effects };
        });
        assert.deepEqual(after, before, 'Reconnect altered private economy or board state');
        reconnects.push({ player:state.me, round:state.round, statePreserved:true });
      }
      if (state.phase === 'PREP' && state.alive && state.canReady && !state.ready) {
        const clicked = await client.click('.readybtn', null, { optional:true, timeout:1200 });
        if (clicked) readies.push({ player:state.me, round:state.round });
      }
      return { player:state.me, phase:state.phase, round:state.round, result:state.result,
        alive:state.alive, heapUsedBytes:metrics.JSHeapUsedSize, heapTotalBytes:metrics.JSHeapTotalSize };
    }));
    samples.push({ seconds:(Date.now() - start) / 1000, players });
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  const networkStates = await Promise.all(clients.map(client => client.page.evaluate(() => globalThis.__v59SoakNet)));
  const heapAtEnd = await collectHeaps();
  report.soak = { requestedSeconds:soakSeconds, observedSeconds:(Date.now() - start) / 1000, samples, readies, networkStates,
    heapAfterWarmup,heapAtEnd,
    ...(stressMarket ? { commerce, reconnects } : {}) };
  if (stressMarket) {
    assert.equal(new Set(commerce.map(row => row.player)).size, 4, 'Four seats must exercise the market');
    assert.ok(new Set(reconnects.map(row => row.round)).size >= 2, 'Need repeated reconnects in different rounds');
  }
  step('four-browser-soak-completed', { seconds:report.soak.observedSeconds, samples:samples.length });
}

async function returnToLobby(client) {
  let state = await client.st();
  let usedResult = false;
  if (state.phase && state.phase !== 'RESULT') {
    const clicked = await client.click('.gtop__exit', null, { optional:true, timeout:2500 });
    if (clicked) await client.click('.modal__actions button', '放弃模拟', { optional:true, timeout:2500 });
    state = await client.waitFor(s => !s.phase || s.phase === 'RESULT', 'left active match or received result');
  }
  if (state.phase === 'RESULT') {
    const handle = await client.page.waitForSelector('.settle__next, .settle__back', { timeout:20000 });
    await handle.dispose();
    if (await client.exists('.settle__next')) await client.click('.settle__next');
    await client.click('.settle__back');
    state = await client.waitFor(s => !s.phase, 'returned from result');
    usedResult = true;
  }
  if (state.room) {
    await client.click('.rs-exit');
    await client.click('.modal__actions button', '离开', { optional:true, timeout:1000 });
  }
  await client.waitFor(s => !s.room && !s.phase, 'returned to lobby');
  return { label:client.label, usedResult };
}

try {
  server = await startRealServer({ env: {
    SP_WEISHU_V54: '1', SP_WEISHU_V57: '1', SP_WEISHU_V58: '1', SP_WEISHU_V58_RESEARCH: '0',
    SP_ASSET_INDEX: '0', SP_STUDIO: 'off', SP_COMBAT: combatMode, ...(soakSeconds ? { SP_LOOP_SAMPLE:'1' } : {}),
  }, ...(resultReplay ? { fast:{ finishAfter:resultRound, combatSpeed:4 } } : {}) });
  clients.push(...['Host', 'GuestA', 'GuestB', 'GuestC'].map(label => new Client(puppeteer, server.base, label, {
    prefix: 'v59-coop', w: 1440, h: 900,
  })));
  const [host, ...guests] = clients;
  await host.open();
  await observeRejections(host);
  await host.enter(host.label);
  const room = await host.createCoop('险境模拟');
  step('created-room', { code: room.code });
  for (const client of guests) {
    await client.open('?room=' + room.code);
    await observeRejections(client);
    await client.enter(client.label);
    await client.waitFor(state => state.room?.code === room.code, 'joined via invite');
    await readyRoom(client);
    step('joined-ready', { player: (await client.st()).me, label: client.label });
  }
  const members = await waitState(host, () => {
    const s = globalThis.__SP__.store.get();
    const seats = (s.room?.seats ?? []).filter(x => x?.playerId);
    return seats.length === 4 && seats.filter(seat => seat.playerId !== s.me.playerId).every(seat => seat.ready);
  });
  await members.dispose();
  const reconnect = guests.at(-1);
  const former = (await reconnect.st()).me;
  await reconnect.page.reload({ waitUntil: 'domcontentloaded' });
  await waitState(reconnect, (player, code) => {
    const s = globalThis.__SP__?.store.get();
    return s?.me.playerId === player && s.room?.code === code
      && s.room.seats.some(seat => seat?.playerId === player && seat.ready);
  }, former, room.code);
  step('reloaded-retained-seat-and-ready', { player: former });
  await host.click('.room-bar__right button', '开始模拟');
  for (const client of clients) {
    await client.waitFor(state => state.phase === 'INFO_CHECK', 'shared briefing', 20000);
    await client.click('.brief__foot .btn--primary', '准备就绪');
  }
  step('server-started-four-player-match');
  const picked = new Set();
  for (let i = 0; i < clients.length; i++) {
    let current;
    const until = Date.now() + 25000;
    while (!current && Date.now() < until) {
      for (const client of clients) {
        const state = await client.st();
        if (state.phase === 'BAND_DRAFT' && state.draft?.turn === state.me && !picked.has(state.me)) {
          current = { client, player: state.me };
          break;
        }
      }
      if (!current) await new Promise(resolve => setTimeout(resolve, 150));
    }
    assert.ok(current, 'No on-turn browser for strategy pick');
    await current.client.click('.dband:not(.is-taken)');
    await current.client.click('.draft-detail__btns .btn--primary', '确认选择');
    picked.add(current.player);
  }
  await Promise.all(clients.map(client => client.waitFor(state => state.phase === 'PREP' && state.round === 1, 'round one prep')));
  step('all-four-chose-and-entered-prep');
  await host.click('.ws58-open');
  const text = await host.page.$eval('.ws58-panel', panel => panel.textContent);
  assert.match(text, /200层/);
  assert.equal(await host.page.$$eval('.ws58-picks button', buttons => buttons.filter(button => !button.disabled).length), 0);
  await host.click('.ws58-panel [aria-label="关闭"]');
  step('opened-route-panel-locked-at-round-one');
  if (humanPlaytest) {
    const coverReady = await host.page.evaluate(() => {
      const ready = document.querySelector('.readybtn')?.getBoundingClientRect();
      if (!ready) return true;
      return ['.weishu-info-button','.ws58-routes button.ws58-open'].some(selector => {
        const button = document.querySelector(selector)?.getBoundingClientRect();
        return button && button.left < ready.right && button.right > ready.left &&
          button.top < ready.bottom && button.bottom > ready.top;
      });
    });
    assert.equal(coverReady,false,'Covenant controls must leave the Ready button clear');
    await host.click('.weishu-info-button');
    await host.page.waitForSelector('.weishu-info-panel');
    assert.equal(await host.page.$$eval('.weishu-info-panel option',options=>options.length),27);
    const routeCount = await host.page.evaluate(async () =>
      Object.keys((await import('/js/data.js')).data.get('config').weishuHumanPlaytest.information.routes).length);
    assert.equal(routeCount,22);
    const routeDetails = await host.page.evaluate(async () => {
      const { data } = await import('/js/data.js');
      const { routeNumberAt } = await import('/js/human-covenant-info.js');
      const config = data.get('config');
      const shatter = config.weishuRC1.routes.legacy_rule_017;
      return {at200:routeNumberAt(shatter,200),at300:routeNumberAt(shatter,300),after300:shatter.perLayer};
    });
    assert.deepEqual(routeDetails,{at200:38,at300:88,after300:0.27});
    step('shatter-ui-reads-compiled-values',routeDetails);
    await host.page.screenshot({path:path.join(out,'covenant-info.png')});
    await host.click('.weishu-info-panel [aria-label="关闭盟约详情"]');
    await Promise.all(clients.map(checkRoundOneMarket));
  }

  await Promise.all(clients.map(async client => {
    if (!humanPlaytest) step('bought-from-shop', await buy(client));
    step('deployed-from-hand', { player: (await client.st()).me, ...await deploy(client) });
    if (client === host) {
      const [sold] = await (humanPlaytest ? host.handPieces('chess') : host.boardPieces());
      const sale = await sell(host, sold.uid, {shortcut:humanPlaytest});
      if (humanPlaytest) assert.equal(sale.refund,1);
      step('sold-operator', { player: (await host.st()).me, ...sale });
      const beforeRefresh = await host.st();
      const freeBefore = await host.page.evaluate(() => globalThis.__SP__.store.get().match.private.shop.freeRefreshes ?? 0);
      await host.click('.shopbar .toolbtn--amber:not(:disabled)');
      const refresh = await waitState(host,(funds,free) => {
        const view = globalThis.__SP__.store.get().match.private;
        return free > 0 ? view.shop.freeRefreshes < free : view.funds < funds;
      },beforeRefresh.funds,freeBefore);
      await refresh.dispose();
      step(freeBefore > 0 ? 'free-refresh' : 'paid-refresh',{ player:beforeRefresh.me });
    }
    await client.click('.readybtn');
    await client.waitFor(state => state.ready || state.phase !== 'PREP', 'round ready');
  }));
  await Promise.all(clients.map(client => client.waitFor(state => state.phase === 'PREP' && state.round === 2, 'native battle settled into round two', 90000)));
  step('native-battle-settled-into-round-two');
  const r2Funds = humanPlaytest ? (await reconnect.st()).funds : null;
  await reconnect.page.reload({ waitUntil: 'domcontentloaded' });
  await waitState(reconnect, (player, code) => {
    const s = globalThis.__SP__?.store.get();
    return s?.me.playerId === player && s.room?.code === code && s.match.public?.round === 2;
  }, former, room.code);
  if (humanPlaytest) {
    await reconnect.waitFor(s=>s.funds===r2Funds,'round-two funds after reconnect');
    assert.equal(r2Funds,7);
    step('round-two-funds-reconnected',{ funds:r2Funds });
  }
  step('reconnected-during-match', { player: former, round: 2 });
  if (soakSeconds) await soak();
  if (resultReplay) {
    await Promise.all(clients.map(async client => {
      const state = await client.st();
      if (state.phase === 'PREP' && state.round === resultRound && state.alive && !state.ready) {
        await client.click('.readybtn', null, { optional:true, timeout:1200 });
      }
      await client.waitFor(s => s.round === resultRound && s.phase === 'RESULT' && s.result, 'native settlement', 90000);
    }));
    step('all-four-received-settlement', { round:resultRound, fixture:true });
    if (humanPlaytest) await host.page.screenshot({path:path.join(out,'settlement.png')});
  }
  const exits = [];
  for (const client of [...guests, host]) exits.push(await returnToLobby(client));
  if (resultReplay) assert.ok(exits.every(row => row.usedResult));
  step('all-four-returned-to-lobby', { exits });
  const newRoom = await host.createCoop();
  await Promise.all(guests.map(async client => {
    await client.page.goto(server.base + '/?room=' + newRoom.code, { waitUntil: 'domcontentloaded' });
    await waitState(client, code => globalThis.__SP__?.store.get().room?.code === code, newRoom.code);
    await readyRoom(client);
  }));
  await host.click('.room-bar__right button', '开始模拟');
  await Promise.all(clients.map(client => client.waitFor(state =>
    state.room?.code === newRoom.code && state.phase === 'INFO_CHECK', 'second match briefing')));
  step('started-a-second-four-player-match', { code: newRoom.code });
  assert.ok(clients.every(client => !client.problems.some(problem =>
    problem.includes('[v59 rejection]') && problem.includes('/sprite_shadow.png'))), 'Missing shadow rejected outside the asset loader');
  report.passed = true;
} catch (error) {
  report.error = error.stack;
  console.error(error);
} finally {
  for (const client of clients) {
    const state = client.page ? await client.st().catch(() => null) : null;
    report.clients.push({ label: client.label, state, problems: client.problems });
  }
  await Promise.all(clients.map(client => client.close()));
  await server?.stop();
  report.serverLog = server?.logs ?? [];
  report.bundledGameAssetsFound = fs.existsSync(path.join(engine, 'public', 'assets'));
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(out);
}
if (!report.passed) process.exitCode = 1;
