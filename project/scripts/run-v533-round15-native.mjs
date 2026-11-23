#!/usr/bin/env node
/** V5.3.3 ECONOMY LIFECYCLE STUDY: native Match round transitions, native transactions, stubbed combats.
 * No direct m.round=... assignments, no injected funds/offers in this script.
 * This mode's extra rounds (14-16) are an explicit research extension using round 13's wave template;
 * there is NO claim that the official 14-round season naturally enters an endless round 15.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { installNativeDynamicEconomy } from '../src/v533-native-economy.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const av=process.argv.slice(2);
const arg=(k,d)=>{const i=av.indexOf(k);return i<0?d:av[i+1];};
const engine=path.resolve(arg('--engine',''));
const out=path.resolve(arg('--out',path.join(ROOT,'results','v533')));
const seeds=Number(arg('--seeds','100'));
const maxRound=Number(arg('--end-round','16'));
if(!Number.isInteger(seeds)||seeds<1||seeds>200)throw Error('--seeds must be 1..200');
if(!Number.isInteger(maxRound)||maxRound<15||maxRound>16)throw Error('--end-round must be 15 or 16');
const PIN='55f528e9fc4872388360ee85e13eca8594856204';
const marker=path.join(engine,'.yoshu-source-revision');
const revision=fs.existsSync(path.join(engine,'.git'))?(()=>{try{return execFileSync('git',['-C',engine,'rev-parse','HEAD'],{encoding:'utf8'}).trim();}catch{return null;}})():
  fs.existsSync(marker)?fs.readFileSync(marker,'utf8').trim():null;
if(revision!==PIN)throw Error('Upstream pinned revision mismatch');
const get=p=>path.join(engine,p);
for(const f of ['test/match/harness.js','server/match/Match.js','server/data.js'])
  if(!fs.existsSync(get(f)))throw Error('Native source missing '+f);
const [{makeMatch,DATA},{getData}]=await Promise.all([
  import(pathToFileURL(get('test/match/harness.js')).href),
  import(pathToFileURL(get('server/data.js')).href)
]);
const raw=getData({log:{warn(){},error(){},info(){}}});
function extendModeForResearch(){
 const data=structuredClone(raw);
 const modeId='mode_multi_normal';
 const mode=data.config?.modes?.[modeId];
 if(!mode||!mode.rounds?.['13'])throw Error('Expected native mode_multi_normal round-13 template missing. No guess-based fallback.');
 const r13=structuredClone(mode.rounds['13']);
 const oldBoss=structuredClone(mode.rounds[String(mode.bossRound)]||{});
 for(let round=14;round<=30;round++){
  // Replace the ordinary seasonal boss at round 14; its completion would otherwise terminate the match.
  mode.rounds[String(round)]={...structuredClone(r13),isBoss:false,isHidden:false};
  if(mode.combatTimeLimit)mode.combatTimeLimit[String(round)]=r13.combatTimeLimit ?? 60;
  if(mode.enemyScale)mode.enemyScale[String(round)]=structuredClone(mode.enemyScale['13'] ?? {atk:1,hp:1,speed:1});
 }
 mode.rounds['30']={...oldBoss,isBoss:true,isHidden:false};
 mode.bossRound=30;mode.lastRound=30;mode.hiddenRound=null;
 if(Array.isArray(mode.spRounds))mode.spRounds=mode.spRounds.filter(r=>r<=13);
 return {data,modeId};
}
const ext=extendModeForResearch();
const hash=x=>crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,'data',x))).digest('hex');
const ssot=Object.fromEntries(['cards.json','covenants.json','rules.json'].map(x=>[x,hash(x)]));
const {auditSSOT}=await import('../src/ssot.mjs');
assert.ok(auditSSOT(ROOT,{checkLock:true}).ok,'V5.0 canonical lock mismatch');
const started=Date.now(), rows=[], trials=[], failures=[];
let totalBuys=0,totalSells=0,totalRefreshes=0,at15=0,battlesStubbed=0;
function transact(ps,m,r,api){
 const start={funds:ps.funds,level:ps.shop.level,free:ps.shop.freeRefreshes};
 const stats={buys:0,sells:0,refreshes:0,spentRefresh:0,freeRefresh:0};
 if(r===15||r===16){
  assert.ok(start.free>=5,`R${r}: free refresh quota <5 for ${ps.playerId}`);
  // Spend the 5 round-bonus refreshes BEFORE buying cards; no funds grants used.
  for(let i=0;i<5;i++){
   const before=ps.funds;
   const reply=ps.refresh();assert.equal(reply?.ok,true,`R${r} free refresh failed: ${JSON.stringify(reply)}`);
   assert.equal(ps.funds,before,`R${r} free refresh charged funds`);
   stats.freeRefresh++;stats.refreshes++;
  }
  if(start.free===5 && ps.funds>=ps.gd.refreshPrice){
   const before=ps.funds;const reply=ps.refresh();assert.equal(reply?.ok,true);
   assert.equal(before-ps.funds,ps.gd.refreshPrice,'6th refresh did not pay native price');
   stats.spentRefresh+=before-ps.funds;stats.refreshes++;
  }
 } else if(ps.funds>=ps.gd.refreshPrice && r%3===0){
  const before=ps.funds; const reply=ps.refresh();
  if(reply?.ok){stats.refreshes++;stats.spentRefresh+=before-ps.funds;}
 }
 // Native level-up with native spending, no external funds.
 if([3,6,9,12,14].includes(r)&&ps.shop.level<ps.gd.maxShopLevel&&ps.funds>=ps.shop.upgradePrice){
  const reply=ps.levelUp();assert.equal(reply?.ok,true,`Native level-up failed: ${JSON.stringify(reply)}`);
 }
 const beforeShop=ps.shop.slots.slice();
 for(let i=0;i<beforeShop.length;i++){
  if(stats.buys>=2)break;
  const s=ps.shop.slots[i];
  if(!s||s.kind!=='chess'||s.sold||ps.priceOf(s)>ps.funds)continue;
  if(ps.handSlot('chess')<0){
   // Selling a normally acquired hand piece is an allowed economic decision. No forced offer or hand transfer.
   const owned=ps.hand.find(x=>x?.kind==='chess'&&!ps.gd.isGolden(x.id));
   if(owned){
    const k=ps.gd.baseIdOf(owned.id);const other=m.order.find(x=>x!==ps);
    const pre=api.probability(other,k,{maxTier:6});
    const sale=ps.sell(owned.uid);
    if(sale?.ok){stats.sells++;assert.equal(api.probability(other,k,{maxTier:6}),pre,'Sale affected teammate weight');}
   }
  }
  if(ps.handSlot('chess')<0)break;
  const buy=ps.buy(i);
  if(buy?.ok){stats.buys++;}
 }
 // Prompt a legitimate sale at R8 and R12 when available, to exercise seller feedback without injected cards.
 if([8,12].includes(r)){
  const card=ps.hand.find(x=>x?.kind==='chess'&&!ps.gd.isGolden(x.id));
  if(card){
   const id=ps.gd.baseIdOf(card.id); const ownerBefore=api.probability(ps,id,{maxTier:6});
   const other=m.order.find(x=>x!==ps),otherBefore=api.probability(other,id,{maxTier:6});
   const sold=ps.sell(card.uid);
   if(sold?.ok){stats.sells++;
    assert.ok(api.probability(ps,id,{maxTier:6})>=ownerBefore,'Seller feedback not applied');
    assert.equal(api.probability(other,id,{maxTier:6}),otherBefore,'Teammate weight mutated');
   }
  }
 }
 return {player:ps.playerId,round:r,fromFunds:start.funds,toFunds:ps.funds,freeAtStart:start.free,freeAtEnd:ps.shop.freeRefreshes,
  shopLevelBefore:start.level,shopLevelAfter:ps.shop.level,...stats};
}
function runTrial(seed){
 const h=makeMatch({mode:'coop',modeId:ext.modeId,difficulty:'NORMAL',humans:4,bots:0,seed,data:ext.data,
  fake:true,botRehearsal:0,instant:true,captureFrames:false});
 const m=h.m;let api=null;
 try{
  h.start();
  if(m.bondChoice?.picked===null){const result=m.pickBondGroup(m.order[0],0,m.setupRevision);
   assert.equal(result?.ok,true,'Early bond-group choice failed');}
  api=installNativeDynamicEconomy(m);
  const beginning=Date.now();
  let reached=0,playerActions=0;
  for(let r=1;r<=maxRound;r++){
   h.toPrep(r,{maxSteps:250000});
   assert.equal(m.phase,'PREP');assert.equal(m.round,r);
   reached=r;
   for(const ps of m.order){
    const row=transact(ps,m,r,api);rows.push({seed,...row});
    totalBuys+=row.buys;totalSells+=row.sells;totalRefreshes+=row.refreshes;playerActions++;
   }
   h.invariants();
  }
  const fakeCount=h.m?m._battleSeq||0:0;
  battlesStubbed+=fakeCount;
  if(reached>=15)at15++;
  return {seed,completed:true,reached,players:m.order.length,buyActions:rows.filter(x=>x.seed===seed).reduce((s,x)=>s+x.buys,0),
   sellActions:rows.filter(x=>x.seed===seed).reduce((s,x)=>s+x.sells,0),battleModel:'FakeBattle',durationMs:Date.now()-beginning};
 }finally{api?.uninstall();m.dispose();}
}
for(let i=0;i<seeds;i++){
 const seed=20261118+i;
 try{const item=runTrial(seed);trials.push(item);if(i%10===0||i===seeds-1)console.log(`[V5.3.3] ${i+1}/${seeds} native Match round progress to ${maxRound} PASS`);}
 catch(e){failures.push({seed,message:String(e?.message||e),stack:String(e?.stack||e)});console.error(`[V5.3.3] seed ${seed} FAILED: ${e?.message}`);break;}
}
fs.mkdirSync(out,{recursive:true});
function write(name,data){fs.writeFileSync(path.join(out,name),JSON.stringify(data,null,2)+'\n','utf8');}
const quote=s=>'"'+String(s).replaceAll('"','""')+'"';
fs.writeFileSync(path.join(out,'V5.3.3_逐回合原生经济.csv'),[Object.keys(rows[0]||{seed:0}).join(','),...rows.map(x=>Object.values(x).map(quote).join(','))].join('\n')+'\n','utf8');
const success=!failures.length&&trials.length===seeds;
const result={schema:'weishu.v533.native-match-round-economy/1',pin:PIN,sourceVersion:revision,ssot,
 completed:trials.length,planned:seeds,success,errors:failures,roundReached:maxRound,
 originalModeSeasonEnding:14,fixtureExtension:'round 14..29 reuse native round 13 normal-wave config; round 30 boss copied from original; research data clone only',
 nativeEconomicTransactionCalls:true,realRoundTransitions:true,scriptedCombat:true,nativeBossBattles:0,formalEndlessValidation:false,formal300LayerEconomicAcceptance:false,
 counts:{trialsToRound15:at15,buys:totalBuys,sells:totalSells,refreshes:totalRefreshes,stubBattleCount:battlesStubbed},trials,
 limitations:['Match phase, income, buy, sell, levelUp, refresh and copy ledger are the pinned native JS methods.',
  'This is an experimental extension of the upstream season to test the proposed 15th-round refresh rule, NOT proof of the full endless mode.',
  'Battles use upstream FakeBattle with deterministic no-leak result; no damage or survival claims.',
  'AI/scripted player policies replace human economic decisions; no legitimate 300-layer formation is measured.',
  'The dynamic economy adapter is installed only on study Match objects and is not enabled in public gameplay.',
  'No explicit hand-selected high-tier offers or externally granted economic funds during lifecycle tests.'],elapsedMs:Date.now()-started};
write('V5.3.3_原生回合推进审计.json',result);
write('V5.3.3_执行状态.json',{success,planned:seeds,completed:trials.length,nativeRound15Runs:at15,
 nativeBossBattles:0,formalEconomicAcceptance:0});
if(!success)process.exitCode=4;
else console.log(`[V5.3.3] ${trials.length}/${seeds} native Match research-mode economic lifecycles reached round ${maxRound}. Native Boss runs=0.`);
