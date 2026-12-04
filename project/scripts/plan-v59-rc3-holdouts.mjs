import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { candidateDigest, root, engine } from './prepare-v59-rc1.mjs';
import { loadSSOT } from '../src/ssot.mjs';
import { selectAvailableRosters } from '../src/v59-natural-rosters.mjs';

const load=file=>import(pathToFileURL(path.join(engine,file)));
const [{makeMatch},{getData}]=await Promise.all([load('test/match/harness.js'),load('server/data.js')]);
const base=getData(), ssot=loadSSOT(root);
const majors=Object.fromEntries(ssot.covenants.major.map(item=>[item.name,item]));
Object.assign(process.env,{SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V58_RESEARCH:'0',
  SP_WEISHU_V59_ROUTES:'research'});
const plans={
  north:{intent:['伊比利亚','叙拉古','莱塔尼亚','乌萨斯'],routes:['legacy_rule_028']},
  trade:{intent:['拉特兰','维多利亚','萨尔贡','伊比利亚'],routes:['legacy_rule_012','legacy_rule_021']},
  martial:{intent:['炎','谢拉格','卡西米尔','阿戈尔'],routes:['legacy_rule_015','legacy_rule_023'],blessing:'martial'},
  forge:{intent:['炎','谢拉格','卡西米尔','阿戈尔'],routes:['legacy_rule_015','legacy_rule_022'],blessing:'forge'},
  harvest:{intent:['炎','谢拉格','卡西米尔','阿戈尔'],routes:['legacy_rule_015'],blessing:'harvest'},
};
const supplement=process.argv.includes('--victoria-supplement');
const groups={};
const scenarios=supplement?{victoria:{intent:['维多利亚','谢拉格','卡西米尔','阿戈尔'],routes:[]}}:plans;
for(const [label,plan] of Object.entries(scenarios)){
  const seeds=[];
  for(let seed=supplement?20261225:20261207;seed<=20261407&&seeds.length<3;seed++){
    const h=makeMatch({mode:'coop',difficulty:'NORMAL',humans:4,bots:0,seed,
      data:base,fake:false,clientCombat:false,instant:true,botRehearsal:0,captureFrames:false});
    try{
      h.start();
      const selected=selectAvailableRosters(h.m,majors,ssot.rules,plan.intent).selected;
      if(selected.every((row,i)=>row?.active&&row.eightMapped&&row.major===plan.intent[i]))seeds.push(seed);
    }finally{h.m.dispose();}
  }
  assert.equal(seeds.length,3,label);
  if(supplement){
    for(const seed of seeds)groups['v59-rc3-convergence-victoria-'+seed]={
      ...plan,seeds:[seed],strategy:'role-layout',supplementMajor:'维多利亚',
    };
  }else groups['v59-rc3-convergence-'+label]={...plan,seeds,strategy:'role-layout'};
}
const report=path.join(root,'reports','v59-rc3-convergence');
const target=path.join(report,supplement?'victoria-recruitment.json':'preregistered-cohorts.json');
fs.writeFileSync(target,JSON.stringify(supplement?{candidateDigest,policy:'First three unused stock-eligible Victoria seeds. Added after formation coverage shortfall, without selecting by Boss damage.',groups}:
  {policy:'Lowest three native R1-eligible seeds in each fixed cohort, before observing any fight',groups},null,2)+'\n',{flag:'wx'});
if(supplement){
  const file=path.join(report,'cohorts.json');
  const cohorts=JSON.parse(fs.readFileSync(file,'utf8'));
  fs.writeFileSync(file,JSON.stringify({ ...cohorts,groups:{...cohorts.groups,...groups} },null,2)+'\n');
}
console.log(JSON.stringify(groups));
