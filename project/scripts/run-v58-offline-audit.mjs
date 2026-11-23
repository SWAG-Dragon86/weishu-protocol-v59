#!/usr/bin/env node
/** Source audit from actual V5.0 original data and preserved V5.6 user results.
 * This file runs on Linux/macOS without upstream, does not simulate any battle.
 */
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {auditSSOT} from '../src/ssot.mjs';
import {v57ApprovalAudit} from '../src/v57-ssot-blockers.mjs';
import {evaluateLegacyStudyRuns} from '../src/v58-strict-acceptance.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const official=auditSSOT(root,{checkLock:true});
if(!official.ok)throw Error('Canonical V5.0 hashes failed');
const audit=v57ApprovalAudit(root);
const d=JSON.parse(fs.readFileSync(path.join(root,'evidence/v56-user-results/P1_efficient.json'),'utf8'));
if(!d.success||!Array.isArray(d.runs))throw Error('Preserved user results are invalid');
const study=evaluateLegacyStudyRuns(d.runs);
const cov=JSON.parse(fs.readFileSync(path.join(root,'data/covenants.json'),'utf8')).major;
const unique=new Set(cov.flatMap(c=>c.members));
const seen=new Set();const duplicates=[];
for(const major of cov){for(const n of major.members){if(seen.has(n)&&!duplicates.includes(n))duplicates.push(n);seen.add(n);}}
const userProof={
 schema:'weishu.v58.offline-input-audit/1',source:'V5.0 locked JSON + V5.6 user-run evidence as bundled; NO new simulations',
 canonicalValid:true,officialCards:audit.cards.declared,majorCovenants:cov.length,
 majorMemberSeats:cov.reduce((s,c)=>s+c.members.length,0),distinctMajorMembers:unique.size,
 overlappingMajorMemberNames:duplicates,routeCount:audit.routes.declared,
 routeEffectsImplemented:audit.routes.installedEffects,approvedRouteNumeric:audit.routes.approvedNumeric,
 approvalGaps:audit.cards.approvalGaps,
 nativeV56HistoricalP1Teams:study.teamsChecked,formal300LayerAdmissions:study.formallyAccepted,
 nextNeeded:'A complete 122-card approved combat dataset and 22 approved native route-event implementations',
 honestStatus:'PARTIAL_SOURCE_RECOVERY_ONLY'};
const output=path.join(root,'reports/V5.8_已核实来源与未解决问题.json');
fs.writeFileSync(output,JSON.stringify(userProof,null,2)+'\n');
console.log(JSON.stringify(userProof,null,2));
