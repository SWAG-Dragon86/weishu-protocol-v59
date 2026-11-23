#!/usr/bin/env node
/** Windows/Linux reproducible offline test driver. No network or Python. */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base=path.join(ROOT,'results');fs.mkdirSync(base,{recursive:true});
const tests=[...fs.readdirSync(path.join(ROOT,'test')).filter(x=>x.endsWith('.test.mjs')).map(x=>path.join(ROOT,'test',x)),
...fs.readdirSync(path.join(ROOT,'upstream-adapter','test')).filter(x=>x.endsWith('.test.mjs')).map(x=>path.join(ROOT,'upstream-adapter','test',x))];
const runs=[['node-tests',['--test',...tests]],['canonical-and-112-audit',['scripts/run-audits.mjs']],
 ['synthetic-economy-e2e',['scripts/demo-e2e.mjs']],
 ['v51-economic-source-audit',['scripts/run-v51-economy-audit.mjs']],
 ['native-14-plan-only',['upstream-adapter/bin/run-native-v50.mjs','--plan','--out','results/native-plan']]];
const result=[];for(const [name,args] of runs){
 const child=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',maxBuffer:12_000_000});
 fs.writeFileSync(path.join(base,`V5.0_${name}.log`),(child.stdout||'')+(child.stderr||''));
 const record={name,ok:child.status===0,exitCode:child.status,stderr:(child.stderr||'').slice(-400)};
 console.log(`${record.ok?'PASS':'FAIL'} ${name}`);result.push(record);
}
const summary={version:'V5.0',mode:'local offline regression and synthetic gate',node:process.version,tests:result,
 verifiedNativeBattleExecutedNow:false,formal14Accepted:0};
fs.writeFileSync(path.join(base,'V5.0_本机运行总报告.json'),JSON.stringify(summary,null,2)+'\n');
if(result.some(x=>!x.ok))process.exitCode=2;
