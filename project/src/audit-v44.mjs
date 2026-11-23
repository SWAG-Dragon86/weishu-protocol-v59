/** Reconcile three DIFFERENT measures: Boss shared-pool HP loss, ordinary
 * damageApplied event ledger and per-player CREDIT. Does not claim to have a
 * 112-battle rerun in V5; this is an independent audit of V4.4 user output.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const nearly=(a,b)=>Math.abs(a-b)<1.05;
export function reconcileV44(run){
  const pool=Number(run.damage),events=Number(run.rawDamageAttributionSum),player=Number(run.ppBossDamage);
  const uncredited=Number(run.nativeDamageLedgerByActor?.UNATTRIBUTED??0);
  const inferredLifeLoss=run.bossId==='boss_1' && nearly(pool-events,run.totalBossHp*0.02)
    ? run.totalBossHp*0.02 : 0;
  const eventGap=pool-(events+inferredLifeLoss);
  const creditGap=player-(pool-uncredited);
  const states=[];
  if(inferredLifeLoss>0)states.push('BOSS_1_DRONE_DEATH_2PCT_INFERRED_FROM_UPSTREAM');
  if(uncredited>0)states.push('CUSTOM_ETERNAL_DAMAGE_UNCREDITED_TO_PLAYER');
  if(!nearly(eventGap,0))states.push('POOL_LEDGER_DISAGREEMENT');
  if(!nearly(creditGap,0))states.push('CREDIT_LEDGER_DISAGREEMENT');
  return {bossId:run.bossId,name:run.name,route:run.route,scenario:run.scenario,
    poolDamage:pool,damageApplied:events,inferredLifeLoss,uncredited,playerCredit:player,
    poolMinusEvents:pool-events,creditedShouldBe:pool-uncredited,
    eventGap:Number(eventGap.toFixed(5)),creditGap:Number(creditGap.toFixed(5)),states,
    arithmeticReconciled:nearly(eventGap,0)&&nearly(creditGap,0),
    actualHpChangedTraceCaptured:false,
    formalAccepted:false};
}
export function auditV44(rootDir=root){
 const file=path.join(rootDir,'data','v44-audit-input.json');
 const src=JSON.parse(fs.readFileSync(file,'utf8'));
 const result=src.runs.map(reconcileV44);
 return {kind:'V5.0 independent arithmetic audit of uploaded V4.4 112 records',cases:result.length,
    arithmeticReconciled:result.filter(x=>x.arithmeticReconciled).length,
    inferredDrone2Pct:result.filter(x=>x.inferredLifeLoss>0).length,
    uncreditedEternal:result.filter(x=>x.uncredited>0).length,
    nativeEventConfirmation:'PENDING: V4.4 did not log hpChanged.kind',
    formalAccepted:0,records:result};
}
