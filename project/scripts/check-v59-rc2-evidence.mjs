import assert from 'node:assert/strict';
import fs from 'node:fs';

const out=new URL('../reports/v59-rc2/',import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL(name+'.json',out),'utf8'));
const {rows:rosa}=read('rosa-native');
const browser=read('rosa-browser');
const natural=read('natural-audit');
const {growth}=read('phase-growth');
const {rows:mechanisms}=read('mechanisms-native');
const older='../v59-rc1-next/';
const retained=(id,evidence)=>({id,status:'PASS_REUSED',evidence});
const renewed=(id,pass,evidence,remaining)=>({id,status:pass?'PASS_NEW':'PARTIAL',evidence,...(pass?{}:{remaining})});
const both=predicate=>rosa.length===2&&rosa.every(predicate);
const event=type=>browser.events.find(row=>row.type===type);
const paused=both(row=>!row.inactive.eligible&&row.inactive.permanentGains===4&&row.restored.permanentGains===6);
const repeated=both(row=>row.first.locked.join()===row.second.locked.join()&&row.second.permanentGains===4);
const gaps=growth.filter(r=>r.transition.mature.seeds.length<4).map(r=>({id:r.id,name:r.name,seeds:r.transition.mature.seeds}));
const checklist=[
  retained('R01',older+'runtime-check.json'),
  renewed('R02',repeated,'rosa-native.json','需要两种形态重复施放同一目标'),
  retained('R03',older+'runtime-check.json'),
  renewed('R04',Boolean(event('native-settle-and-visible-layers')),'rosa-browser.json','缺少战斗结算、存储与页面显示比对'),
  retained('R05',older+'runtime-check.json'),
  renewed('R06',Boolean(event('reconnect')),'rosa-browser.json','缺少有效断线恢复记录'),
  renewed('R07',Boolean(event('new-match-initialization'))&&both(row=>row.initialNextMatch===0),
    ['rosa-native.json','rosa-browser.json'],'原生新 Match 已清零，四 Chrome 同局结算重开仍待成功'),
  renewed('R08',paused,'rosa-native.json','需要合法资格失效和恢复的实战记录'),
  retained('G01',older+'admission.json'),
  renewed('G02',natural.results.transition.fourMature===natural.results.transition.runs,'natural-audit.json',
    `${natural.results.transition.fourMature}/${natural.results.transition.runs} 同种子过渡局四席完整，仍有逐席缺口`),
  retained('G03',older+'admission.json'),
  renewed('S01',!gaps.length,'phase-growth.json',gaps),
  ...['S02','S03','S04'].map((id,i)=>renewed(id,mechanisms.filter(r=>r.route===
    ['legacy_rule_022','legacy_rule_032','legacy_rule_026'][i]).length===6,'mechanisms-native.json','六层数专项样本不齐')),
  retained('P01','../../results/v59-combat-matrix-VY6W3U/route-endurance.json'),
  retained('P02',[older+'admission.json','boss-native.json']),
  retained('P03',older+'eternal-attribution.json'),
  retained('P04',older+'boss-matrix.json'),
  retained('N01',[older+'README.md','rosa-browser.json']),
  retained('A01',['old-formal-verification.log','locked-ssot.log','../../results/v59-formal-20261127/acceptance.json']),
];
assert.equal(new Set(checklist.map(row=>row.id)).size,21);
const totals=Object.fromEntries(Object.entries(Object.groupBy(checklist,row=>row.status)).map(([key,rows])=>[key,rows.length]));
const result={scope:'RC2_RESEARCH_ONLY',nativeFormalAccepted:0,totals,checklist};
fs.writeFileSync(new URL('checklist.json',out),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({totals,gaps}));
