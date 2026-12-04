import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { root } from './prepare-v59-rc1.mjs';
import { openConvergence } from '../rc3/convergence.mjs';

const folder='reports/v59-rc3-convergence';
const prior='reports/v59-rc3-calibration';
const read=rel=>JSON.parse(fs.readFileSync(path.join(root,rel),'utf8'));
const save=(name,rows)=>fs.writeFileSync(path.join(root,folder,name),JSON.stringify(rows)+'\n');
const original=read('reports/v59-rc3/audit-source/44席分层抽样回放输入.json');
const history=read(prior+'/history-inputs.json');
const sets=new Map(original.map(row=>[row.bondId,row.routes]));

if(process.argv.includes('--prepare-training')){
  const ordinary=original.map(row=>({...row,routes:row.routes.filter(id=>openConvergence.has(id)&&id!=='legacy_rule_015')}))
    .filter(row=>row.routes.length);
  for(const row of ordinary.filter(r=>r.routes.includes('legacy_rule_023'))){
    const seat=row.inputs.flatMap(field=>field.players).find(p=>p.playerId===row.target);
    assert.ok(seat.weishuResearchRoutes.some(r=>r.routeId==='legacy_rule_023')&&
      Array.isArray(seat.weishuGrowth)&&seat.weishuGrowth.length,'Growth must come from a real Growth campaign');
  }
  const blessings=[
    ...original.filter(r=>r.bondId==='yanShip').map(r=>({...r,routes:['legacy_rule_015'],historicalBlessing:'martial'})),
    ...history.filter(r=>r.routes[0]==='legacy_rule_015'),
  ];
  save('training-inputs.json',[...ordinary,...blessings]);
  const checkpoints=new Map();
  for(const row of [...ordinary,...blessings])for(const route of row.routes){
    const key=[route,row.historicalBlessing??''].join('/');
    if(!checkpoints.has(key))checkpoints.set(key,{...row,routes:[route]});
  }
  save('stress-inputs.json',[...checkpoints.values()]);
  const priorRows=[0,1,2,3].flatMap(i=>fs.readFileSync(path.join(root,prior,'standard-'+i+'.jsonl'),'utf8')
    .trim().split('\n').map(JSON.parse));
  const low=priorRows.filter(r=>r.route==='legacy_rule_022').sort((a,b)=>a.credit-b.credit)[0];
  const diagnostic=original.find(r=>r.source===low.source&&r.target===low.target);
  assert.ok(diagnostic);
  save('devour-failure-input.json',[{...diagnostic,routes:['legacy_rule_022']}]);
  console.log(JSON.stringify({training:ordinary.length+blessings.length,devour:{seed:low.seed,source:low.source,credit:low.credit}}));
}else{
  const admission=read(folder+'/admission.json');
  const supplement=process.argv.includes('--victoria-supplement');
  const declared=read(folder+(supplement?'/victoria-recruitment.json':'/preregistered-cohorts.json')).groups;
  const holdouts=[];
  const rosterFailures=[];
  const growthTraining=[];
  for(const [group,plan] of Object.entries(declared))for(const seed of plan.seeds){
    const game=admission.runs.find(run=>run.group===group&&run.seed===seed);
    const label=group.split('-').at(-1);
    if(!game?.native||game.reached!==50||!game.boss?.poolLedgerAgrees||game.boss.pool!==12000000){
      rosterFailures.push({group,seed,reason:'Natural run did not produce an eligible R50 field',details:game?.reached??null});
      continue;
    }
    const ledger=read(game.source);
    assert.equal(ledger.bossPreview.battleInputs.length,2,game.source);
    const seats=game.seats.map(s=>({...s,bondId:ledger.receipts.find(r=>r.player===s.player).majorLayerBondId}));
    for(const expected of plan.intent){
      if(plan.supplementMajor&&expected!==plan.supplementMajor)continue;
      if(label==='harvest'&&expected!=='炎'||label==='forge'&&!['炎','阿戈尔'].includes(expected))continue;
      const seat=seats.find(s=>s.major===expected);
      if(!seat||seat.failures.some(code=>code!=='ROUTE_BATTLE_EVENT')){
        rosterFailures.push({group,seed,major:expected,reason:'Mature roster unavailable',details:seat?.failures??null});
        continue;
      }
      const actual=ledger.bossPreview.battleInputs.flatMap(f=>f.players).find(p=>p.playerId===seat.player);
      let routes=sets.get(seat.bondId);
      if(expected==='阿戈尔')routes=label==='forge'?['legacy_rule_022']:['legacy_rule_023'];
      if(expected==='炎')routes=label==='martial'?['legacy_rule_014','legacy_rule_015']:['legacy_rule_015'];
      const historicalBlessing=expected==='炎'?plan.blessing:null;
      if(expected==='阿戈尔'||expected==='炎'){
        const selected=actual.weishuResearchRoutes.find(r=>r.bondId===seat.bondId);
        const required=expected==='炎'?'legacy_rule_015':routes[0];
        if(selected?.routeId!==required||historicalBlessing&&selected.blessing!==historicalBlessing||
          required==='legacy_rule_023'&&!actual.weishuGrowth?.length){
          rosterFailures.push({group,seed,major:expected,reason:'Required natural route history absent',required,
            observed:selected});
          continue;
        }
      }
      holdouts.push({source:game.source,seed,strategy:game.strategy,target:seat.player,major:expected,bondId:seat.bondId,
        seats:seats.map(s=>({...s,failures:s.failures.filter(code=>code!=='ROUTE_BATTLE_EVENT')})),
        inputs:ledger.bossPreview.battleInputs,routes,historicalBlessing});
    }
  }
  for(const game of admission.runs.filter(run=>run.expected?.training&&run.native&&run.reached===50&&run.boss?.valid)){
    const ledger=read(game.source);
    const seats=game.seats.map(s=>({...s,bondId:ledger.receipts.find(r=>r.player===s.player).majorLayerBondId}));
    const seat=seats.find(s=>s.major==='阿戈尔');
    if(!seat||seat.failures.some(code=>code!=='ROUTE_BATTLE_EVENT'))continue;
    const selected=ledger.bossPreview.battleInputs.flatMap(f=>f.players).find(p=>p.playerId===seat.player);
    if(!selected.weishuResearchRoutes.some(r=>r.routeId==='legacy_rule_023')||!selected.weishuGrowth?.length)continue;
    growthTraining.push({source:game.source,seed:game.seed,strategy:game.strategy,target:seat.player,major:seat.major,bondId:seat.bondId,
      seats:seats.map(s=>({...s,failures:s.failures.filter(code=>code!=='ROUTE_BATTLE_EVENT')})),
      inputs:ledger.bossPreview.battleInputs,routes:['legacy_rule_023']});
  }
  if(supplement){
    save('victoria-inputs.json',holdouts);
    save('victoria-roster-failures.json',rosterFailures);
    console.log(JSON.stringify({holdouts:holdouts.length,rosterFailures:rosterFailures.length}));
    process.exit(0);
  }
  save('holdout-inputs.json',holdouts);
  save('yan-burn-inputs.json',holdouts.filter(row=>row.routes.includes('legacy_rule_014'))
    .map(row=>({...row,routes:['legacy_rule_014'],historicalBlessing:null})));
  save('holdout-roster-failures.json',rosterFailures);
  save('growth-training-inputs.json',growthTraining);
  save('sargon-credit-inputs.json',admission.runs.filter(run=>run.group.endsWith('-trade')&&
    run.native&&run.boss?.poolLedgerAgrees&&run.boss.unexplainedDamage>0).map(run=>{
    const ledger=read(run.source);
    return {source:run.source,seed:run.seed,strategy:run.strategy,inputs:ledger.bossPreview.battleInputs,
      seats:run.seats.map(seat=>({...seat,bondId:ledger.receipts.find(receipt=>receipt.player===seat.player).majorLayerBondId}))};
  }));
  for(const mode of ['training','stress']){
    const inputs=read(folder+'/'+mode+'-inputs.json').filter(row=>row.bondId==='sargonShip');
    save('sargon-'+mode+'-inputs.json',inputs);
  }
  console.log(JSON.stringify({holdouts:holdouts.length,rosterFailures:rosterFailures.length,growthTraining:growthTraining.length}));
}
