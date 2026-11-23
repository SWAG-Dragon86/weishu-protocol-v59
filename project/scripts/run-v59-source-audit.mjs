import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { auditSSOT, DATA_FILES, loadSSOT } from '../src/ssot.mjs';
import { visibleName } from '../src/v56-economy-policy.mjs';
import { makeMatch } from '../Stronghold-Protocol/test/match/harness.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const pin = fs.readFileSync(path.join(root, 'Stronghold-Protocol/.yoshu-source-revision'), 'utf8').trim();
assert.equal(pin, '55f528e9fc4872388360ee85e13eca8594856204');
const audit = auditSSOT(root);
assert.ok(audit.ok, JSON.stringify(audit.errors));
const official = loadSSOT(root);
const out = path.join(root, 'reports', 'v59');
fs.mkdirSync(out, { recursive: true });
const protectedFiles = [...DATA_FILES, 'canonical.lock.json'].map(file => ({
  file,
  sha256: createHash('sha256').update(fs.readFileSync(path.join(root, 'data', file))).digest('hex'),
}));

process.env.SP_WEISHU_V54 = '1';
process.env.SP_WEISHU_V57 = '1';
process.env.SP_WEISHU_V58 = '1';
process.env.SP_WEISHU_V58_RESEARCH = '0';
const harness = makeMatch({ mode: 'coop', difficulty: 'NORMAL', humans: 4, seed: 20261119,
  fake: false, clientCombat: false, instant: true, captureFrames: false });
try {
  const match = harness.m;
  harness.start();
  harness.toPrep(1);
  const { gd, pool } = match;
  const byName = new Map();
  for (const [id, stock] of pool.entries) {
    const record = gd.chess(id);
    if (!record || record.isDiy || stock.cap <= 0) continue;
    const name = visibleName(record);
    const entries = byName.get(name) ?? [];
    const goldenId = gd.goldenIdOf(id);
    entries.push({ id, tier: stock.tier, sourceCharacterId: record.charId,
      goldenId: goldenId && gd.chess(goldenId) ? goldenId : null, requiredCopies: gd.mergeCount(id) });
    byName.set(name, entries);
  }
  const cards = official.cards.cards.map(card => ({
    id: card.id, name: card.name, canonMembership: card.membership.major,
    tier: card.tier, job: card.job, ordinary: card.customNormal.status,
    elite: card.customElite.status, personalMechanism: card.personalMechanism?.mechanismStatus ?? '待讨论',
    selectedSkill: card.skill?.selection ?? null, skillStatus: card.skill?.selectionStatus ?? '待讨论',
    talentStatus: '未见单独批准的 Battle 天赋数据',
    module: card.customElite.module ?? official.rules.kjerag.modules[card.name] ?? null,
    moduleStatus: '选择 ID 与正式效果分开核对',
    referencePanelVerified: card.originalPanel.isVerifiedFromOriginal,
    exactShopMatchesInThisSeed: byName.get(card.name) ?? [],
    formalCustomBattleIntegrated: false,
    evidence: card.membership.evidence,
  }));
  const routeRows = official.routes.routes.map(route => ({
    id: route.id, name: route.name, covenant: route.covenant,
    approvedMechanism: route.status, parameterStatus: route.numericStatus,
    liveHandler: match._v57Routes.ledger.handlers.has(route.id),
    eventTrigger: null, testedInFormalBattle: false, sourceReferences: route.sources,
    reason: '正式 Match 无已登记的战斗处理器，未完成批准的参数不能用于正式验收',
  }));
  const summary = { schema: 'weishu.v59.source-runtime-audit/1', pin, sample: 'single normal seed at first legal PREP',
    sourceCounts: audit.counts, exactNameInSampleShop: cards.filter(card => card.exactShopMatchesInThisSeed.length).length,
    sampleHasEliteRecipe: cards.filter(card => card.exactShopMatchesInThisSeed.some(row => row.goldenId && row.requiredCopies > 1)).length,
    formalCustomBattleCards: 0, approvedRouteParameters: routeRows.filter(row => row.parameterStatus === '已定稿').length,
    registeredRouteBattleHandlers: routeRows.filter(row => row.liveHandler).length, formalBossAcceptances: 0, protectedFiles };
  const json = (name, data) => fs.writeFileSync(path.join(out, name), JSON.stringify(data, null, 2) + '\n');
  json('source-summary.json', summary);
  json('122-cards.json', cards);
  json('22-routes.json', routeRows);
  const columns = [
    ['卡ID', row => row.id], ['干员', row => row.name], ['大盟约', row => row.canonMembership.join('、')],
    ['阶级值', row => row.tier.value], ['阶级批准', row => row.tier.status],
    ['职业批准', row => row.job.status], ['普通面板', row => row.ordinary], ['精锐面板', row => row.elite],
    ['技能', row => row.selectedSkill], ['技能批准', row => row.skillStatus], ['天赋核验', row => row.talentStatus],
    ['特性', row => row.personalMechanism], ['模组 ID', row => row.module], ['模组核验', row => row.moduleStatus],
    ['单种子同名商店入口', row => row.exactShopMatchesInThisSeed.map(match => match.id).join('、')],
    ['单种子同名合成入口', row => row.exactShopMatchesInThisSeed.map(match => match.goldenId).filter(Boolean).join('、')],
    ['正式自定义 Battle 接入', row => row.formalCustomBattleIntegrated ? '有证据' : '未验证'],
  ];
  const cell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  fs.writeFileSync(path.join(out, '122-cards.csv'), '\ufeff' + [
    columns.map(([name]) => cell(name)).join(','),
    ...cards.map(row => columns.map(([, get]) => cell(get(row))).join(',')),
  ].join('\r\n') + '\r\n');
  console.log(JSON.stringify(summary, null, 2));
} finally {
  harness.m.dispose();
}
