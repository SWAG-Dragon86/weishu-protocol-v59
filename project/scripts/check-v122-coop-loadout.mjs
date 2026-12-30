import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const engine = new URL('../运行环境/v59-economy-v2-engine/', import.meta.url);
const read = name => JSON.parse(fs.readFileSync(new URL('data/' + name + '.json', engine), 'utf8'));
process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { Client, startRealServer } = await import(new URL('test/e2e/client.mjs', engine));
const puppeteer = createRequire(new URL('package.json', engine))('puppeteer-core');
const card = read('chess').chess_char_3_01_a;
const golden = read('chess')[card.goldenId];
const skills = card.skills.filter(s => s.index !== card.skill.index);
const alternative = golden.modules.find(m => m.uniEquipId !== golden.module.id).uniEquipId;
assert.equal(skills.length, 2);
const choices = [
  { label: 'QA-PC-A', width: 1440, height: 900, legacy: true, skill: skills[0], module: alternative },
  { label: 'QA-PC-B', width: 1600, height: 900, legacy: false, skill: skills[1], module: 'none' },
  { label: 'QA-Android', width: 844, height: 390, mobile: true, legacy: true, skill: skills[1], module: alternative },
  { label: 'QA-iPhone', width: 844, height: 390, mobile: true, legacy: false, skill: skills[0], module: 'none' },
];
let server;
const clients = [];
const report = { passed: false, cases: [], checks: {} };
const ask = (c, type, body = {}) => c.page.evaluate((t, b) => globalThis.__SP__.net.request(t, b), type, body);
const pref = c => c.page.evaluate(charId => JSON.parse(localStorage.getItem('sp.pref.loadout'))?.byChar?.[charId], card.charId);
const privateLoadout = c => c.page.evaluate(id => globalThis.__SP__.store.get().match.private?.loadout?.[id], card.chessId);
const expected = c => ({ skill: c.choice.skill.index, module: c.choice.module });
const expectedStored = c => ({ ...expected(c), skillId: c.choice.skill.skillId });
const waitOnline = c => c.page.waitForFunction(() => globalThis.__SP__?.store.get().connection.status === 'online', { timeout: 30000 });
const waitMatch = (c, roomCode) => c.page.waitForFunction((room, id, choice) => {
  const state = globalThis.__SP__?.store.get();
  const own = state?.match.private?.loadout?.[id];
  return state?.room?.code === room && state.match.public?.phase && own?.skill === choice.skill && own?.module === choice.module;
}, { timeout: 25000 }, roomCode, card.chessId, expected(c));

async function click(c, selector) {
  const el = await c.page.waitForSelector(selector, { visible: true, timeout: 20000 });
  await el.evaluate(n=>n.scrollIntoView({block:'center',inline:'center'}));
  if(c.choice.mobile) await el.tap(); else await el.click();
  await el.dispose();
}

async function openClient(c) {
  await c.open('?render=fallback&board=2d&lang=zh');
  if (c.choice.mobile) {
    await c.page.setViewport({ width: c.choice.width, height: c.choice.height, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  }
  if (c.choice.legacy) {
    await c.page.evaluate((charId, choice) => localStorage.setItem('sp.pref.loadout', JSON.stringify({
      v: 2, byChar: { [charId]: choice }, ops: {},
    })), card.charId, expected(c));
    await c.page.reload({ waitUntil: 'domcontentloaded' });
  }
  await c.enter(c.label);
  await click(c, '.lobby-screen [data-testid="loadout-open"]');
  await c.page.waitForSelector('.lo-search input', { visible: true, timeout: 20000 });
  await c.page.type('.lo-search input', card.name);
  // 能天使 also matches 新约能天使: select the exact chess identity, not a fuzzy-name match.
  const cardSelector = '.lo-card[data-chess="' + card.chessId + '"]';
  await c.page.waitForSelector(cardSelector,{ visible:true,timeout:15000 });
  await click(c, cardSelector+' .lo-card__pick');
  const skillSelector = '.lo-detail .lo-skill[data-skill="' + c.choice.skill.index + '"]';
  const moduleSelector = '.lo-detail .lo-mod[data-module="' + c.choice.module + '"]';
  if (!c.choice.legacy) {
    await click(c, skillSelector);
    await click(c, moduleSelector);
  }
  await c.page.waitForFunction((a, b) => document.querySelector(a)?.classList.contains('is-on') && document.querySelector(b)?.classList.contains('is-on'),
    { timeout: 12000 }, skillSelector, moduleSelector);
  assert.deepEqual(await pref(c), expectedStored(c), c.label + ' old preference or touched UI persisted');
  await c.page.waitForFunction(() => /已同步/.test(document.querySelector('.lo-sync')?.textContent || ''), { timeout: 12000 });
  if (c.choice.mobile && await c.page.$('.lo-detail-back')) await click(c, '.lo-detail-back');
  await click(c, '.lo-back');
  await c.page.waitForSelector('.lo', { hidden: true, timeout: 10000 });
  await c.page.reload({ waitUntil: 'domcontentloaded' });
  await waitOnline(c);
  await c.page.waitForSelector('.lobby-screen', { visible: true, timeout: 25000 });
  assert.deepEqual(await pref(c), expectedStored(c), c.label + ' same-origin reload');
  report.cases.push({ label: c.label, legacy: c.choice.legacy, mobile: !!c.choice.mobile,
    storage: await pref(c), viewport: await c.page.evaluate(() => ({ width: innerWidth, height: innerHeight, touch: navigator.maxTouchPoints })) });
}

async function createRoom() {
  const [host, ...guests] = clients;
  await ask(host, 'room.create', { mode: 'coop', difficulty: 'NORMAL' });
  const room = (await host.waitFor(s => s.room?.code, 'room code')).room;
  for (const c of guests) {
    await ask(c, 'room.join', { code: room.code });
    await c.waitFor(s => s.room?.code === room.code, 'joined actual room');
    await ask(c, 'room.ready', { ready: true });
  }
  await host.page.waitForFunction(() => {
    const s=globalThis.__SP__.store.get();
    const seats=s.room?.seats.filter(p=>p?.playerId) || [];
    return seats.length===4 && seats.filter(p=>p.playerId!==s.me.playerId).every(p=>p.ready);
  }, { timeout: 20000 });
  return room.code;
}

async function reloadRoom(code, phase) {
  const ids=await Promise.all(clients.map(c=>c.st().then(s=>s.me)));
  await Promise.all(clients.map(c=>c.page.reload({waitUntil:'domcontentloaded'})));
  await Promise.all(clients.map(waitOnline));
  for (const [i,c] of clients.entries()) {
    await c.waitFor(s=>s.me===ids[i] && s.room?.code===code && (!phase || s.phase===phase), 'same room and seat after refresh', 30000);
    assert.deepEqual(await pref(c),expectedStored(c),c.label+' preset retained');
    if (phase) {
      await waitMatch(c,code);
      assert.deepEqual(await privateLoadout(c),expected(c),c.label+' server loadout after refresh');
    }
  }
}

async function startMatch(code) {
  await ask(clients[0], 'room.start');
  for (const c of clients) {
    await c.waitFor(s=>s.phase==='INFO_CHECK','four-seat briefing',20000);
    await waitMatch(c,code);
    assert.deepEqual(await privateLoadout(c),expected(c),c.label+' distinct server selection');
  }
}

async function leaveRoom() {
  for(const c of [...clients].reverse()){
    if(!c.page)continue;
    // Use the client exit action: it sends the real leave request and clears the local room view.
    try {
      await waitOnline(c);
      const state = await c.st();
      if (state.room) await c.page.evaluate(async()=>{const {quitMatch}=await import('/js/ui/matchChrome.js');await quitMatch();});
    } catch {}
  }
  await Promise.all(clients.map(c=>c.waitFor(s=>!s.room,'left only own test room',15000)));
}

try {
  const base = process.env.WEISHU_COOP_BASE || (server = await startRealServer({env:{
    SP_TEST_MODE:'0', SP_STUDIO:'off', SP_VERSIONS:'act2autochess', SP_VERSION_DEFAULT:'act2autochess',
    SP_WEISHU_V54:'1', SP_WEISHU_V57:'1', SP_WEISHU_V58:'1', SP_WEISHU_V58_RESEARCH:'0',
    SP_WEISHU_V59_ROUTES:'research', SP_ASSET_INDEX:'0', SP_COMBAT:'server',
  }})).base;
  const health=await fetch(base+'/healthz').then(r=>r.json());
  assert.ok(health.ok);
  report.checks.serverContent=health.content.vanilla;
  for (const choice of choices) {
    const c=new Client(puppeteer,base,choice.label,{w:choice.width,h:choice.height,prefix:'v122-coop-loadout'});
    c.choice=choice;clients.push(c);
  }
  for (const c of clients) { await openClient(c); console.log(c.label+': choice saved and restored'); }
  const code=await createRoom();
  await reloadRoom(code,null);
  await startMatch(code);
  report.checks.fourSeatLoadouts=await Promise.all(clients.map(async c=>({label:c.label, loadout:await privateLoadout(c)})));
  await reloadRoom(code,'INFO_CHECK');
  report.checks.roomAndMatchReconnect=true;
  console.log('Four seats reconnected with their own skill/module in the briefing');
  // Continue through the ordinary strategy draft into R1, without granting cards or resources.
  await Promise.all(clients.map(c=>ask(c,'g.infoReady')));
  const pending=new Map(await Promise.all(clients.map(async c=>[(await c.st()).me,c])));
  const bands=Object.values(read('bands'));
  for(let i=0;i<4;i++){
    const draft=await clients[0].page.waitForFunction(ids=>{
      const s=globalThis.__SP__.store.get();
      const d=s.match.public?.draft;
      return s.match.public?.phase==='BAND_DRAFT'&&ids.includes(d?.turn)?{turn:d.turn,picks:d.picks}:false;
    },{timeout:25000},[...pending.keys()]).then(h=>h.jsonValue());
    const used=new Set(Object.values(draft.picks||{}));
    const band=bands.find(b=>(!Array.isArray(b.modeTypeList)||b.modeTypeList.includes('MULTI'))&&!used.has(b.bandId));
    assert.ok(band);
    await ask(pending.get(draft.turn),'g.band',{bandId:band.bandId});
    pending.delete(draft.turn);
  }
  for(const c of clients){
    const st=await c.waitFor(s=>['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'post-draft');
    if(st.phase==='CUSTOM_CHECK')await ask(c,'g.diyBring',{slots:[]});
  }
  for(const c of clients){
    await c.waitFor(s=>s.phase==='PREP'&&s.round===1,'natural R1 prep');
    assert.deepEqual(await privateLoadout(c),expected(c));
  }
  await reloadRoom(code,'PREP');
  report.checks.roundOneReconnect=true;
  console.log('Four seats reconnected in natural R1');
  await leaveRoom();
  const nextCode=await createRoom();
  await startMatch(nextCode);
  report.checks.secondMatch=await Promise.all(clients.map(async c=>({label:c.label, loadout:await privateLoadout(c)})));
  console.log('All four presets retained in a newly created second match');
  await leaveRoom();
  report.checks.clients=clients.map(c=>({label:c.label,problems:c.problems}));
  assert.ok(clients.every(c=>c.problems.length===0),JSON.stringify(report.checks.clients));
  report.passed=true;
} catch(e){report.error=e.stack;throw e;}
finally {
  try { if(clients.every(c=>c.page))await leaveRoom(); } catch{}
  report.checks.clients=clients.map(c=>({label:c.label,problems:c.problems}));
  await Promise.allSettled(clients.map(c=>c.close()));
  await server?.stop();
  console.log(JSON.stringify(report,null,2));
}
