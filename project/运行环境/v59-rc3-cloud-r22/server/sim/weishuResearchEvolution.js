import { anchorAdjustment } from './weishuRc3Curve.js';
// Opt-in candidates: V5.1 P09 Eternal (75000 at 300), V5.2 grid Shatter (65 at 300).
const eternal = 'legacy_rule_016';
const shatter = 'legacy_rule_017';
const devour = 'legacy_rule_022';
const sargonEndurance = 'legacy_rule_020';
const sargonQuicksand = 'legacy_rule_021';
const salvo = 'legacy_rule_012';
const champion = 'legacy_rule_026';
const knightOath = 'legacy_rule_027';
const kjerag = 'kjeragShip';
const egir = 'egirShip';
const sargon = 'sargonShip';
const laterano = 'lateranoShip';
const kazimierz = 'kazimierzShip';
const cannon = 'legacy_rule_019';
const country = 'legacy_rule_033';
// Research candidates. V5.0 defines both route identities but leaves these values undecided.
const cannonConfig = Object.freeze({ threshold: 100, charge: 20, chargePerLayer: 0.04, radius: 2 });
const countryConfig = Object.freeze({ duration: 10, radius: 2, aspd: 20, res: 10 });
const candidates = Object.freeze({
  [eternal]: Object.freeze({ bond: kjerag, base: 50000, perLayer: 250 }),
  [shatter]: Object.freeze({ bond: kjerag, base: 38, perLayer: 0.27 }),
  // Isolated scenario parameter: increase only the amounts already inherited from prey.
  [devour]: Object.freeze({ bond: egir, base: 0.10, perLayer: 0.0005 }),
  [sargonEndurance]: Object.freeze({ bond: sargon, base: 2, perLayer: 0.01 }),
  [sargonQuicksand]: Object.freeze({ bond: sargon, base: 0.04, perLayer: 0.0001 }),
  [salvo]: Object.freeze({ bond: laterano, base: 0.10, perLayer: 0.0005 }),
  [champion]: Object.freeze({ bond: kazimierz, base: 0.12, perLayer: 0.0004 }),
  [knightOath]: Object.freeze({ bond: kazimierz, base: 0.10, perLayer: 0.0003 }),
  legacy_rule_013: { bond: laterano, base: 0.15, perLayer: 0.0004 },
  legacy_rule_014: { bond: 'yanShip', base: 0.12, perLayer: 0.00035 },
  legacy_rule_015: { bond: 'yanShip', base: 0.15, perLayer: 0.0003 },
  legacy_rule_018: { bond: 'victoriaShip', base: 0.14, perLayer: 0.0004 },
  [cannon]: { bond: 'victoriaShip', base: 250, perLayer: 1.5 },
  legacy_rule_023: { bond: egir, base: 5, perLayer: 0.03 },
  legacy_rule_024: { bond: 'siracusaShip', base: 0.38, perLayer: 0.0005 },
  legacy_rule_025: { bond: 'siracusaShip', base: 0.22, perLayer: 0.0003 },
  legacy_rule_028: { bond: 'lethaniaShip', base: 0.45, perLayer: 0.0005 },
  legacy_rule_029: { bond: 'lethaniaShip', base: 0.16, perLayer: 0.0003 },
  legacy_rule_030: { bond: 'iberiaShip', base: 0.6, perLayer: 0.001 },
  legacy_rule_031: { bond: 'iberiaShip', base: 0.10, perLayer: 0.0003 },
  legacy_rule_032: { bond: 'ursusShip', base: 12, perLayer: 0.03 },
  [country]: { bond: 'ursusShip', base: 0.15, perLayer: 0.0004 },
});
export const researchRouteCoefficients = candidates;
export const researchRouteSettings = Object.freeze({ [cannon]:cannonConfig, [country]:countryConfig });
export const historicalOperatorCandidates = Object.freeze({
  degen:Object.freeze({ damagePerLayer:0.0005, finisherColdSeconds:1.5, aggregate:'max-active-member-layers' }),
  mizuki:Object.freeze({ baseSlow:0.2, slowPerLayer:0.00025, maximumSlow:0.75 }),
  silverash2:Object.freeze({ normalExtraLayers:1, eliteExtraLayers:2 }),
});
const isLeader = target => target?.alive && target.side === 'enemy' && target.isBoss;
const virtualFreeze = target => {
  const buff = target.findBuff('freeze');
  return buff?.flags?.virtualFreeze ? buff : null;
};

export function installResearchCards(battle, { frontOf, isMember }) {
  const isRosa = unit => unit?.def.raw?.weishuResearchCard && unit.def.charId === 'char_197_poca';
  const isEcho = unit => unit?.def.raw?.weishuResearchCard && (unit.def.charId === 'char_x_weishu_echo' || unit.def.raw.weishuRc1Echo);
  const layerSeen = new WeakMap();
  const castSeen = new WeakSet();
  const echoKey = 'custom:weishu:echo';
  const isRestored = (unit, key) => unit?.def.raw?.weishuHistoricalOperator === key;
  battle.on('layerGain', ctx => {
    if(battle.data.raw.config?.weishuTraitV12)return;
    const { source, tile } = ctx;
    if (source?.kind !== 'op' || source.ownerId !== ctx.playerId || !tile ||
        !['kjeragShip','skillfulShip'].some(id => isMember(battle, source, id))) return;
    const holder = battle.allyUnits.find(unit => {
      if (!isRestored(unit, 'silverash2') || unit === source || unit.ownerId !== ctx.playerId ||
          !unit.alive || !unit.deployed || unit.hidden) return false;
      const [row,col] = frontOf(unit.tileR, unit.tileC, unit.dir);
      return tile[0] === row && tile[1] === col;
    });
    if (!holder) return;
    const { normalExtraLayers, eliteExtraLayers } = historicalOperatorCandidates.silverash2;
    // Extend this settlement in place. A second addLayers call would repeat every listener.
    ctx.n += holder.def.golden ? eliteExtraLayers : normalExtraLayers;
  });
  battle.on('weishuMizukiSlow', ctx => {
    if (!isRestored(ctx.unit, 'mizuki')) return;
    const active = battle.getPlayer(ctx.unit.ownerId)?.bonds.egirShip;
    if (!active?.active || !Number.isFinite(active.layers)) return;
    const { baseSlow, slowPerLayer, maximumSlow } = historicalOperatorCandidates.mizuki;
    const slow = Math.min(maximumSlow, baseSlow + active.layers * slowPerLayer);
    ctx.moveMul = Math.min(ctx.moveMul, 1 - slow);
  });
  battle.on('hit', ({ source, target, dmg }) => {
    if (battle.data.raw.config?.weishuTraitV12 && isRestored(source,'degen') && source.mem.dgbFinale && dmg?.isSkill && isEnemy(target)) {
      battle.applyStatus(target,'cold',{source,duration:historicalOperatorCandidates.degen.finisherColdSeconds});
    }
    if (!isRestored(source, 'degen') || target?.side !== 'enemy' || dmg.type === 'element' || !isDirect(dmg)) return;
    const bonds = battle.getPlayer(source.ownerId)?.bonds;
    if (!bonds) return;
    const effective = Math.max(0, ...['kazimierzShip','kjeragShip'].map(id => bonds[id]?.active ? bonds[id].layers : 0)
      .filter(Number.isFinite));
    dmg.mul = (dmg.mul ?? 1) * (1 + effective * historicalOperatorCandidates.degen.damagePerLayer);
  });
  battle.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
    if (battle.data.raw.config?.weishuTraitV12 || !isRestored(source, 'degen') || !source.mem.dgbFinale || !dmg?.isSkill || !(hpRemoved > 0) || !isEnemy(target)) return;
    battle.applyStatus(target, 'cold', { source, duration:historicalOperatorCandidates.degen.finisherColdSeconds });
  });
  function updateEcho(unit) {
    const layers = battle.getPlayer(unit.ownerId)?.bonds.lethaniaShip?.layers ?? 0;
    if (layerSeen.get(unit) === layers && unit.findBuff(echoKey)) return;
    layerSeen.set(unit, layers);
    const factor = unit.def.golden ? 1.5 : 1;
    battle.addBuff(unit, { key:echoKey, refresh:'replace',
      mods:{ hpFlat:layers * 4 * factor, defFlat:layers * 0.8 * factor } });
  }
  battle.on('deploy', ({ unit }) => {
    if (!isEcho(unit)) return;
    updateEcho(unit);
    if (!unit.def.raw.weishuRc1Echo) return;
    if (unit.def.raw.module?.active) battle.addBuff(unit,{key:'rc1:bassline:module',mods:{dmgTakenMul:0.85}});
    battle.every(0.5, () => {
      if (!unit.alive || !unit.deployed) return;
      const adjacent=battle.allyUnits.some(ally=>ally!==unit && ally.kind==='op' && ally.alive && ally.deployed &&
        Math.max(Math.abs(ally.x-unit.x),Math.abs(ally.y-unit.y)) <= 1);
      battle.addBuff(unit,{key:'rc1:bassline:teaching', duration:0.75,mods:{resFlat:12+(adjacent?4:0)}});
    }, {owner:unit});
  });
  battle.on('tick', () => {
    for (const unit of battle.allyUnits) {
      if (unit.alive && unit.deployed && isEcho(unit)) updateEcho(unit);
    }
  });
  battle.on('skillStart', ({ unit, skill }) => {
    if (!skill.active || skill.kind === 'passive') return;
    if (isRosa(unit)) {
      // Native 早露 S3 picks Set<Unit> during onStart, before skillStart.
      const cast = unit.mem.pocaS3;
      if (!cast || castSeen.has(cast)) return;
      castSeen.add(cast);
      if (cast.links.size) {
        battle.addLayers(unit.ownerId, 'ursusShip', cast.links.size, 'weishu:poca:locks', { source:unit });
      }
    } else if (unit.def.raw.weishuRc1Echo && isEcho(unit)) {
      if (skill.id === 'skchr_baslin_1') return;
      const range = new Set();
      const width=battle.grid.cols;
      for (let r=unit.tileR-1;r<=unit.tileR+1;r++) for(let c=unit.tileC-1;c<=unit.tileC+1;c++) {
        if(battle.grid.inRect(r,c))range.add(r*width+c);
      }
      battle.addBuff(unit,{key:'rc1:bassline:heal-only',duration:skill.duration,flags:{disarm:true}});
      const heal = () => {
        const allies=battle.injuredAlliesInKeys([...range],unit,true);
        const target=allies.sort((a,b)=>a.hpRatio-b.hpRatio)[0];
        if(!target)return;
        battle.heal({source:unit,target,amount:unit.s.atk});
        battle.addBuff(target,{key:echoKey+':shield',refresh:'replace',duration:8,
          shield:unit.s.atk*skill.bb['attack@scale'],shieldType:'arts',source:unit});
        battle.fx('shield',{x:target.x,y:target.y,id:target.id,from:unit.id});
      };
      heal();
      battle.every(skill.bb.base_attack_time, (b,job)=>{
        if(!unit.alive || !skill.active) { job.cancel(); return; }
        heal();
      },{owner:unit});
    } else if (isEcho(unit)) {
      const target = battle.lowestHpAllyInRange(unit) ?? unit;
      battle.heal({ source:unit, target, amount:unit.s.atk * 1.5 });
      battle.addBuff(target, { key:echoKey + ':shield', refresh:'replace', duration:8,
        shield:unit.s.atk * (unit.def.golden ? 2 : 1.5), shieldType:'arts', source:unit, visible:true });
      battle.fx('shield', { x:target.x, y:target.y, id:target.id, from:unit.id });
    }
  });
}

export function installResearchEvolution(battle, isMember, itemRecord) {
  const routes = new Map();
  for (const player of battle.players) {
    const selections = player.input.weishuResearchRoutes;
    if (!Array.isArray(selections)) continue;
    const byBond = new Map();
    for (const selection of selections) {
      if (!selection || !Object.hasOwn(candidates, selection.routeId)) continue;
      const { bond } = candidates[selection.routeId];
      if (bond !== selection.bondId) continue;
      byBond.set(bond, byBond.has(bond) ? null : selection.routeId);
    }
    if (byBond.size) routes.set(player.playerId, byBond);
  }
  if (!routes.size) return;

  const activeRoute = (owner, bond) => routes.get(owner)?.get(bond);
  const stats = Object.create(null);
  battle.weishuResearchStats = stats;
  function eventsFor(owner, bond) {
    const route = activeRoute(owner, bond);
    const player = stats[owner] ??= Object.create(null);
    return player[route] ??= { openings: 0, refreshes: 0, damageHits: 0, damage: 0,
      devours: 0, stackCasts: 0, slowFields: 0, ammoCasts: 0, addedRounds: 0,
      champions: 0, guardTriggers: 0, oathPulses: 0 };
  }
  function coefficient(owner, bondId = kjerag) {
    const route = activeRoute(owner, bondId);
    const candidate = battle.data.raw.config?.weishuRC1?.routes?.[route] ?? (route === eternal && battle.flags.weishuEternalLeaderCurve
      ? battle.flags.weishuEternalLeaderCurve : candidates[route]);
    const bond = battle.getPlayer(owner)?.bonds[bondId];
    if (!candidate || !bond?.active || !Number.isFinite(bond.layers) || bond.layers < 200) return 0;
    const L = bond.layers, n = L - 200;
    const tail = candidate.tail;
    const segment = route === shatter ? candidate.rc2Slope200To300 : undefined;
    const amount = segment !== undefined ? candidate.base + Math.min(n,100) * segment + Math.max(n-100,0) * candidate.perLayer
      : tail && L > tail.afterLayer ? tail.valueAt3000 + tail.slopeAbove3000 * (L - tail.afterLayer)
      : candidate.base + n * candidate.perLayer + (candidate.quadratic ?? 0) * n * n;
    return Math.min(candidate.cap ?? Infinity, amount + anchorAdjustment(candidate, L, candidate.perLayer));
  }

  function routeNumber(owner, id, key, base) {
    const candidate=battle.data.raw.config?.weishuRC1?.routes?.[id]?.rc3?.[key];
    if(candidate==null)return base;
    const L=battle.getPlayer(owner)?.bonds[candidates[id].bond]?.layers ?? 200;
    return base+(candidate-base)*Math.min(1,Math.max(0,(L-200)/100));
  }
  if ([...routes.values()].some(player => player.get(egir) === devour)) {
    battle.on('weishuDevourInheritance', ({ playerId, mods }) => {
      if (activeRoute(playerId, egir) !== devour) return;
      const bonus = coefficient(playerId, egir);
      if (bonus <= 0 || (!Number.isFinite(mods.atkFinal) && !Number.isFinite(mods.hpFlat))) return;
      eventsFor(playerId, egir).devours++;
      if (Number.isFinite(mods.atkFinal)) mods.atkFinal *= 1 + bonus;
      if (Number.isFinite(mods.hpFlat)) mods.hpFlat *= 1 + bonus;
    });
  }
  if ([...routes.values()].some(player => player.get(sargon) === sargonEndurance)) {
    battle.on('weishuSargonStackDuration', ctx => {
      if (!(ctx.duration > 0) || activeRoute(ctx.playerId, sargon) !== sargonEndurance) return;
      const extraSeconds = coefficient(ctx.playerId, sargon);
      if (extraSeconds <= 0) return;
      ctx.duration += extraSeconds;
      eventsFor(ctx.playerId, sargon).stackCasts++;
    });
  }
  if ([...routes.values()].some(player => player.get(sargon) === sargonQuicksand)) {
    battle.on('weishuSargonQuicksand', ctx => {
      if (activeRoute(ctx.playerId, sargon) !== sargonQuicksand || !ctx.covered) return;
      const bonus = coefficient(ctx.playerId, sargon);
      if (bonus <= 0) return;
      ctx.slow += Math.min(Math.max(0, routeNumber(ctx.playerId, sargonQuicksand, 'slowCeiling', 0.95) - ctx.slow), bonus * (1 - ctx.slow));
      eventsFor(ctx.playerId, sargon).slowFields++;
    });
  }
  if ([...routes.values()].some(player => player.get(laterano) === salvo)) {
    const buffKey = 'custom:laterano:salvo';
    battle.on('weishuLateranoAmmo', ({ playerId, unit, skill }) => {
      if (activeRoute(playerId, laterano) !== salvo) return;
      const bonus = coefficient(playerId, laterano);
      if (bonus <= 0 || !skill.active || skill !== unit.skill) return;
      const additional = Math.floor(skill.ammoLeft * bonus + 1e-9);
      if (additional > 0) skill.addAmmo(additional);
      battle.addBuff(unit, { key: buffKey, duration: Infinity, refresh: 'replace',
        mods: { aspd: 10 + (bonus - candidates[salvo].base) * routeNumber(playerId, salvo, 'attackSpeedPerBonus', 100) } });
      const events = eventsFor(playerId, laterano);
      events.ammoCasts++;
      events.addedRounds += additional;
    });
    battle.on('skillEnd', ({ unit }) => {
      if (unit.findBuff(buffKey)) battle.removeBuff(unit, buffKey);
    });
  }
  const cannons = [];
  const countries = [];
  for (const [owner, byBond] of routes) {
    const scope = {
      owner,
      itemRecord,
      player: battle.getPlayer(owner),
      isMember: (unit, bond) => unit?.kind === 'op' && unit.side === 'ally' &&
        unit.ownerId === owner && isMember(battle, unit, bond),
      coefficient: bond => coefficient(owner, bond),
      record: (bond, name, amount = 1) => {
        const row = eventsFor(owner, bond);
        row[name] = (row[name] ?? 0) + amount;
      },
    };
    if (byBond.get('victoriaShip') === cannon) cannons.push(installCannon(battle, scope, 'victoriaShip'));
    if (byBond.get('ursusShip') === country) countries.push(scope);
    for (const [bond, id] of byBond) additionalRoutes[id]?.(battle, scope, bond);
    scope.number=(id,key,base)=>routeNumber(owner,id,key,base);
    if (byBond.get(kazimierz) === champion) {
      const buffKey = 'custom:kazimierz:champion';
      const opportunities = [];
      let reputation = 0, championUnit = null;
      function crown() {
        const bonus = coefficient(owner, kazimierz);
        if (bonus <= 0 || championUnit || reputation < 5) return;
        const next = [...opportunities].reverse().find(unit => unit.alive && unit.deployed);
        if (!next) return;
        opportunities.splice(opportunities.indexOf(next), 1);
        reputation -= 5;
        championUnit = next;
        eventsFor(owner, kazimierz).champions++;
        const finish = () => { championUnit = null; crown(); };
        battle.addBuff(next, { key: buffKey, duration: routeNumber(owner, champion, 'championSeconds', 6), refresh: 'replace',
          mods: { dmgDealtMul: 1 + bonus }, onExpire: finish });
      }
      battle.on('deploy', ({ unit, move }) => {
        if (move || unit.side !== 'ally' || unit.kind !== 'op') return;
        reputation++;
        if (unit.ownerId === owner && isMember(battle, unit, kazimierz)) {
          const index = opportunities.indexOf(unit);
          if (index >= 0) opportunities.splice(index, 1);
          opportunities.push(unit);
        }
        crown();
      });
      battle.on('death', ({ unit }) => {
        if (unit !== championUnit || (unit.alive && unit.deployed)) return;
        battle.removeBuff(unit, buffKey);
        championUnit = null;
        crown();
      });
      battle.on('tick', () => {
        if (!championUnit || (championUnit.alive && championUnit.deployed)) return;
        battle.removeBuff(championUnit, buffKey);
        championUnit = null;
        crown();
      });
    }
    if (byBond.get(kazimierz) === knightOath) {
      const pairs = new WeakMap();
      battle.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
        const blocker = target?.blockedBy;
        if (target?.side !== 'enemy' || source?.side !== 'ally' || source.kind !== 'op' ||
            !blocker?.alive || blocker.kind !== 'op' || blocker === source ||
            blocker.ownerId !== owner || source.ownerId !== owner ||
            !(hpRemoved > 0) || !isDirect(dmg) ||
            dmg.tags?.includes('bond:kazimierz') || !isMember(battle, blocker, kazimierz)) return;
        const bonus = coefficient(owner, kazimierz);
        if (bonus <= 0) return;
        pairs.set(blocker, target);
        eventsFor(owner, kazimierz).guardTriggers++;
        battle.addBuff(blocker, { key: 'custom:kazimierz:oath', duration: 3, refresh: 'replace', injury: ctx => {
          if (ctx.source === target && target.alive && target.blockedBy === blocker) {
            ctx.amount *= 1 - Math.min(0.6, bonus);
          }
        } });
      });
      battle.on('weishuKnightPulse', ctx => {
        if (ctx.playerId !== owner) return;
        const enemy = pairs.get(ctx.blocker);
        if (!enemy?.alive || enemy.blockedBy !== ctx.blocker ||
            !ctx.blocker.findBuff('custom:kazimierz:oath')) return;
        ctx.amount *= 1 + coefficient(owner, kazimierz);
        eventsFor(owner, kazimierz).oathPulses++;
      });
    }
  }
  const countryView = countries.length ? installCountry(battle, countries, 'ursusShip') : null;
  if (cannons.length || countryView) {
    battle.weishuResearchView = () => ({
      ...(cannons.length ? { cannons: cannons.map(view => view()) } : {}),
      ...(countryView ? { country: countryView() } : {}),
    });
  }
  if (![...routes.values()].some(player => player.get(kjerag))) return;

  const freezes = new WeakMap();
  const applyStatus = battle.applyStatus;
  battle.applyStatus = function (target, status, opts = {}) {
    const owner = opts.source?.side === 'ally' ? opts.source.ownerId
      : opts.source == null ? opts.weishuWindOwner : null;
    if ((status !== 'cold' && status !== 'freeze') || !isLeader(target) || !coefficient(owner) ||
        (target.s.flags.invulnerable && target.s.flags.untargetable)) {
      return applyStatus.call(this, target, status, opts);
    }

    const cold = target.findBuff('cold');
    const frozen = virtualFreeze(target);
    // Only a new freeze or a consecutive cold opens the virtual window. Preserve ordinary freeze.
    if ((!frozen && target.findBuff('freeze')) || (status === 'cold' && !cold && !frozen)) {
      return applyStatus.call(this, target, status, opts);
    }
    const old = frozen && freezes.get(target);
    if (old?.buff === frozen && old.owner !== owner) return false;
    let duration = opts.duration == null ? Infinity : Number(opts.duration);
    const change = this.emit('beforeStatus', {
      source: opts.source ?? null, target, status, duration, value: opts.value, cancel: false,
    });
    if (change.cancel || !target.alive) return false;
    duration = Number(change.duration);
    if (!(duration > 0)) return false;
    if (!opts.resistApplied) duration *= 1 - this.resistOf(target);
    if (!(duration > 0)) return false;
    duration = Math.max(duration, cold?.timeLeft ?? 0, frozen?.timeLeft ?? 0);
    if (cold) this.removeBuff(target, 'cold');
    const buff = this.addBuff(target, {
      key: 'freeze', status: 'freeze', duration, refresh: 'replace', visible: true,
      mods: { resFlat: -15 }, flags: { freeze: true, virtualFreeze: true }, source: opts.source ?? null,
    });
    if (!buff) return false;
    const credit = battle.data.raw.config?.weishuRC1
      ? creditedOperator(opts.source) ?? old?.credit ??
        battle.allyUnits.find(unit => unit.kind === 'op' && unit.ownerId === owner &&
          unit.alive && unit.deployed && isMember(battle, unit, kjerag))
      : null;
    freezes.set(target, { owner, buff, credit, nextPulse: old?.nextPulse ?? this.time + 1 });
    const events = eventsFor(owner, kjerag);
    if (frozen) events.refreshes++;
    else events.openings++;
    this.emit('statusApplied', {
      source: opts.source ?? null, target, status: 'freeze', duration, entered: !frozen, virtual: true,
    });
    return true;
  };

  let settling = false;
  function extraDamage(owner, target, amount, tag, credit = null) {
    settling = true;
    try {
      const dealt = battle.dealDamage({ source: null, credit, target, amount, type: 'true',
        tags: [tag], isAttack: false, isSkill: false, canDodge: false });
      if (dealt > 0) {
        const events = eventsFor(owner, kjerag);
        events.damageHits++;
        events.damage += dealt;
      }
    } finally {
      settling = false;
    }
  }
  battle.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
    if (settling || !isLeader(target) || source?.side !== 'ally' || !(hpRemoved > 0) ||
        !isDirect(dmg)) return;
    const owner = source.ownerId;
    if (activeRoute(owner, kjerag) !== shatter) return;
    const state = freezes.get(target);
    const amount = source.s.atk * coefficient(owner);
    if (state?.owner !== owner || virtualFreeze(target) !== state.buff || !(amount > 0)) return;
    freezes.delete(target);
    battle.removeBuff(target, 'freeze');
    extraDamage(owner, target, amount, 'custom:kjerag:break', source);
  });
  battle.on('tick', () => {
    for (const target of battle.enemies) {
      if (!isLeader(target)) continue;
      const state = freezes.get(target);
      if (!state || virtualFreeze(target) !== state.buff || activeRoute(state.owner, kjerag) !== eternal ||
          battle.time + 1e-7 < state.nextPulse) continue;
      state.nextPulse = battle.time + 1;
      const amount = coefficient(state.owner);
      if (amount > 0) extraDamage(state.owner, target, amount, 'custom:kjerag:eternal', state.credit ?? null);
    }
  });
}

import { burstLocked, elementIntake } from './attack/element.js';

const isDirect = dmg => Boolean((dmg?.isAttack || dmg?.isSkill) &&
  !dmg.tags?.some(tag => tag === 'dot' || tag === 'periodic' || tag === 'addition' ||
    String(tag).startsWith('custom:')));
const isEnemy = unit => unit?.alive && unit.side === 'enemy';
const openHp = unit => (unit.bossPool?.hp ?? unit.hp) > 0;
const creditedOperator = unit => unit?.kind === 'token' ? unit.ownerUnit : unit;
const nearby = (battle, target, radius) => battle.foesInRadius(target.x, target.y, radius)
  .filter(unit => unit !== target && isEnemy(unit) && openHp(unit));

function routeDamage(battle, scope, bond, credit, target, amount, type, category, element) {
  if (!isEnemy(target) || !openHp(target) || !(amount > 0)) return 0;
  const damage = battle.dealDamage({ source: null, credit, target, amount, type, ...(element ? { element } : {}),
    canDodge: false, tags: [`custom:evolution:${category}`, 'addition'] });
  if (damage > 0) {
    scope.record(bond, 'damage', damage);
    scope.record(bond, 'damageHits');
  }
  return damage;
}

function installCannon(battle, scope, bond) {
  const { threshold, charge: baseCharge, chargePerLayer, radius } = cannonConfig;
  let charge = 0;
  let shots = 0;
  let credit = null;
  function fire(target) {
    const damage = scope.coefficient(bond);
    if (!damage || charge + 1e-9 < threshold) return;
    const hits = battle.foesInRadius(target.x, target.y, radius, true).filter(openHp);
    if (!hits.length) return;
    while (charge + 1e-9 >= threshold) {
      charge = Math.max(0, charge - threshold);
      shots++;
      scope.record(bond, 'cannonShots');
      battle.fx('explosion', { x: target.x, y: target.y, radius });
      for (const foe of hits) routeDamage(battle, scope, bond, credit, foe, damage, 'phys', 'cannon');
      if (!hits.some(foe => isEnemy(foe) && openHp(foe))) break;
    }
  }
  battle.on('attack', ({ attacker, targets }) => {
    if (!scope.coefficient(bond) || attacker?.kind !== 'op' || attacker.side !== 'ally' ||
        !attacker.items?.some(id => scope.itemRecord(id)?.itemType === 'EQUIP')) return;
    const target = targets?.find(unit => unit?.side === 'enemy');
    if (!target) return;
    const layers = scope.player.bonds[bond].layers;
    const gain = baseCharge + (layers - 200) * chargePerLayer;
    charge += gain;
    credit = attacker;
    scope.record(bond, 'chargeEvents');
    scope.record(bond, 'chargeEarned', gain);
    // Each attack event represents a volley. The cannon only emits damage events.
    fire(target);
  });
  battle.on('enemySpawn', ({ enemy }) => fire(enemy));
  return () => ({ playerId: scope.owner, charge, threshold, shots });
}

function distanceSquared(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function installCountry(battle, owners, bond) {
  const byOwner = new Map(owners.map(scope => [scope.owner, scope]));
  const { duration, radius, aspd, res } = countryConfig;
  const key = 'custom:ursus:country';
  let zone = null;
  let affected = new Set();
  let previousBonus = 0;

  function findCarrier(scope, fallback, excluding = null) {
    const enemies = battle.enemies.filter(foe => foe.alive && foe.deployed && !foe.hidden);
    if (!enemies.length && fallback) enemies.push(fallback);
    let carrier = null;
    let best = Infinity;
    for (const unit of battle.allyUnits) {
      if (unit === excluding || !unit.alive || !unit.deployed || !scope.isMember(unit, bond)) continue;
      for (const foe of enemies) {
        const distance = distanceSquared(unit, foe);
        if (distance < best || (distance === best && carrier && unit.id < carrier.id)) {
          carrier = unit;
          best = distance;
        }
      }
    }
    return carrier;
  }

  function sync() {
    if (zone?.expires <= battle.time) zone = null;
    if (zone?.carrier) {
      const unit = zone.carrier;
      zone.x = unit.x;
      zone.y = unit.y;
      if (!unit.alive || !unit.deployed) zone.carrier = null;
    }
    const bonus = zone?.scope.coefficient(bond) ?? 0;
    const current = new Set(bonus ? battle.enemiesInRadius(zone.x, zone.y, radius, true) : []);
    for (const unit of affected) {
      if (!current.has(unit)) battle.removeBuff(unit, key);
    }
    for (const unit of current) {
      if (affected.has(unit) && previousBonus === bonus) continue;
      battle.addBuff(unit, { key, refresh: 'replace', mods: {
        aspd: -aspd * (1 + bonus), defPct: -Math.min(0.8, bonus), resFlat: -res * (1 + bonus),
      } });
    }
    affected = current;
    previousBonus = bonus;
    return bonus;
  }

  battle.on('skillStart', ({ unit, skill }) => {
    const scope = byOwner.get(unit.ownerId);
    if (!scope?.coefficient(bond) || !scope.isMember(unit, bond) || !skill.active || skill.kind === 'passive') return;
    const carrier = findCarrier(scope, unit);
    if (!carrier) return;
    scope.record(bond, zone?.expires > battle.time ? 'countryRefreshes' : 'countryStarts');
    zone = { scope, carrier, x: carrier.x, y: carrier.y, expires: battle.time + duration };
    sync();
  });
  battle.on('enemyLeak', ({ enemy }) => {
    if (!zone || zone.expires <= battle.time || !zone.scope.coefficient(bond)) return;
    const carrier = findCarrier(zone.scope, enemy, zone.carrier);
    if (!carrier) return;
    zone.carrier = carrier;
    zone.scope.record(bond, 'countryTransfers');
    sync();
  });
  battle.on('tick', sync);
  battle.on('death', ({ unit }) => { if (unit === zone?.carrier) sync(); });
  battle.on('hit', ({ source, target, dmg }) => {
    if (!zone || !isEnemy(target) || !zone.scope.isMember(source, bond)) return;
    const bonus = sync();
    if (bonus && affected.has(target)) {
      dmg.mul = (dmg.mul ?? 1) * (1 + bonus);
      zone.scope.record(bond, 'countryBoostedHits');
    }
  });
  return () => zone?.expires > battle.time ? {
    playerId: zone.scope.owner, carrierId: zone.carrier?.id ?? null,
    x: zone.carrier?.x ?? zone.x, y: zone.carrier?.y ?? zone.y, remaining: zone.expires - battle.time,
  } : null;
}

const additionalRoutes = {
  legacy_rule_013(battle, scope, bond) {
    const key = 'custom:laterano:overrule';
    battle.on('weishuSkillCommitted', ({ unit, skill }) => {
      const value = scope.coefficient(bond);
      if (!value || !scope.isMember(unit, bond) || !skill.active || skill.kind === 'passive') return;
      const penetration = Math.min(0.9, value);
      battle.addBuff(unit, { key, duration: skill.isTimed ? Infinity : scope.number('legacy_rule_013', 'instantSeconds', 2),
        mods: { defIgnorePct: penetration, resIgnorePct: penetration, defPct: -0.15, resFlat: -10 } });
      scope.record(bond, 'casts');
    });
    battle.on('skillEnd', ({ unit, skill }) => {
      if (skill.isTimed && scope.isMember(unit, bond)) battle.removeBuff(unit, key);
    });
    battle.on('death', ({ unit }) => {
      if (scope.isMember(unit, bond)) battle.removeBuff(unit, key);
    });
  },

  legacy_rule_014(battle, scope, bond) {
    const rc1 = battle.data.raw.config?.weishuRC1?.routes?.legacy_rule_014;
    const corrected = rc1?.cooldownConversionRatio !== undefined;
    if (rc1?.extras) {
      const ember = new WeakMap();
      const fragility = rc1.extras.cooldownElementalFragilityPct / 100;
      battle.on('hit', event => {
        const end = ember.get(event.target);
        if (end != null && event.dmg.type === 'elemental' && battle.time <= end &&
            scope.coefficient(bond)) event.dmg.mul *= 1 + fragility;
      });
      battle.on('elementBurst', ({ source, credit, target, element }) => {
        const actor = credit ?? source;
        if (element !== 'burn' || !scope.coefficient(bond) || !scope.isMember(actor, bond) || !isEnemy(target)) return;
        if ((ember.get(target) ?? -1) >= battle.time) return;
        const duration = rc1.extras.emberDurationSec;
        const end = battle.time + duration;
        ember.set(target,end);
        battle.every(1, (b, job) => {
          if (!target.alive || battle.time > end + 1e-7) {
            if (ember.get(target) === end) ember.delete(target);
            job.cancel();
            return;
          }
          if (scope.coefficient(bond)) {
            const layers = scope.player.bonds[bond].layers;
            const base = rc1.emberBase ?? rc1.extras.rc2EmberBase ?? 8000;
            routeDamage(battle, scope, bond, actor, target, base + 5 * (layers - 200),
              corrected ? 'elemental' : 'true', 'rc1-ember', corrected ? 'burn' : undefined);
            scope.record(bond,'emberTicks');
          }
        }, { owner:target });
      });
    }
    battle.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
      const value = scope.coefficient(bond);
      if (!value || !scope.isMember(source, bond) || !isEnemy(target) || !openHp(target) ||
          !(hpRemoved > 0) || !isDirect(dmg)) return;
      const attempt = source.s.atk * value;
      const locked = corrected && burstLocked(target);
      const remaining = corrected ? Math.max(0, target.gaugeMax - target.elem.burn) : 0;
      const gauge = locked ? 0 : battle.dealElementDamage({ source:null, credit:source, target, element:'burn',
        amount:attempt, tags:['custom:evolution:scorch'] });
      if (corrected) {
        const converted = locked ? attempt * elementIntake(target) :
          burstLocked(target) ? Math.max(0, gauge - remaining) : 0;
        routeDamage(battle, scope, bond, source, target, converted * (rc1.cooldownConversionRatio + anchorAdjustment({
          rc3: { anchorDelta: (rc1.rc3?.cooldownConversionRatio ?? rc1.cooldownConversionRatio) - rc1.cooldownConversionRatio },
        }, scope.player.bonds[bond].layers, 0)),
          'elemental', 'rc1-scorch', 'burn');
      } else
      if (rc1?.extras && gauge > 0 && target.alive && openHp(target)) {
        const levels=Object.keys(rc1.extras.directHitElementalToHpConversion).map(Number).sort((a,b)=>a-b);
        const values=rc1.extras.directHitElementalToHpConversion;
        const L=scope.player.bonds[bond].layers;
        const upper=levels.find(n=>n>=L) ?? levels.at(-1);
        const lower=levels[levels.indexOf(upper)-1] ?? upper;
        const ratio=lower===upper || L>=upper?values[upper]:values[lower]+(L-lower)*(values[upper]-values[lower])/(upper-lower);
        routeDamage(battle,scope,bond,source,target,gauge*ratio,'elemental','rc1-scorch');
      }
      scope.record(bond, 'burnAttempts');
    });
  },

  legacy_rule_015(battle, scope, bond) {
    const chosen = scope.player.input.weishuResearchRoutes.find(route => route?.routeId === 'legacy_rule_015');
    const blessing = chosen?.blessing;
    if (!['martial', 'forge', 'harvest'].includes(blessing)) return;
    const key = 'custom:yan:blessing';
    function apply(unit, yanyou = false) {
      const value = scope.coefficient(bond);
      if (!value || (!yanyou && !scope.isMember(unit, bond))) return;
      const nine = (chosen.members ?? scope.player.bonds[bond].count) >= 9;
      const mods = blessing === 'martial' ? { dmgDealtMul: 1 + value, ...(nine ? { aspd: value * 80 } : {}) }
        : blessing === 'forge' ? {
          defPct: value * (yanyou || unit.items?.length ? 1 : 0.45),
          ...(nine ? { dmgTakenMul: 1 - Math.min(0.55, value * 0.6) } : {}),
        } : { hpRegenRatio: value * (nine ? 0.12 : 0.06), ...(nine ? { resFlat: value * 16 } : {}) };
      battle.addBuff(unit, { key, mods, refresh: 'replace' });
      scope.record(bond, 'blessed');
    }
    battle.on('deploy', ({ unit }) => apply(unit));
    battle.on('weishuYanyou', ({ playerId, unit }) => { if (playerId === scope.owner) apply(unit, true); });
  },

  legacy_rule_018(battle, scope, bond) {
    const key = 'custom:victoria:advanced-gear';
    function apply(unit) {
      const value = scope.coefficient(bond);
      if (!value || !scope.isMember(unit, bond)) return;
      const equipped = unit.items?.some(id => scope.itemRecord(id)?.isGolden);
      if (equipped) {
        battle.addBuff(unit, { key, refresh: 'replace', mods: { dmgDealtMul: 1 + value } });
        scope.record(bond, 'advancedEquipmentBattlers');
      }
    }
    battle.on('deploy', ({ unit }) => apply(unit));
  },

  legacy_rule_023(battle, scope, bond) {
    const initial = new Map((scope.player.input.weishuGrowth ?? []).filter(row =>
      Number.isInteger(row.uid) && ['atk','hp','def'].every(k => Number.isFinite(row[k]) && row[k] >= 0))
      .map(row => [row.uid, row]));
    const dealt = new WeakMap();
    const settled = new WeakSet();
    const gains = new Map();
    (battle.weishuGrowth ??= new Map()).set(scope.owner, gains);
    const key = 'custom:egir:growth';
    function apply(unit) {
      if (!scope.isMember(unit, bond) || !unit.alive) return;
      const seed = initial.get(unit.uid);
      const earned = gains.get(unit.uid);
      if (!seed && !earned) return;
      const sum = stat => (seed?.[stat] ?? 0) + (earned?.[stat] ?? 0);
      const before = unit.s.maxHp;
      battle.addBuff(unit, { key, refresh: 'replace', mods: { atkFlat:sum('atk'), hpFlat:sum('hp'), defFlat:sum('def') } });
      unit.hp = Math.min(unit.s.maxHp, unit.hp + Math.max(0, unit.s.maxHp - before));
    }
    battle.on('deploy', ({ unit }) => apply(unit));
    battle.on('hpChanged', ({ target, credit, hpRemoved }) => {
      const actor = creditedOperator(credit);
      if (!isEnemy(target) || hpRemoved <= 0 || !scope.isMember(actor, bond) || !Number.isInteger(actor.uid)) return;
      const participants = dealt.get(target) ?? new Set();
      participants.add(actor);
      dealt.set(target, participants);
    });
    battle.on('death', ({ unit, reason }) => {
      if (reason !== 'killed' || unit.side !== 'enemy' || (!unit.counted && !unit.isBoss) || settled.has(unit)) return;
      const value = scope.coefficient(bond);
      if (!value) return;
      settled.add(unit);
      const rank = unit.isBoss || unit.def.rank === 'BOSS' ? 5 : unit.def.rank === 'ELITE' ? 2 : 1;
      for (const actor of dealt.get(unit) ?? []) {
        const uid = actor.uid;
        const row = gains.get(uid) ?? { uid, atk:0, hp:0, def:0 };
        row.atk += value * rank;
        row.hp += value * rank * 4;
        row.def += value * rank * 0.75;
        gains.set(uid, row);
        scope.record(bond, 'growthCredits');
        apply(actor);
      }
    });
  },

  legacy_rule_024(battle, scope, bond) {
    const hidden = new WeakSet();
    const progress = new WeakMap();
    const key = 'custom:siracusa:ambush';
    function hide(unit) {
      if (!unit?.alive || !unit.deployed) return;
      hidden.add(unit);
      battle.addBuff(unit, { key, duration: 5, flags: { stealth: true }, status: 'stealth',
        onExpire: () => hidden.delete(unit), onRemove: () => hidden.delete(unit) });
    }
    battle.on('death', ({ unit, reason, killer }) => {
      const actor = creditedOperator(killer);
      if (reason === 'killed' && unit.side === 'enemy' && unit.counted && scope.isMember(actor, bond)) hide(actor);
    });
    battle.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
      const value = scope.coefficient(bond);
      if (!value || !scope.isMember(source, bond) || !isEnemy(target) || !(hpRemoved > 0) || !isDirect(dmg)) return;
      if (hidden.has(source)) {
        battle.removeBuff(source, key);
        routeDamage(battle, scope, bond, source, target, source.s.atk * value, 'true', 'ambush');
        for (const enemy of nearby(battle, target, 1.2)) {
          routeDamage(battle, scope, bond, source, enemy, source.s.atk * value * 0.45, 'true', 'ambush');
        }
        scope.record(bond, 'ambushes');
        return;
      }
      if (!target.isBoss) return;
      const hits = (progress.get(source) ?? 0) + 1;
      progress.set(source, hits === 4 ? 0 : hits);
      if (hits === 4) hide(source);
    });
  },

  legacy_rule_025(battle, scope, bond) {
    const debt = new WeakMap();
    const statuses = ['stun','cold','freeze','fear','attract','groundbind','slow','bind','palsy'];
    battle.on('hpChanged', ({ target, credit, dmg, hpRemoved }) => {
      const actor = creditedOperator(credit);
      const value = scope.coefficient(bond);
      if (!value || !scope.isMember(actor, bond) || !isEnemy(target) || !openHp(target) ||
          (!target.counted && !target.isBoss) || !(hpRemoved > 0) ||
          dmg?.tags?.some(tag => String(tag).startsWith('custom:')) ||
          !statuses.some(key => target.s.flags[key] || target.findBuff(key))) return;
      // A native form change may retain the Unit object. Its previous form owes no debt.
      const previous = debt.get(target);
      const form = target.form ?? target.defId;
      const amount = hpRemoved + (previous?.form === form ? previous.amount : 0);
      const threshold = Math.max(1, target.s.maxHp * (target.isBoss ? 0.008 : 0.12));
      debt.set(target, { form, amount: amount >= threshold ? 0 : amount });
      if (amount >= threshold) routeDamage(battle, scope, bond, actor, target, threshold * value, 'true', 'blood-debt');
    });
  },

  legacy_rule_028(battle, scope, bond) {
    const discord = new WeakMap();
    function mark(target, actor) {
      const old = discord.get(target);
      discord.set(target, { count: Math.min(4, (old?.count ?? 0) + 1), actor: actor ?? old?.actor });
    }
    battle.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
      if (scope.isMember(source, bond) && isEnemy(target) && hpRemoved > 0 && isDirect(dmg)) mark(target, source);
    });
    battle.on('skillStart', ({ unit }) => {
      if (isEnemy(unit) && discord.has(unit)) mark(unit);
    });
    battle.on('weishuEnemyAttack', ({ attacker }) => {
      const st = discord.get(attacker);
      const value = scope.coefficient(bond);
      if (!value || !isEnemy(attacker) || !st?.actor) return;
      if (st.count < 4) { mark(attacker); return; }
      discord.delete(attacker);
      battle.addBuff(attacker, { key: `custom:lethania:discord:${scope.owner}`, duration: 4,
        mods: { atkPct: -Math.min(0.6, value * 0.35) } });
      routeDamage(battle, scope, bond, st.actor, attacker, st.actor.s.atk * value, 'arts', 'discord');
      for (const enemy of nearby(battle, attacker, 1.5)) {
        routeDamage(battle, scope, bond, st.actor, enemy, st.actor.s.atk * value * 0.4, 'arts', 'discord');
      }
      scope.record(bond, 'discords');
    });
  },

  legacy_rule_029(battle, scope, bond) {
    const key = 'custom:lethania:variation';
    let stage = 0;
    const apply = unit => {
      if (!scope.isMember(unit, bond)) return;
      const value = scope.coefficient(bond);
      if (!value) return;
      const mods = stage === 0 ? { dmgDealtMul: 1 + value }
        : stage === 1 ? { dmgTakenMul: 1 - Math.min(0.55, value * 0.5) }
          : { dmgDealtMul: 1 + value * 2, aspd: Math.min(100, value * 80) };
      battle.addBuff(unit, { key, refresh: 'replace', mods });
    };
    const sync = () => battle.allyUnits.forEach(apply);
    battle.on('deploy', ({ unit }) => apply(unit));
    battle.on('skillStart', ({ unit }) => {
      if (stage === 2 || !scope.isMember(unit, bond) || !scope.coefficient(bond)) return;
      stage++;
      sync();
      scope.record(bond, 'variations');
      if (stage === 2) battle.after(6, () => { stage = 0; sync(); });
    });
  },

  legacy_rule_030(battle, scope, bond) {
    const tracking = new WeakMap();
    battle.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
      const actor = creditedOperator(source);
      const value = scope.coefficient(bond);
      if (!value || !scope.isMember(actor, bond) || !isEnemy(target) || !openHp(target) ||
          !(hpRemoved > 0) || !isDirect(dmg)) return;
      const old = tracking.get(target);
      const now = battle.time;
      const st = old && old.last + 2 >= now ? old : { hits: 0, start: now, last: now, spent: false };
      if (st.spent) return;
      st.hits++;
      st.last = now;
      tracking.set(target, st);
      if (st.hits < 4 || now - st.start < 2 || target.hp > 0.35 * target.s.maxHp && !target.isBoss) return;
      st.spent = true;
      routeDamage(battle, scope, bond, actor, target, actor.s.atk * value, 'arts', 'tide-hunt');
      scope.record(bond, 'weakPointFinishes');
    });
  },

  legacy_rule_031(battle, scope, bond) {
    battle.on('weishuIberiaDamage', ctx => {
      const value = scope.coefficient(bond);
      if (ctx.playerId !== scope.owner || !value) return;
      ctx.amount *= 1 + value;
      scope.record(bond, ctx.kind === 'dot' ? 'dotTicks' : 'splashCasts');
    });
    battle.on('weishuIberiaSlow', ctx => {
      if (ctx.playerId === scope.owner) ctx.move *= 1 - Math.min(0.45, scope.coefficient(bond));
    });
  },

  legacy_rule_032(battle, scope, bond) {
    let merit = 0;
    const apply = unit => {
      const value = scope.coefficient(bond);
      if (!value || !merit || !scope.isMember(unit, bond) || !unit.alive) return;
      battle.addBuff(unit, { key: 'custom:ursus:merit', refresh: 'replace',
        mods: { atkFlat: value * merit, defFlat: value * merit * 0.5 } });
    };
    battle.on('deploy', ({ unit }) => apply(unit));
    battle.on('death', ({ unit, reason, killer }) => {
      if (reason !== 'killed' || unit.side !== 'enemy' || (!unit.counted && !unit.isBoss) ||
          !scope.isMember(creditedOperator(killer), bond)) return;
      merit++;
      scope.record(bond, 'merit');
      battle.allyUnits.forEach(apply);
    });
  },
};
