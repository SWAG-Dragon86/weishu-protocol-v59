import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { candidateDigest, root, reportFolder, rc3Calibration } from './prepare-v59-rc1.mjs';

assert.ok(rc3Calibration);
const folder=path.join(root,'reports',reportFolder);
const prior=path.join(root,'reports','v59-rc3-delivery');
const jsonl=(source,pattern)=>fs.readdirSync(source).filter(name=>pattern.test(name)).sort().flatMap(name=>
  fs.readFileSync(path.join(source,name),'utf8').split('\n').filter(Boolean).map(line=>({...JSON.parse(line),ledger:name})));
const standard=jsonl(folder,/^standard-\d+\.jsonl$/);
const layoutAcceptance=jsonl(folder,/^layout-acceptance-\d+\.jsonl$/);
const historical=jsonl(folder,/^history-\d+\.jsonl$/);
const noMajor=jsonl(folder,/^main-off-\d+\.jsonl$/);
const probes=jsonl(folder,/^calibrate-\d+\.jsonl$/);
const old=jsonl(prior,/^standard-\d+\.jsonl$/);
assert.equal(standard.length,140);
assert.equal(noMajor.length,44);
assert.ok([...standard,...historical,...noMajor,...layoutAcceptance].every(r=>r.candidateDigest===candidateDigest));
const save=(file,data)=>fs.writeFileSync(path.join(folder,file),JSON.stringify(data,null,2)+'\n');
const csv=(file,cols,rows)=>fs.writeFileSync(path.join(folder,file),
  '\uFEFF'+[cols,...rows].map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n');
const sum=a=>a.reduce((n,x)=>n+x,0);
const identity=r=>[r.source,r.target,r.route,r.blessing].join('|');
const comparison=(list,r,route=null)=>list.find(x=>x.source===r.source&&x.target===r.target&&x.route===route);
const own=r=>r.hits.filter(hit=>hit.owner===r.target);
const routeHit=hit=>hit.tags.some(tag=>tag.startsWith('custom:evolution:')||tag.startsWith('custom:kjerag:'));
const bondHit=hit=>hit.tags.some(tag=>tag.startsWith('bond:'));
const median=values=>{
  const x=values.slice().sort((a,b)=>a-b);
  return (x[Math.floor((x.length-1)/2)]+x[Math.floor(x.length/2)])/2;
};
const routeTables=[...standard.filter(r=>r.route),...layoutAcceptance].map(row=>{
  const none=comparison(noMajor,row), bond=comparison(standard,row);
  assert.ok(none?.noMajor&&bond);
  const original=old.find(r=>identity(r)===identity(row));
  assert.ok(original);
  const hits=own(row);
  const directRoute=sum(hits.filter(routeHit).map(x=>x.damage));
  const directBond=sum(hits.filter(x=>!routeHit(x)&&bondHit(x)).map(x=>x.damage));
  const untagged=row.credit-directRoute-directBond;
  const field=row.results.find(x=>x.players.includes(row.target));
  const nearby=field.operators.filter(u=>u.owner===row.target);
  const life=nearby.map(unit=>{
    let since=null,activeSeconds=0;
    for(const e of row.lifecycle.filter(e=>e.uid===unit.uid&&e.owner===row.target)){
      if(e.kind==='deploy'&&since===null)since=e.t;
      if(e.kind==='death'&&since!==null){activeSeconds+=e.t-since;since=null;}
    }
    if(since!==null)activeSeconds+=Math.max(0,field.measured.elapsed-since);
    return {id:unit.id,uid:unit.uid,activeSeconds,aliveAtStop:unit.alive,damage:unit.damage};
  });
  return {route:row.route,blessing:row.blessing,seed:row.seed,source:row.source,battleLedger:row.ledger,
    before86:original.credit,credit:row.credit,gap:Math.max(0,3000000-row.credit),
    taggedRoute:directRoute,taggedBond:directBond,untagged,taggedFraction:(directRoute+directBond)/Math.max(1,row.credit),
    withoutMain: none.credit, baseMainDelta:bond.credit-none.credit, routeDelta:row.credit-bond.credit,
    facing:row.layout??null,statComparison:row.layout?'ROUTE_AND_FACING_CHANGED':'MATCHED_ROSTER_AND_FACING',
    elapsed:row.seconds,endHealth:row.remaining,meanActiveSeconds:sum(life.map(u=>u.activeSeconds))/life.length,
    events:field.routes?.[row.target]?.[row.route]??{},life};
});
save('route-mechanics.json',{candidateDigest,rows:routeTables});
csv('route-mechanics.csv',['路线','祝福','种子','来源','86c23c3伤害','调整后伤害','缺口','路线标签伤害','盟约标签伤害','其余伤害','标签占比',
  '同阵容关闭主盟约','主盟约净边际','进化或进化加站位净边际','对照口径','朝向','游戏秒','平均在场秒','触发计数'],
  routeTables.map(r=>[r.route,r.blessing,r.seed,r.source,r.before86,r.credit,r.gap,r.taggedRoute,r.taggedBond,r.untagged,r.taggedFraction,
    r.withoutMain,r.baseMainDelta,r.routeDelta,r.statComparison,r.facing,r.elapsed,r.meanActiveSeconds,JSON.stringify(r.events)]));

const invalidFacingProbe=r=>r.layout==='carry-chain'&&/^calibrate-(?:9|10|11|12|13|14)\.jsonl$/.test(r.ledger);
const sensitivity=Object.entries(Object.groupBy(probes.filter(r=>r.probe&&!invalidFacingProbe(r)),
  r=>JSON.stringify([r.route,r.blessing,r.probe.anchorDelta,r.probe.fields??null,r.layout??null,r.sameHistory,r.candidateDigest]))).map(([key,rows])=>{
  const [route,blessing,anchor,fields,layout,sameHistory,profile]=JSON.parse(key);
  const limited=[...new Map(rows.map(r=>[identity(r),r])).values()];
  const before=limited.map(row=>{
    const reference=probes.find(r=>!r.probe&&r.candidateDigest===row.candidateDigest&&identity(r)===identity(row));
    assert.ok(reference);
    return row.credit-reference.credit;
  });
  return {route,blessing,anchor,fields,layout,sameHistory,profile,
    tests:limited.length,independentSeeds:new Set(limited.map(r=>r.seed)).size,
    min:Math.min(...limited.map(r=>r.credit)),median:median(limited.map(r=>r.credit)),max:Math.max(...limited.map(r=>r.credit)),
    medianDelta:median(before),pass:limited.filter(r=>r.meetsSingleFloor).length};
});
save('parameter-sensitivity.json',{candidateDigest,rejectedFacingRows:probes.filter(invalidFacingProbe).length,rows:sensitivity});
csv('parameter-sensitivity.csv',['路线','祝福','加至300层的锚点增量','其他探针字段','站位','同路线历史','样本','独立种子','最低扣血','中位扣血','最高扣血','配对增量中位','过线样本','对照候选摘要'],
  sensitivity.map(r=>[r.route,r.blessing,r.anchor,JSON.stringify(r.fields),r.layout,r.sameHistory,r.tests,r.independentSeeds,
    r.min,r.median,r.max,r.medianDelta,r.pass,r.profile]));

const devour=historical.filter(row=>row.route==='legacy_rule_022').map(row=>{
  const control=comparison(historical,row);
  assert.equal(row.layout,'carry-chain');
  assert.equal(row.layout,control.layout);
  const pairs=row.inheritance.flatMap(event=>event.victims.map(v=>[v.uid,v]));
  const victims=[...new Map(pairs).values()];
  const loss=row.lifecycle.filter(e=>e.kind==='devour-hp-loss'&&e.owner===row.target);
  const scored=victims.map(v=>{
    const events=row.lifecycle.filter(e=>e.uid===v.uid&&e.owner===row.target);
    const firstDeath=events.findIndex(e=>e.kind==='death');
    const returnAt=firstDeath<0?null:events.slice(firstDeath+1).find(e=>e.kind==='deploy')?.t??null;
    const hits=own(row).filter(h=>h.actorUid===v.uid);
    return {...v,healthLoss:sum(loss.filter(e=>e.uid===v.uid).map(e=>e.hpRemoved)),
      firstDeath:firstDeath<0?null:events[firstDeath].t,firstDeathReason:firstDeath<0?null:events[firstDeath].reason,
      returnAt,baseRouteDamage:sum(own(control).filter(h=>h.actorUid===v.uid).map(h=>h.damage)),
      routeDamage:sum(hits.map(h=>h.damage)),
      afterReturn:returnAt===null?0:sum(hits.filter(h=>h.t>=returnAt&&h.actorAlive).map(h=>h.damage)),
      afterDeathPeriodic:sum(hits.filter(h=>h.actorAlive===false&&h.tags.some(t=>t==='periodic'||t==='dot')).map(h=>h.damage))};
  });
  return {seed:row.seed,source:row.source,ledger:row.ledger,credit:row.credit,withoutRouteSameFacing:control.credit,
    facingChanges:row.facingChanges,inheritance:row.inheritance,loss,scored};
});
assert.equal(new Set(devour.map(r=>r.seed)).size,4);
save('devour-specialist.json',{candidateDigest,cut:'300_LAYERS_REAL_DEVOUR_HISTORY',
  inheritanceFormula:'atkFinal and eligible hpFlat × (1 + coefficient); native block retained; no DEF inheritance',rows:devour});
csv('devour-victims.csv',['种子','来源','干员','ID','基础攻击','基础生命','基础防御','原机制流失','首次退场秒','原因','再部署时刻',
  '同站位无进化伤害','进化伤害','再部署后伤害','阵亡后持续伤害'],
  devour.flatMap(r=>r.scored.map(x=>[r.seed,r.source,x.id,x.uid,x.atk,x.maxHp,x.def,x.healthLoss,x.firstDeath,x.firstDeathReason,
    x.returnAt,x.baseRouteDamage,x.routeDamage,x.afterReturn,x.afterDeathPeriodic])));
console.log(JSON.stringify({paired:routeTables.length,sensitivity:sensitivity.length,devour:devour.length}));
