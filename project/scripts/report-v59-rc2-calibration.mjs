import assert from 'node:assert/strict';
import fs from 'node:fs';

const reports=new URL('../reports/v59-rc2/',import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL(name+'.json',reports),'utf8'));
const proposal=JSON.parse(fs.readFileSync(new URL('../rc2/RC2_数值候选与验证边界.json',import.meta.url),'utf8'));
const phases=read('phase-growth');
const calibrated=read('calibrate-native');
const routeMatrix=read('routes-native');
const boss=read('boss-native');
assert.equal(calibrated.digest,proposal.rc1Digest);
assert.equal(routeMatrix.digest,proposal.rc1Digest);

const decisions={
  lateranoShip:'保留现值。300层附近未分辨斜率差异，1001至3000层单体出现离散跃增，仍需补成熟种子。',
  yanShip:'0.0135进入下一轮候选。较小一档覆盖多数场景的局部增益目标。',
  kjeragShip:'保留现值。降低主盟约斜率会减少收益，需与永冻和破冰的各自伤害分开评估。',
  victoriaShip:'保留现值。先解决成型稳定性，并区分成长增攻与重炮贡献。',
  sargonShip:'保留现值。150秒长战包含吞噬的存活与复活代价。',
  egirShip:'保留现值。记录实际吞噬与水月攻击乘区，单体和群体的变化不同。',
  siracusaShip:'8仅为下一轮保守试验下档。每层攻速和隐匿持续时间仍然独立增长。',
  kazimierzShip:'保留现值。继续按冠军在场攻击窗口及净伤害衡量。',
  leithaniaShip:'保留现值。对照局部收益已偏高，0.0073在当前四个场景继续提升。',
  iberiaShip:'保留现值。0.0004与0.000434都提高了已较高的多目标收益。',
  ursusShip:'保留现值。继续分别记录技能锁定、战功与皇帝国度实际收益。',
};

const table=[];
function add(row){table.push(row);}
for(const trial of proposal.bondTrials){
  const {name,bondId,controlSlope}=trial;
  const phase=phases.growth.find(row=>row.id===bondId).transition.mature;
  const rows=calibrated.rows.filter(row=>row.bondId===bondId);
  assert.ok(rows.length>0);
  for(const [i,value] of [controlSlope,...trial.testSlopes].entries()){
    add({object:name,id:bondId,field:'200层以后主盟约斜率',baseline:controlSlope,research:value,
      cohort:phase.seeds.length,layersPerRound:phase.layersPerRound,layersPer90:phase.layersPer90GameSeconds,
      measurement:rows.map(row=>`${row.scenario}=${(row.measurements?.[i]?.relativeDps*100).toFixed(2)}%`).join(' / '),
      conclusion:decisions[bondId],status:i===0?'RC1_CONTROL':'RC2_RESEARCH_ONLY'});
  }
}
for(const route of proposal.routeTrials){
  const {name}=route;
  const sample=routeMatrix.rows.find(row=>row.route===route.route&&row.layers===300&&
    ['boss','controlled-virtual-freeze'].includes(row.scenario));
  const ember=Boolean(route.candidateEmberBases);
  const baseline=ember?route.controlEmberBase:route.controlBase+100*route.controlPerLayer;
  for(const row of [{value:baseline,result:sample.control},...sample.variants]){
    const native=Object.values(row.result.nativeHits).map(hit=>`${hit.count}笔/${Math.round(hit.removed)}`);
    const series=ember?'ember-real-boss':'shatter-real-boss';
    const actual=boss.trials.find(t=>t.name===(row.value===baseline?series:`${series}-${row.value}`));
    add({object:name,id:route.route,field:ember?'余烬基础每跳真实伤害':'300层系数',baseline,research:row.value,
      measurement:`${sample.scenario}实际扣血=${Math.round(row.result.damage)}（${native.join('、')}）${actual?` / 八人口实机共享池=${Math.round(actual.damage)}`:''}`,
      conclusion:ember?'保留8000待决。八人口实机对照已经超过人间百艺，先复核更多阵容。':'保留65倍。该共享血池实测中100倍已超过永冻，115倍提前清空血池。',
      status:row.value===baseline?'RC1_CONTROL':'RC2_RESEARCH_ONLY'});
  }
}
add({object:'永冻',id:'legacy_rule_016',field:'每秒真实伤害',baseline:'30000+125×(L−200)',research:'30000+125×(L−200)',
  measurement:'300层42500 / 3000层380000 / 10000层1255000',conclusion:'RC1/RC2无上限回归。保留旧190项限定的独立批准与账本。',status:'UNCHANGED'});

const columns=['object','id','field','baseline','research','cohort','layersPerRound','layersPer90','measurement','conclusion','status'];
const cell=value=>'"'+String(value??'').replaceAll('"','""')+'"';
fs.writeFileSync(new URL('rc2-parameter-diff.csv',reports),'\ufeff'+columns.join(',')+'\n'+
  table.map(row=>columns.map(key=>cell(row[key])).join(',')).join('\n')+'\n');
console.log(JSON.stringify({rows:table.length,scope:'RESEARCH_ONLY',source:proposal.rc1Digest}));
