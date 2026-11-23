/** Approval-aware V5.7 source audit. Never fills missing attributes from a different game. */
import fs from 'node:fs';
import path from 'node:path';
import {V57_CATALOG, } from './v57-catalog.mjs';
import {validateRouteCatalog} from './v57-route-runtime.mjs';
const approved='已定稿';
function usable(v){return v!=null && (typeof v==='number'?Number.isFinite(v):true);}
const groupBy=(rows,key)=>Object.fromEntries([...new Set(rows.map(x=>x[key]))].map(k=>[k,rows.filter(x=>x[key]===k)]));
export function v57ApprovalAudit(root){
 const load=n=>JSON.parse(fs.readFileSync(path.join(root,'data',n),'utf8'));
 const cards=load('cards.json').cards;
 const routes=load('routes.json').routes;
 const rules=load('rules.json');
 const majors=load('covenants.json').major;
 const critical=[];
 const rows=cards.map(c=>{
  const issues=[];
  if(c.tier?.status!==approved||!Number.isInteger(c.tier?.value))issues.push('tier_not_approved');
  if(c.customNormal?.status!==approved||!c.customNormal?.stats)issues.push('normal_stats_not_approved');
  if(c.customElite?.status!==approved||!c.customElite?.stats)issues.push('elite_stats_not_approved');
  if(c.skill?.selectionStatus!==approved||!c.skill?.gameConfirmed)issues.push('native_skill_not_approved');
  if(c.customElite?.module==null||c.customElite?.status!==approved)issues.push('module_not_approved');
  return {id:c.id,name:c.name,major:c.membership?.major??[],tier:c.tier?.value??null,issues};
 });
 if(cards.length!==122)critical.push('V5.0 officially enumerated card count is not 122');
 const {complete:routeCatalogValid}=validateRouteCatalog(V57_CATALOG);
 if(routes.length!==22||!routeCatalogValid)critical.push('22-route catalog mismatch');
 const missingMajor=majors.flatMap(m=>m.members.filter(n=>!cards.some(c=>c.name===n)).map(name=>({major:m.name,name})));
 if(missingMajor.length)critical.push('major-members missing from official card catalog');
 const routeRows=routes.map(r=>({id:r.id,major:r.covenant,name:r.name,
  numericApproved:r.numericStatus===approved,
  hasEffectImplementation:false,
  reasons:[...(r.numericStatus===approved?[]:['numerical_parameters_not_approved']),'pinned_native_battle_handler_not_installed']}));
 const missingBreak=['kAt200','growthPerLayer','damageType'].filter(k=>!usable(rules.kjerag?.break?.[k]));
 const missingEternal=['dpsAt200','growthPerLayer'].filter(k=>!usable(rules.kjerag?.eternal?.[k]));
 const counts=Object.fromEntries(['tier_not_approved','normal_stats_not_approved','elite_stats_not_approved','native_skill_not_approved','module_not_approved'].map(k=>[k,rows.filter(x=>x.issues.includes(k)).length]));
 const complete=rows.every(c=>c.issues.length===0)&&routeRows.every(r=>r.numericApproved&&r.hasEffectImplementation)&&critical.length===0;
 return {schema:'weishu.v57.p0-p2.source-readiness/1',canonicalUntouched:true,complete,
  cards:{declared:cards.length,approvalGaps:counts,rows},majors:{count:majors.length,missingMajor},
  routes:{declared:routeRows.length,approvedNumeric:routeRows.filter(r=>r.numericApproved).length,installedEffects:0,rows:routeRows},
  kjerag:{breakMissing:missingBreak,eternalMissing:missingEternal},
  blocking:critical,
  interpretation:'Current V5.0 statuses are authoritative. Original upstream chess data is not a substitute for user-approved custom stats, tier, skills and modules.'};
}

/** Examines actual P1 receipts from the supplied native Match economic research. */
export function v57EconomicAdmission(nativeReport){
 const runs=nativeReport?.runs;
 if(!Array.isArray(runs)||!runs.length)throw Error('Native per-run P1 evidence missing');
 const players=runs.flatMap(x=>x.players||[]);
 const reasons=[];const stats={players:players.length,teamCount:runs.length,
  eightElites:players.filter(p=>p.targetElite===8).length,
  sixteenGear:players.filter(p=>p.targetEliteGear===16).length,
  threeHundredMajor:players.filter(p=>Number(p.majorLayers)>=300).length,
  completeRosterMap:players.filter(p=>p.rosterMapped===8).length,
  allFourReady:runs.filter(x=>x.players?.length===4&&x.players.every(p=>p.targetElite===8&&p.targetEliteGear===16&&p.rosterMapped===8&&p.majorLayers>=300)).length,
  formallyAdmitted:players.filter(p=>p.admission?.eligible===true).length};
 if(stats.allFourReady===0)reasons.push('No match with all four natural mature builds');
 if(stats.formallyAdmitted===0)reasons.push('No formal 300-stack Boss input admitted');
 return {schema:'weishu.v57.p1-evidence-evaluation/1',...stats,reasons,
  fakeCombatUntilR30:nativeReport.realCombat===false,
  cannotProveRealSurvival:nativeReport.realCombat===false};
}
