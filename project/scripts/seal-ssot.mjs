import {sealSSOT,auditSSOT} from '../src/ssot.mjs';
const id=process.argv.find(x=>x.startsWith('--decision='))?.split('=')[1];
if(!id){console.error('Usage: node scripts/seal-ssot.mjs --decision=DEC-20261118-REVIEWED');process.exit(2)}
const v=auditSSOT(undefined,{checkLock:false});if(!v.ok)throw new Error(JSON.stringify(v.errors));
sealSSOT(undefined,{decisionId:id});console.log('已根据用户审批编号重新封存:',id);
