import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const explicit = process.argv.indexOf('--engine');
const engine = path.resolve(explicit < 0 ? path.join(root, 'Stronghold-Protocol') : process.argv[explicit + 1]);
const pin = '55f528e9fc4872388360ee85e13eca8594856204';
assert.equal(fs.readFileSync(path.join(engine, '.yoshu-source-revision'), 'utf8').trim(), pin);
const digest = value => createHash('sha256').update(value).digest('hex');
const manifestPath = path.join(engine, '.weishu-v59-evolutions.json');
const prior = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
if (prior) assert.equal(prior.pin, pin);
const source = fs.readFileSync(path.join(root, 'src/v59-research-evolution.mjs'));
const modulePath = path.join(engine, 'server/sim/weishuResearchEvolution.js');
if (fs.existsSync(modulePath)) {
  assert.equal(digest(fs.readFileSync(modulePath)), prior?.module, 'Unexpected research module edit');
} else {
  assert.equal(prior, null, 'Installed research module is missing');
}
assert.match(fs.readFileSync(path.join(engine, 'server/sim/units.js'), 'utf8'), /YOSHU_V40_VIRTUAL_FREEZE/);
const researchImports = "import { installContent } from './content/index.js';\n" +
  "import { installResearchEvolution } from './weishuResearchEvolution.js';";
const memberImport = researchImports + "\nimport { isMember } from './content/support/index.js';";
const setupAnchor = "      if (typeof opts.setup === 'function') this._safe(() => opts.setup(this), 'opts.setup');";
const previousHook = "      if (this.players.some(player => player.input.weishuResearchRoutes?.length)) {\n" +
  "        this._safe(() => installResearchEvolution(this), 'installResearchEvolution');\n      }\n" +
  setupAnchor;
const routeHook = previousHook.replace('installResearchEvolution(this)', 'installResearchEvolution(this, isMember, itemRecord)');
const priorCardHook = "      if (this.allyUnits.some(unit => unit.def.raw?.weishuResearchCard)) {\n" +
  "        this._safe(() => installResearchCards(this), 'installResearchCards');\n      }\n";
const historicCardHook = priorCardHook.replace('unit.def.raw?.weishuResearchCard', 'unit.def.raw?.weishuResearchCard || unit.def.raw?.weishuHistoricalOperator');
const cardHook = historicCardHook.replace('installResearchCards(this)', 'installResearchCards(this, { frontOf, isMember })');
const battleHooks = routeHook.replace(setupAnchor, cardHook + setupAnchor);
const edits = {
  'server/sim/content/kits/ops/chess_char_4_09-mizuki.js': [[
    "        if (ms) whileDeployed(battle, unit, AURA, () => { for (const e of enemiesOnRange(battle, unit)) pulse(battle, e, `mizuki:slow:${unit.id}`, { moveMul: Math.max(0, 1 + ms) }); });",
    "        if (ms || unit.def.raw?.weishuHistoricalOperator === 'mizuki') whileDeployed(battle, unit, AURA, () => {\n" +
    "          let moveMul = Math.max(0, 1 + ms);\n" +
    "          if (battle.hasHook('weishuMizukiSlow')) moveMul = battle.emit('weishuMizukiSlow', { unit, moveMul }).moveMul;\n" +
    "          if (moveMul < 1) for (const e of enemiesOnRange(battle, unit)) pulse(battle, e, `mizuki:slow:${unit.id}`, { moveMul });\n" +
    "        });",
  ]],
  'server/sim/skills.js': [[
    "    this._call('onStart', { reason });\n    if (b._hooks.skillStart) b.emit('skillStart', { unit: u, skill: this, reason });",
    "    if (b.hasHook('weishuSkillCommitted')) b.emit('weishuSkillCommitted', { unit: u, skill: this, reason });\n" +
    "    this._call('onStart', { reason });\n    if (b._hooks.skillStart) b.emit('skillStart', { unit: u, skill: this, reason });",
  ]],
  'server/sim/battle/events.js': [[
    '    if (this.players.length > 1) {',
    '    if (this.weishuResearchView) snap.weishuResearch = this.weishuResearchView();\n' +
    '    if (this.players.length > 1) {',
  ]],
  'server/sim/Battle.js': [
    ["import { installContent } from './content/index.js';",
      "import { frontOf } from './dir.js';\nimport { installContent } from './content/index.js';"],
    ["import { installContent } from './content/index.js';",
      researchImports.replace('installResearchEvolution }','installResearchEvolution, installResearchCards }') +
      "\nimport { isMember, itemRecord } from './content/support/index.js';",
      [researchImports + "\nimport { isMember, itemRecord } from './content/support/index.js';", memberImport, researchImports]],
    [setupAnchor, battleHooks,
      [routeHook.replace(setupAnchor, historicCardHook + setupAnchor),
        routeHook.replace(setupAnchor, priorCardHook + setupAnchor), routeHook,
        previousHook.replace('installResearchEvolution(this)', 'installResearchEvolution(this, isMember)'), previousHook]],
  ],
  'server/sim/content/devices.js': [[
    "battle.applyStatus(e, 'cold', { duration: dur, source: null })",
    "battle.applyStatus(e, 'cold', { duration: dur, source: null, weishuWindOwner: playerId })",
  ]],
  'server/sim/content/tokens.js': [[
    "export function spawnYanyou(battle, playerId, { atk, hp, atkMul = 1, dmgTakenMul = 1, count = 1 } = {}) {",
    "export function spawnYanyou(battle, playerId, { atk, hp, atkMul = 1, dmgTakenMul = 1, count = 1 } = {}) {\n" +
    "  const playerInput = battle.getPlayer(playerId)?.input;\n" +
    "  if (playerInput?.weishuSuppressYanyou || playerInput?.weishuResearchRoutes?.some(r => r?.routeId === 'legacy_rule_014' && r.bondId === 'yanShip')) return [];",
  ], [
    "    battle.fx('yanyouSummon', { x: u.x, y: u.y, id: u.id, playerId });",
    "    battle.fx('yanyouSummon', { x: u.x, y: u.y, id: u.id, playerId });\n" +
    "    if (battle.hasHook('weishuYanyou')) battle.emit('weishuYanyou', { playerId, unit: u });",
  ]],
  'server/sim/ai.js': [[
    "  const targetDeployments = new Map(targets.map((t) => [t, t.deploySeq]));",
    "  const targetDeployments = new Map(targets.map((t) => [t, t.deploySeq]));\n" +
    "  if (b.hasHook('weishuEnemyAttack')) b.emit('weishuEnemyAttack', { attacker: e, targets });",
  ]],
  'server/sim/battle/lifecycle.js': [[
    "      perPlayer[ps.playerId] = pp;",
    "      const growth = this.weishuGrowth?.get(ps.playerId);\n" +
    "      if (growth?.size) pp.weishuGrowth = [...growth.values()].map(row => ({ ...row }));\n" +
    "      perPlayer[ps.playerId] = pp;",
  ]],
  'server/sim/content/bonds/core.js': [[
    "    if (Object.keys(mods).length) S.passiveBuff(battle, m, 'bond:egir:devour', mods);",
    "    if (battle.hasHook('weishuDevourInheritance')) battle.emit('weishuDevourInheritance', { playerId: pid, mods });\n" +
    "    if (Object.keys(mods).length) S.passiveBuff(battle, m, 'bond:egir:devour', mods);",
  ], [
    "    const dur = num(main.base_time, 0) + num(main.time_per_stack, 0) * L;",
    "    let dur = num(main.base_time, 0) + num(main.time_per_stack, 0) * L;\n" +
    "    if (battle.hasHook('weishuSargonStackDuration')) dur = battle.emit('weishuSargonStackDuration', { playerId: pid, duration: dur }).duration;",
  ], [
    "    if (Number.isFinite(n) && n > skill.ammoLeft) skill.ammoLeft = n;",
    "    if (Number.isFinite(n) && n > skill.ammoLeft) skill.ammoLeft = n;\n" +
    "    if (battle.hasHook('weishuLateranoAmmo')) battle.emit('weishuLateranoAmmo', { playerId: pid, unit, skill });",
  ], [
    "        const amount = scale * m.s.atk;",
    "        let amount = scale * m.s.atk;\n" +
    "        if (battle.hasHook('weishuKnightPulse')) amount = battle.emit('weishuKnightPulse', { playerId: pid, blocker: m, amount }).amount;",
  ]],
  'server/sim/content/bonds/regulation.js': [[
    "    const dur = num(bb.base_time) + num(bb.time_per_stack) * L;",
    "    let dur = num(bb.base_time) + num(bb.time_per_stack) * L;\n" +
    "    if (battle.hasHook('weishuSargonStackDuration')) dur = battle.emit('weishuSargonStackDuration', { playerId: pid, duration: dur }).duration;",
  ], [
    "    const inside = new Set(covered());",
    "    const inside = new Set(covered());\n" +
    "    if (battle.hasHook('weishuSargonQuicksand')) slow = battle.emit('weishuSargonQuicksand', { playerId: pid, slow, covered: inside.size }).slow;",
  ], [
    "    const move = num(bb[`${speedKey}.move_speed`], -0.04);",
    "    const move = num(bb[`${speedKey}.move_speed`], -0.04);\n" +
    "    let moveMultiplier = Math.max(0, 1 + move * st.slow);\n" +
    "    if (battle.hasHook('weishuIberiaSlow')) moveMultiplier = battle.emit('weishuIberiaSlow', { playerId: pid, move: moveMultiplier }).move;",
  ], [
    "      mods: { moveMul: Math.max(0, 1 + move * st.slow) },",
    "      mods: { moveMul: moveMultiplier },",
  ], [
    "      const amount = num(bb.atk_scale, 0) * st.atk;",
    "      let amount = num(bb.atk_scale, 0) * st.atk;\n" +
    "      if (battle.hasHook('weishuIberiaDamage')) amount = battle.emit('weishuIberiaDamage', { playerId: pid, kind: 'splash', amount }).amount;",
  ], [
    "        battle.dealDamage({ source: who, target: t, amount: scale * st.atk, type: 'arts', tags: ['bond:iberia', 'dot', 'periodic'] });",
    "        let amount = scale * st.atk;\n" +
    "        if (battle.hasHook('weishuIberiaDamage')) amount = battle.emit('weishuIberiaDamage', { playerId: pid, kind: 'dot', amount }).amount;\n" +
    "        battle.dealDamage({ source: who, target: t, amount, type: 'arts', tags: ['bond:iberia', 'dot', 'periodic'] });",
  ]],
};
const files = {};
const pending = [];
for (const [name, anchors] of Object.entries(edits)) {
  const target = path.join(engine, name);
  const old = fs.readFileSync(target, 'utf8');
  if (prior?.files?.[name]) {
    assert.equal(digest(old), prior.files[name].after, 'Unexpected research patch edit in ' + name);
  }
  const ending = old.includes('\r\n') ? '\r\n' : '\n';
  let patched = old;
  for (const [from, to, migrateFrom] of anchors) {
    const applied = to.replaceAll('\n', ending);
    if (patched.includes(applied)) continue;
    const migration = [migrateFrom].flat().filter(Boolean).map(text => text.replaceAll('\n', ending))
      .find(text => patched.includes(text));
    const anchor = migration ?? from;
    assert.equal(patched.split(anchor).length - 1, 1, 'Research anchor mismatch in ' + name);
    patched = patched.replace(anchor, applied);
  }
  files[name] = { before: prior?.files?.[name]?.before ?? digest(old), after: digest(patched) };
  if (patched !== old) pending.push({ target, patched });
}
for (const { target, patched } of pending) fs.writeFileSync(target, patched);
if (prior?.module !== digest(source)) fs.writeFileSync(modulePath, source);
const manifest = { pin, schema: 'weishu.v59.research-evolutions/1', files, module: digest(source) };
if (pending.length || prior?.module !== manifest.module) {
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}
console.log(JSON.stringify({ pin, installedResearchRoutes: 22, approvedRoutesAdded: 0 }));
