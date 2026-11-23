#!/usr/bin/env node
/** V5.4 P0 pinned Match/PlayerState native financial ledger contract test. No Python or synthetic shop model.
 * Important: round 15 is positioned as a prep-phase test fixture, not reached through 14 full fights.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
// This runner uses the feature-gated P0 extension that the actual engine constructor installs.
process.env.SP_WEISHU_V54='1';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const val=(k,d)=>{const i=args.indexOf(k);return i<0?d:args[i+1]};
const engine=path.resolve(val('--engine',''));
const out=path.resolve(val('--out',path.join(ROOT,'results','v54-p0')));
const seeds=Number(val('--seeds','12'));
if(!Number.isInteger(seeds)||seeds<1||seeds>60)throw Error('--seeds must be 1..60');
const PIN='55f528e9fc4872388360ee85e13eca8594856204';
const mark=path.join(engine,'.yoshu-source-revision');
const source=(fs.existsSync(path.join(engine,'.git'))?(()=>{try{return execFileSync('git',['-C',engine,'rev-parse','HEAD'],{encoding:'utf8'}).trim()}catch{return null}})():null)
  ??(fs.existsSync(mark)?fs.readFileSync(mark,'utf8').trim():null);
if(source!==PIN)throw Error('Pinned upstream revision missing or mismatched; abort (not allowed to switch versions).');
const f=p=>path.join(engine,p);
for(const x of ['server/match/Match.js','server/match/PlayerState.js','server/match/pool.js','server/data.js','server/match/scheduler.js','server/match/weishuV54.mjs'])
 if(!fs.existsSync(f(x)))throw Error('Required native Match module missing: '+x);
const hash=s=>crypto.createHash('sha256').update(fs.readFileSync(s)).digest('hex');
const sourceHashes=Object.fromEntries(['cards.json','covenants.json','rules.json'].map(x=>[x,hash(path.join(ROOT,'data',x))]));
const {auditSSOT}=await import('../src/ssot.mjs');
if(!auditSSOT(ROOT,{checkLock:true}).ok)throw Error('V5.0 canonical lock mismatch, abort');
const [{Match},{VirtualScheduler},{getData},{collectViolations}]=await Promise.all([
 import(pathToFileURL(f('server/match/Match.js')).href),
 import(pathToFileURL(f('server/match/scheduler.js')).href),
 import(pathToFileURL(f('server/data.js')).href),
 import(pathToFileURL(f('server/match/invariants.js')).href)]);
const nativeData=getData({log:{warn(){},error(){},info(){}}});
const logs=[],cases=[],errors=[],started=Date.now();let successful=0,failed=0;
function setup(seed){
 const scheduler=new VirtualScheduler();
 const m=new Match({roomCode:'V54P',mode:'coop',difficulty:'NORMAL',seed,
  seats:Array.from({length:4},(_,i)=>({seat:i,playerId:`p_${i}`,name:`P${i}`,isBot:false,connected:true})),
  data:nativeData,scheduler,botRehearsal:0,clientCombat:true,test:true,
  send(){return true},broadcast(){},onEnd(){},log:{info(){},debug(){},warn(){},error(...a){logs.push(a.join(' '))}}});
 m.start();
 if(m.bondChoice?.picked===null){
  const r=m.pickBondGroup(m.order[0],0,m.setupRevision);
  if(!r?.ok)throw Error('Native bond group resolution failed: '+JSON.stringify(r));
 }
 const api=m._v54; if(!api)throw Error('V5.4 engine startup hook missing');
 // We operate native PlayerState methods in a synthetic PREP fixture: NOT a full match run.
 m.phase='PREP';return {m,api};
}
function pickCard(m){
 const entries=[...m.pool.entries].filter(([id,e])=>e.cap>0 && e.cap<12 && m.gd.goldenIdOf(id) && m.gd.mergeCount(id)===3 && m.gd.chess(id) && e.tier>=5);
 if(!entries.length)throw Error('No eligible high-tier native card with cap < 12 for oversubscription test');
 entries.sort((a,b)=>a[1].cap-b[1].cap || a[0].localeCompare(b[0]));return entries[0][0];
}
function forceVisibleOffer(ps,id){
 ps.shop.level=Math.max(ps.shop.level,ps.gd.tierOf(id));
 const layout=ps.gd.shopSlots(ps.shop.level);
 ps.shop.layout=layout;
 ps.shop.slots=Array.from({length:layout.chess+layout.item},()=>null);
 ps.shop.slots[0]={kind:'chess',id,basePrice:ps.gd.chessPrice(id),frozen:false,sold:false};
}
function run(seed){
 const {m,api}=setup(seed);
 try{
  const card=pickCard(m),cap=m.pool.entries.get(card).cap;
  for(const p of m.order){p.addFunds(800);m.round=14;p.startRound(14);p.addFunds(800);}
  const alice=m.order[0],bob=m.order[1];
  const p0=api.probability(alice,card,{maxTier:6});
  assert.equal(api.probability(bob,card,{maxTier:6}),p0);
  // 4*3 copies exceed the original native shared stock ceiling. Forced visible offers
  // isolate native transaction/merge legality from the random chance to obtain the card.
  let buyers=0,merges=0;
  for(const ps of m.order){
   for(let j=0;j<3;j++){forceVisibleOffer(ps,card);const r=ps.buy(0);
    assert.equal(r?.ok,true,`Native purchase failed player=${ps.playerId},copy=${j+1},reply=${JSON.stringify(r)}`);buyers++;}
   const elite=ps._chessLocations().find(x=>x.piece.id===m.gd.goldenIdOf(card));
   assert.ok(elite,`Native merge not completed: ${ps.playerId}`);merges++;
  }
  assert.ok(buyers>cap,`Test not over original cap ${buyers} <= ${cap}`);
  const ledger=m.pool.entries.get(card);
  const held=m.order.reduce((n,pl)=>n+pl._chessLocations().filter(x=>m.gd.baseIdOf(x.piece.id)===card).reduce((q,x)=>q+(x.piece.poolCopies||0),0),0);
  assert.equal(ledger.left+held,ledger.cap,'Native signed-stock invariant broken');
  assert.ok(ledger.left<0,'Oversubscription must be shown as signed negative ledger');
  assert.deepEqual(collectViolations(m),[],'Pinned upstream pool/owned-piece invariants failed after overdraw');

  // Sale action on a currently held elite; no change for other players.
  const loc=alice._chessLocations().find(x=>x.piece.id===m.gd.goldenIdOf(card));
  const saleBefore=api.probability(alice,card,{maxTier:6});
  const friendBefore=api.probability(bob,card,{maxTier:6});
  assert.equal(alice.sell(loc.piece.uid)?.ok,true);
  const saleAfter=api.probability(alice,card,{maxTier:6});
  const afterSale=m.pool.entries.get(card);
  const heldAfter=m.order.reduce((n,pl)=>n+pl._chessLocations().filter(x=>m.gd.baseIdOf(x.piece.id)===card).reduce((q,x)=>q+(x.piece.poolCopies||0),0),0);
  assert.equal(afterSale.left+heldAfter,afterSale.cap,'Sale broke native ledger');
  assert.deepEqual(collectViolations(m),[],'Pinned upstream invariants failed after sale');

  assert.ok(saleAfter>saleBefore,'Sale must increase only seller probability');
  assert.equal(api.probability(bob,card,{maxTier:6}),friendBefore);
  forceVisibleOffer(alice,card);assert.equal(alice.buy(0)?.ok,true);
  assert.ok(Math.abs(api.probability(alice,card,{maxTier:6})-saleBefore)<1e-12,'Rebuy must restore base probability');
  // Round 15: native refresh transactions and spending. External grant 800 is only
  // to avoid testing income starvation; original costs and spend() are used unchanged.
  m.round=15;for(const ps of m.order){ps.startRound(15);ps.addFunds(800);}
  const refreshReport=[];
  for(const ps of m.order){
   const initial=ps.shop.freeRefreshes;assert.ok(initial>=5,'Five free refreshes not granted in round 15');
   const money=ps.funds,plays=[];for(let j=0;j<6;j++){const before=ps.funds;
    const r=ps.refresh();assert.equal(r?.ok,true,`Native refresh failed ${ps.playerId}: ${JSON.stringify(r)}`);
    plays.push({click:j+1,paid:before-ps.funds,remaining:ps.shop.freeRefreshes});}
   assert.ok(plays.slice(0,5).every(x=>x.paid===0),'First 5 clicks must be free');
   if(initial===5)assert.equal(plays[5].paid,ps.gd.refreshPrice,'6th refresh must charge standard cost');
   refreshReport.push({playerId:ps.playerId,initial,plays,moneySpent:money-ps.funds});
  }
  m.round=16;for(const ps of m.order){ps.startRound(16);assert.ok(ps.shop.freeRefreshes>=5,'Round 16 quota failed');}
  // Natural store rolls all pass through the native rollShop() and original Match RNG.
  let drawn=0;for(const ps of m.order){for(let i=0;i<12;i++){ps.rollShop();drawn+=ps.shop.slots.filter(s=>s?.kind==='chess').length;}}
  assert.ok(drawn>0);
  assert.deepEqual(collectViolations(m),[],'Pinned upstream invariants failed after refresh');
  return {seed,success:true,mode:'NATIVE_MATCH_SYNTHETIC_PREP',round15Native:true,
   nativeTransactions:{buys:buyers+1,sells:1,manualRefreshes:24,merges,storeCardsDrawn:drawn},
   originalCap:cap,purchasedNormalCopies:buyers,card,
   probability:{before:saleBefore,after:saleAfter,restored:api.probability(alice,card,{maxTier:6}),otherPlayer:friendBefore},
   refreshReport,soldEvents:api.sales.slice(-8),battleCount:0,formalAccepted:false};
 }finally{m.dispose()}
}
for(let i=0;i<seeds;i++){const seed=20261118+i;
 try{const result=run(seed);cases.push(result);successful++;console.log(`[V5.4_P0] seed ${seed} native Match transaction PASS`)}
 catch(e){failed++;const err={seed,error:String(e.stack||e)};errors.push(err);console.error(`[V5.4_P0] seed ${seed} FAIL: ${e.message}`);break;}
}
fs.mkdirSync(out,{recursive:true});
const status={schema:'weishu.v54.native-ledger-economy/1',pin:PIN,sourceActual:source,sourceHashes,
 testKind:'Native Match and PlayerState economic methods in synthetic PREP state; injected shop offers for stock/merge test',
 fullMatchEconomyRuns:0,fullRoundProgressionsTo15:0,fullBossRuns:0,actualNativeMatchScenarioRuns:successful,
 planned:seeds,failed,passed:failed===0&&successful===seeds,formallyAccepted:false,
 knownLimitations:['Uses pinned Match, PlayerState, native shop roll/buy/sell/refresh/merge methods; no Python proxy',
  'Round 15 is set as a synthetic PREP fixture; preceding real round progression not executed',
  'High-tier forced visible offers for oversubscription isolate transaction logic, not organic shop availability',
  'Native source is not edited; adapter is attached per Match instance, so normal game does not yet use this rule',
  'Other effect-generated buys/sells/rolls and true four-client concurrency are not yet fully integrated',
  'No legal 300-layer growth, real item provenance or Boss run tested'],
 results:cases,errors,engineRuntimeLog:logs.slice(-50),elapsedMs:Date.now()-started};
fs.writeFileSync(path.join(out,'V5.4_P0_库存守恒原生事务审计.json'),JSON.stringify(status,null,2)+'\n');
fs.writeFileSync(path.join(out,'V5.4_P0_事务执行状态.json'),JSON.stringify({success:status.passed,planned:seeds,completed:successful,failed,nativeMatchSyntheticPrepTrials:successful,realFullMatchRuns:0,realBossBattles:0},null,2)+'\n');
if(!status.passed)process.exitCode=4;
else console.log(`[V5.4_P0] ${successful}/${seeds} pinned-native Match synthetic PREP trials passed; full economic matches 0; Boss 0`);
