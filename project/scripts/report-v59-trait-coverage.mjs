import assert from 'node:assert/strict';
import fs from 'node:fs';
import {traitDigest,candidateDigest} from './prepare-v59-rc1.mjs';

const out=new URL('../reports/v59-trait-v12/',import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL(name,out),'utf8'));
const full=read('per-form.json'), focused=read('per-form-supplement.json'), edges=read('native-edges.json');
const plan=JSON.parse(fs.readFileSync(new URL('../trait-v12/交接原件/trait-plan-v12.json',import.meta.url),'utf8'));
const proposals=new Map(plan.operators.map(row=>[row.id,row]));
for(const evidence of [full,focused,edges])assert.ok(traitDigest&&evidence.traitDigest===traitDigest);
assert.equal(full.rows.length,246);
assert.equal(new Set(full.rows.map(row=>row.id)).size,123);
const known=new Map([
  ['op_063','Rosa approved permanent layers on distinct targets and repeated casts'],
  ['op_122','Degen direct multiplier and actual finale cold before HP settlement'],
]);
const rows=full.rows.map(row=>{
  const spec=proposals.get(row.id);
  const special=edges.results.find(result=>result.name===known.get(row.id)&&result.passed&&
    result.evidence.some(f=>f.elite===(row.form==='elite')));
  const supplement=focused.rows.find(f=>f.id===row.id&&f.form===row.form);
  const original=Object.entries(row.checks).filter(([,check])=>check.status==='EVENT_EFFECT_OBSERVED').map(([key])=>key);
  const secondary=Object.entries(supplement?.checks??{}).filter(([,check])=>check.status==='EVENT_EFFECT_OBSERVED').map(([key])=>key);
  const evidence=[...original.map(key=>`per-form.json#${key}`),...secondary.map(key=>`per-form-supplement.json#${key}`),
    ...(special?[`native-edges.json#${special.name}`]:[])];
  const staged=['op_096','op_108'].includes(row.id);
  return {id:row.id,name:row.name,form:row.form,tier:spec.tier,chessId:row.chessId,
    designMode:spec.mode,desired:row.target,currentState:staged?'ORIGINAL_RETAINED_WAITING_RECEIVER':'ACTIVE_V12',
    previous:row.form==='elite'?spec.oldEliteText:spec.oldNormalText,previousBonds:row.beforeBonds,
    currentBonds:row.afterBonds,currentGarrisons:row.new,
    nativeTraitEvidence:evidence,verified:evidence.length>0,notes:spec.changeNote};
});
const counts={cards:123,forms:rows.length,nativeForms:rows.filter(row=>row.verified).length,
  retainedPendingForms:rows.filter(row=>row.currentState==='ORIGINAL_RETAINED_WAITING_RECEIVER').length};
fs.writeFileSync(new URL('operator-traits.json',out),JSON.stringify({scope:'TRAIT_RESEARCH_ONLY',traitDigest,candidateDigest,counts,rows},null,2)+'\n');
const cell=value=>'"'+String(value??'').replaceAll('"','""')+'"';
const sheet=[['ID','干员','形态','阶级','V1.2目标','原驻防','现驻防/专属脚本','原标签','现标签','状态','原生证据'],
  ...rows.map(row=>[row.id,row.name,row.form,row.tier,row.desired,row.previous,row.currentGarrisons.map(g=>g.text).join(' / ')||'专属脚本',
    row.previousBonds.join(','),row.currentBonds.join(','),row.currentState,row.nativeTraitEvidence.join(' / ')])];
fs.writeFileSync(new URL('operator-traits.csv',out),'\ufeff'+sheet.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n');
console.log(JSON.stringify(counts));
if(counts.nativeForms!==246)process.exitCode=1;
