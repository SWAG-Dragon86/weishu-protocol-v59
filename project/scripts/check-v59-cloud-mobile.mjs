import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const root = path.resolve(import.meta.dirname, '..');
const engine = path.join(root, '运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const out = process.env.WEISHU_CHECK_REPORT || path.join(root, 'reports/v59-rc3-cloud');
const expectedEngine = process.env.WEISHU_CHECK_DATA_ROOT || path.join(root, '运行环境/v59-rc3-cloud-r22');
const base = process.argv[2] || 'https://game-production-b6a3b1f3.up.railway.app';
process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { Client, passEntryFilm, sleep } = await import(pathToFileURL(path.join(engine, 'test/e2e/client.mjs')));
const { seedReleaseRead } = await import(pathToFileURL(path.join(engine, 'test/helpers/releaseNotes.js')));
const puppeteer = createRequire(path.join(engine, 'package.json'))('puppeteer-core');
await fs.mkdir(out, { recursive: true });
const report = { base, started: new Date().toISOString(), files: [], steps: [], errors: [] };
const record = (name, value) => { report.steps.push({name, value}); console.log(name, JSON.stringify(value)); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const clients = [];
let browser;
async function open(name, query = '?board=2d', mobile = true) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const c = new Client(puppeteer, base, name, {w:844,h:390});
  c.page = page;
  clients.push({c, context});
  if (mobile) await page.emulate({viewport:{width:844,height:390,deviceScaleFactor:2,isMobile:true,hasTouch:true,isLandscape:true},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'});
  else await page.setViewport({width:1280,height:720});
  page.on('pageerror', e => report.errors.push(`${name}: ${e.message}`));
  await seedReleaseRead(page,{film:true});
  await page.evaluateOnNewDocument(() => { if (location.protocol.startsWith('http')) localStorage.setItem('sp.pref.lobby.version',JSON.stringify('act2autochess')); });
  await page.goto(base+'/'+query,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>!!globalThis.__SP__&&!!document.querySelector('.screen'),{timeout:60000});
  await passEntryFilm(page,{timeout:30000});
  if (mobile) c.click = async (sel, text = null, {timeout = 20000, optional = false, nth = 0, any = false} = {}) => {
    const end=Date.now()+timeout;
    while(Date.now()<end) {
      const point=await c.point(sel,text,nth,any);
      if(point) { await page.touchscreen.tap(point.x,point.y); return true; }
      await sleep(150);
    }
    if(optional)return false;
    throw new Error(`${name}: cannot tap ${sel} ${text||''}`);
  };
  await c.enter(name);
  return c;
}
async function shot(c,name) { await c.page.screenshot({path:path.join(out,name+'.png')}); }
try {
  const health = await fetch(base+'/healthz');
  assert.equal(health.status,200);
  record('health',await health.json());
  for (const [url, local] of [['/data/config.json','data/config.json'],['/manifest.json','public/manifest.json'],['/assets/local/fx/index.json','public/assets/local/fx/index.json']]) {
    const res=await fetch(base+url);
    assert.equal(res.status,200,url);
    const actual=hash(Buffer.from(await res.arrayBuffer()));
    const expected=hash(await fs.readFile(path.join(expectedEngine,local)));
    report.files.push({url,actual,expected,match:actual===expected});
    assert.equal(actual,expected,url);
  }
  record('runtime files',report.files.map(({url,match})=>({url,match})));
  browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--mute-audio'],protocolTimeout:90000});
  const solo=await open('CloudMobile');
  record('mobile lobby',await solo.st());
  await shot(solo,'mobile-lobby');
  await solo.click('.mode-card','独立模拟');
  await solo.click('.diff-card','标准模拟');
  await solo.click('.create-box button','开始独立模拟');
  await solo.waitFor(s=>!!s.room,'solo room');
  if(!(await solo.st()).phase) await solo.click('.room-bar__right button','开始模拟');
  record('mobile briefing',await solo.waitFor(s=>s.phase==='INFO_CHECK','briefing',60000));
  await solo.click('.brief__foot .btn--primary','准备就绪');
  await solo.waitFor(s=>s.phase==='BAND_DRAFT','draft',60000);
  await solo.click('.dband',null,{nth:0});
  await solo.click('.draft-detail__btns .btn--primary','确认选择');
  record('mobile prep R1',await solo.waitFor(s=>s.phase==='PREP'&&s.round===1,'prep R1',90000));
  await shot(solo,'mobile-prep');
  const before=await solo.st();
  const buyable='.shopbar__cards .scard:not(.scard--sold):not(.is-disabled)';
  await solo.click(buyable);
  await solo.page.waitForSelector('.scard.is-armed .scard__confirm',{timeout:15000});
  await solo.click('.scard.is-armed');
  const after=await solo.waitFor(s=>s.funds!==before.funds||s.hand!==before.hand,'purchase',15000);
  record('mobile purchase',{before,after});
  const pieces=(await solo.handPieces()).filter(p=>p.kind!=='item');
  if(pieces.length) {
    const piece=pieces[0];
    const tile=await solo.freeTileFor(piece.uid);
    const from=await solo.piecePoint(piece.uid);
    const to=tile&&await solo.tilePoint(tile.row,tile.col);
    if(from&&to) {
      await solo.page.touchscreen.touchStart(from.x,from.y);
      for(let i=1;i<=14;i++) {await solo.page.touchscreen.touchMove(from.x+(to.x-from.x)*i/14,from.y+(to.y-from.y)*i/14);await sleep(40);}
      await solo.page.touchscreen.touchEnd();
      if(await solo.page.$('.fwheel__dia')) await solo.swipe('RIGHT');
      const placed=await solo.waitFor(s=>s.board>after.board,'deploy',8000).catch(()=>null);
      record('mobile deployment',placed||{passed:false,state:await solo.st()});
    }
  }
  await solo.click('.readybtn');
  await solo.confirmFundsLeft();
  record('mobile native combat',await solo.waitFor(s=>s.phase==='COMBAT','native battle R1',40000));
  await sleep(3500);
  await shot(solo,'mobile-combat');
  record('combat view',await solo.viewStats());
  if(process.argv.includes('--economy-v2')) {
    const r2=await solo.waitFor(s=>s.phase==='PREP'&&s.round===2,'R2 preparation',90000);
    assert.equal(r2.upgradePrice,4);
    await solo.click('.lvcard');
    await solo.page.waitForSelector('.lvcard.is-armed',{timeout:5000});
    await solo.click('.lvcard.is-armed');
    const upgraded=await solo.waitFor(s=>s.level===2,'R2 shop upgrade',12000);
    assert.equal(upgraded.upgradePrice,7,'Economy V2 resets level-3 upgrade to 7');
    assert.equal(r2.funds-upgraded.funds,4,'R2 upgrade spends 4');
    record('mobile V2 upgrade',{before:r2,after:upgraded});
    await shot(solo,'mobile-v2-upgrade');
  }
  // Close our test-only match via the ordinary leave action.
  await solo.click('.gtop__exit');
  await solo.click('.modal__actions .btn','放弃模拟',{timeout:8000});
  await solo.waitFor(s=>!s.room&&!s.phase,'left match',20000);
  await clients[0].context.close();
  if(!process.argv.includes('--economy-v2')) {
  const host=await open('CloudHost', '?board=2d', false);
  const room=await host.createCoop();
  const others=[];
  for(let i=1;i<=3;i++) others.push(await open('CloudGuest'+i,`?board=2d&room=${room.code}`));
  for(const guest of others) await guest.waitFor(s=>s.room?.code===room.code,'joined room',30000);
  record('four browser room',await Promise.all([host,...others].map(c=>c.st())));
  await shot(host,'four-player-room');
  }
  report.passed=true;
} catch(e) {
  report.error=e.stack;
  console.error(e.stack);
  for(const {c} of clients) {try{await shot(c,`failure-${c.label}`);}catch{}}
  process.exitCode=1;
} finally {
  report.finished=new Date().toISOString();
  await fs.writeFile(path.join(out,'remote-smoke.json'),JSON.stringify(report,null,2));
  await browser?.close();
}


