import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getData,loadData,versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { auditSSOT,loadSSOT } from '../src/ssot.mjs';
import { withHistoricalOperatorResearch } from '../src/v59-research-cards.mjs';
import { withResearchAurora } from '../src/v59-natural-rosters.mjs';
import { checkFirstBossPackage,withLockedFirstBossEconomy } from '../src/v59-formal-boss.mjs';
import { pulseProfiles } from '../src/v59-boss-pulse-study.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const dir = 'reports/v59-sprint';
const approvalPath = 'reports/v59-integration/pending-approval.json';
const [naturalFile,altFile,talentFile,routeFile] = process.argv.slice(2);
assert.ok(naturalFile && altFile && talentFile && routeFile,'Pass current natural ledger, upper-curve ledger, talent probe and route probes');
const read = file => JSON.parse(fs.readFileSync(path.resolve(root,file),'utf8'));
const ssot = loadSSOT(root);
assert.ok(auditSSOT(root).ok);
const data = withLockedFirstBossEconomy(withHistoricalOperatorResearch(withResearchAurora(getData(),
  loadData(versionDataDir('act1autochess'),{ expected:[] }))),ssot.rules.economy);
const table = read(approvalPath);
const proposal = checkFirstBossPackage(table,{ root,data,ssot });
const natural = read(naturalFile);
const alt = read(altFile);
for (const run of [natural,alt]) {
  assert.equal(run.seed,proposal.pack.seed);
  assert.equal(run.economyProfile,'V5.0_LOCKED');
  assert.equal(run.bossAcceptance.digest,proposal.digest);
  assert.equal(run.formalBossAccepted,0);
  assert.ok(run.bossAcceptance.passed);
}
const bossEvidence = ({ bossAcceptance:b, receipts }) => ({
  pool:b.maxHp, damage:b.damage, share:b.share, seconds:b.seconds, endState:b.endState,
  hitCaps:b.hitCaps.length, layers:receipts.map(row => row.majorLayers), seats:b.hitByPlayer,
});
const lowFight = bossEvidence(natural), upperFight = bossEvidence(alt);
assert.deepEqual(lowFight.layers,upperFight.layers,'Eternal-only pairing needs matched natural layers');
const ward = natural.receipts.find(row => row.major === '谢拉格');
const aurora = ward.roster.find(row => row.name === '极光');
const mergers = natural.economyEvents.filter(e=>e.hook === 'onMerge' && e.id === aurora.goldenId && e.player === ward.player);
const golds = new Set();
const items = new Set();
for (const receipt of natural.receipts) {
  assert.equal(receipt.targetEliteOnBoard,8);
  assert.equal(receipt.targetEliteGearOnBoard,16);
  assert.ok(receipt.equipmentProven);
  const chest = natural.bossAcceptance.seats.find(seat => seat.playerId === receipt.player).units.filter(unit=>unit.kind==='chess');
  for (const unit of chest) {
    assert.ok(!golds.has(unit.uid));
    golds.add(unit.uid);
    const holder = receipt.roster.flatMap(card=>card.equipment).find(row=>row.uid===unit.uid);
    for (const item of holder.items) {
      assert.ok(!items.has(item.uid),'Equipment instance used twice');
      items.add(item.uid);
    }
  }
}
assert.equal(golds.size,32);
assert.equal(items.size,64);
const byReason = {};
for (const event of natural.economyEvents.filter(e => e.hook === 'onLayers' && e.player === ward.player && e.bondId === 'kjeragShip')) {
  const reason = event.reason ?? 'unknown';
  byReason[reason] = (byReason[reason] ?? 0) + event.to - event.from;
}
const saleCount = natural.economyEvents.filter(row => row.hook === 'onSold').length;
const historicalNormal = read('results/v59-sprint-locked/20261127-mature-bridge-adaptive-layout.json').bossPreview;
const oldAbyss = read('results/v59-acceptance-vnpYjM/20261127-mature-bridge-adaptive-layout.json').bossAcceptance;
const current = decision => ({ name:'当前推荐', value:decision.recommended, boss:lowFight, evidence:[naturalFile] });
const untested = (name,value,comment) => ({ name,value,boss:null,comment });
const cases = {
  'boss.pilot-20261127.scaling':{
    rule:'4 × 单份原生 ABYSS，60 秒内至少削减 25%，领袖防御 600、法抗 40。',
    risk:'旧 NORMAL 的 156 万测试与正式 1200 万耐久不同，会高估验收余量。',
    recommend:'使用原生 ABYSS 1200 万，不改领袖防御、法抗及共享规则。',
    variants:row=>[current(row),{ name:'NORMAL 归一化对照',value:{ pool:historicalNormal.maxHp },
      boss:{ pool:historicalNormal.maxHp,damage:historicalNormal.damage,seconds:historicalNormal.seconds },
      comment:'不同难度并将阵容独立归一化至 300 层，仅供对照。',
      evidence:['results/v59-sprint-locked/20261127-mature-bridge-adaptive-layout.json'] }],
  },
  'route.legacy_rule_016':{
    rule:'虚拟冻窗每秒一次无来源真伤，禁止绕过原生整跳限伤。',
    risk:'原曲线在 1200/1600 层各取消 69 跳。提高每跳会使配队收益偏向永冻。',
    recommend:'使用下档 30,000 + 125/层，最高 280,000。',
    variants:row=>[current(row),{ name:'上档配对',value:pulseProfiles.upper,boss:upperFight,evidence:[altFile] },
      { name:'旧曲线高层反例',value:row.current,boss:null,comment:'1200/1600 层各 69 跳整次取消，未重跑该曲线的完整自然局。',
        evidence:['results/v59-combat-matrix-STs0nW/eternal-probe.json'] }],
  },
  'stock.aurora.sameIdentity':{
    rule:'极光属于谢拉格名单；沿用已确认技能与模组，原生同身份关系不变。',
    risk:'第二期缺该同身份商店入口。更换身份或提高权重会改变成熟阵容来源。',
    recommend:'采用同身份普通与精锐原生映射，III 阶、基础权重 36。',
    evidence:{ normal:aurora.id,elite:aurora.goldenId,mergers },
    variants:row=>[current(row),untested('保持第二期缺入口',{ available:false },
      '这份批准阵容要求极光；缺入口无法按现有准入形成同一套八精锐。')],
  },
  'economy.kjeragStackEventValues':{
    rule:'沿用原生叠层，保留已决定的 200 后限制。数值来源逐个引用驻守事件。',
    risk:'层数直接决定永冻伤害；叠层修订同时改变购买、部署和联防价值。',
    recommend:'保留当前按来源记录的真实层数与防重触发。',
    evidence:{ reached:ward.majorLayers,byReason },
    variants:row=>[current(row)],
  },
  'economy.dynamicPoolBaseWeights':{
    rule:'活跃棋子无限抽取，基础权重取原生 cap，出售只影响卖方。',
    risk:'改变权重会改变合成速度、装备预算和 R50 实际阵容。锁定现金规则不允许作为调权补偿手段。',
    recommend:'保留表中原生逐卡基础权重，继续使用无限库存路径。',
    evidence:{ weightedCards:Object.keys(proposal.byId.get('economy.dynamicPoolBaseWeights')).length,eliteAcquisition:golds.size },
    variants:row=>[current(row)],
  },
  'economy.personalSaleWeight':{
    rule:'出售增加卖家个人权重，不叠加，买回重置；倍率历史仍为候选。',
    risk:'增幅过高奖励卖出后反复刷新，可能偏移跨席供货和资金效率。',
    recommend:'采用 1.05，不加大反馈。',
    evidence:{ nativeSales:saleCount },
    variants:row=>[current(row),untested('取消权重增幅对照',1,'已确定的出售反馈方向下的研究对照，不能用于正式版本。')],
  },
};
const chosen = table.decisions.filter(row => proposal.pack.fields.includes(row.id));
const risks = chosen.filter(row => proposal.classifications[row.id] === '重要平衡风险').map(row => {
  const details = cases[row.id];
  assert.ok(details,row.id);
  return { id:row.id,object:row.object,current:row.current,recommended:row.recommended,historical:row.historical,
    source:row.evidence,rule:details.rule,risk:details.risk,recommend:details.recommend,variants:details.variants(row),
    runtimeEvidence:details.evidence ?? null };
});
assert.equal(risks.length,6);
const batch = chosen.filter(row => proposal.classifications[row.id] === '有研究支持的候选').map(row => ({
  id:row.id, object:row.object, parameter:row.label, value:row.recommended, unit:row.label.includes('面板') ?
    '生命/攻防点、法抗点、攻击间隔游戏秒、攻速点' : row.id.endsWith('.tier') ? '阶' : '固定引擎原始字段单位',
  source:row.evidence, target:row.target, runtimeValidation:'MATCHED_PINNED_VALUES',
  testedCombination:naturalFile, scope:row.id.startsWith('card.') ? '已核对同身份面板或出战配置，个别天赋独立证据见逐分支表' :
    '通过原生 Match 与 Battle 组合预检，单参数贡献未独立归因',
  rationale:row.reason, impact:row.impact,
}));
assert.equal(batch.length,184);

const earlier = read('reports/v59-acceptance/talent-coverage.json');
const original = new Map(earlier.rows.filter(row => row.status !== 'OBSERVED').map(row => [row.id,row]));
const probe = read(talentFile);
assert.equal(probe.targeted,149);
assert.deepEqual(probe.unrepresented,[]);
const dedicated = {
  '百炼嘉维尔':'医学背景','灵知':'殊途同归','菲莱':'神河谕使','歌蕾蒂娅':'阿戈尔的波涛',
  '雪猎':'裂云一击','瑕光':['仁慈','剑盾骑士'],'异客':'孤卒','至简':'忽有所悟','缇缇':'勇气的报偿',
  '德克萨斯':'战术快递','莫斯提马':'技力光环·术师','铃兰':'技力光环·辅助','安洁莉娜':['加速力场','兼职工作'],
};
const existing = {
  '蓄水炮强化':['op_weedy'],
  '深沉回响':['local-echo'],
  '全局洞悉':['op_mantra','normal'],
  '狩猎箭头':['kits_t1t2','normal'],
  '柔光缚目':['kits_t1t2','normal'],
  '立于磐石':['kits_t1t2','normal'],
  '铁弦':['kits_t3','normal'],
  '兰登战术':['kits_t3','normal'],
  '蓄势待发':['kits_t4','normal'],
  '生命之餐':['kits_alt_t4'],
  '画地为牢':['kits_t5','normal'],
  '熔点引爆':['kits_t5','normal'],
  '灵活应变':['op_jesca2'],
  '蓄能释放':['op_jesca2'],
  '强弱法':['op_ebnhlz'],
  '倚音':['op_ebnhlz'],
  '深入骨髓':['op_poca'],
  '愈战愈勇':['op_zumama'],
  '捕食习性':['kits_alt_t6','elite'],
  '技巧射击':['kits_t3','normal'],
  '狼群领袖':['kits_t3','normal'],
  '狼群天性':['kits_t3','normal'],
  '铳弹共感':['kits_alt_t5'],
  '点睛':['kits_t5','normal'],
  '化境':['kits_t5','normal'],
  '一致向前':['kits_t1t2'],
  '我即军营':['kits_t1t2','normal'],
  '学成于聚':['kits_t4','normal'],
  '火山灰疗愈':['kits_t6','normal'],
  '头狼':['kits_t6','normal'],
  '战地工程师':['op_ironmn'],
  '节约经费':['op_ironmn'],
  '我即火焰':['op_oxi'],
  '战争技艺':['op_veen'],
  '苦痛专注':['op_lessng'],
  '和气生财':['op_lmlee'],
  '噤声限域':['op_mantra'],
  '自我修复':['op_monstr'],
  '天有四时':['op_shu'],
  '夜的哑然':['op_tocka'],
  '散华':['op_vvana'],
  '工程蓄水炮':['op_weedy'],
};
const talents = probe.rows.flatMap(card=>card.forms.flatMap(form=>form.talents.map(entry => {
  const old = original.get(entry.id);
  assert.ok(old,entry.id);
  const exact = [dedicated[old.card]].flat().includes(old.talent) ||
    old.card === '真言' && old.talent === '全局洞悉' && old.form === 'elite';
  const [file,formScope] = existing[old.talent] ?? [];
  const previousProof = file && (!formScope || formScope === old.form)
    ? file === 'local-echo' ? 'test/v59-research-cards.test.mjs' : 'Stronghold-Protocol/test/content/' + file + '.test.js'
    : null;
  const observed = exact || Boolean(previousProof) || entry.status === 'EFFECT_OBSERVED';
  return { ...old, observed, status:observed ? 'OBSERVED' : entry.triggerAssessment,
    source:exact ? 'test/v59-talent-trigger.test.mjs' : previousProof ?? talentFile,
    method:exact ? 'NATIVE_TARGETED_TALENT_TEST' : previousProof ? 'EXISTING_NATIVE_TRIGGER_PROOF' : entry.probe,
    conditions:entry.conditions,effects:exact || previousProof ? ['direct-native-condition'] : entry.effects };
})));
assert.equal(talents.length,149);
const routes = read(routeFile).rows.map(row=>({ id:row.route,name:row.name,conditions:row.condition,
  triggers:row.triggerCount,actualLeaderDamage:row.actualLeaderDamage,delta:row.damageDifference,source:routeFile }));
assert.ok(routes.length === 3 && routes.every(row=>row.triggers > 0));
const status = Object.fromEntries([...new Set(talents.map(row=>row.status))].map(key=>[key,talents.filter(row=>row.status===key).length]));
const result = { schema:'weishu.v59.sprint-audit/1',packageId:proposal.pack.id,digest:proposal.digest,
  userApproved:false,formalBossAccepted:0,batch,risks,talents,routes,talentCounts:status,
  equipment:{ operators:golds.size,sourceVerifiedItems:items.size },
  current:lowFight, historicalVanillaEconomyControl:{ seconds:oldAbyss.seconds,damage:oldAbyss.damage } };
fs.mkdirSync(path.join(root,dir),{ recursive:true });
fs.writeFileSync(path.join(root,dir,'decisions.json'),JSON.stringify(result,null,2) + '\n');
const cell = value => String(value).replaceAll('|','\\|').replaceAll('\n',' ');
const json = value => '`' + JSON.stringify(value) + '`';
const summary = v => v.boss ? `${v.boss.damage.toLocaleString('zh-CN')} /${v.boss.pool.toLocaleString('zh-CN')}，${v.boss.seconds.toFixed(2)} 秒` : '无完整 Boss 实测';
const ref = (file,label) => `[${label}](${path.relative(dir,file).replaceAll('\\','/')})`;
const md = ['# 首场 190 项审批冲刺','',`当前摘要 ${json(result.digest)}。184 项批量审查，6 项单项说明。正式验收 0 场。`,
  '', '[完整机器审计](decisions.json) · ' + ref(approvalPath,'当前审批包'),'',
  '## 六项高风险决策','',
  '| 参数ID | 机制 | 当前值和推荐 | 历史与风险 | 候选表现 |',
  '| --- | --- | --- | --- | --- |',
  ...risks.map(row=>'| ' + [row.id,row.object,'完整值见机器表。' + row.recommend,row.rule + ' ' + row.risk,
    row.variants.map(v=>v.name+' '+summary(v)+(v.comment?' '+v.comment:'')).join('。 ')].map(cell).join(' | ') + ' |'),
  '', '## 184 项批量审核','',
  '普通及精锐面板、技能模组和经济引用按固定引擎核对。首场完整同局共 32 名精锐和 64 件各自带原生来源的装备，无重复 UID。各数值的独立触发证据范围见逐项记录。','',
  '| 编号 | 对象 | 检查项 | 候选值 | 单位 | 来源与影响 |','| --- | --- | --- | --- | --- | --- |',
  ...batch.map(row=>'| ' + [row.id,row.object,row.parameter,json(row.value),row.unit,
    [row.scope,row.impact,...row.source.map((file,index)=>ref(file,'证据 '+(index+1)))].join(' ')].map(cell).join(' | ') + ' |'),
  '', '## 本轮分支与路线证据','',
  ...Object.entries(status).map(([key,count])=>`- ${key} ${count}`),
  ...routes.map(row=>`- ${row.name}，${row.conditions}，触发 ${row.triggers} 次，领袖净伤害差 ${row.delta.toFixed(2)}。`),'',
  ref(talentFile,'天赋补测')+' · '+ref(routeFile,'三条路线补测')+' · '+ref(naturalFile,'完整预检账本'),
];
fs.writeFileSync(path.join(root,dir,'DECISIONS.md'),md.join('\n') + '\n');
console.log(JSON.stringify({ digest:result.digest, batch:batch.length,risks:risks.length,talents:status,routes:routes.length }));
