import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, reportFolder, rc3Balance, candidateDigest } from './prepare-v59-rc1.mjs';

assert.ok(rc3Balance);
const output=path.join(root,'reports',reportFolder);
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const admission=read(path.join(output,'admission.json'));
assert.equal(admission.candidateDigest,candidateDigest);
const supported=new Set(['legacy_rule_015','legacy_rule_022','legacy_rule_023']);
const chosen=new Map();
const completeTeams=[];
for(const run of admission.runs.filter(r=>r.reached===50&&r.native&&r.boss?.valid)){
  const ledger=read(path.join(root,run.source)), inputs=ledger.bossPreview.battleInputs;
  assert.equal(ledger.candidateDigest,candidateDigest);
  const receipts=run.seats.map(s=>({...s,bondId:ledger.receipts.find(r=>r.player===s.player).majorLayerBondId}));
  if(run.technicallyAdmitted)completeTeams.push({
    source:run.source,seed:run.seed,strategy:run.strategy,seats:receipts,inputs,
  });
  for(const seat of receipts){
    if(seat.failures.length||!supported.has(seat.chosen))continue;
    const input=inputs.flatMap(f=>f.players).find(p=>p.playerId===seat.player);
    const selection=input.weishuResearchRoutes.find(r=>r.bondId===seat.bondId&&r.routeId===seat.chosen);
    if(!selection)continue;
    const key=[selection.routeId,selection.blessing??'',run.seed].join('/');
    const prior=chosen.get(key);
    if(prior&&(prior.strategy==='role-layout'||run.strategy==='tier-first'))continue;
    chosen.set(key,{source:run.source,seed:run.seed,strategy:run.strategy,target:seat.player,
      major:seat.major,bondId:seat.bondId,seats:receipts,inputs,routes:[selection.routeId],
      historicalBlessing:selection.blessing??null});
  }
}
const rows=[...chosen.values()];
function writeInputs(name,mode,candidates) {
  const incremental=process.argv.includes('--only-unreplayed');
  const tested=new Set();
  const identity=row=>JSON.stringify([row.source,row.target??null]);
  if(incremental)for(const file of fs.readdirSync(output).filter(name=>new RegExp('^'+mode+'-\\d+\\.jsonl$').test(name))){
    const lines=fs.readFileSync(path.join(output,file),'utf8').trim().split('\n').filter(Boolean);
    for(const line of lines){
      const run=JSON.parse(line);
      assert.equal(run.candidateDigest,candidateDigest);
      tested.add(identity(run));
    }
  }
  const pending=candidates.filter(row=>!tested.has(identity(row)));
  fs.writeFileSync(path.join(output,name+(incremental?'-supplement':'')+'.json'),JSON.stringify(pending)+'\n');
  return pending.length;
}
const pendingHistory=writeInputs('natural-history-inputs','history',rows);
const pendingTeams=writeInputs('fresh-team-inputs','fresh-team',completeTeams);
console.log(JSON.stringify({pendingHistory,pendingTeams}));
console.log(JSON.stringify(Object.fromEntries(Object.entries(Object.groupBy(rows,r=>
  r.routes[0]+(r.historicalBlessing?'/'+r.historicalBlessing:''))).map(([k,v])=>[k,v.map(x=>x.seed)]))));
