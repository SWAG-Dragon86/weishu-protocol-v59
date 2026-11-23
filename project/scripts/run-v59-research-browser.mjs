import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = path.join(root, 'Stronghold-Protocol');
const pin = fs.readFileSync(path.join(engine, '.yoshu-source-revision'), 'utf8').trim();
assert.equal(pin, '55f528e9fc4872388360ee85e13eca8594856204');
const puppeteer = createRequire(path.join(engine, 'package.json'))('puppeteer-core');
process.env.CHROME_PATH ||= [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(file => fs.existsSync(file)) ?? '';
assert.ok(process.env.CHROME_PATH, 'Set CHROME_PATH to an installed browser');
const { Client, startRealServer } = await import('../Stronghold-Protocol/test/e2e/client.mjs');

const out = fs.mkdtempSync(path.join(root, 'results', 'v59-route-browser-'));
const report = { status: 'RESEARCH_PRESET_UI', pin, accepted: false, passed: false };
let server;
let client;
try {
  server = await startRealServer({
    env: {
      SP_TEST_MODE: '1', SP_WEISHU_V54: '1', SP_WEISHU_V57: '1', SP_WEISHU_V58: '1',
      SP_WEISHU_V58_RESEARCH: '0', SP_WEISHU_V59_ROUTES: 'research', SP_COMBAT: 'client',
      SP_ASSET_INDEX: '0', SP_STUDIO: 'off',
    },
    fast: { startRound: 'boss', autoPlace: true, timerScale: 1,
      chess: ['chess_char_3_11_a', 'chess_char_3_14_a', 'chess_char_4_13_a',
        'chess_char_4_22_a', 'chess_char_5_14_a', 'chess_char_6_02_a'] },
  });
  client = new Client(puppeteer, server.base, '路线测试', { prefix: 'v59-research', w: 1440, h: 900 });
  await client.open();
  await client.enter(client.label);
  const request = (type, payload) => client.page.evaluate((t, fields) => globalThis.__SP__.net.request(t, fields), type, payload);
  await request('room.create', { mode: 'solo', difficulty: 'NORMAL', test: true, soloUnlimited: true });
  await client.waitFor(s => Boolean(s.room), 'solo test room');
  await request('room.start', {});
  await client.waitFor(s => s.phase === 'INFO_CHECK', 'briefing');
  await request('g.infoReady', {});
  const draft = await client.waitFor(s => s.phase === 'BAND_DRAFT' || s.phase === 'PREP', 'draft or prep');
  if (draft.phase === 'BAND_DRAFT') {
    await client.click('.dband:not(.is-taken)');
    await client.click('.draft-detail__btns .btn--primary', '确认选择');
  }
  await client.waitFor(s => s.phase === 'PREP' && s.board >= 6, 'preset board');
  await request('g.test', { cmd: 'bond', args: { id: 'kjeragShip', layers: 200 } });
  await client.hookRequests();
  await client.click('.ws58-open');
  await client.page.waitForFunction(() => [...document.querySelectorAll('.ws58-picks button')]
    .some(button => !button.disabled && button.textContent.includes('永冻')), { timeout: 12000 });
  await client.click('.ws58-picks button', '永冻');
  assert.deepEqual(await client.requests('g.weishu.route'), [['g.weishu.route', { routeId: 'legacy_rule_016' }]]);
  await client.page.waitForFunction(() => globalThis.__SP__.store.get().match.private?.weishuEvolution.majors
    .some(row => row.chosen?.id === 'legacy_rule_016' && row.chosen.candidateEffect), { timeout: 10000 });
  await client.page.evaluate(() => {
    globalThis.__SP__.net.on('b.start', message => {
      if (message.spec) globalThis.__v59TestSpec = message.spec;
    });
  });
  await client.click('.readybtn');
  const received = await client.page.waitForFunction(() => globalThis.__v59TestSpec?.players
    .some(player => player.weishuResearchRoutes?.some(route => route.routeId === 'legacy_rule_016')), { timeout: 20000 });
  await received.dispose();
  const moduleType = await client.page.evaluate(async () =>
    typeof (await import('/sim/weishuResearchEvolution.js')).installResearchEvolution);
  assert.equal(moduleType, 'function');
  await client.waitFor(s => Boolean(s.field), 'browser Battle field', 20000);
  report.route = 'legacy_rule_016';
  report.battleSpecDelivered = true;
  report.battleFieldVisible = true;
  report.passed = true;
} catch (error) {
  report.error = error.stack;
  process.exitCode = 1;
} finally {
  report.browserProblems = client?.problems?.slice(0, 20) ?? [];
  report.serverTail = server?.logs?.slice(-15) ?? [];
  if (client) await client.close();
  if (server) await server.stop();
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ path: out, passed: report.passed, error: report.error }));
}
