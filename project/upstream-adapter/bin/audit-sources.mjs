#!/usr/bin/env node
/**
 * Offline provenance audit with verified GitHub excerpts. This DOES NOT
 * instantiate Battle, and CAN NEVER be treated as a native-combat result.
 * To validate full blackboards, runtime skills and items use run-native --repo.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {selectEightElites} from '../src/source-ledger.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2),option=k=>{const i=args.indexOf(k);return i<0?null:args[i+1]};
const policy=option('--selection')||'high-tier';
const rules=JSON.parse(fs.readFileSync(path.join(root,'data/project-rules.json'),'utf8'));
const f=JSON.parse(fs.readFileSync(path.join(root,'data/upstream-audit-20261117.json'),'utf8'));
const sources=['current','act2','act1'].map(version=>({version,records:Object.fromEntries(f.operatorCandidates.filter(c=>c.source===version).map(c=>[
 c.chessId,{name:c.name,chessId:c.chessId,isGolden:true,tier:c.tier,charId:c.charId,status:c.status,stats:c.stats,
 skills:[{skillId:c.skillId}],modules:c.moduleId?[{uniEquipId:c.moduleId,level:c.moduleLevel}]:[]}
]))}));
const chosen=selectEightElites(sources,rules,{policy});
const report={schema:'weishu-v4.1-provenance-only',repo:f.repo,commit:f.commit,sourceShas:Object.fromEntries(Object.entries(f.sources).map(([k,v])=>[k,v.blobSha])),
 policy,selectionHasEightSourceRecords:chosen.entries.length===8,selectionErrors:chosen.errors,
 sourceCandidates:chosen.entries,versionConflicts:chosen.conflicts,
 currentModuleProof:'来源记录中对应模组存在；需原生Battle getChess+kit实测才能证明生效',
 actualNativeBattleRuns:0,realBossDamage:null,formalAccepted:false,
 omitted:['完整operator技能黑板','模组运行时效果','完整装备数据与获取资格','自定义进化路线伤害系数','真实Boss完整战斗运行']};
const out=path.resolve(option('--out')||path.join(root,'results','V4.1_已核查8人精锐来源与阻塞.json'));
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n','utf8');
console.log(JSON.stringify({status:chosen.errors.length?'SOURCE_AUDIT_FAILED':'SOURCE_AUDIT_PASSED_NOT_NATIVE',count:chosen.entries.length,
 matches:chosen.entries.map(x=>({name:x.name,source:x.version,tier:x.tier,skill:x.skillId,module:x.moduleId,level:x.moduleLevel})),
 sourceConflicts:chosen.conflicts.length,nativeBattleRuns:0,out},null,2));
if(chosen.errors.length)process.exitCode=2;
