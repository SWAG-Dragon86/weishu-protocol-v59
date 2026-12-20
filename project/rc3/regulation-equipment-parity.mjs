// Rules the pinned equipment port approximated, where the current PRTS notes establish the behaviour.
export const regulationBattlePatches = [
  ["import { bodyInRange } from '../../body.js';",
    "import { bodyInRange } from '../../body.js';\nimport { RESIST_STATUSES } from '../../buffs.js';"],
  [`/** 晕眩 / 冻结 / 恐惧. \`flags.stun\` is also set by freeze, sleep and levitate, so a real stun is the stun buff. */
function hardControl(t) {
  if (!t) return false;
  const f = t.s && t.s.flags;
  if (f && (f.freeze || f.fear)) return true;
  const bs = t.buffs;
  if (!bs) return false;
  for (let i = 0; i < bs.length; i++) if ((bs[i].status ?? bs[i].key) === 'stun') return true;
  return false;
}
const RIOT = new Set(['stun', 'freeze', 'fear']);`,
    "const RIOT_TRANSFER = { stun:'stun', fear:'fear', attract:'attract', cold:'cold', freeze:'cold', palsy:'palsy', groundbind:'groundbind' };"],
  [`    const seen = new Set();
    S.every(0.25, () => {
      if (!onField(u)) return;
      for (const a of battle.allyUnits) {
        if (a.kind !== 'op' || a.ownerId !== u.ownerId || !onField(a) || seen.has(a.id)) continue;
        if (!inAttackRange(u, a) || !(a.hpRatio < thr)) continue;
        seen.add(a.id);
        battle.heal(u, a, a.s.maxHp * healR);
      }
    }, { immediate: true });`,
    `    const healed = battleStore(battle, 'items:firstAid', () => new WeakMap());
    if (!healed.has(u)) healed.set(u, new Set());
    const seen = healed.get(u);
    const tryHeal = a => {
      if (!onField(u) || a.kind !== 'op' || a.ownerId !== u.ownerId || !onField(a) || seen.has(a.id)) return;
      if (!(a.hp > 0 && a.hpRatio < thr) || !inAttackRange(u, a)) return;
      seen.add(a.id);
      battle.heal(u, a, a.s.maxHp * healR);
    };
    S.on('hpChanged', ({target,delta}) => { if (target && delta < 0) tryHeal(target); });
    S.every(0.25, () => { for (const ally of battle.allyUnits) tryHeal(ally); }, { immediate:true });`],
  [`    if (scale > 0 && scale !== 1) {
      u.skill.spCostMul *= scale;
      S.onDispose(() => { if (u.skill) u.skill.spCostMul /= scale; });
    }
    const raw = Math.floor(u.skill.baseSpCost * u.skill.spCostMul);
    if (minCost > 0 && raw < minCost) S.stat('spmin', { spCostFlat: minCost - raw });`,
    `    const watches = battleStore(battle, 'items:watch', () => new WeakMap());
    if (!watches.has(u)) watches.set(u,{ scales:new Map(), applied:1 });
    const state = watches.get(u);
    const floorKey = 'item:watch:floor';
    const refreshCost = () => {
      const strongest = Math.min(1,...state.scales.values());
      u.skill.spCostMul *= strongest / state.applied;
      state.applied = strongest;
      battle.removeBuff(u,floorKey);
      const cost = u.skill.spCost;
      if (state.scales.size && cost < minCost) passiveBuff(battle,u,floorKey,{spCostFlat:minCost-cost});
    };
    state.scales.set(S, scale > 0 ? scale : 1);
    refreshCost();
    S.onDispose(() => { state.scales.delete(S); if (u.skill) refreshCost(); });`],
  ['if (hardControl(c.target)) c.dmg.mul *= sc;',
    "if (c.target.buffs.some(buff => RESIST_STATUSES.has(buff.status ?? buff.key))) c.dmg.mul *= sc;"],
  [`      if (!RIOT.has(c.status) || !c.target || c.target.side !== 'enemy' || !onField(u) || !inAttackRange(u, c.target)) return;
      const d = Number(c.duration);
      if (!(d > 0) || d === Infinity) return;
      c.duration = d * (1 + extra);`,
    `      if (c.riotExtended || !RESIST_STATUSES.has(c.status) || !c.target || c.target.side !== 'enemy' ||
          !onField(u) || !inAttackRange(u, c.target)) return;
      const d = Number(c.duration);
      if (!(d > 0) || d === Infinity) return;
      c.riotExtended = true;
      c.duration = d * (1 + extra);`],
  [`      if (store.busy || !c.entered || !RIOT.has(c.status) || !c.target || c.target.side !== 'enemy') return;
      if (!onField(u) || !u.skill || !u.skill.active || !inAttackRange(u, c.target)) return;
      if (!chance(battle, pr)) return;
      const near = battle.enemiesInRadius(c.target.x, c.target.y, 1.5).filter((e) => e !== c.target && e.alive);
      const t = battle.rng.pick(near);
      if (!t) return;
      store.busy = true;
      try { battle.applyStatus(t, c.status, { duration: dur, source: u }); }`,
    `      const status = RIOT_TRANSFER[c.status];
      if (store.busy || c.riotRolled || !status || c.source !== u || c.target?.side !== 'enemy') return;
      if (!onField(u) || !u.skill?.active) return;
      c.riotRolled = true;
      if (!chance(battle, pr)) return;
      const near = battle.enemies.filter(e => e!==c.target && e.alive && e.deployed &&
        (e.x-c.target.x)**2 + (e.y-c.target.y)**2 <= 1);
      const t = battle.rng.pick(near);
      if (!t) return;
      store.busy = true;
      try { battle.applyStatus(t, status, { duration:dur, source:u, value:status==='palsy'?1:undefined,
        ...(status==='attract' ? {point:{x:u.x,y:u.y}} : {}) }); }`],
  [`    S.on('hit', (c) => {
      if (c.source !== u || !c.dmg || c.dmg.type === 'element' || isProc(c.dmg)) return;
      if (chance(battle, pr)) c.dmg.mul *= sc;
    });`,
    `    S.on('damageCalculate', (c) => {
      if (c.source !== u || !c.dmg || c.dmg.type === 'element' || isProc(c.dmg)) return;
      if (chance(battle, pr)) c.dmg.amount *= sc;
    });`],
  ["{ amount: u.s.atk * sc, type: 'arts', tags: procTags('bone') }",
    "{ amount: u.s.atk * sc, type: 'arts', attackType:'ADDITION', tags:procTags('bone') }"],
  [`      if (isProc(c.dmg)) return;
      battle.dealDamage(u, t, { amount: u.s.atk * sc, type: 'true', tags: procTags('pegasus') });`,
    `      if (isProc(c.dmg) || damageAttackType(c.dmg)==='ADDITION') return;
      battle.dealDamage(u,t,{ amount:u.s.atk*sc, type:'true', attackType:'ADDITION', tags:procTags('pegasus') });`],
];
