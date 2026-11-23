/** V5.0 read-only native Battle telemetry, no replacement of upstream calculations.
 * Source of truth for HP loss is `hpChanged`. `damageApplied` is a subset of HP
 * changes (ordinary damage), and must NEVER be summed on top of it.
 */
const round = n => Number.isFinite(n) ? Math.round(n*1e6)/1e6 : 0;
const who = u => u?.name ?? u?.defId ?? (typeof u === 'string' ? u : null);
const boss = u => u?.side === 'enemy' && u?.isBoss === true;
const add = (obj,key,n) => obj[key] = (obj[key]||0) + n;
export function installV50NativeLedger(battle,{maxEvents=120000}={}) {
  if(!battle || typeof battle.on!=='function') throw new TypeError('Battle.on required');
  const events=[], totals={byKind:{},byCredit:{},byType:{},byTarget:{},hpLost:0,damageApplied:0,
    unattributed:0,credited:0,ordinary:0,otherLoss:0,dropped:0};
  const knownDamages=[]; // mirrored subset only; for consistency checking
  const append=e=> { if(events.length < maxEvents)events.push(e); else totals.dropped++; };
  battle.on('hpChanged', c=>{
    if(!boss(c?.target) || !(c.delta<0))return;
    const amount=-Number(c.delta);
    if(!(amount>0) || !Number.isFinite(amount))throw new Error('Invalid HP loss');
    const kind=String(c.kind??'unknown');
    const actor=who(c.credit??c.source)??'UNATTRIBUTED';
    const creditOwner=c.credit?.side==='ally' ? c.credit.ownerId??null : null;
    totals.hpLost+=amount;
    add(totals.byKind,kind,amount);
    add(totals.byCredit,actor,amount);
    add(totals.byType,c.dmg?.type??'hpLoss',amount);
    add(totals.byTarget,who(c.target)??'UNKNOWN',amount);
    if(creditOwner===null)totals.unattributed+=amount;
    else totals.credited+=amount;
    if(kind==='damage')totals.ordinary+=amount;else totals.otherLoss+=amount;
    append({t:round(battle.time??0),event:'bossHpChanged',kind,
      amount:round(amount),actor,source:who(c.source),creditOwner,
      dmgType:c.dmg?.type??null,tags:(c.dmg?.tags||[]).slice(0,10),
      target:who(c.target),bossPoolHp:round(c.target?.bossPool?.hp??NaN)});
  });
  battle.on('damageApplied',c=>{
    if(!boss(c?.target) || !(Number(c.hpRemoved)>0))return;
    totals.damageApplied+=Number(c.hpRemoved);
    if(knownDamages.length<maxEvents)knownDamages.push({kind:c.kind??'damage',hpRemoved:Number(c.hpRemoved),actor:who(c.credit??c.source)});
  });
  battle.on('death',c=>{
    const u=c?.unit??c?.victim;
    if(u?.side!=='enemy')return;
    append({t:round(battle.time??0),event:'enemyDeath',target:who(u),killer:who(c?.killer??c?.credit),reason:c?.reason??null});
  });
  battle.on('skillStart',c=>{
    if(!c?.unit)return;
    append({t:round(battle.time??0),event:'skillStart',unit:who(c.unit),isBoss:boss(c.unit),skill:c.skill?.id??null});
  });
  return {
    events,totals,
    finish({poolBefore,poolAfter,creditedByEngine=null}={}){
      const poolLoss = Number.isFinite(poolBefore)&&Number.isFinite(poolAfter)?poolBefore-poolAfter:null;
      const mismatch=poolLoss===null?null:poolLoss-totals.hpLost;
      const creditedMismatch=creditedByEngine===null?null:Number(creditedByEngine)-totals.credited;
      const ordinaryMismatch=totals.ordinary-totals.damageApplied;
      const pass=(totals.dropped===0 && mismatch!==null && Math.abs(mismatch)<0.01 &&
        Math.abs(ordinaryMismatch)<0.01 && (creditedMismatch===null || Math.abs(creditedMismatch)<0.01));
      return {status:pass?'RECONCILED':'NEEDS_REVIEW',poolBefore,poolAfter,poolLoss,
        hpChangedTotal:totals.hpLost,ordinaryDamage:totals.ordinary,nonDamageHpLoss:totals.otherLoss,
        unattributed:totals.unattributed,credited:totals.credited,creditedByEngine,
        mismatches:{pool:mismatch,ordinary:ordinaryMismatch,credit:creditedMismatch},
        totals,events};
    }
  };
}
