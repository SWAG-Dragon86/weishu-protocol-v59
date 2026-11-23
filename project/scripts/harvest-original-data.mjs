#!/usr/bin/env node
import fs from 'node:fs';import path from 'node:path';
import {loadSSOT,getRoot} from '../src/ssot.mjs';
import {harvest} from '../src/source-harvest.mjs';
const repo=process.argv.find(x=>x.startsWith('--repo='))?.slice(7) || process.env.STRONGHOLD_REPO;
if(!repo){console.error('Run node scripts/harvest-original-data.mjs --repo="C:\\path\\Stronghold-Protocol"');process.exit(2)}
const out=harvest(path.resolve(repo),loadSSOT(),{strictCommit:true});
const dest=path.join(getRoot(),'results','V5.0_全122卡原版来源候选.json');
fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({revision:out.revision,matched:out.matched,total:out.candidateCount,unresolved:out.unresolved,destination:dest},null,2));
