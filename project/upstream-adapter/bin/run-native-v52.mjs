#!/usr/bin/env node
/**
 * Native Stronghold-Protocol adapter. Does NOT reimplement the original engine.
 * Usage: node bin/run-native.mjs --plan
 *        node bin/run-native.mjs --repo C:\\path\\Stronghold-Protocol --run
 *        node bin/run-native.mjs --repo C:\\path\\Stronghold-Protocol --inspect
 * Results from --run are SOURCE-REFERENCE / UNACCEPTED until bespoke rules + numbers are verified.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {execFileSync} from 'node:child_process';
import {installKjeragNative,isReadyForFormalValidation} from '../src/kjerag-native.mjs';
import {selectEightElites,checkNativeLoadout} from '../src/source-ledger.mjs';
import {installV44Telemetry} from '../src/v44-telemetry.mjs';
// V5.2 separate experimental runner; V4.4 and V5.1 native adapters remain immutable.

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const rules=JSON.parse(fs.readFileSync(path.join(ROOT,'data','project-rules.json'),'utf8'));
// V4.3: experimental override only, never edit the canonical project-rules.json.
const gearPath=path.resolve((process.argv.includes('--gear-file')?process.argv[process.argv.indexOf('--gear-file')+1]:null)??path.join(ROOT,'data','V4.3_候选装备_研究用途.json'));
if(!fs.existsSync(gearPath))throw new Error('V4.3 候选配装文件不存在: '+gearPath);
const gearPlan=JSON.parse(fs.readFileSync(gearPath,'utf8'));
const buildConfigAt=process.argv.indexOf('--build-config-file');
const buildConfig=buildConfigAt>=0?JSON.parse(fs.readFileSync(path.resolve(process.argv[buildConfigAt+1]),'utf8')):{id:'B0_REF',gearSwaps:[]};
if(!Array.isArray(buildConfig.gearSwaps))throw new Error('missing V5.2 gear swaps array');
const touched=new Set();
for(const pair of buildConfig.gearSwaps){
 if(!Array.isArray(pair)||pair.length!==2||pair.some(n=>typeof n!=='string')||pair[0]===pair[1]||touched.has(pair[0])||touched.has(pair[1]))throw new Error('invalid V5.2 swap');
 for(const n of pair){if(!Array.isArray(gearPlan.equipment[n])||gearPlan.equipment[n].length!==2)throw new Error('gear swap target missing: '+n);touched.add(n);}
 [gearPlan.equipment[pair[0]],gearPlan.equipment[pair[1]]]=[gearPlan.equipment[pair[1]],gearPlan.equipment[pair[0]]];
}
const actualGearSwapCount=buildConfig.gearSwaps.length;
gearPlan.name+=' / V5.2研究配置:'+String(buildConfig.id);
if(gearPlan.status?.includes('定稿') && !gearPlan.status.includes('严禁当作')) throw new Error('研究配置不能冒充定稿配装');
const expectedNames=Array.isArray(rules.squad)?rules.squad:[];
if(expectedNames.length!==8 || new Set(expectedNames).size!==8)throw new Error('必须是完整八人口');
const declared=Object.keys(gearPlan.equipment||{});
if(declared.length!==8 || declared.some(x=>!expectedNames.includes(x)))throw new Error('候选配装必须且只能包含八名谢拉格干员');
for(const name of expectedNames) {
  const ids=gearPlan.equipment[name];
  if(!Array.isArray(ids) || ids.length!==2 || ids.some(id=>typeof id!=='string'))
    throw new Error('候选配装每人必须恰好两件装备: '+name);
}
rules.operatorEquipment=structuredClone(gearPlan.equipment);
// IMPORTANT: an exploratory power-limit experiment does not approve the economy.
rules.equipmentEconomyAudited=false;
// Strictly experimental numeric overlays. Never modify the canonical JSON or silently mark as final.
const optionalFlagValue=(flag)=>{const at=process.argv.indexOf(flag);return at>=0?process.argv[at+1]:null};
const experimentPath=optionalFlagValue('--experiment-file');
let experiment=null;
if(experimentPath){
  experiment=JSON.parse(fs.readFileSync(path.resolve(experimentPath),'utf8'));
  for(const group of ['break','eternal','virtualFreeze']){
    const overlay=experiment[group]??{};
    const allowed={break:['damageType','kAt200','growthPerLayer'], eternal:['dpsAt200','growthPerLayer'],virtualFreeze:['degenFinisherColdSeconds']}[group];
    if(Object.keys(overlay).some(k=>!allowed.includes(k)))throw new Error(`研究配置试图越权修改 ${group} 的既有机制`);
    Object.assign(rules[group],overlay);
  }
  rules.break.status='研究候选，禁止自动定稿';
  rules.eternal.status='研究候选，禁止自动定稿';
}
// The same source/cap/tier verification is mandatory even in exploratory calibration.
rules.allCustomRulesIntegrated=false;

const mapLegacy=JSON.parse(fs.readFileSync(path.join(ROOT,'data','V3.8_七Boss参考地图参数.json'),'utf8'));
const BOSS=[
  ['boss_1','假想敌：胄','act1autochess_h07_01'],
  ['boss_2','假想敌：铳','act1autochess_h07_02'],
  ['boss_3','假想敌：管','act1autochess_h07_03'],
  ['boss_4','盐风主教昆图斯','act1autochess_h07_04'],
  ['boss_5','卢西恩，“猩红血钻”','act2autochess_h07_05'],
  ['boss_6','阿利斯泰尔，帝国余晖','act1autochess_h07_06'],
  ['boss_7','“萨米的意志”','act1autochess_h07_07'],
];
const arg=process.argv.slice(2);
const get=k=>arg.includes(k)? (arg[arg.indexOf(k)+1]?.startsWith('--')?null:arg[arg.indexOf(k)+1]) : null;
const flag=k=>arg.includes(k);
const outDir=path.resolve(get('--out')??path.join(ROOT,'results'));
fs.mkdirSync(outDir,{recursive:true});
const json=(name,val)=>fs.writeFileSync(path.join(outDir,name),JSON.stringify(val,null,2)+'\n','utf8');
const csvEsc=x=>'"'+String(x??'').replaceAll('"','""')+'"';
function writeCSV(name,rows){const cols=[...new Set(rows.flatMap(x=>Object.keys(x)))];
  fs.writeFileSync(path.join(outDir,name),[cols.join(','),...rows.map(r=>cols.map(k=>csvEsc(typeof r[k]==='object'?JSON.stringify(r[k]):r[k])).join(','))].join('\n')+'\n','utf8');}
function plan(){const p=BOSS.flatMap(([bossId,name,wave])=>['破冰','永冻'].map(route=>({
  bossId,name,route,layer:300,population:8,eliteCount:8,secs:60,
  wave,stage:rules.stageId,sharedBossRule:'4 x historical ABYSS',
  formalAllowed:isReadyForFormalValidation(rules),
  issues:['破冰/永冻正式参数未定','自定义精锐面板、技能和模组差分未逐一核准','原版盟约与本项目盟约不一致','Boss300层升级属性规则未核','外部源码必须本机提供'],
  result:'WAIT_NATIVE_INPUT'
})));
  json('14场原生模拟任务与阻塞.json',{schema:'v4.0',created:'2026-11-17',nativeEngineRequired:true,items:p});
  writeCSV('14场原生模拟任务与阻塞.csv',p);return p;}

if(flag('--plan')||(!flag('--run')&&!flag('--inspect'))){const p=plan();console.log(JSON.stringify({mode:'plan',rows:p.length,status:'未运行真实Boss战',path:outDir},null,2));process.exit(0);}

const repo=path.resolve(get('--repo')??'');
if(!get('--repo')||!fs.existsSync(path.join(repo,'server','sim','Battle.js'))){
  console.error('缺少开源引擎源码。请用 --repo 指向已克隆的 sganggs/Stronghold-Protocol 根目录。');process.exit(2);
}
const requireModule=flag('--strict-modules')||flag('--run');
const currentRevision=()=>{
  try{return execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}
  catch{const marker=path.join(repo,'.yoshu-source-revision');return fs.existsSync(marker)?fs.readFileSync(marker,'utf8').trim():null}
};
const sourceMarker=path.join(repo,'.yoshu-source-revision');
const revision=currentRevision() ?? (fs.existsSync(sourceMarker) ? fs.readFileSync(sourceMarker,'utf8').trim() : null);
const pinned=rules.sourceRevision;
const pinnedMatch=revision===pinned;
if(!pinnedMatch){console.error('V4.2 source revision must match pinned commit:',pinned, 'actual:',revision);process.exit(5);}

// V4.0 safety check: virtualFreeze requires precise upstream patches. Never
// simulate a Boss that accidentally stops acting or lets ally fragile amplify Eternal.
const unitSource=fs.readFileSync(path.join(repo,'server','sim','units.js'),'utf8');
const injurySource=fs.readFileSync(path.join(repo,'server','sim','attack','effects.js'),'utf8');
const capSource=fs.readFileSync(path.join(repo,'server','sim','attack','hit.js'),'utf8');
const patchReady=unitSource.includes('YOSHU_V40_VIRTUAL_FREEZE') &&
  injurySource.includes("context?.dmg?.tags?.includes('custom:kjerag:eternal')") &&
  capSource.includes('YOSHU_V40_ETERNAL_CAP');
const importLocal=rel=>import(pathToFileURL(path.join(repo,rel)).href);
const sim=await importLocal('server/sim/simdata.js');
const {Battle}=await importLocal('server/sim/Battle.js');
const base=sim.getDefaultSource();

function readDataset(rel){const f=path.join(repo,rel);if(!fs.existsSync(f))return null;return JSON.parse(fs.readFileSync(f,'utf8'));}
function recMap(v,type){if(!v)return {};
  const n=v[type]&&typeof v[type]==='object'?v[type]:v;
  return Array.isArray(n)?Object.fromEntries(n.filter(Boolean).map(x=>[x.chessId??x.id??x.key,x])):n;
}
function versionRecordPool(){const locations=[
  ['act2autochess-v2_1','data/versions/act2autochess-v2_1/chess.json'],
  ['act1autochess','data/versions/act1autochess/chess.json'],
  ['current','data/chess.json']];
  return locations.map(([version,rel])=>({version,records:recMap(readDataset(rel),'chess')}));}
function available(r,id){return r && r.name && /_b$/.test(id) && (r.isGolden!==false);}
function pickRecords(){
  const sources=versionRecordPool().map(({version,records})=>({
    version:version==='act2autochess-v2_1'?'act2':version==='act1autochess'?'act1':'current',records,
  }));
  // V4.1 selects eligible full skill+module records. In high-tier reference policy,
  // SilverAsh uses the act1 Tier V record, while 凛御银灰 uses current Tier V.
  // All eight get unique custom IDs and an explicit official kitRef to prevent
  // version-specific chess ID collisions. The 300-layer bespoke tiers remain
  // independent of the official season's tier labels.
  const selected=selectEightElites(sources,rules,{policy:get('--selection')??'high-tier'});
  const logs=selected.entries.map(e=>({...e,isGolden:true,matchedKitRef:e.nativeKitRef,
    skillOptions:(selected.records[e.id]?.skills||[]).map(x=>x.skillId??x.id),
    moduleOptions:(selected.records[e.id]?.modules||[]).map(x=>x.uniEquipId??x.id)}));
  return {out:selected.records,logs,failures:selected.errors,conflicts:selected.conflicts,policy:selected.policy};
}
const picked=pickRecords();
const warnings=[...picked.failures];
const selectedSkillModuleAudit=[];
if(!patchReady)warnings.push('缺少V4.0三处上游定点补丁，虚拟冻结可能停止Boss或错误计入永冻增益与单次伤害上限');
if(!pinnedMatch)warnings.push(`上游源码提交变化。期望 ${pinned}，实际 ${revision??'未知'}。须重新核验API行为`);

function readMap(type){const cands=[`data/versions/act2autochess-v2_1/${type}.json`,`data/${type}.json`];
  return recMap(readDataset(cands[0])??readDataset(cands[1]),type);}
const override={chess:picked.out, waves:readMap('waves'),stages:readMap('stages'),enemies:readMap('enemies'),
  tokens:readMap('tokens'),effects:readMap('effects'),config:readDataset('data/versions/act2autochess-v2_1/config.json')??undefined};
const ds=new sim.DataSource(override,base);
const baseBosses=recMap(readDataset('data/bosses.json'),'bosses');
const output=[];

function findOption(rec,desired,listType){
  const x=rec[listType];if(!Array.isArray(x))return {index:null,found:false,choices:[]};
  for(let i=0;i<x.length;i++){
    const options=[x[i].skillId,x[i].id,x[i].uniEquipId,x[i].moduleId];
    if(options.some(v=>v===desired))return {index:i,found:true,choices:options.filter(Boolean)};
  }
  return {index:null,found:false,choices:x.map(y=>y.id??y.skillId??y.uniEquipId??'unknown')};
}
const loadoutAudit=picked.logs.map(row=>{
  const raw=picked.out[row.id],sid=rules.skillIds[row.name],mid=rules.moduleIds[row.name];
  const skill=findOption(raw,sid,'skills'),module=findOption(raw,mid,'modules');
  const a={name:row.name,id:row.id,version:row.version,skillId:sid,skillMatched:skill.found,
    moduleId:mid,moduleMatched:module.found,skillOptions:skill.choices,moduleOptions:module.choices};
  if(!skill.found)warnings.push(`${row.name}: S2/S3未与版本数据匹配`);
  if(!module.found)warnings.push(`${row.name}: 模组ID未与精锐版本记录匹配`);
  return {...a,skillIndex:skill.index};
});
// Optional A/B changes must point to skills that EXIST in the SAME selected golden native record.
// Do not rename or modify the eight canonical default skill IDs in project-rules.json.
const buildSkillChoices=[];
const skillOverrides=buildConfig.skillOverrides??{};
if(typeof skillOverrides!=='object'||Array.isArray(skillOverrides))throw new Error('invalid skill override map');
for(const [name,skillId] of Object.entries(skillOverrides)){
  const row=loadoutAudit.find(x=>x.name===name);
  if(!row)throw new Error('unknown skill override operator: '+name);
  const rec=picked.out[row.id];
  const alt=findOption(rec,skillId,'skills');
  if(!alt.found||alt.index===row.skillIndex)throw new Error('skill override does not identify a DIFFERENT native skill: '+name+' '+skillId);
  buildSkillChoices.push({name,oldSkillId:row.skillId,newSkillId:skillId,oldIndex:row.skillIndex,newIndex:alt.index,sourceVersion:row.version});
  row.originalSkillId=row.skillId;
  row.skillId=skillId;
  row.skillIndex=alt.index;
}
const actualSkillOverrideCount=buildSkillChoices.length;
const itemsData=recMap(readDataset('data/items.json'),'items');
const configuredEquipment=rules.operatorEquipment || {};
const equipmentAudit=picked.logs.map(e=>{const ids=configuredEquipment[e.name]||[];const problems=[];
  if(!Array.isArray(ids))problems.push('装备必须是物品ID数组');
  const list=Array.isArray(ids)?ids:[];if(list.length>2)problems.push('超过每名干员两件装备的上限');
  for(const id of list){
    const item=itemsData[id];
    if(!item)problems.push('上游物品不存在：'+id);
    else if(item.itemType!=='EQUIP')problems.push('不是永久装备：'+id);
    else if(!item.isGolden)problems.push('候选上限必须使用金装：'+id);
    else if(!gearPlan.items?.[id] || gearPlan.items[id].name!==item.name)
      problems.push('装备名称与固定上游记录不一致：'+id);
  }
  return {name:e.name,items:list,valid:problems.length===0,problems};
});
json('八干员成熟装备与合法性检查.json',equipmentAudit);
if(equipmentAudit.some(e=>!e.valid))throw new Error('存在非法装备项，拒绝运行');
const hasEquipmentForAll=equipmentAudit.every(e=>e.items.length>=1);
const hasMatureGear=hasEquipmentForAll && rules.equipmentEconomyAudited===true;
if(!hasMatureGear)warnings.push('缺少全部8人可获得装备的完整配置/经济合法性核验，不能验收成熟装备阵容');
const inspection={
  repo,revision,pinned,pinnedMatch,patchReady,sourceSelectionPolicy:picked.policy,sourceVersionConflicts:picked.conflicts,bridge:'V4.0 overlay imports native Battle with narrowly scoped patched internals',
  squad:picked.logs,loadoutAudit,warnings,
  terrain:rules.stageId,
  stageFound:!!ds.getStage(rules.stageId),
  waves:BOSS.map(([id,name,wave])=>({id,name,wave,exists:!!ds.getWave(wave)})),
  formalReady:isReadyForFormalValidation(rules),
  loadoutRuntimeChecks:picked.logs.map(e=>checkNativeLoadout(ds,e)),
  equipmentAudit,equipmentEconomyAudited:rules.equipmentEconomyAudited===true,hasMatureGear,
  v38ParametersReused:'位置来自V3.8；所有历史Boss成长非自定义定稿',
};
json('上游源码与八精锐接入检查.json',inspection);
if(flag('--inspect')){console.log(JSON.stringify({mode:'inspect',warnings,expected8:picked.logs.length,stage:inspection.stageFound,waves:inspection.waves,runtimeLoadout:inspection.loadoutRuntimeChecks},null,2));process.exit(warnings.length?1:0);}

// Real engine run is blocked unless the complete 8-operator elite lineup, modules and skills can be represented.
const missing=loadoutAudit.filter(a=>!a.skillMatched||!a.moduleMatched);
if(inspection.loadoutRuntimeChecks.some(x=>!x.ok))warnings.push('八干员原生技能模组运行时装配检查失败');
if(!patchReady||picked.failures.length||picked.logs.length!==8||!inspection.stageFound||inspection.waves.some(x=>!x.exists)||missing.length||inspection.loadoutRuntimeChecks.some(x=>!x.ok)){ 
  const reasons=[...warnings, ...(inspection.stageFound?[]:['地图未找到']), ...inspection.waves.filter(x=>!x.exists).map(x=>'模板未找到:'+x.wave)];
  const blocked=BOSS.flatMap(([bossId,name])=>['破冰','永冻'].map(route=>({bossId,name,route,status:'BLOCKED_INPUT',reasons:JSON.stringify(reasons),damage:null,share:null})));
  writeCSV('原生引擎14场执行记录.csv',blocked);json('原生引擎14场执行记录.json',blocked);
  console.error('严禁在八精锐或模组缺失时以七人口/占位数据充当实战结果。详细缺口已写入检查文件。');process.exit(3);
}

const stage=ds.rawStage(rules.stageId);
const bossLeft=stage?.deployTiles?.bossLeft;
const activeTiles=[...(bossLeft?.melee||[]),...(bossLeft?.rangedOnly||[])];
if(!activeTiles.length)throw new Error('地图没有配置bossLeft合法部署格，拒绝虚构站位');
const asKey=(r,c)=>`${r},${c}`;
const allowed=new Set(activeTiles.map(p=>asKey(p[0],p[1])));
const formation=structuredClone(rules.formationFieldCoordinates);
const formationChanges=[];
const formationVariant=optionalFlagValue('--formation-variant')??'reference';
// Historical V3.8 proposed SilverAsh [3,6], but native stage marks this
// changedByDevices, NOT a legal initial bossLeft deploy tile. Reference only:
// explicitly use [4,8], retaining the entire eight-person roster.
const originalSilver=formation['银灰'];
if(originalSilver?.[0]===3&&originalSilver?.[1]===6){
  formation['银灰']=[4,8];
  formationChanges.push({name:'银灰',before:originalSilver,after:[4,8],status:'仅参考站位调整，不修改历史定稿'});
}
// Only explicit reversible A/B position variants are permitted, and every cell
// must subsequently pass the original legal-tile and overlap audit.
const variants={'reference':[], 'aurora-silver':[['极光','银灰']], 'aurora-degen':[['极光','锏']]};
if(!(formationVariant in variants))throw new Error('未知站位变体: '+formationVariant);
for(const [a,b] of variants[formationVariant]){
  const prevA=formation[a],prevB=formation[b];formation[a]=prevB;formation[b]=prevA;
  formationChanges.push({name:`交换${a}与${b}`,before:{[a]:prevA,[b]:prevB},after:{[a]:prevB,[b]:prevA},status:'研究场景，不能覆盖历史定稿'});
}
const taken=new Set();
for(const name of rules.squad){
  const p=formation[name];
  if(!Array.isArray(p)||p.length!==2||!allowed.has(asKey(p[0],p[1])))
    throw new Error(`非法部署格 ${name}: ${JSON.stringify(p)}。合法格只来自 stage.deployTiles.bossLeft`);
  const k=asKey(p[0],p[1]);
  if(taken.has(k))throw new Error(`部署重叠 ${name} ${k}`);
  taken.add(k);
}
const roster=loadoutAudit.map((a,i)=>({uid:i+1,kind:'chess',chessId:a.id,row:formation[a.name][0],
  col:formation[a.name][1],abs:true,dir:'RIGHT',skillIndex:a.skillIndex,
  moduleId:a.moduleId,items:equipmentAudit.find(e=>e.name===a.name)?.items || []}));
json('V4.3_真实地图部署审计.json',{stageId:rules.stageId,formation,formationChanges,buildSkillChoices,eligibleTileCount:activeTiles.length,
  source:'data/versions/act2autochess-v2_1/stages.json deployTiles.bossLeft',status:'仅参考测试;候选装备，非经济合法确认'});
const seed=Number(get('--seed')??20261117);
if(!Number.isSafeInteger(seed)||seed<0)throw new Error('随机种子必须是非负安全整数');
const scenarioName=String(get('--scenario')??'reference');
const layer=Number(get('--layer')??300);
if(!Number.isSafeInteger(layer)||layer<200||layer>9999)throw new Error('V5.2 layer must be integer >=200');
const seconds=Number(get('--seconds-game')??60);
if(!(seconds>0&&Number.isFinite(seconds)))throw new Error('--seconds-game must be >0');
const compact=flag('--compact');
const atkScale=Number(get('--atk-scale') ?? 1);
if(!Number.isFinite(atkScale) || atkScale<0.5 || atkScale>2)throw new Error('Experimental ATK scale must be 0.5..2');
const allEventLogs=[];
const forensicLogs=[];
for(const [bossId,name,wave] of BOSS){
  const h=Number(baseBosses[bossId]?.bloodPoint?.ABYSS);
  if(!(h>0)){warnings.push(`${name}没有有效的Boss ABYSS基线血量`);continue;}
  const waveData=ds.getWave(wave);
  const conv=sim.spawnsFromTemplate(waveData,{mods:{hpMul:1,atkMul:1,speedMul:1}});
  for(const route of ['破冰','永冻']){
    try {
    const pool={hp:4*h,maxHp:4*h,damage(pid,amount){
      const actual=Math.max(0,Math.min(this.hp,Number(amount)||0));this.hp-=actual;return actual;
    }};
    const log=[];let counter=null;let tracer=null;
    const perBossOperator=new Map();
    const attrApplied=new Set();
    const attackSamples=[];
    const attackReapplications=[];
    const combatAttackSamples=[];
    let combatAttackEvents=0;
    let missingExperimentalBuffAtHit=0;
    const ATK_BUFF_KEY='v521:experimental:final-atk-mul';
    const hitCapAudit={total:0,break:0,eternal:0,other:0,cancelledRaw:0,events:[]};
    const damageTags=[];
    let battleRef=null;
    const applyAttr=u=>{
      if(!(u?.side==='ally' && u?.kind==='op'))return;
      // Native Unit constructor creates undeployed operators with alive=false.
      // Battle.addBuff refuses dead units. Only touch alive deployed objects.
      if(!u.alive || !u.deployed)return;
      if(!battleRef)throw new Error('V5.2 Battle reference unavailable');
      // The pinned engine recalculates ATK as ((base+flat)*(1+atkPct)+atkFinal)*atkMul*cultMul.
      // atkPct is not a guaranteed +15% of LIVE ATK (atkFinal is outside it).
      // A separate atkMul exactly scales the final attack, including the source kit and equipment.
      const buffPresent=()=>u.buffs?.some(b=>b.key===ATK_BUFF_KEY);
      if(attrApplied.has(u) && (atkScale===1 || buffPresent()))return;
      const before=Number(u.s.atk);
      if(!Number.isFinite(before)||before<=0)throw new Error('nonfinite original ATK '+u.name);
      if(atkScale!==1){
        const buff=battleRef.addBuff(u,{key:ATK_BUFF_KEY,duration:seconds+2,refresh:'replace',
          persist:true,mods:{atkMul:atkScale}});
        if(!buff||!buffPresent())throw new Error('V5.2.2 native ATK buff rejected: '+u.name+' alive='+u.alive+' deployed='+u.deployed+' returned='+Boolean(buff)+' buffCount='+(u.buffs?.length??'null'));
      }
      const after=Number(u.s.atk);
      if(!Number.isFinite(after)||after<=0)throw new Error('nonfinite after ATK '+u.name);
      const ratio=after/before;
      if(atkScale!==1 && Math.abs(ratio-atkScale)>1e-8*Math.max(1,atkScale))
        throw new Error(`V5.2.1 native ATK ratio invalid ${u.name}: before=${before} after=${after} ratio=${ratio}, expected=${atkScale}; baseAtk=${u.base?.atk}`);
      const row={name:u.name,uid:u.id,at:Number(battleRef.time.toFixed(5)),before,after,ratio,
        baseAtk:Number(u.base?.atk),buffApplied:atkScale!==1?buffPresent():false,
        key:atkScale!==1?ATK_BUFF_KEY:null};
      if(attrApplied.has(u))attackReapplications.push(row);
      else{attrApplied.add(u);attackSamples.push(row)}
    };
    const probe={bossPresentSeconds:0,bossFrozenSeconds:0,bossAttackHits:0,bossSkillLikeHits:0,
      allyDamageReceived:0,firstBossTime:null,lastBossTime:null,damageEvents:0};
    const byOperator=(ctx)=>{
      const boss=ctx?.target;
      if(!boss?.isBoss||boss.side!=='enemy'||!Number.isFinite(ctx.delta)||ctx.delta>=0)return;
      const a=ctx.credit??ctx.source;
      const key=a?.side==='ally' ? a.name ?? a.defId ?? 'ally_unknown' : 'unattributed';
      perBossOperator.set(key,(perBossOperator.get(key)||0)-ctx.delta);
    };
    const b=new Battle({seed,kind:'boss',modeId:'mode_multi_abyss',round:14,stageId:rules.stageId,
      timeLimit:seconds,players:[{playerId:'P1',side:'L',seat:0,coords:'field',units:roster}],
      routes:conv.routes,spawns:conv.spawns,sharedBoss:pool,data:ds,
      waveId:wave,bossId,content:'full',recordEvents:false,
      enemyOverrides:conv.overrides??{},
      setup(battle){
        battleRef=battle;
        // Scope these two probes to THIS Battle. Preserve native calculation and original hit cap.
        const originalDeal=battle.dealDamage.bind(battle);
        battle.dealDamage=(...args)=>{
          const request=args[0];
          const tag=Array.isArray(request?.tags)?request.tags.find(t=>t==='custom:kjerag:break'||t==='custom:kjerag:eternal'):null;
          damageTags.push(tag??null);
          try{return originalDeal(...args)}finally{damageTags.pop()}
        };
        const originalFx=battle.fx.bind(battle);
        battle.fx=(kind,detail)=>{
          if(kind==='hitCap'){
            hitCapAudit.total++;
            const tag=damageTags.at(-1);
            const sourceType=tag==='custom:kjerag:break'?'break':tag==='custom:kjerag:eternal'?'eternal':'other';
            hitCapAudit[sourceType]++;
            const amount=Number(detail?.n)||0;
            hitCapAudit.cancelledRaw+=amount;
            if(hitCapAudit.events.length<60)hitCapAudit.events.push({t:Number(battle.time.toFixed(5)),sourceType,amount,targetId:detail?.id??null});
          }
          return originalFx(kind,detail);
        };
        counter=installKjeragNative(battle,{rules,route,layer,audit:log});
        tracer=installV44Telemetry(battle,{maxEvents:compact?0:25000,sampleEvery:compact?5:0.5});
        battle.on('deploy',({unit}={})=>applyAttr(unit));
        // V5.1 bug: initial units enter via engine setup, not reliably via 'deploy'.
        // Observe actual live operators at every tick until all 8 have been instrumented.
        battle.on('tick',()=>{for(const u of (battle.allyUnits??[]))applyAttr(u)}, {priority:10000});
        battle.on('tick',({dt=1/30}={})=>{
          const live=(battle.enemies||[]).filter(e=>e.alive&&e.side==='enemy'&&e.isBoss);
          if(live.length){
            probe.bossPresentSeconds+=dt;
            if(live.some(e=>e.findBuff?.('freeze')))probe.bossFrozenSeconds+=dt;
            if(probe.firstBossTime===null)probe.firstBossTime=battle.time;
            probe.lastBossTime=battle.time;
          }
        });
        battle.on('hpChanged',byOperator);
        battle.on('damageApplied',ctx=>{
          if(ctx?.source?.side==='ally' && ctx.source?.kind==='op'){
            combatAttackEvents++;
            const present=atkScale===1 || ctx.source.buffs?.some(x=>x.key===ATK_BUFF_KEY);
            if(!present)missingExperimentalBuffAtHit++;
            if(combatAttackSamples.length<96)combatAttackSamples.push({
              t:Number(battle.time.toFixed(5)),name:ctx.source.name,uid:ctx.source.id,
              targetBoss:!!ctx.target?.isBoss,actualAtk:ctx.source.s.atk,
              amount:Number(ctx.amount)||0,hpRemoved:Number(ctx.hpRemoved)||0,
              isSkill:!!ctx.dmg?.isSkill,type:ctx.dmg?.type??null,experimentalBuffPresent:!!present
            });
          }
          if(ctx?.source?.side==='enemy'&&ctx.target?.side==='ally'&&ctx.amount>0){
            probe.bossAttackHits += Number(ctx.source.isBoss)||0;
            if(ctx.dmg?.isSkill)probe.bossSkillLikeHits++;
            probe.allyDamageReceived+=ctx.hpRemoved||0;
          }
          if(ctx?.target?.isBoss&&ctx?.hpRemoved>0)probe.damageEvents++;
        });
      },
    });
    // IMPORTANT V5.2.2: the old V5.2.1 runner applied buffs BEFORE the first step, while
    // Battle's constructor marks every operator as alive=false until Battle.start() deploys them.
    // Starting explicitly is the public native API and preserves the original simulation lifecycle.
    b.start();
    for(const u of (b.allyUnits??[]))applyAttr(u);
    if(atkScale!==1 && attackSamples.length!==8)
      throw new Error(`V5.2.2 native startup ATK coverage invalid: ${attackSamples.length}/8; active=${b.allyUnits.filter(u=>u.side==='ally'&&u.kind==='op'&&u.alive&&u.deployed).map(u=>u.name).join(',')}`);
    let ticks=0;while(!b.finished && ticks<Math.ceil(seconds*31)){b.step();ticks++;}
    if(!b.finished)b.forceEnd('forced');
    // Retreated/dead operators after combat cannot receive buffs: only verify surviving live units.
    for(const u of (b.allyUnits??[]))if(u.alive && u.deployed)applyAttr(u);
    const res=b.result();
    const forensic=tracer.finish();
    const pp=res.perPlayer?.P1;
    const totalDealt=Math.max(0,4*h-pool.hp);
    const census=b.allyUnits.filter(u=>u.kind==='op');
    const allGolden=census.length===8&&census.every(u=>u.def?.golden);
    const allModules=census.length===8&&census.every(u=>u.def?.raw?.module && u.def?.loadout?.moduleId);
    const runtimeNativeAudit=inspection.loadoutRuntimeChecks.every(x=>x.ok);
    const runtimeGearAudit=census.map(u=>{
      const wanted=rules.operatorEquipment[u.name]||[];
      const observed=Array.isArray(u.items)
        ? u.items.map(item=>typeof item==='string'?item:(item?.id??item?.baseId??null))
        : null;
      const matched=observed && wanted.length===observed.length
        && wanted.every(id=>observed.includes(id));
      return {name:u.name,wanted,observed,matched:matched===true};
    });
    const gearRuntimeMatched=runtimeGearAudit.length===8 && runtimeGearAudit.every(x=>x.matched);
    const gearShopAudit=Object.entries(rules.operatorEquipment).flatMap(([unit,ids])=>ids.map(id=>{
      const item=itemsData[id];return {unit,id,name:item?.name,shopExcluded:!!item?.shopExcluded,
        requiresBondId:item?.requiresBondId??null,tier:item?.tier??null};
    }));
    const hasBoss=(b.units||[]).some(u=>u.side==='enemy'&&u.isBoss);
    const actuallyDeployed=census.filter(u=>u.deployed&&u.alive).length;
    const changedCount=attackSamples.filter(s=>s.after>s.before+1e-6).length;
    const attrValid=attackSamples.length===8 && (atkScale===1?changedCount===0:
      changedCount===8 && attackSamples.every(x=>Math.abs(x.ratio-atkScale)<1e-8*Math.max(1,atkScale))
      && missingExperimentalBuffAtHit===0);
    const baseStatus=(b.errorCount>0||!allGolden||!allModules||!runtimeNativeAudit||!hasBoss||!gearRuntimeMatched||!attrValid)
      ? 'INVALID_EXECUTION':'UPSTREAM_REFERENCE_ONLY';
    const reason=[];
    if(!allGolden)reason.push('八人精锐对象核验未通过');
    if(!allModules)reason.push('八人模组运行时核验未通过');
    if(b.errorCount>0)reason.push('引擎有错误事件');
    if(!hasBoss)reason.push('60秒场景未生成Boss实例');
    if(actuallyDeployed!==8)reason.push('战斗末时八人并非全部处于部署状态；记录了撤退/击倒/再部署');
    if(!gearRuntimeMatched)reason.push('原生干员对象未匹配完整的候选装备；需检查配装管道');
    if(!attrValid)reason.push('攻击力干预未应用至全部8干员；本场测试作废');
    reason.push('V4.3候选装备为探索上限，不等于可获得的成熟装备；经济合法性未核');
    if(!runtimeNativeAudit)reason.push('源数据选择未能激活全部模组和正确技能');
    if(!hasMatureGear)reason.push('成熟装备配置及合法经济来源未验证');
    if(!isReadyForFormalValidation(rules))reason.push('自定义定稿系数、精锐差分、盟约与Boss成长未完成');
    const d={bossId,name,route,seed,scenario:scenarioName,formationVariant,experiment:experiment?.name??null,sourceRevision:revision,timeGameSeconds:res.time,timeWallAt2x:res.time/2,
      atkScale,layer,buildId:buildConfig.id,actualGearSwapCount,actualSkillOverrideCount,buildSkillChoices,
      attackAudit:{expectedScale:atkScale,samples:attackSamples,changedCount,valid:attrValid,
        reapplications:attackReapplications,combatAttackEvents,missingExperimentalBuffAtHit,
        combatAttackSamples,modType:atkScale===1?null:'atkMul'},
      hitCapAudit,
      bossGrowthStatus:'BOSS_HP_AND_ATTRIBUTES_USE_SAME_RAW_ABYSS_AT_ALL_LAYERS_UNAPPROVED',
      compact,totalBossHp:4*h,damage:Math.round(totalDealt),share:100*totalDealt/(4*h),
      targetDamage:h,targetShare:25,ppBossDamage:pp?.bossDamage??null,
      freezeSeconds:counter?.freezeSeconds??null,breakCold:counter?.directBreakCold??null,
      breakFrozen:counter?.directBreakFrozen??null,routeExtraDamage:(counter?.breakDamage??0)+(counter?.eternalDamage??0),
      deaths:pp?.deaths??null,leaks:pp?.leaked?.length??null,survivors:census.filter(u=>u.alive).length,
      allGolden,allModules,hasEquipmentForAll,hasMatureGear,upstreamErrorCount:b.errorCount,execStatus:baseStatus,formalAccepted:false,
      hasBoss,actuallyDeployed,firstBossTime:probe.firstBossTime,bossPresentSeconds:probe.bossPresentSeconds,
      bossFrozenSeconds:probe.bossFrozenSeconds,freezeCoveragePct:probe.bossPresentSeconds>0
        ? 100*probe.bossFrozenSeconds/probe.bossPresentSeconds:null,
      totalDamageEventsOnBoss:probe.damageEvents,bossAttackHitsOnAllies:probe.bossAttackHits,
      bossSkillLikeHits:probe.bossSkillLikeHits,allyHpRemoved:probe.allyDamageReceived,
      sourceVersion:'上游固定提交参考',equipmentProfile:gearPlan.name,gearRuntimeMatched,runtimeGearAudit,gearShopAudit,
      positionPolicy:'V3.8参考站位中银灰单点合法化 [3,6]→[4,8]',
      perOperatorBossDamage:Object.fromEntries(perBossOperator),
      nativeDamageLedgerByActor:forensic.summaries.acceptedDamageByActor,
      nativeDamageByActorType:forensic.summaries.damageByActorType,
      nativeSkillStarts:forensic.summaries.skillStarts,
      nativeBossSkillStarts:forensic.summaries.bossSkillStarts,
      nativeBossAttackStarts:forensic.summaries.bossAttackStarts,
      nativeBossMovementSamples:forensic.summaries.bossPositionSamples.length,
      nativeVirtualFreezeActingSamples:forensic.summaries.bossFreezeCanActSamples,
      nativeFrozenCannotActSamples:forensic.summaries.bossFrozenCannotActSamples,
      rawDamageAttributionSum:Object.values(forensic.summaries.acceptedDamageByActor).reduce((a,b)=>a+b,0),
      reasons:JSON.stringify(reason),operatorStats:pp?.unitStats?.filter(u=>u.kind==='op')??[]};
    output.push(d);
    if(!compact){
      allEventLogs.push({bossId,name,route,events:log});
      forensicLogs.push({bossId,name,route,scenario:scenarioName,seed,events:forensic.events,summaries:forensic.summaries});
    }
    console.log(`${name} | ${route} | ${d.share.toFixed(2)}% (研究性装备参考，正式不可验收) | ${d.survivors}/8存活 | errors=${b.errorCount}`);
    } catch(error){
      const message=error?.stack??String(error);
      output.push({bossId,name,route,scenario:scenarioName,seed,formalAccepted:false,execStatus:'RUNTIME_ERROR',
        share:null,damage:null,sourceRevision:revision,reasons:message});
      console.error(`[V4.4 ERROR] ${name} ${route}: ${message}`);
    }
  }
}
writeCSV('V4.3_原生14场候选装备探索结果.csv',output);json('V4.3_原生14场候选装备探索结果.json',output);
writeCSV('V4.3_逐干员Boss伤害与全场伤害.csv',output.flatMap(r =>
  (r.operatorStats||[]).map(u=>({boss:r.name,route:r.route,unit:u.name,id:u.id,
    nativeWholeFieldDamage:u.dmg,nativeHeals:u.heal,nativeDamageTaken:u.taken,
    nativeBossDamage:r.perOperatorBossDamage?.[u.name]??null,runStatus:r.execStatus}))));

if(!compact){
json('V4.3_两路线逐事件账本.json',allEventLogs);
json('V4.4_全量原生逐次伤害与技能时间轴.json',forensicLogs);
}
json('V4.4_完整准入与真实性声明.json',{
  scenario:scenarioName,experimental:!!experiment || atkScale!==1,parameters:experiment??null,atkScale,layer,buildId:buildConfig.id,
  formationVariant,seed,upstreamRevision:revision,oneTeamBossPoolPlayers:4,
  all14Executed:output.length===14,
  engineErrorFree:output.every(x=>x.upstreamErrorCount===0),
  noApprovedCustomNumbers:!isReadyForFormalValidation(rules),
  actualFormalAcceptances:0,
  reason:'经济可得性、自定义300层成长和最终数值尚无用户定稿记录，绝不可把参数扫描判作正式验收。'
});
const localReference=path.join(outDir,'..','V4.2_原生参考测试','V4.2_原生14场无装备参考结果.json');
const shippedReference=path.join(ROOT,'..','V4.2_用户原生实测_V4.2_原生14场无装备参考结果.json');
const referencePath=path.resolve(get('--baseline')??(fs.existsSync(localReference)?localReference:shippedReference));
if(fs.existsSync(referencePath)){
  try {
    const prior=JSON.parse(fs.readFileSync(referencePath,'utf8'));
    const byKey=new Map(prior.map(r=>[r.bossId+':'+r.route,r]));
    const comparative=output.map(r=>{
      const ref=byKey.get(r.bossId+':'+r.route);
      return {boss:r.name,route:r.route,baselineSharePct:ref?.share??null,exploreSharePct:r.share,
        deltaPercentagePoints:ref?Number((r.share-ref.share).toFixed(6)):null,
        baselineFreezePct:ref?.freezeCoveragePct??null,exploreFreezePct:r.freezeCoveragePct,
        baselineDeaths:ref?.deaths??null,exploreDeaths:r.deaths,
        equipmentRuntimeMatched:r.gearRuntimeMatched,formalAccepted:false};
    });
    json('V4.3_与V4.2基线逐场对照.json',comparative);
    writeCSV('V4.3_与V4.2基线逐场对照.csv',comparative);
  } catch(error){console.error('未能读取V4.2对照: '+String(error));}
}
json('V4.3_装备配置与经济约束.json',{status:'EXPLORATION_ONLY',config:gearPlan,
  note:'该装备配置并不满足真实经济可得性认证，不会提升正式验收计数',
  configuredOperatorCount:equipmentAudit.length,officialItemCheck:equipmentAudit});
json('真实测试说明.json',{revision,pinnedMatch,allFormalAccepted:false,warning:'真实引擎计算可作为研究性装备参考，不等于自定义版本300层正式Boss实战',
  missing:['两条路线正式伤害参数','本项目300层最终Boss成长和血池','自定义盟约及个人特质差分','候选装备的经济可得性与实际100%生效情况'],warnings});
json('V4.3_结果说明.json',{
  kind:'native-engine-exploratory-gear-reference',status:'UNACCEPTED',runs:output.length,
  finishedReferenceRuns:output.filter(x=>x.execStatus==='UPSTREAM_REFERENCE_ONLY').length,
  actualEngine:'Stronghold-Protocol Battle.js (not Python proxy)',
  pinnedSource:pinned,formationChanges,
  interpretation:'真实JavaScript引擎执行，研究性装备上限对照；不等于已经验证经济可得。破冰/永冻数值尚未定稿，不能判定300层正式25%指标。',
  unapproved: ['破冰类型与数值','永冻数值','300层自定义干员及盟约属性','经济合法性未确认的候选装备','自定义Boss成长','锏终结寒冷持续时间','寒冷历史增伤']
});
console.log(`V5.2: 记录 ${output.length}/14 场原生参考测试，层数 ${layer}，构筑 ${buildConfig.id}，正式验收仍为0/14；文件：${outDir}`);
if(output.length!==14 || output.some(x=>x.execStatus!=='UPSTREAM_REFERENCE_ONLY' || !Number.isFinite(x.share)))process.exitCode=4;
