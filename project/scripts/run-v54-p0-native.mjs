#!/usr/bin/env node
/** V5.4 4xP0: real native Match phases + economy methods, scripted FakeBattle only for combat.
 * IMPORTANT: Boss phase/settlement is native, damage is not. Never claim a genuine Boss damage run.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),argv=process.argv.slice(2);
const arg=(k,d)=>{const p=argv.indexOf(k);return p<0?d:argv[p+1]};
const engine=path.resolve(arg('--engine',''));
const out=path.resolve(arg('--out',path.join(root,'results/v54-p0')));
const seeds=Number(arg('--seeds','20'));
const endRound=Number(arg('--end-round','17'));
if(!Number.isInteger(seeds)||seeds<1||seeds>150)throw Error('--seeds must be 1..150');
if(!Number.isInteger(endRound)||endRound<16||endRound>40)throw Error('--end-round must be 16..40');
const pin='55f528e9fc4872388360ee85e13eca8594856204';
let revision=null;
try{if(fs.existsSync(path.join(engine,'.git')))revision=execFileSync('git',['-C',engine,'rev-parse','HEAD'],{encoding:'utf8'}).trim();}catch{}
if(!revision && fs.existsSync(path.join(engine,'.yoshu-source-revision')))revision=fs.readFileSync(path.join(engine,'.yoshu-source-revision'),'utf8').trim();
assert.equal(revision,pin,'Native pinned revision mismatch');
for(const p of ['test/match/harness.js','server/match/weishuV54.mjs','.weishu-v54-patch-manifest.json'])assert.ok(fs.existsSync(path.join(engine,p)),`missing ${p}`);
const {auditSSOT}=await import('../src/ssot.mjs');
assert.ok(auditSSOT(root,{checkLock:true}).ok,'V5.0 official SSOT drift');
process.env.SP_WEISHU_V54='1';
const {makeMatch}=await import(pathToFileURL(path.join(engine,'test/match/harness.js')).href);
const {FakeBattle}=await import(pathToFileURL(path.join(engine,'test/match/fakeBattle.js')).href);
const started=Date.now(),failures=[],rows=[],summaries=[];
let realBossBattles=0,fakeBossBattles=0,allFake=0;
let totalExternalFreeUsed=0,totalPaidAfterBase=0,totalExtraAfterFive=0;
const unusualFree=[];
const run=(seed)=>{
  const h=makeMatch({mode:'coop',difficulty:'NORMAL',humans:4,bots:0,seed,
    fake:true,botRehearsal:0,instant:true,captureFrames:false});
  const m=h.m,api=m._v54;
  if(!api)throw Error('P0 module was not installed in native Match constructor');
  let reached=0,transactions=0;
  try{
    // For the real Match phase machine, the R14 Boss battle's damage is deterministically scripted.
    // The match still uses its original R14 boss wave, pairing, settlement and win/lose decisions.
    FakeBattle.script=battle=>({duration:battle.kind==='boss'||battle.kind==='hidden'?Infinity:3,
      bossDps:battle.kind==='boss'||battle.kind==='hidden'?1e12:0,
      leaks:{},layerGains:{},coins:{}});
    h.start();
    for(let r=1;r<=endRound;r++){
      h.toPrep(r,{maxSteps:400000});
      reached=r;
      const waitingForHiddenCore=r===m.gd.hiddenRound && !api.endlessStarted;
      if(r>=15 && !waitingForHiddenCore){
        assert.ok(api.endlessStarted,`round ${r} was reached without Boss->endless transition`);
        assert.ok(api.trace.some(x=>x.t==='boss14-cleared-enter-endless'||x.t==='hidden-core-finished-enter-endless'),
          'No original Boss settlement transition recorded');
        assert.ok(m.wave?.spawns?.length>0,`R${r} endless normal enemy wave is empty`);
      }
      for(const ps of m.order){
        const freeBefore=ps.shop.freeRefreshes,baseBefore=ps._v54FreeBase;
        assert.equal(baseBefore,r>=15?5:0,`R${r} base quota wrong for ${ps.playerId}`);
        if(r>=15){
          for(let j=0;j<5;j++){
            const gold=ps.funds;
            assert.equal(ps.refresh().ok,true,'native refresh failed');
            assert.equal(ps.funds,gold,'free refresh charged native funds');
            transactions++;
          }
          assert.equal(ps._v54FreeBase,0,'base quota did not spend exactly five');
          // A native onRefresh trait can grant MORE free refreshes while the five base
          // charges are being used. The sixth click is therefore NOT necessarily paid.
          // Account for exactly what the native shop held BEFORE the next click.
          // This occurred naturally in the player's 10th seed, 20261128.
          const extraBefore=ps.shop.freeRefreshes;
          if(extraBefore>0 || ps.funds>=ps.gd.refreshPrice){
            const cashBefore=ps.funds;
            assert.equal(ps.refresh().ok,true,'native sixth refresh failed');
            const cashSpent=cashBefore-ps.funds;
            const expectedSpent=extraBefore>0?0:ps.gd.refreshPrice;
            assert.equal(cashSpent,expectedSpent,
              `R${r} ${ps.playerId}: native charge mismatch (freeBefore=${extraBefore}; `+
              `goldBefore=${cashBefore}; source=${ps._v54FreeLedger.at(-1)?.source})`);
            const actual=ps._v54FreeLedger.at(-1);
            const expectedSource=extraBefore>0?'external':'paid';
            assert.equal(actual.source,expectedSource,
              `R${r} ${ps.playerId}: free source accounting mismatch`);
            assert.equal(actual.fundsSpent,expectedSpent,
              `R${r} ${ps.playerId}: free ledger money mismatch`);
            if(extraBefore>0){
              totalExternalFreeUsed++;
              unusualFree.push({seed,round:r,playerId:ps.playerId,externalBeforeSixth:extraBefore,
                source:actual.source,charged:cashSpent});
            }else totalPaidAfterBase++;
            transactions++;
          }
          if(ps.shop.freeRefreshes>0){
            // External charges acquired during native refresh are always preserved;
            // they are deliberately not merged into the expiring base quota.
            totalExtraAfterFive++;
          }
        }else if(r%3===0 && ps.funds>=ps.gd.refreshPrice){
          const reply=ps.refresh(); if(reply?.ok)transactions++;
        }
        if([3,5,8,10,12].includes(r)&&ps.shop.level<ps.gd.maxShopLevel&&ps.funds>=ps.shop.upgradePrice){
          assert.equal(ps.levelUp().ok,true,'native upgrade failed');transactions++;
        }
        const idx=ps.shop.slots.findIndex(s=>s?.kind==='chess'&&!s.sold&&ps.priceOf(s)<=ps.funds);
        if(idx>=0&&ps.handSlot('chess')>=0){
          const res=ps.buy(idx);if(res?.ok)transactions++;
        }
        if([8,12].includes(r)){
          const card=ps.hand.find(x=>x?.kind==='chess'&&!ps.gd.isGolden(x.id));
          if(card){
            const base=ps.gd.baseIdOf(card.id);
            const other=m.order.find(p=>p!==ps);
            const baseline=api.probability(other,base,{maxTier:6});
            const sale=ps.sell(card.uid);
            if(sale?.ok){transactions++;assert.equal(api.probability(other,base,{maxTier:6}),baseline,'sale affected a teammate');}
          }
        }
        rows.push({seed,round:r,playerId:ps.playerId,normalWaveSpawns:m.wave?.spawns?.length??null,
          bossWaveFields:m.bossWaves?.length??null,balance:ps.funds,shopLevel:ps.shop.level,
          baseFreeAtPrep:baseBefore,totalFreeAtPrep:freeBefore,baseFreeRemaining:ps._v54FreeBase,
          totalFreeRemaining:ps.shop.freeRefreshes,normalCards:ps._chessLocations().filter(x=>!ps.gd.isGolden(x.piece.id)).length,
          eliteCards:ps._chessLocations().filter(x=>ps.gd.isGolden(x.piece.id)).length});
      }
      h.invariants();
    }
    const report=api.audit();
    const fakeBoss=report.fights.filter(x=>x.kind==='FAKE'&&x.battleType==='boss').length;
    const nativeBoss=report.fights.filter(x=>x.kind==='NATIVE_SERVER'&&x.battleType==='boss').length;
    const countFake=report.fights.filter(x=>x.kind==='FAKE').length;
    assert.ok(fakeBoss>=1,'Original R14 Boss did not construct scripted combat');
    assert.equal(nativeBoss,0,'Fake Battle should not be classified as native Boss');
    assert.ok(report.stats.fakeServerConstructed>0,'Fake Battle count is unexpectedly zero');
    assert.equal(report.errors.length,0,'Native Match reported runtime errors');
    assert.ok(report.transitions.some(x=>x.t==='boss14-cleared-enter-endless'||x.t==='hidden-core-finished-enter-endless'),
      'Missing native R14 Final Assault/optional Hidden Core victory transition');
    fakeBossBattles+=fakeBoss;realBossBattles+=nativeBoss;allFake+=countFake;
    return {seed,passed:true,reached,transactions,transition:report.transitions,
      combat:{stubBattles:countFake,stubBossBattles:fakeBoss,nativeServerBossBattles:nativeBoss,
        fakeResultCalls:report.stats.fakeResultCalls,nativeResultCalls:report.stats.nativeResultCalls},
      saleEvents:report.saleEvents.length,refundEvents:report.players.reduce((s,x)=>s+x.freeLedger.filter(y=>y.event==='grant'&&y.expired>0).length,0),
      userReportedErrors:report.errors.length,formalRealBossAccepted:false};
  }finally{m.dispose();}
};
for(let i=0;i<seeds;i++){
  const seed=20261119+i;
  try{summaries.push(run(seed));console.log(`[V5.4] ${i+1}/${seeds} original R14 Boss settlement -> endless R${endRound} PASS`);}
  catch(e){failures.push({seed,message:String(e?.message??e),stack:String(e?.stack??e)});
    console.error(`[V5.4] FAILED seed ${seed}: ${e?.stack||e}`);break;}
}
fs.mkdirSync(out,{recursive:true});
const emit=(file,x)=>fs.writeFileSync(path.join(out,file),JSON.stringify(x,null,2)+'\n','utf8');
const hashes=Object.fromEntries(['cards.json','covenants.json','rules.json'].map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'data',f))).digest('hex')]));
const success=failures.length===0&&summaries.length===seeds;
const audit={schema:'weishu.v54.p0.native-match-economy/1',pin,ssot:hashes,success,completed:summaries.length,planned:seeds,
 realMatchRounds:true,realBossPhase:true,realBossSettlement:true,
 bossDamageModel:'UPSTREAM_FAKEBATTLE',nativeBossDamageRuns:realBossBattles,fakeBossBattles,
 allFakeBattleInstances:allFake,formalBossDamageAcceptance:false,
 freeRefreshSourceAudit:{externalUsedOnSixth:totalExternalFreeUsed,
  paidOnSixth:totalPaidAfterBase,extraRemainingAfterSixth:totalExtraAfterFive,
  examples:unusualFree.slice(0,30)},
 nativeEconomicOperations:true,round15FreeBaseVerified:success,customEndlessEntryVerified:success,
 results:summaries,errors:failures,elapsedMs:Date.now()-started,
 limitations:['The native Match R14 boss phase and settlement are executed, but combat is generated by the upstream FakeBattle script.',
 'The extension reuses the official R13 ordinary-wave template after R14; the post-boss difficulty curve is unbalanced and provisional.',
 'The pinned upstream engine has no official endless design; no 300-layer balance or legal equipment progression claim is made.',
 'Normal shop rolls are seeded and native, while the economic policy is a simple deterministic purchasing script, not optimal human play.',
 'The default client-side browser battle is not covered by this server-side FakeBattle run.',
 'Native onRefresh traits may add extra free charges during the five base clicks: sixth-click cost depends on remaining external charges.']};
emit('V5.4_P0_原生Boss转无尽_审计.json',audit);
emit('V5.4_P0_执行状态.json',{success,completed:summaries.length,planned:seeds,
 nativeBossDamageRuns:realBossBattles,fakeBossBattles,realMatchRounds:true,bossTransition:summaries.length});
if(rows.length){const cols=Object.keys(rows[0]);const q=x=>'"'+String(x).replaceAll('"','""')+'"';
 fs.writeFileSync(path.join(out,'V5.4_P0_逐回合经济.csv'),[cols.join(','),...rows.map(r=>cols.map(c=>q(r[c])).join(','))].join('\n')+'\n','utf8');}
if(!success)process.exitCode=5;
