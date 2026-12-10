import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { UF } from '../Stronghold-Protocol/shared/constants.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = path.join(root, 'Stronghold-Protocol');
const pin = fs.readFileSync(path.join(engine, '.yoshu-source-revision'), 'utf8').trim();
assert.equal(pin, '55f528e9fc4872388360ee85e13eca8594856204');
process.env.CHROME_PATH ||= [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(file => fs.existsSync(file)) ?? '';
assert.ok(fs.existsSync(process.env.CHROME_PATH));
const { Client, startRealServer } = await import('../Stronghold-Protocol/test/e2e/client.mjs');
const puppeteer = createRequire(path.join(engine, 'package.json'))('puppeteer-core');
const out = fs.mkdtempSync(path.join(root, 'results', 'v59-final-browser-'));
const closingRoutes = process.argv.includes('--closing-routes');
const snapshotStates = process.argv.includes('--snapshot-states');
const mixedRoutes = process.argv.includes('--mixed-routes');
const humanInfo = process.argv.includes('--human-info');
const playtestBossFlow = process.argv.includes('--playtest-boss-flow');
const snapshotLayers = Number(process.env.WEISHU_V59_BROWSER_LAYERS ?? 1001);
assert.ok(Number.isSafeInteger(snapshotLayers) && snapshotLayers >= 200);
const report = { pin, status:'RESEARCH_PRESET_BROWSER', seed:closingRoutes ? 20261120 : 20261126,
  scenario:mixedRoutes?'same-covenant-different-routes':closingRoutes ? 'victoria-ursus' : snapshotStates ? 'native-combat-reconnect' : 'kjerag',
  ...(snapshotStates ? { snapshotLayers } : {}),
  steps:[], accepted:false, passed:false };
const clients = [];
let server;
const choice = 'legacy_rule_016';
const wait = (client, predicate, ...args) =>
  client.page.waitForFunction(predicate, { timeout:20000 }, ...args).then(value => value.dispose());
const request = (client, type, fields = {}) =>
  client.page.evaluate((type, fields) => globalThis.__SP__.net.request(type, fields), type, fields);
const step = (name, details = {}) => { report.steps.push({ name, ...details }); console.log(name); };

async function enterRound() {
  await Promise.all(clients.map(async client => {
    await client.waitFor(state => state.phase === 'INFO_CHECK', 'shared briefing', 20000);
    await request(client, 'g.infoReady');
  }));
  const drafted = new Set();
  while (drafted.size < 4) {
    const states = await Promise.all(clients.map(client => client.st()));
    if (states.every(state => state.phase === 'PREP')) break;
    const onTurn = states.findIndex(state => state.phase === 'BAND_DRAFT' && state.draft?.turn === state.me && !drafted.has(state.me));
    if (onTurn < 0) {
      await new Promise(resolve => setTimeout(resolve, 120));
      if (report.draftDeadline < Date.now()) throw Error('Timed out waiting for a draft turn');
      continue;
    }
    const client = clients[onTurn];
    await client.click('.dband:not(.is-taken)');
    await client.click('.draft-detail__btns .btn--primary', '确认选择');
    drafted.add(states[onTurn].me);
  }
  if (closingRoutes) {
    await Promise.all(clients.map(async client => {
      const state = await client.waitFor(s => ['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase), 'choose regulation squad');
      if (state.phase === 'CUSTOM_CHECK') await request(client, 'g.diyBring', { slots:[] });
    }));
  }
  await Promise.all(clients.map(c => c.waitFor(s => s.phase === 'PREP' && s.board >= (snapshotStates ? 3 : 6), 'test board', 20000)));
}

async function joinRoom(host, guests) {
  await request(host, 'room.create', { mode:'coop', difficulty:'NORMAL', test:true });
  const { room } = await host.waitFor(s => Boolean(s.room?.code), 'test room');
  for (const guest of guests) {
    if (!guest.page) {
      await guest.open();
      await guest.enter(guest.label);
    }
    await request(guest, 'room.join', { code:room.code, testAck:true });
    await guest.waitFor(s => s.room?.code === room.code, 'joined test room');
    await request(guest, 'room.ready', { ready:true });
  }
  if (snapshotStates) {
    await Promise.all(clients.map(client => request(client,'room.loadout',{ entries:{
      chess_char_5_01_a:{ skill:2,module:'uniequip_003_excu2' },
      chess_char_3_19_a:{ skill:0,module:'uniequip_002_vigil' },
    } })));
  }
  await request(host, 'room.start');
  return room.code;
}

function trackNativeFrames() {
  const register = () => {
    const app = globalThis.__SP__;
    if (!app?.net || globalThis.__nativeSnapshots) return;
    const state = globalThis.__nativeSnapshots = { frames:[], fields:[], spawns:{} };
    const awaitingInitialSnapshot = new Set();
    app.net.on('m.field', field => {
      if (field.units?.length) state.fields.push({ fieldId:field.fieldId, units:field.units });
      awaitingInitialSnapshot.add(field.fieldId);
    });
    app.net.on('b.ev', frame => {
      for (const event of frame.ev ?? []) {
        if (event[0] !== 'spawn') continue;
        (state.spawns[frame.fieldId] ??= {})[event[1].id] = event[1];
      }
    });
    app.net.on('b.snap', frame => {
      state.frames.push({ initial:awaitingInitialSnapshot.delete(frame.fieldId),
        gt:frame.gt, fieldId:frame.fieldId, units:frame.units, ammo:frame.ammo ?? [],
        wolves:frame.wolves ?? [], layers:frame.layers ?? [], boss:frame.boss });
      if (state.frames.length > 800) state.frames.shift();
    });
  };
  if (globalThis.__SP__?.net) register();
  else {
    const timer = setInterval(() => {
      if (!globalThis.__SP__?.net) return;
      clearInterval(timer);
      register();
    },10);
  }
}

async function checkCombatStateReconnect() {
  for (const [index,client] of clients.entries()) {
    await client.page.evaluate(trackNativeFrames);
    await client.page.evaluateOnNewDocument(trackNativeFrames);
    const pending = await client.handPieces('chess');
    for (const piece of pending) {
      const tile = await client.freeTileFor(piece.uid);
      if (!tile) continue;
      await request(client,'g.move',{ uid:piece.uid,to:{ area:'board',...tile,dir:'RIGHT' } });
    }
    if (index % 2 === 0) {
      await wait(client, layers => globalThis.__SP__.store.get().match.private.weishuEvolution.majors
        .some(row => row.major === '拉特兰' && row.layers === layers && row.eligibility?.eligible),snapshotLayers);
      await client.click('.ws58-open');
      await wait(client, () => [...document.querySelectorAll('.ws58-picks button')]
        .some(button => !button.disabled && button.textContent.includes('炽天弹幕')));
      await client.click('.ws58-picks button','炽天弹幕');
      await wait(client,layers => globalThis.__SP__?.store.get().match.private?.weishuEvolution?.majors
        .some(row => row.major === '拉特兰' && row.layers >= layers && row.chosen?.id === 'legacy_rule_012'),snapshotLayers);
    } else {
      const wolf = await client.page.evaluate(() => {
        const view = globalThis.__SP__.store.get().match.private;
        return [...view.hand,...view.temp].find(piece => piece?.kind === 'token' && /vigil_wolf/.test(piece.id));
      });
      assert.ok(wolf,'Native pack must be present in the deployment hand');
      const tile = await client.freeTileFor(wolf.uid);
      assert.ok(tile,'Native wolf placement');
      await request(client,'g.move',{ uid:wolf.uid,to:{ area:'board',...tile,dir:'RIGHT' } });
    }
  }
  await readyAll();
  const hasState = mask => globalThis.__nativeSnapshots?.frames.some(frame =>
    frame.boss?.hp < frame.boss?.max && frame.ammo.length && frame.wolves.length && frame.layers.length &&
    frame.units.some(unit => (unit[7] & mask) !== 0));
  await Promise.all(clients.map(client => client.page.waitForFunction(hasState,{ timeout:65000 },UF.SHIELD)
    .then(value=>value.dispose())));
  const moduleId='uniequip_003_excu2', operatorId='chess_char_5_01_b';
  // Server-run fields announce starting units with spawn events. m.field is sent when
  // the player requests a view or reconnects and can omit units already defeated.
  const prepared = new Map();
  for (const client of clients) {
    const sightings = await client.page.evaluate((operatorId,moduleId) => {
      const trace = globalThis.__nativeSnapshots;
      return [...trace.fields.map(field=>[field.fieldId,field.units]),
        ...Object.entries(trace.spawns).map(([id,units])=>[id,Object.values(units)])]
        .flatMap(([id,units])=>units
          .filter(unit=>unit.defId===operatorId&&unit.moduleId===moduleId&&unit.skillIndex===2&&unit.ammoSkill===true)
          .map(unit=>[id,unit]));
    },operatorId,moduleId);
    for (const [field,unit] of sightings) {
      if (!prepared.has(field)) prepared.set(field,new Map());
      prepared.get(field).set(unit.id,unit);
    }
  }
  const levels = [];
  for (const [index,client] of clients.entries()) {
    const witness = clients[index ^ 1];
    await client.page.reload({ waitUntil:'domcontentloaded' });
    await wait(client,hasState,UF.SHIELD);
    if (index % 2 === 0) {
      await wait(client,layers => globalThis.__SP__?.store.get().match.private?.weishuEvolution?.majors
        .some(row => row.major === '拉特兰' && row.layers >= layers && row.chosen?.id === 'legacy_rule_012'),snapshotLayers);
    }
    let matched;
    // m.field is followed by a private snapshot. The other Boss field may already have
    // changed the shared HP at the same game time, so compare only broadcast frames.
    for (let attempt = 0; !matched && attempt < 50; attempt++) {
      const sample = await client.page.evaluate(mask => globalThis.__nativeSnapshots.frames.filter(frame =>
        !frame.initial && frame.ammo.length && frame.wolves.length && frame.layers.length && frame.boss?.hp < frame.boss?.max &&
        frame.units.some(unit => (unit[7] & mask) !== 0)).slice(-24),UF.SHIELD);
      const keys = sample.map(row => ({ gt:row.gt,fieldId:row.fieldId }));
      const expected = await witness.page.evaluate(keys => globalThis.__nativeSnapshots.frames.filter(frame =>
        !frame.initial && keys.some(other => other.gt === frame.gt && other.fieldId === frame.fieldId)),keys);
      for (const frame of expected) {
        const actual = sample.find(row => row.gt === frame.gt && row.fieldId === frame.fieldId);
        assert.deepEqual(actual,frame);
        matched = frame;
        break;
      }
      if (!matched) await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.ok(matched,'No shared server broadcast after reconnect to seat ' + index);
    const units = await client.page.evaluate(fieldId => globalThis.__nativeSnapshots.fields.findLast(field =>
      field.fieldId === fieldId)?.units ?? [],matched.fieldId);
    const before=prepared.get(matched.fieldId);
    assert.ok(before?.size,'No server spawn or field metadata for the selected module in ' + matched.fieldId);
    const restored=units.filter(row=>before.has(row.id));
    for (const unit of restored) assert.deepEqual(
      [unit.defId,unit.moduleId,unit.skillIndex,unit.ammoSkill],[operatorId,moduleId,2,true]);
    for (const [id] of matched.ammo) {
      if (before.has(id)) assert.ok(restored.some(unit=>unit.id===id),'Active ammo operator lost module metadata');
    }
    assert.ok(units.some(unit => unit.kind === 'token' && unit.ownerCharId === 'char_427_vigil'));
    levels.push({ client:index, frame:matched, module:restored[0]??null, preReconnectModules:[...before.values()] });
    step('reconnected-seat-' + index,{ field:matched.fieldId,gameTime:matched.gt });
  }
  assert.equal(new Set(levels.map(sample => sample.frame.boss.max)).size,1);
  assert.deepEqual(new Set(levels.filter(sample=>sample.module).map(sample=>sample.frame.fieldId)),
    new Set(levels.map(sample=>sample.frame.fieldId)),'Verify the chosen module after reconnect in each Boss field');
  step('four-combat-reconnects-recovered-ammo-shield-wolf-module-and-shared-pool',{ levels });
}

async function checkMixedRouteReconnect() {
  const choices=[
    {id:'legacy_rule_012',name:'炽天弹幕'},
    {id:'legacy_rule_013',name:'终末狙击'},
  ];
  const roomSeats=[];
  for(const [index,client] of clients.entries()){
    const choice=choices[index%2];
    await client.page.evaluate(trackNativeFrames);
    await client.page.evaluateOnNewDocument(trackNativeFrames);
    for(const piece of await client.handPieces('chess')){
      const tile=await client.freeTileFor(piece.uid);
      if(tile)await request(client,'g.move',{uid:piece.uid,to:{area:'board',...tile,dir:'RIGHT'}});
    }
    await wait(client,()=>globalThis.__SP__.store.get().match.private.weishuEvolution.majors
      .some(row=>row.major==='拉特兰'&&row.eligibility?.eligible));
    await client.click('.ws58-open');
    if (humanInfo && index===0) {
      await client.page.waitForSelector('.ws58-panel [data-route-detail="legacy_rule_012"]');
      await client.page.$eval('.ws58-panel details',details=>{details.open=true;});
      await client.page.screenshot({path:path.join(out,'evolution-choice.png')});
    }
    await client.click('.ws58-picks button',choice.name);
    await wait(client,id=>globalThis.__SP__.store.get().match.private.weishuEvolution.majors
      .some(row=>row.major==='拉特兰'&&row.chosen?.id===id),choice.id);
    roomSeats.push({player:(await client.st()).me,choice:choice.id});
  }
  if (humanInfo) {
    const [host] = clients;
    const openInfo = async (player, choice, name) => {
      await wait(host, id=>document.querySelector('.weishu-covenant-info')?.dataset.infoOwner===id,player);
      await host.click('.weishu-info-button');
      await host.page.select('.weishu-info-panel select','lateranoShip');
      const snapshot = await host.page.$eval('.weishu-info-panel',panel=>({
        title:panel.querySelector('.ws58-heading strong').textContent,
        chosen:[...panel.querySelectorAll('details[open]')].map(row=>row.dataset.evolutionCard),
        layers:Number(panel.querySelector('[data-permanent]').dataset.permanent),
      }));
      assert.match(snapshot.title,new RegExp(name));
      assert.deepEqual(snapshot.chosen,[choice]);
      const permanent = await host.page.evaluate(id=>globalThis.__SP__.store.get().match.public
        .weishuEvolution.permanentLayers[id].lateranoShip,player);
      assert.equal(snapshot.layers,permanent);
      return snapshot;
    };
    await host.click('.ws58-panel [aria-label="关闭"]',null,{optional:true,timeout:1200});
    const own = await openInfo(roomSeats[0].player,roomSeats[0].choice,'我的盟约');
    await host.page.screenshot({path:path.join(out,'evolution-selected.png')});
    const guestSelector = await host.page.$$eval('.team__row', rows =>
      rows.findIndex(row=>row.querySelector('.team__name')?.textContent==='RouteB'));
    assert.ok(guestSelector>=0);
    await host.click('.team__row .team__btn',null,{nth:guestSelector});
    await host.click('.team__row.is-open .team__ob',null,{optional:true,timeout:1200});
    const watched = await openInfo(roomSeats[1].player,roomSeats[1].choice,'RouteB');
    assert.equal(await host.page.$('.ws58-routes button.ws58-open'),null,'Spectating cannot open personal route controls');
    await host.page.screenshot({path:path.join(out,'evolution-watched.png')});
    await host.click('.team__row.is-self .team__btn');
    await wait(host,id=>document.querySelector('.weishu-covenant-info')?.dataset.infoOwner===id,roomSeats[0].player);
    step('same-bond-different-evolutions-on-screen',{ own,watched });
  }
  await readyAll();
  const hasBoss=()=>globalThis.__nativeSnapshots?.frames.some(f=>f.boss?.hp<f.boss?.max);
  await Promise.all(clients.map(client=>wait(client,hasBoss)));
  if (humanInfo) await clients[0].page.screenshot({path:path.join(out,'boss.png')});
  for(const [index,client] of clients.entries()){
    const seat=roomSeats[index];
    await client.page.reload({waitUntil:'domcontentloaded'});
    await wait(client,({player,choice})=>{
      const data=globalThis.__SP__?.store.get();
      return data?.match.private?.weishuEvolution?.majors.some(row=>row.major==='拉特兰'&&row.chosen?.id===choice)&&
        data.me?.playerId===player;
    },seat);
    await wait(client,hasBoss);
    const frame=await client.page.evaluate(()=>globalThis.__nativeSnapshots.frames.find(f=>f.boss?.hp<f.boss?.max));
    assert.ok(frame.boss.hp>=0&&frame.boss.hp<frame.boss.max);
    step('same-covenant-route-recovered',{...seat,fieldId:frame.fieldId,boss:frame.boss});
  }
  assert.equal(new Set(roomSeats.map(r=>r.player)).size,4);
  step('two-laterano-choices-separated-after-four-reconnects',{roomSeats});
  if(playtestBossFlow){
    const finished=await Promise.all(clients.map(client=>client.waitFor(state=>
      state.result||(state.phase==='PREP'&&state.round>=15),'native Boss settlement or endless',100000)));
    const endless=finished.every(state=>state.phase==='PREP'&&state.round>=15);
    assert.ok(endless||finished.every(state=>state.result));
    step('four-browsers-observed-native-boss-outcome',{endless,seats:finished.map(state=>({
      player:state.me,phase:state.phase,round:state.round,alive:state.alive,result:state.result,
    }))});
  }
}

async function readyAll() {
  await Promise.all(clients.map(async client => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const state = await client.page.evaluate(() => globalThis.__SP__.store.get().match.private);
      if (state.canReady) break;
      if (state.personalChoice) {
        await request(client, 'g.choice', { idx:0, choiceId:state.personalChoice.id });
        continue;
      }
      const extra = (state.temp ?? []).find(piece => piece?.kind === 'item' || piece?.kind === 'chess');
      assert.ok(extra, JSON.stringify({ stash:state.stashCount, temp:state.temp, commands:state.commandDrafts }));
      await request(client, extra.kind === 'item' ? 'g.destroy' : 'g.sell', { uid:extra.uid });
      await wait(client, uid => !globalThis.__SP__.store.get().match.private.temp.some(piece => piece?.uid === uid), extra.uid);
    }
    await request(client, 'g.ready', { ready:true });
  }));
}

async function checkClosingRoutes() {
  const routes = [
    { id:'legacy_rule_019', name:'帝国军团', alternative:'legacy_rule_018', bond:'victoriaShip', major:'维多利亚' },
    { id:'legacy_rule_033', name:'皇帝国度', alternative:'legacy_rule_032', bond:'ursusShip', major:'乌萨斯' },
  ];
  for (let seat = 0; seat < routes.length; seat++) {
    const client = clients[seat], route = routes[seat];
    route.owner = (await client.st()).me;
    await wait(client, major => globalThis.__SP__.store.get().match.private?.weishuEvolution?.majors
      .some(row => row.major === major && row.layers === 1001 && row.eligibility?.eligible), route.major);
    const readGear = client => client.page.evaluate(() => {
      const view = globalThis.__SP__.store.get().match.private;
      return [...view.hand, ...(view.temp ?? [])].find(item => item?.id === 'chess_item_1_01_e_a');
    });
    const gear = await readGear(client);
    const board = await client.boardPieces();
    const preferred = seat === 0 ? 'chess_char_3_15_b' : 'chess_char_2_21_b';
    const holder = board.find(piece => piece.id === preferred) ?? board[0];
    assert.ok(gear && holder);
    route.gear = gear.uid;
    route.holder = holder.uid;
    await request(client, 'g.equip', { itemUid:gear.uid, targetUid:holder.uid });
    await client.hookRequests();
    await client.click('.ws58-open');
    await wait(client, name => [...document.querySelectorAll('.ws58-picks button')]
      .some(b => !b.disabled && b.textContent.includes(name)), route.name);
    await client.click('.ws58-picks button', route.name);
    assert.deepEqual(await client.requests('g.weishu.route'), [['g.weishu.route',{ routeId:route.id }]]);
    const refusal = await client.page.evaluate(async routeId => {
      try { await globalThis.__SP__.net.request('g.weishu.route', { routeId }); }
      catch (error) { return { code:error.code, detail:error.detail }; }
      return null;
    }, route.alternative);
    assert.deepEqual(refusal, { code:'BAD_TARGET', detail:'PERMANENT_ROUTE_LOCKED' });
  }
  await Promise.all(clients.map(client => wait(client, routes => routes.every(route =>
    globalThis.__SP__.store.get().match.public?.weishuEvolution?.choices
      .some(row => row.player === route.owner && row.id === route.id)), routes)));
  step('both-route-buttons-clicked-and-locks-synced', { routes });
  for (const client of clients) await client.page.evaluate(() => {
    globalThis.__routeBoss = [];
    globalThis.__routeFrames = [];
    const net = globalThis.__SP__.net;
    net.on('b.pool', msg => globalThis.__routeBoss.push([msg.hp, msg.max]));
    net.on('b.snap', msg => {
      if (msg.boss) globalThis.__routeBoss.push([msg.boss.hp, msg.boss.max]);
      if (msg.weishuResearch) {
        globalThis.__routeFrames.push({ gt:msg.gt, fieldId:msg.fieldId, boss:msg.boss,
          units:msg.units, ammo:msg.ammo ?? [], wolves:msg.wolves ?? [],
          bondTimers:msg.bondTimers ?? [], ...msg.weishuResearch });
        if (globalThis.__routeFrames.length > 700) globalThis.__routeFrames.shift();
      }
    });
  });
  await readyAll();
  step('four-browsers-ready');
  const [host, ursus] = clients;
  const heapBefore = (await host.page.metrics()).JSHeapUsedSize;
  const readField = client => client.page.evaluate(() => {
    const row = document.querySelector('[aria-label="研究进化战斗状态"]');
    const cannon = row?.querySelector('.ws59-cannon');
    const country = row?.querySelector('.ws59-country');
    return { gt:Number(row?.dataset.gt), cannon:cannon ? { ...cannon.dataset } : null,
      country:country ? { ...country.dataset } : null };
  });
  await Promise.all([host, ursus].map(client => client.page.waitForFunction(() => {
    const cannon = document.querySelector('.ws59-cannon');
    const country = document.querySelector('.ws59-country');
    return Number(cannon?.dataset.shots) > 0 && Number(country?.dataset.remaining) > 4;
  }, { timeout:50000 }).then(value => value.dispose())));
  const before = await readField(host);
  step('native-cannon-fired-and-country-appeared-on-browser', { before });
  await Promise.all(clients.map(client => wait(client, () => globalThis.__routeBoss.some(([hp,max]) => hp < max))));
  const pools = await Promise.all(clients.map(client => client.page.evaluate(() => globalThis.__routeBoss)));
  assert.equal(new Set(pools.flat().map(([,max]) => max)).size, 1);
  assert.ok(pools.every(pool => pool.some(([hp,max]) => hp < max)));

  await host.page.evaluateOnNewDocument(() => {
    const timer = setInterval(() => {
      const net = globalThis.__SP__?.net;
      if (!net) return;
      clearInterval(timer);
      globalThis.__reconnectedUnitFrames = [];
      const awaitingInitialSnapshot = new Set();
      net.on('m.field', field => awaitingInitialSnapshot.add(field.fieldId));
      net.on('b.snap', msg => {
        const initial=awaitingInitialSnapshot.delete(msg.fieldId);
        if (msg.boss) globalThis.__reconnectedPool = { gt:msg.gt, boss:msg.boss };
        if (msg.weishuResearch&&!initial) {
          globalThis.__reconnectedUnitFrames.push({ gt:msg.gt, fieldId:msg.fieldId, units:msg.units,
            ammo:msg.ammo ?? [], wolves:msg.wolves ?? [], bondTimers:msg.bondTimers ?? [] });
          if (globalThis.__reconnectedUnitFrames.length > 200) globalThis.__reconnectedUnitFrames.shift();
        }
      });
    }, 30);
  });
  await host.page.reload({ waitUntil:'domcontentloaded' });
  await wait(host, (route, before) => {
    const st = globalThis.__SP__?.store.get();
    const state = st?.match.private;
    const pick = state?.weishuEvolution?.majors.find(m => m.major === route.major);
    const cannon = document.querySelector('.ws59-cannon');
    const country = document.querySelector('.ws59-country');
    return st?.me.playerId === route.owner && pick?.chosen?.id === route.id && pick.layers >= 1001 &&
      state.board.some(piece => piece.uid === route.holder && piece.items.some(item => item.uid === route.gear)) &&
      Number(cannon?.dataset.shots) >= Number(before.cannon.shots) &&
      Number(country?.dataset.remaining) > 0;
  }, routes[0], before);
  const after = await readField(host);
  await wait(ursus, gt => globalThis.__routeFrames.some(frame => frame.gt === gt), after.gt);
  const witness = await ursus.page.evaluate(gt => globalThis.__routeFrames.find(frame => frame.gt === gt), after.gt);
  assert.ok(after.gt >= before.gt);
  assert.ok(Number(after.cannon.charge) >= 0 && Number(after.cannon.charge) < 100);
  assert.ok(Number(after.country.remaining) <= 10);
  assert.equal(Number(after.cannon.charge), witness.cannons[0].charge);
  assert.equal(Number(after.cannon.shots), witness.cannons[0].shots);
  assert.deepEqual([Number(after.country.x), Number(after.country.y), Number(after.country.remaining)],
    [witness.country.x, witness.country.y, witness.country.remaining]);
  const reconnectPool = await host.page.evaluate(() => globalThis.__reconnectedPool);
  assert.ok(reconnectPool && reconnectPool.boss.hp < reconnectPool.boss.max);
  await wait(ursus, gt => globalThis.__routeFrames.some(frame => frame.gt === gt), reconnectPool.gt);
  const poolWitness = await ursus.page.evaluate(gt => globalThis.__routeFrames.find(frame => frame.gt === gt).boss, reconnectPool.gt);
  assert.deepEqual(reconnectPool.boss, poolWitness);
  step('combat-reconnect-restored-both-battle-states-and-equipment',
    { before, after, witness, reconnectPool, pools:pools.map(pool => pool.at(-1)) });
  let skillFrame;
  for (let attempt=0; !skillFrame&&attempt<70; attempt++) {
    const samples=await host.page.evaluate(mask=>globalThis.__reconnectedUnitFrames.filter(frame=>
      frame.units?.some(unit=>(unit[7]&mask)!==0)).slice(-24),UF.SKILL);
    const keys=samples.map(({gt,fieldId})=>({gt,fieldId}));
    const expected=await ursus.page.evaluate(keys=>{
      const same=globalThis.__routeFrames.find(frame=>keys.some(row=>row.gt===frame.gt&&row.fieldId===frame.fieldId));
      if(!same)return null;
      const {gt,fieldId,units,ammo,wolves,bondTimers}=same;
      return {gt,fieldId,units,ammo,wolves,bondTimers};
    },keys);
    if(expected){
      skillFrame=samples.find(row=>row.gt===expected.gt&&row.fieldId===expected.fieldId);
      assert.deepEqual(skillFrame,expected);
    }else await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.ok(skillFrame,'No shared broadcast with an active skill after reconnect');
  step('reconnected-browser-matches-server-snapshot-for-active-skills',
    { gameTime:skillFrame.gt, field:skillFrame.fieldId,
      activeSkillUnits:skillFrame.units.filter(unit => (unit[7] & UF.SKILL) !== 0).map(unit => unit[0]),
      shieldedUnits:skillFrame.units.filter(unit => (unit[7] & UF.SHIELD) !== 0).map(unit => unit[0]),
      ammo:skillFrame.ammo, wolves:skillFrame.wolves, bondTimers:skillFrame.bondTimers,
      heapBefore, heapAfter:(await host.page.metrics()).JSHeapUsedSize });
}

try {
  server = await startRealServer({
    env:{
      SP_TEST_MODE:'1', SP_V59_TEST_SEED:String(report.seed), SP_WEISHU_V54:'1', SP_WEISHU_V57:'1', SP_WEISHU_V58:'1',
      SP_V59_TEST_HIGH_LAYERS:closingRoutes || snapshotStates ? '0' : '1',
      SP_V59_TEST_CLOSING_ROUTES:closingRoutes ? '1' : '0',
      ...(closingRoutes ? { SP_VERSIONS:'act2autochess' } : {}),
      ...(snapshotStates ? { SP_VERSION_DEFAULT:'act2autochess',SP_VERSIONS:'act2autochess',
        SP_V59_TEST_ROUTE_BONDS:'lateranoShip,lateranoShip,lateranoShip,lateranoShip',
        SP_V59_TEST_ROUTE_LAYERS:String(snapshotLayers) } : {}),
      SP_WEISHU_V58_RESEARCH:'0', SP_WEISHU_V59_ROUTES:'research', SP_COMBAT:closingRoutes || snapshotStates ? 'server' : 'client',
      SP_ASSET_INDEX:'0', SP_STUDIO:'off',
    },
    fast:{ startRound:'boss', timerScale:1, combatSpeed:closingRoutes || snapshotStates ? 1 : 6, autoPlace:true, seatPairs:true,
      ...(snapshotStates ? { kits:Array.from({ length:4 },(_,seat) => mixedRoutes||seat % 2 === 0
        ? ['chess_char_1_01_b','chess_char_2_01_b','chess_char_3_01_b','chess_char_3_07_b','chess_char_3_21_b','chess_char_5_01_b']
        : ['chess_char_4_18_b','chess_char_3_19_b','chess_char_1_05_b','chess_char_3_22_b']) } : {}),
      ...(closingRoutes ? { kits:[
        ['chess_char_1_05_b','chess_char_2_09_b','chess_char_2_10_b','chess_char_3_15_b','chess_char_3_22_b','chess_char_4_14_b','chess_char_4_15_b'],
        ['chess_char_1_01_b','chess_char_1_16_b','chess_char_2_21_b','chess_char_3_03_b','chess_char_3_26_b','chess_char_4_03_b','chess_char_4_04_b'],
        ['chess_char_1_05_b','chess_char_2_09_b','chess_char_2_10_b','chess_char_3_15_b','chess_char_3_22_b','chess_char_4_14_b'],
        ['chess_char_1_01_b','chess_char_1_16_b','chess_char_2_21_b','chess_char_3_03_b','chess_char_3_26_b','chess_char_4_03_b'],
      ], items:['chess_item_1_01_e_a'] } : {}),
      chess:['chess_char_3_11_b','chess_char_3_14_b','chess_char_4_13_b','chess_char_4_22_b',
        'chess_char_5_14_b','chess_char_6_02_b','chess_char_6_19_b'] },
  });
  clients.push(...['RouteHost','RouteB','RouteC','RouteD'].map(label =>
    new Client(puppeteer, server.base, label, { prefix:'v59-final-coop', w:1440, h:900 })));
  const [host, ...guests] = clients;
  await host.open();
  await host.enter(host.label);
  const code = await joinRoom(host, guests);
  report.draftDeadline = Date.now() + 40000;
  await enterRound();
  delete report.draftDeadline;
  step('four-browsers-in-boss-prep', { code });
  if (mixedRoutes) {
    await checkMixedRouteReconnect();
  } else if (snapshotStates) {
    await checkCombatStateReconnect();
  } else if (closingRoutes) {
    await checkClosingRoutes();
  } else {
  await wait(host, () => globalThis.__SP__.store.get().match.private?.weishuEvolution?.majors
    .some(row => row.major === '谢拉格' && row.layers === 1001));
  await request(host, 'g.test', { cmd:'item', args:{id:'chess_item_1_01_e_a'} });
  const [gear] = await host.handPieces('item');
  const [holder] = await host.boardPieces();
  assert.ok(gear && holder);
  await request(host, 'g.equip', { itemUid:gear.uid, targetUid:holder.uid });
  await host.hookRequests();
  await host.click('.ws58-open');
  await wait(host, () => [...document.querySelectorAll('.ws58-picks button')]
    .some(b => !b.disabled && b.textContent.includes('永冻')));
  await host.click('.ws58-picks button', '永冻');
  assert.deepEqual(await host.requests('g.weishu.route'), [['g.weishu.route',{routeId:choice}]]);
  const owner = (await host.st()).me;
  await Promise.all(clients.map(client => wait(client, (owner, choice) =>
    globalThis.__SP__.store.get().match.public?.weishuEvolution?.choices
      .some(row => row.player === owner && row.id === choice), owner, choice)));
  step('route-choice-public-in-all-four-browsers', { choice, owner });

  await host.page.reload({ waitUntil:'domcontentloaded' });
  await wait(host, (owner, choice, uid, itemUid) => {
    const st = globalThis.__SP__?.store.get();
    const state = st?.match.private;
    const kjerag = state?.weishuEvolution?.majors.find(m => m.major === '谢拉格');
    return st?.me.playerId === owner && kjerag?.chosen?.id === choice && kjerag.layers === 1001 &&
      state.board.some(piece => piece.uid === uid && piece.items.some(item => item.uid === itemUid));
  }, owner, choice, holder.uid, gear.uid);
  step('reconnected-with-locked-route-1001-layers-and-equipment', { uid:gear.uid });

  for (const client of clients) await client.page.evaluate(() => {
    globalThis.__v59Boss = { specs:[], pools:[] };
    const net = globalThis.__SP__.net;
    net.on('b.start', msg => {
      if (msg.kind === 'boss') globalThis.__v59Boss.specs.push(msg.spec);
    });
    net.on('b.pool', msg => globalThis.__v59Boss.pools.push({ hp:msg.hp, max:msg.max, acked:msg.acked }));
  });
  const readyBy = await Promise.all(clients.map(async client => {
    if (await client.click('.readybtn', null, { optional:true, timeout:2500 })) return 'button';
    const state = await client.st();
    if (!state.ready) await request(client, 'g.ready', { ready:true });
    return 'browser-websocket';
  }));
  step('all-four-ready', { by:readyBy });
  await Promise.all(clients.map(c => wait(c, () => globalThis.__v59Boss.pools.some(pool =>
    Number.isFinite(pool.hp) && pool.hp < pool.max))));
  const traces = await Promise.all(clients.map(c => c.page.evaluate(() => globalThis.__v59Boss)));
  assert.ok(traces[0].specs.some(spec => spec?.players.some(player =>
    player.weishuResearchRoutes?.some(route => route.routeId === choice))));
  assert.equal(new Set(traces.flatMap(trace => trace.pools).map(row => row.max)).size, 1);
  report.sharedPool = traces.map(({pools}) => ({ max:pools[0]?.max, points:pools.length, firstDamage:pools.find(pool=>pool.hp < pool.max) }));
  step('shared-pool-damage-observed-by-four-browsers');
  const settled = await Promise.all(clients.map(client => client.waitFor(s =>
    s.result || (s.round >= 15 && s.phase === 'PREP'), 'native result or endless', 90000)));
  if (settled.every(s => s.round >= 15 && s.phase === 'PREP')) {
    await Promise.all(clients.map(client => wait(client, owner => {
      const p = globalThis.__SP__.store.get().match.public?.players.find(x => x.playerId === owner);
      return p?.bonds?.some(row => row.bondId === 'kjeragShip' && row.layers >= 1001);
    }, owner)));
    step('four-browsers-synced-1001-plus-layers-in-endless');
    for (const client of [...guests, host]) {
      await client.click('.gtop__exit');
      await client.click('.modal__actions button', '放弃模拟');
    }
    step('four-browsers-ended-endless-by-abandoning');
  } else {
    assert.ok(settled.every(state => state.result));
    step('four-browsers-received-result');
    for (const client of [...guests, host]) await request(client, 'room.leave');
  }
  await Promise.all(clients.map(client => client.waitFor(s => !s.room, 'left completed room', 10000)));
  const next = await joinRoom(host, guests);
  assert.notEqual(next, code);
  await Promise.all(clients.map(client => client.waitFor(s => s.phase === 'INFO_CHECK', 'new game', 20000)));
  step('four-browsers-entered-a-fresh-match', { code:next });
  }
  report.passed = true;
} catch (error) {
  report.error = error.stack;
  if (snapshotStates) report.battleDiagnostics = await Promise.all(clients.map(client =>
    client.page?.evaluate(() => {
      const trace = globalThis.__nativeSnapshots;
      if (!trace) return null;
      const overview = frames => ({ count:frames.length, last:frames.at(-1)?.gt,
        ammo:frames.find(frame => frame.ammo?.length > 0 || frame.ammo > 0)?.gt,
        wolves:frames.find(frame => frame.wolves?.length > 0 || frame.wolves > 0)?.gt,
        layers:frames.find(frame => frame.layers?.length > 0 || frame.layers > 0)?.gt,
        hit:frames.find(frame => frame.boss?.hp < frame.boss?.max)?.gt });
      const privateView = globalThis.__SP__?.store.get().match.private;
      return { frames:overview(trace.frames),fields:trace.fields.slice(0,3),
        evolution:privateView?.weishuEvolution?.majors?.find(row => row.major === '拉特兰') };
    }).catch(()=>null)));
  if (closingRoutes) report.battleDiagnostics = await Promise.all(clients.map(async client =>
    client.page?.evaluate(() => {
      const frames = globalThis.__routeFrames ?? [];
      return { samples:frames.length, first:frames[0], last:frames.at(-1),
        firstShot:frames.find(f => f.cannons?.some(c => c.shots)), firstCountry:frames.find(f => f.country),
        pool:globalThis.__routeBoss?.at(-1),
        overlay:document.querySelector('[aria-label="研究进化战斗状态"]')?.textContent };
    }).catch(() => null)));
  process.exitCode = 1;
} finally {
  report.clients = await Promise.all(clients.map(async client => ({
    label:client.label, state:client.page ? await client.st().catch(() => null) : null,
    assetProblems:client.problems.slice(0, 20),
  })));
  await Promise.all(clients.map(client => client.close()));
  if (server) await server.stop();
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ path:out, passed:report.passed, error:report.error }));
}
