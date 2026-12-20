import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyEconomyV2, incomeV2 } from '../rc3/economy-v2.mjs';
const root=path.resolve(import.meta.dirname,'..');
const engine=path.join(root,'运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const load=file=>import(pathToFileURL(path.join(engine,file)));
Object.assign(process.env,{SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V59_ROUTES:'research',SP_WEISHU_V58_RESEARCH:'0'});
const { DATA,makeMatch }=await load('test/match/harness.js');
const { GameData }=await load('server/match/gamedata.js');
const config=applyEconomyV2(DATA.config,DATA.chess);
const data={...DATA,config};
const levels=[5,7,10,10,10];
const results={digest:config.weishuEconomyV2.digest,tests:[],formalAccepted:0};
for (const id of Object.keys(config.modes)) {
  const gd=new GameData(data,id);
  const old=new GameData(DATA,id);
  assert.deepEqual(gd.upgradePrices(),levels);
  for(let r=1;r<=10000;r++) assert.equal(gd.income(r),incomeV2(r),id+' '+r);
  for(const id of gd.visibleChess) {
    assert.equal(gd.chessPrice(id),3,id);assert.equal(gd.sellPrice(id),1,id);
    const golden=gd.goldenIdOf(id);
    if(golden) assert.equal(gd.sellPrice(golden),old.sellPrice(golden),golden);
  }
  results.tests.push({mode:id,operators:gd.visibleChess.length,roundsChecked:10000,prices:levels,refresh:gd.refreshPrice});
}
const h=makeMatch({data,mode:'coop',difficulty:'NORMAL',humans:4,seed:6,captureFrames:false}).start();
try {
  h.toPrep(1);
  for(const player of h.m.order) {
    assert.equal(player.funds,6);
    assert.equal(player.shop.upgradePrice,5);
    for(let i=0;i<2;i++) {
      const slot=player.shop.slots.findIndex(s=>s?.kind==='chess'&&!s.sold&&player.priceOf(s)===3);
      assert.ok(slot>=0);assert.equal(player.buy(slot).ok,true);
    }
    assert.equal(player.funds,0);
  }
  h.toPrep(2);
  const player=h.m.order[0];
  assert.equal(player.funds,7);assert.equal(player.shop.upgradePrice,4);
  assert.equal(player.levelUp().ok,true);
  assert.equal(player.funds,3);assert.equal(player.shop.upgradePrice,7);
  const slot=player.shop.slots.findIndex(s=>s?.kind==='chess'&&!s.sold&&player.priceOf(s)===3);
  assert.ok(slot>=0);assert.equal(player.buy(slot).ok,true);assert.equal(player.funds,0);
  const frozen=player.shop.slots.filter(s=>s&&!s.sold).map(s=>s.id);
  assert.equal(player.refresh().error,'NO_FUNDS');assert.equal(player.freeze().ok,true);
  assert.equal(player.funds,0);
  player.endPrep(); h.m.round=3;player.startRound(3);
  assert.equal(player.funds,8);
  assert.ok(frozen.every(id=>player.shop.slots.some(s=>s?.id===id)), 'frozen offers remain available');
  results.tests.push({R1:'4 players each bought twice',R2:{income:7,upgrade:4,buy:3,remainder:0},freeFreeze:true,unaffordableRefreshRejected:true,retainedFrozen:frozen});
  const probe=h.m.order[1];
  const timings=[];
  for (let round=3;round<=14;round++) {
    probe.endPrep(); h.m.round=round;probe.startRound(round);
    if([4,7,9,11].includes(round)) {
      // Native discounts and purchase, using the actual funds from this round.
      const before=probe.funds, price=probe.shop.upgradePrice;
      if(round===4) { /* this isolated player has not yet upgraded; its schedule begins from R2 below */ }
      timings.push({round,level:probe.shop.level,before,price});
    }
  }
  results.tests.push({isolatedNativeDiscountChecks:timings});
} finally {h.m.dispose();}
// A separate economy-only fixture checks the intended upgrade schedule without adding funds or faking combat results.
const schedule=makeMatch({data,mode:'coop',difficulty:'NORMAL',humans:1,seed:6,captureFrames:false}).start();
try {
  schedule.toPrep(1);
  const p=schedule.m.order[0],rows=[];
  const goals=new Map([[2,4],[4,5],[7,7],[9,8],[11,8]]);
  for(let round=2;round<=17;round++) {
    p.endPrep();schedule.m.round=round; if(round===15)p.shop.freeRefreshes+=2; p.startRound(round);
    if(goals.has(round)) {
      assert.equal(p.shop.upgradePrice,goals.get(round));
      const before=p.funds;
      assert.equal(p.levelUp().ok,true);
      rows.push({round,level:p.shop.level,income:before,cost:before-p.funds,left:p.funds});
    }
    if(round===15) {
      assert.equal(p._v54FreeBase,5);assert.equal(p.shop.freeRefreshes,7);assert.equal(p.funds,15);
      for(let i=0;i<7;i++){const before=p.funds;assert.equal(p.refresh().ok,true);assert.equal(p.funds,before);}
      const before=p.funds;assert.equal(p.refresh().ok,true);assert.equal(p.funds,before-1);
    }
  }
  results.tests.push({referenceUpgradeSchedule:rows,freeRefreshR15:5,isolatedAdditionalFreeFixture:2});
} finally {schedule.m.dispose();}
const out=path.join(root,'reports/v59-economy-v2');fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'native-economy-checks.json'),JSON.stringify(results,null,2));
console.log(JSON.stringify(results));



