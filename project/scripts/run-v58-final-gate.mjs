#!/usr/bin/env node
/** Final honest V5.8 admission report from unmodified SSOT and actual native study evidence. */
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {v57ApprovalAudit} from '../src/v57-ssot-blockers.mjs';
import {evaluateLegacyStudyRuns} from '../src/v58-strict-acceptance.mjs';
import {auditSSOT} from '../src/ssot.mjs';
const argv=process.argv.slice(2),value=(k,d)=>{const i=argv.indexOf(k);return i<0?d:argv[i+1]};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=path.resolve(value('--out',path.join(root,'results/v58-p0-p2')));
const input=path.resolve(value('--p1',path.join(out,'efficient/V5.6_P1_严格经营审计.json')));
const write=(n,x)=>fs.writeFileSync(path.join(out,n),JSON.stringify(x,null,2)+'\n');
const ssot=auditSSOT(root,{checkLock:true});if(!ssot.ok)throw Error('V5.0 SSOT hash drift');
const audit=v57ApprovalAudit(root);if(!fs.existsSync(input))throw Error('Missing native P1 per-run output: '+input);
const p1=JSON.parse(fs.readFileSync(input,'utf8'));
if(p1.success!==true||!Array.isArray(p1.runs)||p1.runs.length===0)throw Error('Native P1 input has not actually completed: '+input);
const p1Admission=evaluateLegacyStudyRuns(p1.runs);
const nativeReportFile=path.join(out,'V5.8_原生交互协议与路线限制验收.json');
const battleReportFile=path.join(out,'V5.8_四人真实原生战斗短流程.json');
if(!fs.existsSync(nativeReportFile)||!fs.existsSync(battleReportFile))throw Error('V5.8 native smoke evidence missing');
const transport=JSON.parse(fs.readFileSync(nativeReportFile,'utf8'));
const realFlow=JSON.parse(fs.readFileSync(battleReportFile,'utf8'));
if(transport.schema!=='weishu.v58.native-transport-smoke/1'||transport.success!==true||transport.actualNativeMatch!==true||
 transport.actualEnginePin!=='55f528e9fc4872388360ee85e13eca8594856204'||transport.protocolAccepted!==true){
 throw Error('Native Match transport evidence invalid: '+nativeReportFile);
}
if(realFlow.schema!=='weishu.v58.early-native-combat/1'||realFlow.success!==true||realFlow.fakeBattleUsed!==false||
 realFlow.actualNativeCombatSource!=='UPSTREAM_BATTLE'||!Array.isArray(realFlow.trials)||realFlow.trials.length===0||
 !realFlow.trials.every(trial=>trial.actualRealCombat===true&&trial.engineErrors===0&&
   trial.battleCounters?.nativeServerConstructed>0&&trial.battleCounters.nativeResultCalls>0&&
   trial.battleCounters.fakeServerConstructed===0&&trial.battleCounters.fakeResultCalls===0&&
   trial.battleCounters.otherServerConstructed===0&&trial.battleCounters.errors===0)){
 throw Error('Native Battle evidence invalid: '+battleReportFile);
}
const cards=JSON.parse(fs.readFileSync(path.join(root,'data/cards.json'),'utf8')).cards;
const routes=JSON.parse(fs.readFileSync(path.join(root,'data/routes.json'),'utf8')).routes;
const covenant=JSON.parse(fs.readFileSync(path.join(root,'data/covenants.json'),'utf8')).major;
const originalStatus={
  approvedTiers:cards.filter(c=>c.tier?.status==='已定稿').length,
  unapprovedTiers:cards.filter(c=>c.tier?.status!=='已定稿').length,
  normalPanelsApproved:cards.filter(c=>c.customNormal?.status==='已定稿' && c.customNormal?.stats).length,
  elitePanelsApproved:cards.filter(c=>c.customElite?.status==='已定稿'&&c.customElite?.stats).length,
  approvedSkills:cards.filter(c=>c.skill?.selectionStatus==='已定稿'&&c.skill?.gameConfirmed).length,
  approvedRoutes:routes.filter(r=>r.numericStatus==='已定稿').length,
  officialCovenantSeats:covenant.reduce((s,c)=>s+c.members.length,0),
  uniqueCovenantMembers:new Set(covenant.flatMap(x=>x.members)).size,
  allCardsInRoster:new Set(covenant.flatMap(x=>x.members)).size===cards.length
};
const problems=[
 ...Object.entries(audit.cards.approvalGaps).filter(([,n])=>n>0).map(([k,n])=>({category:'P0',code:k,affected:n})),
 {category:'P0',code:'22_routes_effects_no_handlers',affected:22},
 {category:'P1',code:'native_real_survival_to_round_30_unproven',affected:p1.runs.length},
 {category:'P1',code:'four_natural_8_elites_16_gear_300_layers_not_proven',affected:p1Admission.teamsChecked-p1Admission.formallyAccepted},
 {category:'P2',code:'naturally_built_300_layer_60s_boss_not_admitted',affected:0}
];
const result={schema:'weishu.v58.p0-to-p2.formal-status/1',
 source:'V5.0 locked SSOT, V5.6 actual pinned-native economic runs, V5.8 native transport and early real-combat probes',
 overall:'PARTIAL_IMPLEMENTATION_NOT_FORMALLY_ACCEPTED',
 ssotValid:true,rows:cards.length,majors:covenant.length,routes:routes.length,
 p0:{dynamicPoolAndEndlessRetained:true,clientRouteButtonAndProtocolAdded:true,
  nativeServerRouteTransportVerified:transport.success,
  officialCombatCardDataApproved:false,evolutionChoiceFrameworkActive:true,
  registeredApprovedRouteBattleEffects:transport.battleEffectsApproved,
  fourPlayersClientEndToEndVerified:false},
 p1:{previousNativeEconomicMatchRuns:p1.runs.length,previousMatchesWithFakeCombat:p1.runs.length,
  actualNativeShortFlowRuns:realFlow.trials.length,actualNativeShortFlowFakeBattle:false,
  fourNaturalCompleteTeams:p1Admission.formallyAccepted,realCombatToRound30Verified:0},
 p2:{candidateBossResearchKept:true,formal300LayerBossTrials:0,formalPasses:0},
 sourceApprovals:originalStatus,unresolved:problems,
 userDecisionConflicts:[
  {historic:'2026-11-16 handoff states unlimited free rerolls and capped shared pool',
   later:'2026-11-18 / V5.3+ approval is 5 free rerolls after R15 and unlimited per-card stock',
   applied:'newer explicit V5.3+ rule; V5.0 SSOT remains locked'}
 ],
 formalBossAcceptance:0,notes:[
  'Browser overlay and C2S messages have been installed and unit tested, but a manual full client session has not been exercised.',
  '22 route transactions are registered, but none has fully approved numerics + native Battle handler.',
  'Earlier 28 candidate Boss fights are preserved as experimental results, not counted as formal passes.',
  'V5.8 real combat smoke tests only early waves, not an unbroken survival to round 30.'
 ]};
fs.mkdirSync(out,{recursive:true});write('V5.8_最终正式验收状态.json',result);write('V5.8_历史经济证据严格准入.json',p1Admission);
console.log(JSON.stringify({success:true,status:result.overall,approvedTiers:originalStatus.approvedTiers,
 nativeTransport:true,realNativeShortFlow:true,formalBossAcceptance:0,
 unresolved:problems},null,2));
