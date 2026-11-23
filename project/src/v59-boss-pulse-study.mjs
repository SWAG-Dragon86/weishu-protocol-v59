import { BOSS_HIT_LIMIT } from '../Stronghold-Protocol/shared/constants.js';

export const pulseProfiles = Object.freeze({
  current:null,
  lower:Object.freeze({ base:30000, perLayer:125, cap:280000 }),
  upper:Object.freeze({ base:40000, perLayer:150, cap:280000 }),
});
export const pulseTag = 'custom:kjerag:eternal';

// Study instrumentation only. The native limiter and the original Battle inputs remain authoritative.
export function observeLeaderHits(battle, { profile = 'current', layers = null, collectPulses = false } = {}) {
  const limits = [], pulses = [];
  const config = pulseProfiles[profile];
  let current = null;
  const fx = battle.fx;
  battle.fx = function (kind, info) {
    if (kind === 'hitCap') {
      const note = { time:this.time, fieldId:this.fieldId, attemptedBeforeRounding:current?.submitted ?? null,
        resolvedCeil:info.n, cap:BOSS_HIT_LIMIT, tags:current?.tags ?? [], source:current?.source ?? null,
        target:current?.target ?? info.id, reason:'NATIVE_BOSS_HIT_LIMIT' };
      if (current) current.cancellation = note.reason;
      limits.push(note);
    }
    return fx.call(this, kind, info);
  };
  const damage = battle.dealDamage;
  battle.dealDamage = function (...args) {
    const object = args.length === 1, req = object ? args[0] : args[2];
    const target = object ? req?.target : args[1];
    if (!target?.isBoss) return damage.apply(this, args);
    const tags = Array.isArray(req?.tags) ? req.tags : [];
    const isPulse = tags.includes(pulseTag);
    const submitted = isPulse && config && Number.isFinite(layers)
      ? Math.min(config.cap, config.base + (layers - 200) * config.perLayer) : req?.amount;
    if (object && submitted !== req?.amount) args[0] = { ...req, amount:submitted };
    const prior = current;
    const source = object ? req?.source : args[0];
    current = { time:this.time, target:target.defId, source:source?.defId ?? null, tags,
      type:req?.type ?? null, raw:req?.amount ?? null, submitted:submitted ?? null };
    try {
      const hpRemoved = damage.apply(this, args);
      if (isPulse && collectPulses) pulses.push({ ...current, layers, hpRemoved });
      return hpRemoved;
    } finally { current = prior; }
  };
  return { profile, limits, pulses };
}
