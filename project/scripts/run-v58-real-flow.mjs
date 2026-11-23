#!/usr/bin/env node
/** Real native combat baseline 1..3. DOES NOT use FakeBattle, test waves or arbitrary grants.
 * A premature elimination is reported as gameplay outcome, not a program error.
 */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const argv=process.argv.slice(2),value=(k,d)=>{const i=argv.indexOf(k);return i<0?d:argv[i+1]};
const repo=path.resolve(value('--engine','')),out=path.resolve(value('--out','results/v58-p0-p2'));
const imp=p=>import(pathToFileURL(path.join(repo,p)).href);
process.env.SP_WEISHU_V54='1';process.env.SP_WEISHU_V57='1';process.env.SP_WEISHU_V58='1';
process.env.SP_WEISHU_V58_RESEARCH='0';
const {makeMatch,legalTileFor}=await imp('test/match/harness.js');
const {collectViolations}=await imp('server/match/invariants.js');
const trials=[];const maxRound=3;
for(const seed of [20261119]){
 let h;try{
  h=makeMatch({humans:4,bots:0,mode:'coop',difficulty:'NORMAL',seed,
    fake:false,clientCombat:false,instant:true,botRehearsal:0,captureFrames:false});
  const m=h.m;h.start();let reached=0,actions=0;
  for(let r=1;r<=maxRound;r++){
   const ok=h.drive(()=>Boolean(h.ended)||(m.phase==='PREP'&&m.round===r),{maxSteps:400000});
   assert.ok(ok,`Native flow step limit reached before R${r}: round=${m.round}, phase=${m.phase}, seed=${seed}`);
   if(h.ended)break;
   reached=r;
   for(const ps of m.alivePlayers()){
    // Buy an actual offered shop chess with current funds. No forced shop contents, no free funds.
    const pos=ps.shop.slots.findIndex(o=>o&&o.kind==='chess'&&!o.sold&&ps.funds>=ps.priceOf(o));
    if(pos>=0&&ps.buy(pos)?.ok)actions++;
    for(const loc of ps._chessLocations().filter(x=>x.area==='hand')){
      if(ps.deployCount>=ps.deployCap)break;
      const xy=legalTileFor(m,ps,loc.piece.id);
      if(xy&&ps.move(loc.piece.uid,{area:'board',row:xy[0],col:xy[1]})?.ok)actions++;
    }
   }
   const violations=collectViolations(m);
   assert.deepEqual(violations,[],`native R${r} invariants: ${violations.slice(0,3).join('; ')}`);
  }
  const audit=m._v54.audit();
  assert.ok(audit.stats.nativeServerConstructed>0,'No native server Battle was constructed');
  assert.ok(audit.stats.nativeResultCalls>0,'No native server Battle was settled');
  assert.equal(audit.stats.fakeServerConstructed,0,'Unexpected FakeBattle construction');
  assert.equal(audit.stats.fakeResultCalls,0,'Unexpected FakeBattle settlement');
  assert.equal(audit.stats.otherServerConstructed,0,'Unexpected server Battle implementation');
  assert.equal(audit.stats.errors,0,'Battle audit recorded engine errors');
  assert.equal(m.errorCount,0,'Native Match recorded engine errors');
  trials.push({seed,actualRealCombat:true,reachedPrepRound:reached,maxRound,
   performedNativeEconomyActions:actions,ended:Boolean(h.ended),outcome:h.ended,
   battleCounters:audit.stats,
   engineErrors:m.errorCount||0,formalBossAccepted:0,
   genuineSurvivalTo30:false,
   note:'Original Native Battle, no FakeBattle. Short R1-R3 smoke; cannot prove R30 survival or 300-layer Boss.'});
 }finally{h?.m?.dispose()}
}
const report={schema:'weishu.v58.early-native-combat/1',success:trials.length===1,
 actualNativeCombatSource:'UPSTREAM_BATTLE',fakeBattleUsed:false,proofScope:'ROUND_1_TO_3_ONLY',
 official300BossAccepted:0,trials};
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'V5.8_四人真实原生战斗短流程.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
