#!/usr/bin/env node
/** Single entrypoint for P0-P2 evidence, fails closed whenever official rules are missing.
 * Uses only immutable V5.0 and user's V5.6 raw verified results. No synthesized simulation outcomes.
 */
import path from 'node:path';import fs from 'node:fs';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
import {auditSSOT} from '../src/ssot.mjs';
import {v57ApprovalAudit,v57EconomicAdmission} from '../src/v57-ssot-blockers.mjs';
import {V57EvolutionLedger,validateRouteCatalog} from '../src/v57-route-runtime.mjs';
const args=process.argv.slice(2),get=(k,defaultValue)=>{const i=args.indexOf(k);return i<0?defaultValue:args[i+1]};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const input=path.resolve(get('--input',path.join(root,'evidence/v56-user-results')));
const output=path.resolve(get('--out',path.join(root,'results/v57-p0-p2')));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=(name)=>JSON.parse(fs.readFileSync(path.join(input,name),'utf8').replace(/^\uFEFF/,''));
const write=(name,v)=>fs.writeFileSync(path.join(output,name),JSON.stringify(v,null,2)+'\n','utf8');
fs.mkdirSync(output,{recursive:true});
const ssot=auditSSOT(root,{checkLock:true});
if(!ssot.ok)throw Error('V5.0 canonical data hash mismatch: '+JSON.stringify(ssot.errors));
const source=v57ApprovalAudit(root);
const efficient=read('P1_efficient.json'),standard=read('P1_standard.json');
const economy=v57EconomicAdmission(efficient);
const oldEconomy=v57EconomicAdmission(standard);
const bridge=read('P1_native_bridge.json');
const boss=read('P2_experimental_boss.json');
const combined=read('Combined_Status.json');
const routeShell=new V57EvolutionLedger({allowResearchShell:true});
// Route topology self-check with deliberately synthetic eligibility, never counted as a real evolution.
const reference=[];
for(const cov of [...new Set(source.routes.rows.map(x=>x.major))]){
 const candidates=source.routes.rows.filter(x=>x.major===cov);
 const player='audit_'+cov;
 const first=routeShell.choose({player,routeId:candidates[0].id,phase:'PREP',majorMembers:6,majorLayers:200,majorActive:true});
 const second=routeShell.choose({player,routeId:candidates[1].id,phase:'PREP',majorMembers:6,majorLayers:300,majorActive:true});
 if(!first.ok||second.error!=='PERMANENT_ROUTE_LOCKED')throw Error('Route choice/lock invariant failed '+cov);
 reference.push({major:cov,syntheticRoute:first.selection.id,secondChoiceRejected:second.error,hasActualBattleHandler:false});
}
const integrity={
 evidenceFiles:Object.fromEntries(['P1_efficient.json','P1_standard.json','P1_native_bridge.json','P2_experimental_boss.json','Combined_Status.json'].map(n=>[n,sha(fs.readFileSync(path.join(input,n)))])),
 ssotVerified:true,p0ExistingMatchSuccess:!!combined.success,
 p1NativeEconomyMatches:combined.p1PairedMatchPaths??null,
 p1NaturalBattleProbes:bridge.nativeBattleCount,
 p1NaturalBridgeReal:bridge.success===true&&bridge.fakeBattleCount===0,
 p2IndependentNativeBossStudies:boss.completedNativeBattles,
 p2FromNaturalEconomy:false,
 p2PreviouslyReportedResearch25:boss.pass25Research,
 formalValidBossTrials:0};
if(!combined.success||!efficient.success||!standard.success||!bridge.success||!boss.success)throw Error('Previous user evidence package reports a failed required stage');
if(economy.formallyAdmitted>0&&(!source.complete||!boss.approvedPlayerEconomyProvenance))throw Error('Source readiness contradiction');
const failed=[
 {priority:'P0',id:'canonical_roster_tiers',complete:source.cards.approvalGaps.tier_not_approved===0,reason:source.cards.approvalGaps.tier_not_approved+' tier approvals missing'},
 {priority:'P0',id:'canonical_custom_stats',complete:source.cards.approvalGaps.normal_stats_not_approved===0&&source.cards.approvalGaps.elite_stats_not_approved===0,reason:'Normal/elite stats are not approved'},
 {priority:'P0',id:'canonical_skill_modules',complete:source.cards.approvalGaps.native_skill_not_approved===0&&source.cards.approvalGaps.module_not_approved===0,reason:'Per-card modules / skills not approved'},
 {priority:'P0',id:'22_effect_implementations',complete:source.routes.installedEffects===22,reason:'22 battle effects not implemented or numerically approved'},
 {priority:'P1',id:'four_player_natural_maturity',complete:economy.allFourReady>0,reason:'No four-player team with 8 exact elites, 16 gear and natural 300 each'},
 {priority:'P1',id:'real_combat_survival',complete:!economy.cannotProveRealSurvival,reason:'Economy progression uses FakeBattle before R30'},
 {priority:'P2',id:'natural_boss_bridge',complete:boss.approvedPlayerEconomyProvenance===true,reason:'28 native Boss probes are independent prebuilt candidate studies'},
 {priority:'P2',id:'300_stack_boss_growth',complete:boss.BossGrowthVerified===true,reason:'Original upstream Boss HP/ATK not verified for custom 300 stacks'},
];
const report={schema:'weishu.v57.p0-p2.integrated-verdict/1',
 result:'BLOCKED_UNAPPROVED_SOURCE_AND_UNIMPLEMENTED_MECHANISMS',
 testsComparedFromUploadedFiles:true,origin:'V5.6 user-supplied native results ZIP; SHA256 above',
 authoritativeOfficialDataset:'V5.0 pinned SSOT, unchanged',
 testSuccessAlreadyConfirmed:integrity,
 routeDecisionShell:{catalog:validateRouteCatalog(),uniqueChoiceTests:reference.length,
   battlesEnabled:0,transitions:reference},
 priorityStatus:failed.map(x=>({...x,verified:x.complete})),
 unresolved:failed.filter(x=>!x.complete),formalAcceptances:0,
 explicitLimitations:['102+ attributes may be candidates or historically discussed, but cannot silently be approved.',
 'A complete battle mechanic requires original event semantics, numeric constants and native engine event handlers.',
 'Buying a target elite in FakeBattle economy does not prove survival in live 4-player multiplayer.',
 'Native 28-boss candidate test success does not prove source-linked formal 300-layer acceptance.']};
write('V5.7_唯一正式数据与122卡阻塞审计.json',source);
write('V5.7_P1_自然经济准入复核.json',{efficient:economy,standard:oldEconomy});
write('V5.7_研究来源哈希与P2证据.json',integrity);
write('V5.7_P0_P1_P2_最终验收结论.json',report);
const csv=(name,records)=>{
 if(!records.length)return;
 const cols=Object.keys(records[0]);
 const esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 const body=[cols.map(esc).join(','),...records.map(r=>cols.map(k=>esc(r[k])).join(','))].join('\r\n')+'\r\n';
 fs.writeFileSync(path.join(output,name),'\uFEFF'+body,'utf8');
};
csv('V5.7_122卡逐卡未定稿字段.csv',source.cards.rows.map(c=>({
 id:c.id,name:c.name,major:c.major.join('/'),declaredTier:c.tier,
 missingTier:c.issues.includes('tier_not_approved'),
 missingNormalStats:c.issues.includes('normal_stats_not_approved'),
 missingEliteStats:c.issues.includes('elite_stats_not_approved'),
 missingSkill:c.issues.includes('native_skill_not_approved'),
 missingModule:c.issues.includes('module_not_approved')
})));
csv('V5.7_22进化路线事件缺口.csv',source.routes.rows.map(r=>({
 id:r.id,major:r.major,name:r.name,numericApproved:r.numericApproved,
 nativeBattleEffectInstalled:r.hasEffectImplementation,blockers:r.reasons.join(';')
})));
fs.writeFileSync(path.join(output,'V5.7_执行摘要.txt'),[
 'P0-P2 VERIFIED SOURCE REVIEW',
 'Official card tier approvals missing: '+source.cards.approvalGaps.tier_not_approved+'/'+source.cards.declared,
 'Official custom normal stats missing: '+source.cards.approvalGaps.normal_stats_not_approved+'/'+source.cards.declared,
 'Official custom elite stats missing: '+source.cards.approvalGaps.elite_stats_not_approved+'/'+source.cards.declared,
 '22 route catalog: VALID; active native battle handlers: 0',
 'Research-only route choice/lock checks: '+reference.length+'/'+reference.length,
 'Natural P1 elite candidates: '+economy.eightElites+'/'+economy.players,
 'Real native R30 battle replays: '+integrity.p1NaturalBattleProbes,
 'Independent Boss candidate research: '+integrity.p2IndependentNativeBossStudies,
 'Official end-to-end 300-layer Boss passes: 0',
 'RESULT: BLOCKED. No SSOT or numeric result is fabricated.'].join('\n')+'\n','utf8');
console.log(JSON.stringify({success:true,sourceIntegrity:true,filesWritten:6,
 remainingBlockers:report.unresolved.length,formalAccepted:0,
 note:'Audit completed; official P0-P2 completion is BLOCKED.'},null,2));
