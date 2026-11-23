import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getData, loadData, versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { diyRecord } from '../Stronghold-Protocol/shared/diy.js';
import { loadoutRecord, resolveRecordLoadout } from '../Stronghold-Protocol/shared/loadoutRecord.js';
import { auditSSOT, loadSSOT } from '../src/ssot.mjs';
import { authorizeFirstBoss, checkFirstBossPackage, withLockedFirstBossEconomy } from '../src/v59-formal-boss.mjs';
import { withResearchAurora } from '../src/v59-natural-rosters.mjs';
import { withHistoricalOperatorResearch, withResearchCards } from '../src/v59-research-cards.mjs';
import { researchRouteCoefficients, researchRouteSettings } from '../src/v59-research-evolution.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const file = relative => path.join(root,relative);
const load = relative => fs.readFileSync(file(relative),'utf8');
const read = relative => JSON.parse(load(relative));
const approval = read('reports/v59-integration/pending-approval.json');
const receipt = read('user-approval.json');
const ssot = loadSSOT(root);
assert.ok(auditSSOT(root).ok);
const data = withLockedFirstBossEconomy(withHistoricalOperatorResearch(withResearchAurora(getData(),
  loadData(versionDataDir('act1autochess'),{ expected:[] }))),ssot.rules.economy);
const proposal = checkFirstBossPackage(approval,{ root,data,ssot });
authorizeFirstBoss(proposal,receipt);

const first = new Set(receipt.approvedIds);
const other = new Set(approval.packages.broaderBalance);
const rows = new Map(approval.decisions.map(row => [row.id,row]));
const names = new Map(ssot.cards.cards.map(row => [row.id,row.name]));
const routes = new Map(ssot.routes.routes.map(row => [row.id,row.name]));
const targets = new Set();
const fields = new Set();
const byKind = {};
const cardProof = read(approval.evidence.proofPath).cards;
const proofs = new Map(cardProof.map(row => [row.id,row.candidateRuntime ?? row]));
assert.equal(proofs.size,names.size);
const bundles = new Map([['default',getData()]]);
const resolvedCards = new Map();
let rawCardComparisons = 0;
let routeCoefficientComparisons = 0;

function cardRuntime(id) {
  if (resolvedCards.has(id)) return resolvedCards.get(id);
  const proof = proofs.get(id);
  assert.ok(proof?.ordinaryBattle && proof.eliteBattle,id);
  const { edition } = proof;
  if (!bundles.has(edition)) {
    const researched = edition.endsWith('-research');
    const key = researched ? edition.slice(0,-9) : edition;
    const native = loadData(file(path.join('Stronghold-Protocol/data/versions',key)),{ expected:[] });
    bundles.set(edition,researched ? withResearchCards(native) : native);
  }
  const bundle = bundles.get(edition);
  const [normal,elite] = [proof.ordinaryBattle,proof.eliteBattle].map((played,index) => {
    const record = bundle.chess[played.chessId];
    assert.ok(record,id + ' ' + played.chessId);
    const selected = record.isDiy
      ? diyRecord(record.chessId,{ charId:proof.eliteBattle.charId,skillIndex:0 },{ data:bundle,elite:record.isGolden })
      : loadoutRecord(record,resolveRecordLoadout(record,{
        skillIndex:record.skills?.find(skill => skill.skillId === played.skill)?.index,
        ...(index ? { moduleId:played.module } : {}),
      }));
    assert.equal(selected.charId,played.charId,id + ' identity');
    return selected;
  });
  const panel = ({ stats }) => Object.fromEntries(['maxHp','atk','def','res','bat','aspd'].map(key => [key,stats[key]]));
  const current = {
    tier:normal.tier, job:{ profession:elite.profession,branch:elite.subProfessionId ?? null },
    skill:{ normal:normal.skill?.skillId ?? null,elite:elite.skill?.skillId ?? null },
    module:elite.module?.id, customNormal:panel(normal), customElite:panel(elite),
  };
  resolvedCards.set(id,current);
  return current;
}

assert.equal(rows.size,approval.decisions.length);
assert.equal(other.size,537);
assert.equal(approval.packages.broaderBalance.length,other.size);
assert.equal(rows.size,first.size + other.size);
for (const id of first) assert.ok(rows.get(id)?.blocksFirstBoss && !other.has(id),id);

function valuesOf(value, keys = []) {
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key,child]) => valuesOf(child,[...keys,key]));
  }
  return [[keys,value]];
}

function checkFields(row) {
  const byPath = new Map(row.fields.map(field => [JSON.stringify(field.path),field]));
  const leaves = valuesOf(row.recommended);
  assert.equal(byPath.size,row.fields.length,row.id);
  assert.equal(byPath.size,leaves.length,row.id);
  for (const [keys,value] of leaves) {
    const part = byPath.get(JSON.stringify(keys));
    assert.ok(part && !fields.has(part.id),row.id);
    fields.add(part.id);
    assert.equal(part.recommended,value,part.id);
    assert.equal(part.current,keys.reduce((parent,key) => parent[key],row.current),part.id);
    assert.ok(typeof value !== 'number' || Number.isFinite(value),part.id);
  }
  assert.ok(row.evidence.length > 0 && row.evidence.every(relative => fs.statSync(file(relative)).isFile()),row.id);
}

for (const id of other) {
  const row = rows.get(id);
  assert.ok(row && row.blocksFirstBoss === false && row.recommended !== null,id);
  const [scope,key,kind] = id.split('.');
  if (scope === 'route') {
    assert.ok(routes.has(key),id);
    assert.equal(row.target,'evolution.' + key,id);
    const { bond,...coefficients } = researchRouteCoefficients[key];
    for (const [field,value] of Object.entries({ ...coefficients,...researchRouteSettings[key] })) {
      assert.equal(row.recommended[field],value,id + ' ' + field);
      routeCoefficientComparisons++;
    }
  } else {
    assert.equal(scope,'card',id);
    assert.equal(row.object,names.get(key),id);
    assert.equal(row.target,'runtime-cards.' + key + '.' + kind,id);
    if (kind === 'tier') assert.ok(Number.isInteger(row.recommended) && row.recommended >= 1 && row.recommended <= 6,id);
    if (kind === 'skill') assert.ok(['normal','elite'].every(form =>
      row.recommended[form] === null || typeof row.recommended[form] === 'string' && row.recommended[form].length),id);
    if (kind === 'module') assert.match(row.recommended,/^uniequip_/);
    if (kind === 'job') assert.equal(typeof row.recommended.profession,'string',id);
    if (kind === 'customNormal' || kind === 'customElite') {
      const { maxHp,atk,def,res,bat,aspd } = row.recommended;
      assert.ok([maxHp,atk,def,res,bat,aspd].every(Number.isFinite) && maxHp > 0 && atk >= 0 && def >= 0 && bat > 0,id);
    }
    if (kind !== 'personalNumeric') {
      assert.deepEqual(row.recommended,cardRuntime(key)[kind],id + ' differs from the recorded native loadout');
      rawCardComparisons++;
    }
  }
  assert.ok(!targets.has(row.target),id);
  targets.add(row.target);
  checkFields(row);
  const category = kind ?? scope;
  byKind[category] = (byKind[category] ?? 0) + 1;
}

const insufficient = approval.insufficientEvidence.map(row => {
  assert.ok(row.blocksFirstBoss === false && !rows.has(row.id),row.id);
  assert.equal(row.recommended,null,row.id);
  assert.equal(row.current,null,row.id);
  assert.equal(row.object,names.get(row.id.split('.')[1]),row.id);
  assert.ok(!targets.has(row.target),row.id);
  targets.add(row.target);
  checkFields(row);
  return { id:row.id,object:row.object,reason:row.reason,evidence:row.evidence };
});
assert.equal(insufficient.length,10);

const dedicated = 'test/v59-talent-trigger.test.mjs';
const directory = 'reports/v59-release/';
const engineering = load(directory + 'engineering.log');
const upstream = load(directory + 'reused-native-proof.log');
const proof = new Map();
const regulationEvidence = new Set(['010','015','017','021','027','035','042','044']);
function observe(ids,testName,source = dedicated) {
  const log = source === dedicated ? engineering : upstream;
  assert.ok(log.split('\n').some(line => /^ok \d+ - /.test(line) && line.includes(testName)),testName);
  for (const id of ids) {
    assert.ok(!proof.has(id),id);
    proof.set(id,{ testName,source,
      edition:regulationEvidence.has(id.slice(3,6)) ? 'act3autochess@V3_1' : 'pinned-default',
      log:directory +
      (source === dedicated ? 'engineering.log' : 'reused-native-proof.log') });
  }
}

for (const [form,variant] of [['normal','a'],['elite','b']]) {
  for (const [id,slot,title] of [
    ['015',0,'Miss Christine deals elemental damage only on newly paralyzed enemies within range'],
    ['017',0,'Liesel raises actual splash damage only at the enemy-count threshold'],
    ['021',0,'Warmy gains warning ATK only for an in-range apoptosis burst'],
    ['027',0,'Ju leaves a defeated enemy crippled for a teammate to finish and gain SP'],
    ['035',0,'Catherine shields the ally in front of her support device only'],
    ['044',0,'Highmore heals elemental gauge on a real attack capped by block count'],
    ['057',0,'Yu applies the block-only arts pulse and physical protection'],
    ['057',1,'Yu shares idle self-recovery with his squad only during the third skill'],
    ['076',1,'Mostima slows opponents'],
    ['090',0,'Mountain applies one critical roll'],
    ['084',0,'Pepe converts only skill-window kills to capped SP at skill end'],
    ['109',0,'Virtuosa periodically applies apoptosis and sluggish to enemies inside her range'],
    ['112',1,'Thorns the Lodestar accelerates allies and slows enemies through his passive'],
    ['115',0,'Skadi the Corrupting Heart extends her aura through the timed Seaborn'],
  ]) {
    const testTitle = engineering.split('\n').find(line => /^ok \d+ - /.test(line) &&
      line.includes(title) && line.trimEnd().endsWith(' in form ' + variant));
    assert.ok(testTitle,title + ' ' + variant);
    observe([`op_${id}.${form}.talent.${slot}`],testTitle.replace(/^ok \d+ - /,'').trimEnd());
  }
}
for (const [id,slots,title] of [
  ['009',[0],'elite Indigo binds the target'],
  ['016',[0],'elite Harold attenuates element gauge gain'],
  ['023',[0],'elite Rockrock gains timed ATK stacks'],
  ['034',[0,1],'elite Vigil ignores DEF only on attacks'],
  ['037',[1],'elite Carnelian boosts recovery'],
  ['048',[0,1],'elite Archetto grants sniper attack-SP'],
  ['053',[0],'elite Forcer applies DEF ignore'],
  ['091',[0],'elite Record Herder gains timed ASPD'],
  ['097',[1],'elite Eyjafjalla the Hvít Aska grants HP'],
  ['104',[1],'elite Suzuran applies fragile'],
  ['111',[0,1],'elite Dusk summons once'],
  ['116',[0],'elite Blaze the Igniting Storm adds elemental damage'],
  ['120',[0],'elite Lappland the Decadenza adds a second native drone hit'],
  ['121',[0],'elite Lemuen only marks an elite enemy'],
]) observe(slots.map(slot => `op_${id}.elite.talent.${slot}`),title);
observe(['op_010.normal.talent.0'],'ordinary Leto gains attack speed');
observe(['op_042.normal.talent.0'],'ordinary Harbinger reduces hit rate');
observe(['op_115.normal.talent.1'],'ordinary Skadi the Corrupting Heart gains the greater predator bonus');
observe(['op_121.normal.talent.1'],'ordinary Lemuen gains attack and extra ammunition');
observe(['op_014.normal.talent.0','op_014.elite.talent.0'],'隐现 S1','Stronghold-Protocol/test/content/kits_alt_t1.test.js');
observe(['op_121.normal.talent.0'],'蕾缪安: elite enemies in a Laterano range','Stronghold-Protocol/test/content/kits_t6.test.js');
observe(['op_121.elite.talent.1'],'蕾缪安 (elite): after 15 s','Stronghold-Protocol/test/content/kits_t6.test.js');

const prior = read('reports/v59-sprint/decisions.json').talents.filter(row => !row.observed);
const matrixFile = 'results/v59-combat-matrix-bZ1rhh/talent-study.json';
const matrix = read(matrixFile).rows.flatMap(row => row.forms.flatMap(form => form.talents));
const byBranch = new Map(matrix.map(row => [row.id,row]));
const limits = {
  op_038:{ status:'DEPLOY_DISCOUNT_OUTSIDE_CURRENT_MODE',
    source:'Stronghold-Protocol/server/sim/content/kits/ops/ver-fang2.js',
    reason:'当前对局不模拟战场费用和下一名干员的部署减费。此项不转成商店购卡折扣。' },
  op_044:{ status:'INTEGRATED_STRATEGIES_ONLY',
    source:'Stronghold-Protocol/server/sim/content/kits/ops/ver-highmo.js',
    reason:'该天赋限定集成战略「水月与深蓝之树」，当前对局不激活攻速和阻挡增益。' },
};
assert.equal(prior.length,57);
assert.equal(matrix.length,prior.length);
assert.equal(byBranch.size,prior.length);
const talents = prior.map(({ id,card,talent,form,pilot }) => {
  const measured = byBranch.get(id);
  assert.ok(measured && !measured.errors,id);
  const observed = proof.get(id);
  const scope = limits[id.split('.')[0]];
  return { id,card,talent,form,pilot,status:observed ? 'OBSERVED' : scope?.status ?? measured.status,
    ...(observed ?? { source:matrixFile,conditions:measured.conditions,...scope }) };
});
assert.equal(talents.filter(row => row.status === 'OBSERVED').length,proof.size);

const integrity = read('reports/v59-sprint/integrity.json');
const pin = load('Stronghold-Protocol/.yoshu-source-revision').trim();
assert.equal(pin,integrity.pin);
assert.equal(pin,approval.pin);
assert.equal(integrity.locked.length,10);
for (const entry of integrity.locked) {
  const contents = fs.readFileSync(file('data/' + entry.file));
  assert.equal(createHash('sha256').update(contents).digest('hex'),entry.sha256,entry.file);
}
const acceptance = read('results/v59-formal-20261127/acceptance.json');
assert.equal(acceptance.status,'FORMAL_ACCEPTED');
assert.equal(acceptance.approvalDigest,receipt.digest);

console.log(JSON.stringify({
  pin,locked:integrity.locked,approvalDigest:receipt.digest,approvedIds:first.size,
  formalBossAccepted:acceptance.formalBossAccepted,
  broader:{ status:'CANDIDATES_PENDING_USER_DECISION',count:other.size,byKind,
    recommendationLeafFields:fields.size - insufficient.length,rawCardComparisons,routeCoefficientComparisons,
    source:'reports/v59-integration/pending-approval.json' },
  insufficient:{ status:'INSUFFICIENT_EVIDENCE',count:insufficient.length,items:insufficient },
  talentSummary:{ examined:prior.length,observed:proof.size,remaining:prior.length - proof.size },
  talents,
},null,2));
