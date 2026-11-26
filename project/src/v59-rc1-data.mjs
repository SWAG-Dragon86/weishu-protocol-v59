import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { getData, getVersionData } from '../Stronghold-Protocol/server/data.js';
import { composeStats, loadoutRecord, resolveRecordLoadout } from '../Stronghold-Protocol/shared/loadoutRecord.js';
import { diyRecord } from '../Stronghold-Protocol/shared/diy.js';
import { officialKitKey } from '../Stronghold-Protocol/server/sim/content/index.js';
import { withHistoricalOperatorResearch, withResearchCards } from './v59-research-cards.mjs';
import { withResearchAurora } from './v59-natural-rosters.mjs';
import { withLockedFirstBossEconomy } from './v59-formal-boss.mjs';
import { loadSSOT } from './ssot.mjs';

const digest = createHash('sha256');
function read(name) {
  const bytes = fs.readFileSync(new URL('../rc1/' + name,import.meta.url));
  digest.update(name).update(bytes);
  return JSON.parse(bytes);
}

export const operators = read('operators_122_reference_rc.json').operators;
export const covenants = read('covenants_11_recommended_rc.json').covenants;
export const routes = read('routes_22_recommended_rc.json').routes;
// The RC1 digest names the audited input. Keep the historical bytes and expose
// the corrected rule text separately so archived Match evidence still resolves.
const lockName='approval_and_mechanism_locks.json';
const historicalLock=fs.readFileSync(new URL('../rc2/rc1-mechanism-locks-archived.json',import.meta.url));
digest.update(lockName).update(historicalLock);
export const rcLocks=JSON.parse(fs.readFileSync(new URL('../rc1/'+lockName,import.meta.url)));
const expectedLocks=JSON.parse(historicalLock);
const rosaNote=expectedLocks.historicallyConfirmedMechanisms.indexOf('乌萨斯皇帝国度场域位置与继承不变；早露S3仅战斗内临时层数');
assert.ok(rosaNote>=0);
expectedLocks.historicallyConfirmedMechanisms[rosaNote]='乌萨斯皇帝国度场域位置与继承不变；早露S3按不同锁定目标永久叠层，同次去重，跨回合保留';
assert.deepEqual(rcLocks,expectedLocks,'Only the documented Rosa rule text may differ from audited RC1');
export const rcDigest = digest.digest('hex');
export const levels = [200,300,1001,1600,2200,3000,10000];
const statFields = { hp:'maxHp',atk:'atk',def:'def',res:'res',block:'blockCnt',cost:'cost' };

function routeCurve(row) {
  const tail = row.special?.unboundedNoQuadraticExplorationTail;
  return {
    base:row.values['200'], perLayer:row.proposedSlope,
    ...(tail ? { quadratic:0.00026, tail } : {}),
    ...(row.extraCandidateEffects ? { extras:row.extraCandidateEffects } : {}),
  };
}

export function rcRouteValue(curve,L) {
  const n = L-200;
  if (n < 0) return 0;
  if(curve.rc2Slope200To300!==undefined){
    return curve.base+Math.min(n,100)*curve.rc2Slope200To300+Math.max(n-100,0)*curve.perLayer;
  }
  if (curve.tail && L > curve.tail.afterLayer) {
    return curve.tail.valueAt3000+curve.tail.slopeAbove3000*(L-curve.tail.afterLayer);
  }
  return curve.base+curve.perLayer*n+(curve.quadratic ?? 0)*n*n;
}

function getPair(bundle,charId) {
  const normal = Object.values(bundle.chess).find(row => row.charId===charId && row.visible && !row.isGolden && !row.isDiy && !row.isHidden);
  const elite = normal && bundle.chess[normal.goldenId];
  return elite?.charId===charId ? [normal,elite] : null;
}

function usingDiy(bundle,row) {
  const slot = Object.entries(bundle.backups.diy.slots).find(([,data]) => data.tier===row.tier)?.[0];
  const desc = bundle.backups.diy.operators[row.charId];
  if (!slot || !desc) return null;
  const forms = [false,true].map(elite => {
    const get = skillIndex => diyRecord(slot,{ charId:row.charId,skillIndex,
      ...(elite ? { uniEquipId:row.moduleIdObservedOrProposed } : {}) },{ elite,data:bundle });
    const form = get(0);
    if (!form) return null;
    const ids = [...new Set([0,1,2].map(n=>get(n)?.skill?.skillId).filter(Boolean))];
    const skills = ids.map(id => [0,1,2].map(get).find(x=>x?.skill?.skillId===id).skill);
    return { ...form, skills, visible:!elite, isGolden:elite };
  });
  return forms.every(Boolean) ? forms : null;
}

function chooseStock(target, source, row) {
  const existing = getPair(target,row.charId);
  if (existing) return { pair:existing,bundle:target,imported:false };
  for (const bundle of source) {
    const pair = getPair(bundle,row.charId);
    if (pair) return { pair,bundle,imported:true };
  }
  for (const bundle of source) {
    const pair = usingDiy(bundle,row);
    if (pair) return { pair,bundle,imported:true };
  }
  return null;
}

function applyPanel(record,panel,baselineIsUnmodded) {
  const plain = record.statsBase ?? record.stats;
  const merged = {};
  const changed = {};
  for (const [rcKey,key] of Object.entries(statFields)) {
    if (panel[rcKey] != null) changed[key]=panel[rcKey];
  }
  changed.bat=panel.interval*(record.stats.aspd ?? 100)/100;
  for (const [key,value] of Object.entries(changed)) {
    const moduleDelta=Number(record.stats[key] ?? 0)-Number(plain[key] ?? 0);
    merged[key]=baselineIsUnmodded ? value : value-moduleDelta;
  }
  const statsBase={ ...plain,...merged };
  const modAttr=Object.fromEntries(Object.keys(record.stats).map(key=>[key,record.stats[key]-Number(plain[key]??0)]).filter(([,n])=>n));
  return { ...record,statsBase,stats:composeStats(statsBase,modAttr),weishuRC1PanelMode:baselineIsUnmodded?'unmodded-reference':'native-default-reference' };
}

// The fixed mode data omits this operator. Skill levels 4/7 and module stage 1
// are transcribed from the client tables reproduced at closure.wiki/operators/bassline.
function basslineForm(form,elite) {
  const trait={ desc:'守护者。装备赐物时受到伤害降低15%',bb:{ damage_resistance:0.15 } };
  const skill={ ...form.skill,skillId:'skchr_baslin_2',name:'沉音宁神',desc:'停止攻击，持续治疗并施加法术屏障',
    index:1,durationType:'NONE',duration:60,initSp:elite?52:45,spCost:elite?60:65,
    bb:{ atk:elite?0.7:0.35,base_attack_time:1.3,'attack@scale':elite?0.5:0.4 } };
  const module=elite?{id:'uniequip_002_baslin',active:true,level:1,type:'GUA-Y',name:'赐物'}:null;
  const moduleRow={uniEquipId:'uniequip_002_baslin',name:'赐物',typeName:'GUA-Y',level:1,isDefault:true,
    attr:{maxHp:265,atk:23},traitOverride:trait,talentChanges:[]};
  return {...form,charId:'char_4109_baslin',kitRef:undefined,weishuRc1Echo:true,profession:'TANK',
    subProfessionId:'guardian',position:'MELEE',attackKind:'melee',dmgType:'phys',module,modules:elite?[moduleRow]:[],
    statsBase:form.stats,stats:elite?composeStats(form.stats,moduleRow.attr):form.stats,
    trait:elite?trait:{desc:'守护者',bb:{}},traitBase:{desc:'守护者',bb:{}},
    rangeGrid:[[0,0],[0,1]],skills:[skill],skill};
}

export function buildRc1Data(root) {
  const ssot=loadSSOT(root);
  const current=getData();
  const first=getVersionData('act1autochess');
  const upper=getVersionData('act2autochess@V2_1');
  const regulation=getVersionData('act3autochess@V3_1');
  const original=withHistoricalOperatorResearch(withResearchAurora(current,first));
  const latest=withResearchCards(regulation);
  const data={ ...original,chess:{ ...original.chess },garrisons:{ ...original.garrisons },tokens:{ ...original.tokens },
    enemies:{ ...original.enemies },bonds:{ ...original.bonds },effects:{ ...original.effects } };
  for (const id of ['iberiaShip','ursusShip','lethaniaShip']) {
    const bond=regulation.bonds[id];
    data.bonds[id]=bond;
    data.effects[bond.effectId]=regulation.effects[bond.effectId];
  }
  const sandEffect=regulation.bonds.sargonShip.effectId;
  data.effects[sandEffect]=regulation.effects[sandEffect];
  for(const id of ['enemy_9025_aclts','enemy_9026_acltm']) data.enemies[id] ??= regulation.enemies[id];
  const locks=new Map(ssot.cards.cards.map(card=>[card.id,card]));
  const rcBonds=new Map(covenants.map(row=>[row.covenant,row.bondId]));
  const changes=[];
  const conflicts=[{ id:'op_063', field:'pocaDistinctTargetsLayerLifetime',
    requested:'本场临时层数', kept:'正常战斗结算永久层数',
    reason:'用户先前确认同次技能按不同敌人叠永久层。同次不重复计数，沿用原生结算。' }];
  const supplied=new Map([['default',current],['act1autochess',first],['act2autochess-v2_1',upper],
    ['act3autochess-v3_1',regulation],['act3autochess-v3_1-research',latest]]);
  for (const row of operators) {
    const locked=locks.get(row.id);
    assert.equal(locked.name,row.name);
    const sources=[supplied.get(row.edition),latest,upper,first,current].filter(Boolean);
    let entry=chooseStock(data,sources,row);
    if (!entry && row.id==='op_095') {
      const pair=['a','b'].map(form=>latest.chess['chess_x_weishu_echo_'+form]);
      entry={ pair,bundle:latest,imported:true,echo:true };
      conflicts.push({id:row.id,field:'native-loadout',resolution:'固定期次缺此卡。从客户端表导入守护者S2与GUA-Y，深沉回响沿用既有研究成长。盾保留现有8秒研究持续时间。'});
    }
    assert.ok(entry,row.name);
    const [startNormal,startElite]=entry.pair;
    const baseId=entry.imported?'chess_x_weishu_rc1_'+row.id+'_a':startNormal.chessId;
    const goldenId=entry.imported?baseId.replace(/_a$/,'_b'):startElite.chessId;
    const tier=locked.tier.status==='已定稿'?locked.tier.value:row.tier;
    if(tier!==row.tier) conflicts.push({id:row.id,field:'tier',requested:row.tier,kept:tier});
    const memberships=[...new Set([...startNormal.bonds.filter(id=>!covenants.some(x=>x.bondId===id)),
      ...locked.membership.major.map(name=>rcBonds.get(name))])].filter(Boolean);
    const rowChanges={id:row.id,name:row.name,beforeTier:startNormal.tier,tier,imported:entry.imported,forms:[]};
    for (const [index,source] of entry.pair.entries()) {
      const id=index?goldenId:baseId;
      const alias=sourceId=>'garrison_rc1_'+row.id+'_'+sourceId;
      const inheritGarrison=sourceId=>{
        const item=entry.bundle.garrisons[sourceId];
        if(!item) throw Error(row.name+' garrison '+sourceId);
        const key=alias(sourceId);
        if(data.garrisons[key])return key;
        const copy={...item,bbStr:{...item.bbStr}};
        data.garrisons[key]=copy;
        if(entry.bundle.garrisons[copy.bbStr.give_garrison_id])copy.bbStr.give_garrison_id=inheritGarrison(copy.bbStr.give_garrison_id);
        return key;
      };
      const { identifier,...rest }=source;
      let record={ ...rest,chessId:id,baseId,goldenId,upgradeChessId:index?null:goldenId,visible:!index,isGolden:Boolean(index),
        isDiy:false,isHidden:false,tier,bonds:memberships,weishuRC1Id:row.id };
      if(!entry.imported) record.identifier=identifier;
      else {
        const { diyFor,diyProto,diyRequirement,backup,...native }=record;
        record={ ...native,kitRef:source.kitRef ?? officialKitKey(source,entry.bundle) ?? row.charId,
          weight:source.weight || Object.values(original.chess).find(c=>c.visible&&c.tier===tier)?.weight || 24,
          garrisonIds:(source.garrisonIds??[]).map(inheritGarrison) };
        if(entry.echo) record=basslineForm(record,Boolean(index));
        for(const tokenId of source.tokens ?? []) {
          const token=entry.bundle.tokens[tokenId] ?? entry.bundle.backups?.tokens?.[tokenId];
          if(!token) continue;
          const previous=data.tokens[tokenId] ?? token;
          const variant=token.variants?.[source.chessId];
          data.tokens[tokenId]={...previous,variants:{...previous.variants,...(variant?{[id]:variant}:{})}};
        }
      }
      const name=locked.name;
      const skill=ssot.rules.kjerag.skills[name] ?? (name==='见行者'?'skchr_forcer_2':row.skillIdObservedOrProposed);
      const module=ssot.rules.kjerag.modules[name] ?? row.moduleIdObservedOrProposed;
      if(skill!==row.skillIdObservedOrProposed)conflicts.push({id:row.id,form:id,field:'skill',requested:row.skillIdObservedOrProposed,kept:skill});
      if(index && module!==row.moduleIdObservedOrProposed)conflicts.push({id:row.id,form:id,field:'module',requested:row.moduleIdObservedOrProposed,kept:module});
      const skillIndex=record.skills?.find(x=>x.skillId===skill)?.index;
      if(skillIndex==null)conflicts.push({id:row.id,form:id,field:'skillData',requested:skill,kept:record.skill?.skillId});
      const selected=loadoutRecord(record,resolveRecordLoadout(record,{skillIndex,...(index?{moduleId:module}:{})}));
      if(index && module!=='none' && selected.module?.id!==module)conflicts.push({id:row.id,form:id,field:'moduleData',requested:module,kept:selected.module?.id??null});
      record={ ...selected,
        modules:selected.modules?.map(x=>({...x,isDefault:x.uniEquipId===selected.module?.id})),
        skills:selected.skills?.map(x=>({...x,isDefault:x.skillId===selected.skill?.skillId})),
      };
      record=applyPanel(record,index?row.elite:row.normal,row.sourceClass.startsWith('FOUR'));
      data.chess[id]=record;
      rowChanges.forms.push({id,oldId:source.chessId,before:source.stats,after:record.stats,base:record.statsBase,
        skill:record.skill?.skillId,module:record.module?.id??null,kit:record.kitRef??officialKitKey(record,original)});
    }
    changes.push(rowChanges);
  }
  const routeConfig=Object.fromEntries(routes.map(row=>[row.routeId,routeCurve(row)]));
  for(const row of routes) for(const level of levels) {
    assert.ok(Math.abs(rcRouteValue(routeConfig[row.routeId],level)-row.values[level])<0.00002,row.routeName+' '+level);
  }
  const bondConfig=Object.fromEntries(covenants.map(row=>[row.bondId,{slope:row.recommendedSlope,
    oldSlope:row.oldSlope,oldBase:row.oldBase,field:row.originalSlopeField}]));
  const config={ ...data.config,modes:Object.fromEntries(Object.entries(data.config.modes).map(([id,mode])=>[id,{
    ...mode, activeBondIds:mode.activeBondIds?.length?[...new Set([...mode.activeBondIds,'iberiaShip','ursusShip','lethaniaShip'])]:mode.activeBondIds,
    inactiveBondIds:mode.inactiveBondIds?.filter(bond=>!['iberiaShip','ursusShip','lethaniaShip'].includes(bond)),
  }])),weishuRC1:{digest:rcDigest,routes:routeConfig,bonds:bondConfig} };
  assert.equal(new Set(changes.map(row=>row.id)).size,122);
  assert.equal(Object.keys(routeConfig).length,22);
  assert.equal(Object.keys(bondConfig).length,11);
  return { data:withLockedFirstBossEconomy({...data,config},ssot.rules.economy),changes,conflicts };
}
