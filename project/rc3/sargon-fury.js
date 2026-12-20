import { STATUS } from './buffs.js';
import { damageAttackType } from './attack.js';
import { bondLayers, bondState, isMember, onField } from './content/support/index.js';

const bondId = 'sargonShip';
const routeId = 'legacy_rule_020';
const speedKey = 'weishu:sargon:fury:speed';
const furyKey = 'weishu:sargon:fury:rage';

export function hasSargonFury(battle, player) {
  return Boolean(battle.data.raw.config?.weishuHumanPlaytest?.sargonFury &&
    (player.input?.weishuSargonFuryChosen || player.input?.weishuResearchRoutes?.some(route =>
      route.bondId === bondId && route.routeId === routeId)));
}

export function installSargonFury(battle) {
  const config = battle.data.raw.config?.weishuHumanPlaytest?.sargonFury;
  if (!config) return;
  const owners = new Set(battle.players.filter(player => hasSargonFury(battle, player)).map(player => player.playerId));
  if (!owners.size) return;
  const states = new Map();
  const eligible = unit => {
    if (unit?.kind !== 'op' || !onField(unit) || !owners.has(unit.ownerId) || !isMember(battle, unit, bondId)) return false;
    const bond = bondState(battle, unit.ownerId, bondId);
    return bond?.active && bond.count >= 6 && bondLayers(battle, unit.ownerId, bondId) >= 200;
  };
  function clear(unit) {
    if (!states.delete(unit)) return;
    battle.removeBuff(unit, speedKey);
    battle.removeBuff(unit, furyKey);
  }
  function sync(unit) {
    if (!eligible(unit)) { clear(unit); return null; }
    let state = states.get(unit);
    if (!state || state.deployment !== unit.deploySeq) {
      clear(unit);
      state = { deployment:unit.deploySeq, layers:null, points:0, until:0,
        sent:new Set(), received:new Set(), pending:false };
      states.set(unit, state);
    }
    const layers = bondLayers(battle, unit.ownerId, bondId);
    const changed = state.layers !== layers;
    if (changed) {
      state.layers = layers;
      battle.addBuff(unit, { key:speedKey, duration:Infinity, mods:{ aspd:config.aspdPerLayer * layers } });
    }
    if (state.until && state.until <= battle.time + 1e-9) {
      state.until = 0;
      battle.removeBuff(unit, furyKey);
    } else if (state.until && changed) {
      const buff = unit.findBuff(furyKey);
      if (buff) {
        buff.mods.atkPct = config.atkBase + config.atkPerLayer * layers;
        unit.markDirty();
      }
    }
    return state;
  }
  function charge(unit, state, amount, source) {
    if (state.until || state.pending) return;
    const overflow = Math.max(0,state.points + amount - config.threshold);
    state.points = Math.min(config.threshold, state.points + amount);
    battle.emit('weishuSargonFuryCharge', { unit, source, amount, points:state.points, overflow });
    if (state.points < config.threshold) return;
    state.pending = true;
    const start = () => {
      if (sync(unit) !== state) return;
      state.pending = false;
      state.points = 0;
      state.until = battle.time + config.duration;
      const resistance = STATUS.resist;
      battle.addBuff(unit, { ...resistance.buff, key:furyKey, status:'resist',
        data:{ value:resistance.valued }, duration:config.duration,
        onTick:ctx => {
          if (!unit.buffs.some(buff => buff.key !== furyKey && buff.status === 'resist' && buff.onTick)) {
            resistance.buff.onTick(ctx);
          }
        },
        mods:{ aspd:config.furyAspd, atkPct:config.atkBase + config.atkPerLayer * state.layers } });
      battle.emit('weishuSargonFuryStarted', { unit, until:state.until });
    };
    if (source === 'skill') start();
    // Damage from the triggering attack finishes resolving at its previous attributes.
    else battle.after(0,start);
  }
  battle.on('deploy', ({ unit }) => sync(unit));
  battle.on('death', ({ unit }) => clear(unit));
  battle.on('tick', () => {
    for (const unit of battle.allyUnits) if (owners.has(unit.ownerId) && unit.kind === 'op') sync(unit);
  });
  battle.on('weishuSkillCommitted', ({ unit, skill }) => {
    if (skill.kind === 'passive') return;
    const state = sync(unit);
    if (state) charge(unit, state, config.skill, 'skill');
  });
  battle.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
    if (!(hpRemoved > 0) || !source || source.side === target.side || !dmg ||
        ['ADDITION','BUFF'].includes(damageAttackType(dmg)) ||
        dmg.tags?.some(tag => tag === 'addition' || tag === 'periodic' || tag.startsWith('bond:'))) return;
    const attacking = source.side === 'ally';
    const unit = attacking ? source : target;
    const state = sync(unit);
    if (!state) return;
    if (attacking && state.until && ['phys','arts'].includes(dmg.type)) {
      const requested = hpRemoved * config.lifesteal;
      const restored = battle.heal({ source:unit, target:unit, amount:requested });
      if (battle.hasHook('weishuSargonFuryLifesteal')) {
        battle.emit('weishuSargonFuryLifesteal',{unit, requested, restored});
      }
    }
    if (!dmg.isAttack || !(dmg.attackId > 0)) return;
    const seen = attacking ? state.sent : state.received;
    if (seen.has(dmg.attackId)) return;
    seen.add(dmg.attackId);
    charge(unit, state, attacking ? config.attack : config.hit, attacking ? 'attack' : 'hit');
  });
  const previousView = battle.weishuResearchView;
  battle.weishuResearchView = () => ({ ...previousView?.(), sargonFury:[...states].map(([unit,state]) =>
    [unit.id, state.points, Math.max(0,state.until-battle.time),
      config.aspdPerLayer * state.layers + (state.until ? config.furyAspd : 0), unit.s.aspd]) });
}
