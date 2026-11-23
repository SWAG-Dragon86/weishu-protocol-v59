import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditSSOT, loadSSOT } from '../src/ssot.mjs';
import { loadData, getData, versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { diyRecord } from '../Stronghold-Protocol/shared/diy.js';
import { loadoutRecord, resolveRecordLoadout } from '../Stronghold-Protocol/shared/loadoutRecord.js';
import { historicalOperatorCandidates, researchRouteCoefficients, researchRouteSettings } from '../src/v59-research-evolution.mjs';
import { withResearchAurora } from '../src/v59-natural-rosters.mjs';
import { withHistoricalOperatorResearch, withResearchCards } from '../src/v59-research-cards.mjs';
import { pulseProfiles } from '../src/v59-boss-pulse-study.mjs';
import { makeMatch } from '../Stronghold-Protocol/test/match/harness.js';
import { firstBossRuntimeHash, checkFirstBossPackage, abyssBossProfile, withLockedFirstBossEconomy } from '../src/v59-formal-boss.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => JSON.parse(fs.readFileSync(path.resolve(root, file), 'utf8'));
const [trialFile, routeFile, pulseFile, talentFile] = process.argv.slice(2);
assert.ok(trialFile && routeFile && pulseFile && talentFile, 'Pass combined Boss trial, route study, pulse ledger and talent study');
assert.ok(auditSSOT(root).ok);
const dir = 'reports/v59-integration';
const proofPath = 'results/v59-card-paths-ZoDZVx/report.json';
const closeoutPath = 'results/v59-native-JeKXcX/closeout.json';
const proofs = new Map(read(proofPath).cards.map(card => [card.id, card]));
const closeout = read(closeoutPath);
const trial = read(trialFile);
const pulse = read(pulseFile);
const studies = read(routeFile).rows;
const talents = read(talentFile);
const { cards,routes,rules } = loadSSOT(root);
assert.equal(trial.seed, 20261127);
assert.equal(trial.economyProfile,'V5.0_LOCKED','Use the matched roster under locked V5.0 economy');
assert.equal(trial.formalBossTrials + trial.formalBossAccepted, 0);
assert.equal(trial.bossPreview.approvalCandidate, 'eternal-lower');
assert.ok(trial.bossPreview.thresholdMet && trial.bossPreview.battleInputs.length === 2);
assert.ok(['char_4116_blkkgt','char_437_mizuki','char_1045_svash2'].every(id => trial.historicalOperators?.includes(id)));
assert.equal(trial.reachedPrep, 50);
assert.equal(trial.battleCounters.fakeServerConstructed + trial.battleCounters.fakeResultCalls, 0);
assert.ok(trial.receipts.every(row => row.targetEliteOnBoard === 8 && row.targetEliteGearOnBoard === 16 &&
  row.equipmentProven && row.majorLayers >= 300));
const pin = fs.readFileSync(path.join(root,'Stronghold-Protocol/.yoshu-source-revision'),'utf8').trim();
assert.equal(pin, '55f528e9fc4872388360ee85e13eca8594856204');
assert.equal(talents.pin, pin);
const def = getData();
const data = withLockedFirstBossEconomy(
  withHistoricalOperatorResearch(withResearchAurora(def, loadData(versionDataDir('act1autochess'), { expected:[] }))),rules.economy);
const bundles = new Map([['default',def], ['pilot',data]]);
const edition = key => {
  if (!bundles.has(key)) {
    const research = key.endsWith('-research');
    const basename = research ? key.slice(0,-9) : key;
    const raw = loadData(path.join(root,'Stronghold-Protocol/data/versions',basename), { expected:[] });
    bundles.set(key, research ? withResearchCards(raw) : raw);
  }
  return bundles.get(key);
};

const final = trial.bossPreview;
const operators = final.fields.flatMap(field => field.operatorLoadouts);
const main = new Map(operators.map(unit => [unit.name, {
  ...unit, input:final.battleInputs.flatMap(field => field.players)
    .find(seat => seat.playerId === unit.playerId).units.find(record => record.kind === 'chess' && record.uid === unit.uid),
}]));
assert.equal(main.size, 32);
const knownSkill = { ...rules.kjerag.skills, '见行者':'skchr_forcer_2' };
const rows = [];
const add = (id, object, label, current, recommended, options = {}) => {
  rows.push({ id, object, label, current:current ?? null, recommended:recommended ?? null,
    historical:options.historical ?? '现存正式记录未给出该字段的批准值',
    reason:options.reason, evidence:options.evidence, impact:options.impact,
    blocksFirstBoss:!!options.blocker, target:options.target,
    retest:options.retest ?? ['对应原生机制专项', ...(options.blocker ? ['20261127 同局自然 Boss'] : [])] });
};
const previousV54 = process.env.SP_WEISHU_V54;
process.env.SP_WEISHU_V54 = '1';
const match = makeMatch({ data, seed:20261127, mode:'coop', difficulty:'NORMAL', humans:4, fake:false });
try {
  assert.ok(match.m._v54, 'Read the economy from the same infinite-pool rules as the natural trial');
  const gd = match.m.gd;
  const economy = gd.economy;
  const baseWeights = Object.fromEntries(gd.visibleChess.filter(id => gd.poolCopies(id) > 0)
    .map(id => [id,gd.poolCopies(id)]));
  assert.ok([...match.m.pool.entries].every(([id, entry]) => baseWeights[id] === entry.cap));
  const upgrade = Array.from({ length:gd.maxShopLevel - 1 }, (_, offset) => gd.upgradeBase(offset + 1));
  const itemFields = Object.fromEntries(Object.entries(economy).filter(([key]) => /item/i.test(key)));
  const recipes = Object.fromEntries(gd.visibleChess.map(id => [id,gd.mergeCount(id)]).filter(([, count]) => count > 0 && count !== 3));
  for (const [field, label, candidate] of [
    ['dynamicPoolBaseWeights','无限卡池各棋子的基础抽取权重',baseWeights],
    ['personalSaleWeight','出售棋子后的个人权重倍率',match.m._v54.policy.soldWeight],
    ['shopTierUpgradeCostMatrix','商店升级费用',upgrade], ['gearLootDistribution','装备商店与库存分布',itemFields],
    ['threeCopyEliteExceptions','精锐合成例外',recipes],
  ]) {
    add('economy.' + field, '原生经济基线', label, candidate, candidate, {
      blocker:true, reason:'保留 20261127 合法交易实际用过的固定引擎配置与规则版本。', evidence:[trialFile],
      impact:'影响从 R1 到成熟阵容的时间与供货。', target:'pinned-economy.' + field,
      retest:['R1–R50 同种子经济与装备流水', '原生 Match 库存与合成', '20261127 同局自然 Boss'],
    });
  }
  const aurora = data.chess.chess_x_weishu_aurora_a;
  add('stock.aurora.sameIdentity','极光','第二期入池与原版同身份映射',
    { nativeId:aurora.chessId, eliteId:aurora.goldenId, charId:aurora.charId, tier:aurora.tier, baseWeight:gd.poolCopies(aurora.chessId) },
    { nativeId:aurora.chessId, eliteId:aurora.goldenId, charId:aurora.charId, tier:aurora.tier, baseWeight:gd.poolCopies(aurora.chessId) },
    { blocker:true, reason:'四组种子的谢拉格均使用实际交易取得的这一同身份映射。', evidence:[closeoutPath,trialFile],
      historical:'八人名单及极光技能、模组已明确。跨期入池未批。', impact:'决定谢拉格八精锐供货及冷源。', target:'runtime-roster.aurora' });
} finally {
  match.m.dispose();
  if (previousV54 === undefined) delete process.env.SP_WEISHU_V54;
  else process.env.SP_WEISHU_V54 = previousV54;
}

const extra = {
  legacy_rule_012:{ attackSpeedAt200:10, attackSpeedPerCoefficient:100 },
  legacy_rule_013:{ maxPenetration:0.9, defensePct:-0.15, resistanceFlat:-10, instantSeconds:2 },
  legacy_rule_015:{ martialNineAttackSpeedMultiplier:80, unarmedForgeDefenseFactor:0.45,
    forgeNineDamageReductionCap:0.55, forgeNineDamageReductionScale:0.6, harvestRegenRatio:0.06,
    harvestNineRegenRatio:0.12, harvestNineResistanceScale:16 },
  legacy_rule_017:{ damageType:'true' },
  legacy_rule_018:{ firstUpgradeCredits:1, layersPerAdditionalUpgrade:100 },
  legacy_rule_021:{ maximumSlow:0.95 },
  legacy_rule_023:{ ordinaryRank:1, eliteRank:2, bossRank:5, hpPerAttackPoint:4, defensePerAttackPoint:0.75 },
  legacy_rule_024:{ stealthSeconds:5, bossReadyHits:4, splashRadius:1.2, splashRatio:0.45 },
  legacy_rule_025:{ normalDebtHpRatio:0.12, bossDebtHpRatio:0.008, minDebtThreshold:1 },
  legacy_rule_026:{ reputationToCrown:5, durationSeconds:6 },
  legacy_rule_027:{ cooperativeWindowSeconds:3, damageReductionCap:0.6 },
  legacy_rule_028:{ maximumStacks:4, debuffSeconds:4, attackDownCap:0.6, attackDownScale:0.35, splashRadius:1.5, splashFactor:0.4 },
  legacy_rule_029:{ climaxSeconds:6, damageReductionCap:0.55, damageReductionScale:0.5,
    climaxDamageScale:2, climaxAttackSpeedCap:100, climaxAttackSpeedScale:80 },
  legacy_rule_030:{ focusWindowSeconds:2, minimumHits:4, maximumNormalTargetHpRatio:0.35 },
  legacy_rule_031:{ extraSlowCap:0.45 },
  legacy_rule_032:{ defensePerAttackPoint:0.5 },
  legacy_rule_033:{ maxDefenseReduction:0.8 },
};
const pilotRoutes = new Set(trial.bossPreview.seats.flatMap(seat => seat.researchRoutes.map(route => route.routeId)));
for (const route of routes.routes.filter(row => row.numericStatus !== '已定稿')) {
  const { bond, ...coeff } = researchRouteCoefficients[route.id];
  const current = { ...coeff, ...researchRouteSettings[route.id], ...extra[route.id] };
  const eternal = route.id === 'legacy_rule_016';
  const recommended = eternal ? pulseProfiles.lower : current;
  const boss = studies.find(row => row.route === route.id && row.layers === 300 && row.scenario === 'boss');
  assert.ok(boss);
  add('route.' + route.id, route.name, '战斗系数及研究边界', current, recommended, {
    blocker:pilotRoutes.has(route.id), target:'evolution.' + route.id,
    historical:'核心机制方向已有记录。研究系数与未锁边界未批。',
    reason:eternal ? '高层原曲线被原生限伤整跳取消。lower 曲线已进同局阵容做配对研究。'
      : '该候选已有固定引擎配对记录。先沿用同组参数开展首轮确认。',
    evidence:[routeFile, ...(eternal ? [pulseFile,trialFile] : [])],
    impact:eternal ? `20261127 精确 300 层完整候选用时 ${final.seconds.toFixed(2)} 秒，沿用原始血量。`
      : `300 层双装备耐久领袖配对 DPS 差 ${boss.routeDpsDelta.toFixed(2)}。条件路线需引用专项触发数据。`,
  });
}

const details = card => {
  const proof = proofs.get(card.id);
  const checked = proof.candidateRuntime ?? proof;
  const pilot = main.get(card.name);
  const bundle = pilot ? data : edition(checked.edition);
  const baseRecord = pilot ? bundle.chess[bundle.chess[pilot.chessId].baseId] : bundle.chess[checked.ordinaryBattle.chessId];
  const goldenRecord = pilot ? bundle.chess[pilot.chessId] : bundle.chess[checked.eliteBattle.chessId];
  const normalSelection = pilot?.input ?? { skillIndex:baseRecord.skills?.find(skill => skill.skillId === checked.ordinaryBattle.skill)?.index };
  const eliteSelection = pilot?.input ?? { skillIndex:goldenRecord.skills?.find(skill => skill.skillId === checked.eliteBattle.skill)?.index,
    moduleId:checked.eliteBattle.module };
  function resolve(record, selection) {
    if (record.isDiy) {
      return diyRecord(record.chessId, { charId:checked.eliteBattle.charId, skillIndex:0 }, { data:bundle, elite:record.isGolden });
    }
    return loadoutRecord(record, resolveRecordLoadout(record, selection));
  }
  const normal = resolve(baseRecord, normalSelection);
  const elite = resolve(goldenRecord, eliteSelection);
  assert.ok(normal && elite && normal.charId === elite.charId);
  if (pilot) assert.equal(elite.skill.skillId, pilot.skillId, card.name);
  const panel = row => Object.fromEntries(['maxHp','atk','def','res','bat','aspd'].map(key => [key,row.stats[key]])
    .filter(([, value]) => Number.isFinite(value)));
  return { pilot, checked, normal, elite, panel };
};
const guidesOnly = new Set(['地灵','安哲拉','卡涅利安','海霓','真理','至简','阿斯卡纶','史尔特尔','焰影苇草']);
const unresolvedNumeric = [];
for (const card of cards.cards) {
  const { pilot,checked,normal,elite,panel } = details(card);
  const inputs = {
    tier:['阶级',normal.tier], job:['职业及分支',{ profession:elite.profession, branch:elite.subProfessionId ?? null }],
    skill:['默认技能',{ normal:normal.skill?.skillId ?? null, elite:elite.skill?.skillId ?? null }],
    customNormal:['普通面板',panel(normal)], customElite:['精锐面板',panel(elite)],
  };
  const cite = pilot ? [proofPath,trialFile] : [proofPath];
  for (const [field, [label,candidate]] of Object.entries(inputs)) {
    const prior = card[field];
    if ((prior?.status ?? prior?.selectionStatus) === '已定稿' || field === 'skill' && knownSkill[card.name]) continue;
    // Aurora's verified tier is already part of its one stock decision.
    if (card.name === '极光' && field === 'tier') continue;
    add(`card.${card.id}.${field}`,card.name,label,candidate,candidate,{
      blocker:!!pilot, reason:pilot ? '沿用已在同局原生配置参与研究的固定期次数据。'
        : '使用已验证同身份的固定期次原生值作为首轮候选。',
      historical:prior?.value != null ? '历史候选 ' + JSON.stringify(prior.value) : undefined,
      impact:pilot ? '影响先行阵容。' : '影响对应干员与后续阵容。', evidence:cite,
      target:`runtime-cards.${card.id}.${field}`,
    });
  }
  if (!rules.kjerag.modules[card.name] && elite.module?.id) {
    add(`card.${card.id}.module`,card.name,'精锐默认模组',elite.module.id,elite.module.id,{
      blocker:!!pilot, reason:'该模组随实际原生出战样本记录。', evidence:cite,
      impact:pilot ? '影响先行阵容模组门槛。' : '影响精锐构筑。', target:`runtime-cards.${card.id}.module`,
    });
  }
  const personal = !guidesOnly.has(card.name) && card.personalMechanism?.numericStatus !== '已定稿' &&
    card.personalMechanism?.description ? card.personalMechanism : null;
  if (personal) {
    const candidates = {
      op_063:{ permanentLayersPerDistinctTarget:1 },
      op_095:{ hpPerLayer:4, defPerLayer:0.8, eliteConversion:1.5, healAttackScale:1.5,
        normalArtsShieldAttackScale:1.5, eliteArtsShieldAttackScale:2, shieldSeconds:8 },
      op_066:historicalOperatorCandidates.mizuki,
      op_086:historicalOperatorCandidates.silverash2,
      op_122:historicalOperatorCandidates.degen,
    };
    if (card.id === 'op_061') {
      const profile = record => {
        const talent = record.talents.find(talent => talent.index === 0);
        return { substituteSeconds:record.trait.bb.duration, entranceSeconds:1, artsTickSeconds:1,
          artsAttackScale:talent.bb.atk_scale, moveSpeedDelta:talent.bb.move_speed,
          moduleAttackDelta:record.trait.bb.atk };
      };
      candidates[card.id] = { ordinary:profile(normal), elite:profile(elite) };
    }
    if (card.id === 'op_099') {
      candidates[card.id] = Object.fromEntries([normal,elite].map((record,index) => {
        const tier = index === 0 ? 'normal' : 'elite';
        const id = record.garrisonIds?.find(id => /125_[ab]$/.test(id));
        const effect = data.garrisons[id]?.bb;
        assert.ok(effect);
        return [tier, { layersPerEntry:effect.bond_add_count, maxLayersPerBattle:effect.max_add_count_per_battle }];
      }));
    }
    if (!candidates[card.id]) {
      unresolvedNumeric.push({ card:card.name, id:card.id, text:personal.description });
      continue;
    }
    const restored = ['op_066','op_086','op_122'].includes(card.id);
    add(`card.${card.id}.personalNumeric`,card.name,'已确认机制的绝对系数',candidates[card.id],candidates[card.id],{
      blocker:!!pilot, historical:personal.description,
      reason:restored ? '已恢复的历史机制使用独立系数，普通和精锐均经实战，且参与先行同局试验。'
        : card.name === '早露' ? '普通和精锐均经实战。历史翻倍基数仍缺原始数值证据。'
        : '沿用已在对应形态原生运行的候选绝对值。',
      evidence:restored || card.id === 'op_061' ? ['test/v59-historical-operators.test.mjs',trialFile]
        : pilot ? [trialFile,'Stronghold-Protocol/server/sim/content/garrisons/battle.js'] : ['test/v59-research-cards.test.mjs'],
      impact:'影响该干员的叠层、输出、控制或保护效果。',
      target:`runtime-cards.${card.id}.personalNumeric`,
    });
  }
}
const equipment = Object.fromEntries([...main].map(([name, row]) => [name,row.input.items]));
add('boss.pilot-20261127.equipment','20261127 四席','成熟装备两槽验收标准',equipment,equipment,{
  blocker:true, historical:'每名目标精锐两件及合法来源已确定。具体组合未批。',
  reason:'32 对装备在同局记录，全部可追溯取得和穿戴。', evidence:[closeoutPath,trialFile],
  impact:'决定先行构筑的装备门槛。', target:'boss-acceptance.pilot-20261127.equipment',
});
const bossRecord = data.bosses[final.boss];
const enemy = data.enemies[bossRecord.enemyKey];
const template = bossRecord.templates.mode_multi_normal.template;
const bossBaseline = { bossId:final.boss, poolHp:final.maxHp, scenarioRound:final.scenarioRound,
  nativeDifficulty:'NORMAL', leaderKey:bossRecord.enemyKey, template,
  leaderBase:enemy.stats, leaderTalents:enemy.talents, leaderSkills:enemy.skills,
  waveOverrides:data.waves[template].overrides ?? {} };
add('boss.pilot-20261127.scaling','共享血池领袖','先行领袖与成长基线',bossBaseline,
  abyssBossProfile(data,final.boss,final.scenarioRound),{
  blocker:true, historical:'V5.0 legacy_rule_056 确认共享池按 4 倍原生 ABYSS 单人血量计算，60 秒削减至少 25%。',
  reason:'同一领袖使用固定提交的 ABYSS 档。旧 NORMAL 研究仅支撑机制，不足以预测正式血池达标。',
  evidence:[trialFile,'data/mechanisms.json','docs/V5.5_P1P2_整合测试说明.md','Stronghold-Protocol/data/bosses.json'],
  impact:'共享池为 1200 万，60 秒最低扣血 300 万。', target:'boss-acceptance.pilot-20261127.scaling',
});
const stackEvents = Object.fromEntries(rules.kjerag.squad.map(name => {
  const golden = data.chess[main.get(name).chessId];
  const base = data.chess[golden.baseId];
  const describe = card => (card.garrisonIds ?? []).map(id => {
    const row = data.garrisons[id];
    return { id, event:row.eventType, values:row.bb, conditions:row.bbStr };
  });
  return [name, { ordinary:describe(base), elite:describe(golden) }];
}));
add('economy.kjeragStackEventValues','谢拉格','先行叠层事件绝对参数',stackEvents,stackEvents,{
  blocker:true, historical:'原生叠层和已确认的 200 层后限制沿用。先行个别来源参数尚未批。',
  reason:'取新自然局实际使用的两形态驻守字段，锏和凛御银灰恢复后的独立参数见对应干员决策。',
  evidence:[trialFile,'test/v59-historical-operators.test.mjs'], impact:'影响主盟约达到 300 层的进度。',
  target:'runtime-economy.kjeragStackEventValues', retest:['叠层事件专项','20261127 从 R1 自然经营'],
});
const ids = rows.map(row => row.id);
assert.equal(new Set(ids).size, ids.length);
assert.ok(rows.every(row => row.reason && row.evidence.length && row.target));
const groups = {
  firstBoss:rows.filter(row => row.blocksFirstBoss).map(row => row.id),
  broaderBalance:rows.filter(row => !row.blocksFirstBoss).map(row => row.id),
};
const review = unresolvedNumeric.map(({ card,id,text }) => ({ id:`card.${id}.personalNumeric`, object:card,
    label:'个人机制未确定系数', current:null, recommended:null, historical:text,
    reason:'现有战斗证据无法确认自定义绝对值或完整实现。', evidence:[talentFile], impact:'可能改变该卡的对局行为。',
    target:`runtime-cards.${id}.personalNumeric`, retest:['独立触发对照','相关进化与装备交互'], blocksFirstBoss:main.has(card) }));
assert.equal(new Set([...ids,...review.map(row => row.id)]).size, ids.length + review.length);
const candidate = { id:'package.v59.seed-20261127.first-boss', seed:20261127, status:'RESEARCH_PENDING_APPROVAL',
  fields:groups.firstBoss, unresolved:review.filter(row => row.blocksFirstBoss).map(row => row.id),
  evidence:[trialFile,closeoutPath,pulseFile], formalBossAccepted:0,
  runtimeHash:firstBossRuntimeHash(root),
  seats:trial.receipts.map(receipt => ({
    player:receipt.player, major:receipt.major, bondId:receipt.majorLayerBondId,
    routeId:final.seats.find(seat => seat.playerId === receipt.player).researchRoutes[0].routeId,
    operators:operators.filter(unit => unit.playerId === receipt.player).map(unit => ({
      name:unit.name, chessId:unit.chessId, skillId:unit.skillId, moduleId:unit.moduleId,
    })),
  })),
};
const activePerSeed = closeout.natural.map(run => {
  const active = run.seats.map(seat => ({ major:seat.major, layers:seat.finalLayers, route:seat.legalChoice.route,
    approvedSkillsAndModules:seat.approvedSkillsAndModules, researchBattleTrigger:seat.exactBossTriggerEvents.length > 0,
    routeDecisionId:'route.' + seat.legalChoice.route, equipmentSourceVerified:seat.gearTraceable }));
  return { seed:run.seed, seats:active, formalAccepted:false,
    sharedBlockers:['stock.aurora.sameIdentity','economy.kjeragStackEventValues',
      '待批的普通/精锐面板、队伍技能与模组、成熟装备验收组合、领袖成长规格'] };
});
function parameterFields(row) {
  const leaf = (trail, current, recommended) => [current,recommended].some(value => value && typeof value === 'object')
    ? [...new Set([...Object.keys(current ?? {}),...Object.keys(recommended ?? {})])]
      .flatMap(key => leaf([...trail,key], current?.[key], recommended?.[key]))
    : [{ id:[row.id,...trail].join('.'), path:trail, current:current ?? null, recommended:recommended ?? null }];
  const fields = leaf([],row.current,row.recommended);
  return { ...row, fields:fields.length ? fields : [{ id:row.id, path:[], current:row.current, recommended:row.recommended }] };
}
const reviewedRows = rows.map(parameterFields);
const blockedRows = review.map(parameterFields);
const fieldIds = [...reviewedRows,...blockedRows].flatMap(row => row.fields.map(field => field.id));
assert.equal(new Set(fieldIds).size, fieldIds.length);
const result = { schema:'weishu.v59.approval-table/2', pin, decisions:reviewedRows,
  insufficientEvidence:blockedRows, packages:{ firstBoss:candidate, broaderBalance:groups.broaderBalance },
  evidence:{ prior:'results/v59-native-Zml8Fs/prior-approval-research-evidence.json', proofPath, closeoutPath, trialFile, routeFile, pulseFile, talentFile },
  lockedConfirmedNotOnBallot:{ auroraNameAndLoadout:true, malistPurchaseGold:1,
    memberOnlyChanges:['海霓','安哲拉','卡涅利安','史尔特尔'], runtimeUnusedLabels:'role' },
  activePerSeed, historicalConfirmedExcluded:{ skills:knownSkill, modules:rules.kjerag.modules,
    lockedTiers:cards.cards.filter(card => card.tier.status === '已定稿').map(card => card.id) }, formalBossTrials:0 };
const reviewResult = checkFirstBossPackage(result, { root, data, ssot:loadSSOT(root) });
candidate.review = reviewResult.classifications;
candidate.digest = reviewResult.digest;
candidate.historicalConstraints = [
  { id:'legacy_rule_056', source:'data/mechanisms.json', pool:'4 × 单份 ABYSS', seconds:60, minimumShare:0.25 },
  { id:'scope.evolution', source:'data/rules.json', minimumLayers:200, distinctMembers:6 },
  { id:'scope.squad', source:'data/rules.json', squads:4, elitesPerSquad:8, naturalLayerMinimum:300 },
  { id:'economy.locked', source:'data/rules.json', ...rules.economy },
  { id:'legacy_rule_057', source:'data/mechanisms.json', equipmentSlotsPerOperator:2 },
  { id:'kjerag.loadouts', source:'data/rules.json', skills:rules.kjerag.skills, modules:rules.kjerag.modules },
  { id:'scope.historicalCardTiers', source:'data/cards.json', tiers:Object.fromEntries(cards.cards
    .filter(card => main.has(card.name) && card.tier.status === '已定稿').map(card => [card.name,card.tier.value])) },
];
const cell = value => String(value).replaceAll('|','\\|').replaceAll('\n',' ');
const val = value => value == null ? '证据不足' : '`' + JSON.stringify(value) + '`';
const sources = row => row.evidence.map((file,index) =>
  `[证据 ${index + 1}](${path.relative(dir,file).replaceAll('\\','/')})`).join(' ');
const table = (items, showValues) => [
  '| 编号 | 对象 | 待批准内容 | 当前研究值 | 历史决定 | 推荐正式值 | 推荐理由 | 对Boss影响 |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...items.map(row => '| ' + [row.id,row.object,row.label,
    showValues ? val(row.current) : '见 JSON 同 ID',
    [candidate.review[row.id],row.historical,sources(row)].filter(Boolean).join('。 '),
    showValues ? val(row.recommended) : '见 JSON 同 ID',row.reason,
    (row.blocksFirstBoss ? '**阻塞首场**。' : '') + row.impact].map(cell).join(' | ') + ' |'),
].join('\n');
const markdown = [
  '# V5.9 唯一正式审批决策表', '',
  `建议集中处理 \`${candidate.id}\`。先行方案有 ${candidate.fields.length} 个可审项目和 ${candidate.unresolved.length} 个证据仍不足的项目。四组自然战果和归一化研究证据继续独立保留。正式验收为 0 场。`,
  '', `审批包 SHA-256 \`${candidate.digest}\`。`,
  '', ...Object.entries(reviewResult.counts).map(([className,count]) => `- ${className} ${count} 项`),
  '', '已确认的 200 层进化、300 层自然准入、四倍 ABYSS 共享池、60 秒、25% 下限和谢拉格指定配装已在原生执行路径核对。机器版的 `historicalConstraints` 记录出处和运行口径。',
  '', '数值单位按原生字段保存。面板 `bat` 为每次基础攻击的游戏秒数，`aspd` 为攻速点数，`res` 为法抗点数。持续时间使用游戏秒，权重及比例使用原始倍率，库存与合成参数使用件数或棋子数。',
  '', '[同一决策表的机器可读 JSON](pending-approval.json)。完整字段和具体数值按稳定 ID 原样保留，批准后用 `target` 定位运行时配置，并执行 `retest`。',
  '', '## 先行界线与路线', '',
  table(rows.filter(row => !row.id.startsWith('card.')),true),
  '', '## 干员与配装字段', '',
  table(rows.filter(row => row.id.startsWith('card.')),true),
  '', '## 暂无足够证据给出推荐值的决策', '',
  table(review,true), '',
].join('\n');
fs.writeFileSync(path.join(root,dir,'pending-approval.json'),JSON.stringify(result,null,2) + '\n');
fs.writeFileSync(path.join(root,dir,'APPROVAL.md'),markdown);
console.log(JSON.stringify({ decisions:rows.length, fields:fieldIds.length, insufficient:review.length, pilot:candidate.fields.length,
  pilotUnresolved:candidate.unresolved.length, formalBossTrials:0 }));
