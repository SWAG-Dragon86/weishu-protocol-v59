import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSSOT, auditSSOT } from '../src/ssot.mjs';
import { researchRouteCoefficients, researchRouteSettings } from '../src/v59-research-evolution.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
assert.ok(auditSSOT(root).ok);
const [matrixFile, output, closeoutFile, pulseFile] = process.argv.slice(2);
assert.ok(matrixFile && output, 'Usage: node scripts/run-v59-approval-list.mjs route-matrix.json pending-approval.json');
const matrix = JSON.parse(fs.readFileSync(matrixFile, 'utf8'));
const closeout = closeoutFile ? JSON.parse(fs.readFileSync(closeoutFile, 'utf8')) : null;
const pulseStudy = pulseFile ? JSON.parse(fs.readFileSync(pulseFile, 'utf8')) : null;
const branchStudy = closeout ? JSON.parse(fs.readFileSync(path.resolve(root, closeout.cardEvidence), 'utf8')) : null;
const { cards, routes, rules } = loadSSOT(root);
const cardField = (field, data, status = data?.status) => {
  if (status === '已定稿') return null;
  const value = field === 'skill' ? data?.selection ?? data?.referenceName
    : field === 'customNormal' || field === 'customElite' ? data?.stats
    : data?.value;
  const hasValue = value != null && (typeof value !== 'object' || Object.values(value).some(v => v != null));
  return { field, status:status ?? '缺失', type:hasValue ? '研究候选' : '完全缺失', ...(hasValue ? { value } : {}) };
};
const round = value => Number(value.toFixed(4));
const personalCandidates = {
  op_063:{ source:'src/v59-research-evolution.mjs', note:'原生 S3 每个不同锁定目标获得 1 层' },
  op_095:{ source:'src/v59-research-cards.mjs + src/v59-research-evolution.mjs',
    note:'每层 +4 生命、+0.8 防御，精锐转化 ×1.5，法术护盾持续 8 秒' },
};
const routeReviewNotes = {
  legacy_rule_016:'现曲线在 1200 层达到单次 300000，会被原生 Boss 限伤拒绝。保留原试验作对照，另评估低于限伤的软上限曲线。',
  legacy_rule_017:'对照中窗口开启后仍需同席直接命中并结算。先补记破冰溢出与否，再调整伤害系数。',
  legacy_rule_014:'比较包含停止召唤炎佑的既有路线规则。补测有炎佑与灼燃的完整 60 秒敌人处理差异，再判断是否需要改系数。',
  legacy_rule_021:'静止目标低估减速收益。现有减速候选先保留，后续比较高速敌人的漏怪、牵制时间和额外攻击次数。',
  legacy_rule_022:'吞噬前方角色时核对继承。比较继承攻击、防御与阵容暂时退场造成的代价。',
  legacy_rule_027:'保留独立的协作阻挡专项，防御收益和伤害脉冲分别评价。',
};
const pulseRecommendation = pulseStudy ? {
  proposal:'优先下一轮联机验证 lower 曲线，保持窗长和原生限伤。',
  parameters:{ level200:30000, perAdditionalLayer:125, maximumPulse:280000 },
  measuredRangeAt300:[42500,55000],
  rationale:'严格 300 层实际共享池中，现 75000 周期真伤占有触发的三场 19.2% 至 38.5%。降低起点与成长，留出构筑贡献。两条候选在 1200、1600 层均完成有伤害的原生结算。',
  trials:pulseStudy.rows.map(row => ({ curve:row.curve.id, layers:row.layers, pulse:row.pulse,
    hpLoss:row.result.taggedRouteDamage, capped:row.result.counts.bossHitCap ?? 0 })),
} : null;
const panelRecommendations = new Map(branchStudy?.rows.map(row => [row.id, Object.fromEntries(['normal','elite'].map(form => {
  const panel = row.branches.find(branch => branch.form === form && !branch.module)?.runtime.panel;
  const panels = row.branches.filter(branch => branch.form === form).map(branch => branch.runtime.panel);
  const measuredRange = Object.fromEntries(Object.keys(panel ?? {}).map(key => [
    key, [Math.min(...panels.map(value => value[key])), Math.max(...panels.map(value => value[key]))],
  ]));
  return [form, { reference:panel, observedNativeRange:measuredRange,
    basis:'相应形态 75 秒原生 Battle 的无模组面板和其他合法分支；仅为同实现期次讨论基准。' }];
}))]) ?? []);
const list = {
  source: ['data/rules.json','data/cards.json','data/routes.json',
    'sources/卫戍协议_新对话完整交接_2026-11-16.txt','src/v59-research-evolution.mjs', path.resolve(matrixFile),
    ...[closeoutFile,pulseFile].filter(Boolean).map(file => path.resolve(file))],
  alreadyApprovedAndRetained: ['122张干员入选及正式盟约成员关系', '200层且六名不同成员，永久二选一',
    '八人口、四人、300层、60秒、25%及两装备位要求', '谢拉格名单及八套技能和模组', 'C型平衡原则'],
  historicApprovedNumericRestoredThisPass: [],
  numericRouteCandidates: routes.routes.filter(row => row.numericStatus !== '已定稿').map(route => {
    const trials = matrix.rows.filter(row => row.route === route.id && row.layers === 300);
    assert.equal(trials.length, 4, route.id);
    const comparison = trials.map(row => ({ scenario:row.scenario, controlDps:round(row.equipped.dps),
      candidateDps:round(row.candidateWithGear.dps), deltaWithGear:round(row.routeWithGearDpsDelta),
      taggedRouteDamage:round(row.candidateWithGear.taggedRouteDamage),
      triggerCounters:row.candidateWithGear.researched }));
    const seen = comparison.some(row => row.triggerCounters || row.taggedRouteDamage);
    return { id:route.id, name:route.name, type:'研究候选', lockedStatus:route.numericStatus,
      coefficients:researchRouteCoefficients[route.id] ?? null,
      settings:researchRouteSettings[route.id] ?? null,
      mechanismEvidence:route.historicDesignStatus, comparisonAt300:comparison,
      ...(closeout ? { longTrialEvidence:closeout.routes.find(row => row.id === route.id) } : {}),
      ...(route.id === 'legacy_rule_016' && pulseRecommendation ? { proposedCurve:pulseRecommendation } : {}),
      recommendation:routeReviewNotes[route.id] ?? (seen ? '保留现研究值作为对照。用四席自然成熟阵容再测共享血池贡献。'
        : '保留系数。先用触发条件明确的原生专项补测，核验同靶控制中的收益。') };
  }),
  cardPendingFields: cards.cards.map(row => ({
    id:row.id, name:row.name, pending:[
      cardField('tier',row.tier), cardField('job',row.job), cardField('role',row.role),
      cardField('skill',row.skill,row.skill.selectionStatus),
      cardField('customNormal',row.customNormal), cardField('customElite',row.customElite),
      ...(row.personalMechanism?.numericStatus === '待讨论' ? [{
        field:'personalMechanism', type:personalCandidates[row.id] ? '研究候选' : '完全缺失', status:'待讨论',
        confirmedMechanism:row.personalMechanism.description, source:row.personalMechanism.source,
        ...(personalCandidates[row.id] ? { candidate:personalCandidates[row.id] } : {}) }] : []),
    ].filter(Boolean).map(entry => {
      const form = { customNormal:'normal', customElite:'elite' }[entry.field];
      const evidence = form && panelRecommendations.get(row.id)?.[form];
      return evidence?.reference ? { ...entry, nativePanelForDiscussion:evidence } : entry;
    }),
  })).filter(row => row.pending.length > 0),
  uncoveredSystems: [
    { type:'完全缺失', field:'正式成熟装备配置', suggestion:'按角色确定两件装备和进阶要求。用合法来源和穿戴回执作为准入条件。' },
    { type:'完全缺失', field:'非谢拉格四席正式技能和模组', suggestion:'先审批自然成型候选队伍的配装，再扩展到全卡。面板与战斗行为分别验收。' },
    { type:'完全缺失', field:'自定义正式商店和装备分布', locked:rules.economyMissing,
      suggestion:'继续以原生库存和真实交易记录作对照，锁定正式分布后复测开局以及R15后资源节奏。' },
    { type:'研究候选', field:'极光第二期入口', source:'固定提交 act1autochess 的同身份卡、技能及驻守',
      suggestion:'保留随包 III 阶为研究数据。需要决定跨期卡池的正式准入，保留原生禁用抽签。' },
  ],
  ...(closeout ? { naturalTeamApprovalReferences:closeout.natural.map(({ seed,seats }) => ({
    seed,
    teams:seats.map(row => ({ major:row.major, approvedSkillsAndModules:row.approvedSkillsAndModules,
      equipmentProvenance:row.gearTraceable, selectedRoute:row.legalChoice.route,
      nativeEquipmentCandidate:row.nativeUnits.filter(unit => unit.kind === 'chess').map(unit => ({
        chessId:unit.chessId, skillIndex:unit.skillIndex, moduleId:unit.moduleId, items:unit.items,
      })) })),
  })) } : {}),
  formalBossTrials:0,
};
fs.writeFileSync(output, JSON.stringify(list, null, 2) + '\n');
console.log(JSON.stringify({ approvals:output, routes:list.numericRouteCandidates.length, cards:list.cardPendingFields.length }));
