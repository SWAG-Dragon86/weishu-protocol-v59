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

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const rules=JSON.parse(fs.readFileSync(path.join(ROOT,'data','project-rules.json'),'utf8'));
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
  json('14场原生模拟任务与阻塞.json',{schema:'v3.9',created:'2026-11-17',nativeEngineRequired:true,items:p});
  writeCSV('14场原生模拟任务与阻塞.csv',p);return p;}

if(flag('--plan')||(!flag('--run')&&!flag('--inspect'))){const p=plan();console.log(JSON.stringify({mode:'plan',rows:p.length,status:'未运行真实Boss战',path:outDir},null,2));process.exit(0);}

const repo=path.resolve(get('--repo')??'');
if(!get('--repo')||!fs.existsSync(path.join(repo,'server','sim','Battle.js'))){
  console.error('缺少开源引擎源码。请用 --repo 指向已克隆的 sganggs/Stronghold-Protocol 根目录。');process.exit(2);
}
const requireModule=flag('--strict-modules')||flag('--run');
const currentRevision=()=>{try{return execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim()}catch{return null}};
const revision=currentRevision();
const pinned=rules.sourceRevision;
const pinnedMatch=revision===pinned;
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
function pickRecords(){const sources=versionRecordPool();const out={};const logs=[];const failures=[];const used=new Set();
  for(const name of rules.squad){
    const candidates=sources.flatMap(({version,records})=>Object.entries(records).filter(([id,r])=>available(r,id)&&r.name===name)
      .map(([id,rec])=>({id,rec,version})));
    const pref=candidates.find(x=>name==='极光'?x.version==='act1autochess':x.version==='act2autochess-v2_1')??candidates[0];
    if(!pref){failures.push(`${name}: 在仓库数据中找不到精锐卡记录`);continue;}
    let id=pref.id;let rec=structuredClone(pref.rec);
    if(used.has(id)||pref.version==='act1autochess'){
      // An old-version id may be reused by another operator. Use a distinct id and pin a real kitRef.
      id=`custom_kjerag_${rules.squad.indexOf(name)+1}_b`;
      rec.chessId=id;rec.baseChessId=id.replace(/_b$/,'_a');rec.isGolden=true;
      if(name==='极光')rec.kitRef='ver-aurora';
    }
    used.add(id);out[id]=rec;logs.push({name,id,version:pref.version,
      moduleOptions:(rec.modules||[]).map(x=>x.uniEquipId??x.id??x.moduleId??'unknown'),
      skillOptions:(rec.skills||[]).map(x=>x.skillId??x.id??'unknown'),
      isGolden:true,matchedKitRef:rec.kitRef??null});
  }
  return {out,logs,failures};
}
const picked=pickRecords();
const warnings=[...picked.failures];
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
const inspection={
  repo,revision,pinned,pinnedMatch,bridge:'V3.9 overlay imports native Battle',
  squad:picked.logs,loadoutAudit,warnings,
  terrain:rules.stageId,
  stageFound:!!ds.getStage(rules.stageId),
  waves:BOSS.map(([id,name,wave])=>({id,name,wave,exists:!!ds.getWave(wave)})),
  formalReady:isReadyForFormalValidation(rules),
  v38ParametersReused:'位置来自V3.8；所有历史Boss成长非自定义定稿',
};
json('上游源码与八精锐接入检查.json',inspection);
if(flag('--inspect')){console.log(JSON.stringify({mode:'inspect',warnings,expected8:picked.logs.length,stage:inspection.stageFound,waves:inspection.waves},null,2));process.exit(warnings.length?1:0);}

// Real engine run is blocked unless the complete 8-operator elite lineup, modules and skills can be represented.
const missing=loadoutAudit.filter(a=>!a.skillMatched||!a.moduleMatched);
if(picked.failures.length||picked.logs.length!==8||!inspection.stageFound||inspection.waves.some(x=>!x.exists)||missing.length){
  const reasons=[...warnings, ...(inspection.stageFound?[]:['地图未找到']), ...inspection.waves.filter(x=>!x.exists).map(x=>'模板未找到:'+x.wave)];
  const blocked=BOSS.flatMap(([bossId,name])=>['破冰','永冻'].map(route=>({bossId,name,route,status:'BLOCKED_INPUT',reasons:JSON.stringify(reasons),damage:null,share:null})));
  writeCSV('原生引擎14场执行记录.csv',blocked);json('原生引擎14场执行记录.json',blocked);
  console.error('严禁在八精锐或模组缺失时以七人口/占位数据充当实战结果。详细缺口已写入检查文件。');process.exit(3);
}

const stage=ds.rawStage(rules.stageId);
const tiles=stage?.bossDeployTiles?.left||[];
for(const [name,pos] of Object.entries(rules.formationFieldCoordinates)){
  if(tiles.length&&!tiles.some(x=>x[0]===pos[0]&&x[1]===pos[1]))throw new Error(`${name}的测试站位不在Boss可部署格 ${JSON.stringify(pos)}`);
}
const roster=loadoutAudit.map((a,i)=>({uid:i+1,kind:'chess',chessId:a.id,row:rules.formationFieldCoordinates[a.name][0],
  col:rules.formationFieldCoordinates[a.name][1],abs:true,dir:'RIGHT',skillIndex:a.skillIndex,
  moduleId:a.moduleId}));
const seed=20261117;
const seconds=Number(get('--seconds-game')??60);
if(!(seconds>0&&Number.isFinite(seconds)))throw new Error('--seconds-game must be >0');
const allEventLogs=[];
for(const [bossId,name,wave] of BOSS){
  const h=Number(baseBosses[bossId]?.bloodPoint?.ABYSS);
  if(!(h>0)){warnings.push(`${name}没有有效的Boss ABYSS基线血量`);continue;}
  const waveData=ds.getWave(wave);
  const conv=sim.spawnsFromTemplate(waveData,{mods:{hpMul:1,atkMul:1,speedMul:1}});
  for(const route of ['破冰','永冻']){
    const pool={hp:4*h,maxHp:4*h,damage(pid,amount){
      const actual=Math.max(0,Math.min(this.hp,Number(amount)||0));this.hp-=actual;return actual;
    }};
    const log=[];let counter=null;
    const b=new Battle({seed,kind:'boss',modeId:'mode_multi_abyss',round:14,stageId:rules.stageId,
      timeLimit:seconds,players:[{playerId:'P1',side:'L',seat:0,coords:'field',units:roster}],
      routes:conv.routes,spawns:conv.spawns,sharedBoss:pool,data:ds,
      waveId:wave,content:'full',recordEvents:false,
      enemyOverrides:conv.overrides??{},
      setup(battle){counter=installKjeragNative(battle,{rules,route,layer:300,audit:log});},
    });
    let ticks=0;while(!b.finished && ticks<Math.ceil(seconds*31)){b.step();ticks++;}
    if(!b.finished)b.forceEnd('forced');
    const res=b.result();
    const pp=res.perPlayer?.P1;
    const totalDealt=Math.max(0,4*h-pool.hp);
    const census=b.allyUnits.filter(u=>u.kind==='op');
    const allGolden=census.length===8&&census.every(u=>u.def?.golden);
    const allModules=census.length===8&&census.every(u=>u.def?.raw?.module||u.def?.loadout?.moduleId);
    const baseStatus=(b.errorCount>0||!allGolden||!allModules)?'INVALID_EXECUTION':'UPSTREAM_REFERENCE_ONLY';
    const reason=[];
    if(!allGolden)reason.push('八人精锐对象核验未通过');
    if(!allModules)reason.push('八人模组运行时核验未通过');
    if(b.errorCount>0)reason.push('引擎有错误事件');
    if(!isReadyForFormalValidation(rules))reason.push('自定义定稿系数、精锐差分、盟约与Boss成长未完成');
    const d={bossId,name,route,seed,sourceRevision:revision,timeGameSeconds:res.time,timeWallAt2x:res.time/2,
      totalBossHp:4*h,damage:Math.round(totalDealt),share:100*totalDealt/(4*h),
      targetDamage:h,targetShare:25,ppBossDamage:pp?.bossDamage??null,
      freezeSeconds:counter?.freezeSeconds??null,breakCold:counter?.directBreakCold??null,
      breakFrozen:counter?.directBreakFrozen??null,routeExtraDamage:(counter?.breakDamage??0)+(counter?.eternalDamage??0),
      deaths:pp?.deaths??null,leaks:pp?.leaked?.length??null,survivors:census.filter(u=>u.alive).length,
      allGolden,allModules,upstreamErrorCount:b.errorCount,execStatus:baseStatus,formalAccepted:false,
      reasons:JSON.stringify(reason),operatorStats:pp?.unitStats?.filter(u=>u.kind==='op')??[]};
    output.push(d);allEventLogs.push({bossId,name,route,events:log});
    console.log(`${name} | ${route} | ${d.share.toFixed(2)}% (上游原版参考，正式不可验收) | ${d.survivors}/8存活 | errors=${b.errorCount}`);
  }
}
writeCSV('原生引擎14场执行记录.csv',output);json('原生引擎14场执行记录.json',output);
json('原生引擎事件日志.json',allEventLogs);
json('真实测试说明.json',{revision,pinnedMatch,allFormalAccepted:false,warning:'真实引擎计算可作为源版参考，不等于自定义版本300层正式Boss实战',
  missing:['两条路线正式伤害参数','本项目300层最终Boss成长和血池','自定义盟约及个人特质差分','原始队伍模块及双维式重锤的真实获取与加成'],warnings});
console.log(`记录 ${output.length} 场，输出目录 ${outDir}`);
