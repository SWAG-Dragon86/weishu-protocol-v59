// This measurement attaches readers to the real Battle. It never changes damage or skill scheduling.
export function measureBattle(battle) {
  const counts = {};
  const hp = [];
  const casts = new Map();
  const active = new Map();
  const activeWindows = [];
  const layerReasons = {};
  const elementalGauge = {};
  const log = key => { counts[key] = (counts[key] ?? 0) + 1; };
  const actor = unit => unit?.ownerUnit ?? unit;
  const routeTags = tags => tags?.some(tag => typeof tag === 'string' &&
    (tag.startsWith('custom:evolution:') || tag.startsWith('custom:kjerag:')));
  const routeStack = [];
  let nestedExtra = 0, nativeRedistributions = 0, uncreditedEnemyHp = 0;
  const dealDamage = battle.dealDamage;
  battle.dealDamage = function (...args) {
    const tags = (args[2] ?? args[0])?.tags;
    if (!routeTags(tags)) return dealDamage.apply(this, args);
    const parent = routeStack.at(-1);
    if (parent) {
      // 圣杯 splits the existing hit, keeps the original tags and appends its own once.
      const split = !parent.includes('chalice') && tags.length === parent.length + 1 &&
        tags.at(-1) === 'chalice' && parent.every((tag, index) => tags[index] === tag);
      if (split) nativeRedistributions++;
      else nestedExtra++;
    }
    routeStack.push(tags);
    try { return dealDamage.apply(this, args); }
    finally { routeStack.pop(); }
  };
  const addBuff = battle.addBuff;
  battle.addBuff = function (target, spec) {
    const buff = addBuff.call(this, target, spec);
    if (buff && target.side === 'ally' && (spec.shield > 0 || spec.shieldHits > 0)) {
      log(`shield:${spec.key}`);
    }
    return buff;
  };
  const fx = battle.fx;
  battle.fx = function (kind, ...args) {
    if (kind === 'hitCap') log('bossHitCap');
    return fx.call(this, kind, ...args);
  };
  battle.on('skillStart', ({ unit, skill }) => {
    if (unit.side !== 'ally' || unit.kind !== 'op') return;
    const points = casts.get(unit.id) ?? [];
    points.push(battle.time);
    casts.set(unit.id, points);
    active.set(unit.id, battle.time);
    log(`skill:${skill.id}`);
  }, { priority:-1000 });
  function end(unit) {
    const start = active.get(unit.id);
    if (start === undefined) return;
    active.delete(unit.id);
    activeWindows.push([start, battle.time]);
  }
  battle.on('skillEnd', ({ unit }) => end(unit), { priority:-1000 });
  battle.on('deploy', ({ unit }) => { if (unit.side === 'ally') log(`deploy:${unit.kind}`); });
  battle.on('heal', ({ source }) => { if (source?.side === 'ally') log('heal'); });
  battle.on('statusApplied', ({ status, target, virtual }) => {
    if (target?.side !== 'enemy') return;
    log(`status:${status}`);
    if (virtual && target.isBoss) log(target.s.flags.stun ? 'virtualFreezeOtherStun' : 'virtualFreezeWithoutHardStun');
  });
  battle.on('layerGain', ({ bondId, reason }) => {
    const key = `${bondId}:${reason}`;
    layerReasons[key] = (layerReasons[key] ?? 0) + 1;
  }, { priority:-1000 });
  battle.on('modifierApplied', ({ target, dmg, kind, gaugeAdded }) => {
    if (kind !== 'elementDamage' || target?.side !== 'enemy' || !(gaugeAdded > 0)) return;
    const label = routeTags(dmg.tags) ? 'route' : 'other';
    const key = label + ':' + dmg.element;
    elementalGauge[key] = (elementalGauge[key] ?? 0) + gaugeAdded;
  });
  battle.on('elementBurst', ({ target, element }) => {
    if (target?.side === 'enemy') log('elementBurst:' + element);
  });
  battle.on('hpChanged', ({ target, source, credit, hpRemoved, dmg }) => {
    if (target?.side !== 'enemy' || !(hpRemoved > 0)) return;
    const unit = actor(credit ?? source);
    const tags = dmg?.tags ?? [];
    const route = Boolean(routeTags(tags));
    if (unit?.side !== 'ally' && !route) {
      uncreditedEnemyHp += hpRemoved;
      return;
    }
    // onStart HP changes occur before skillStart listeners run.
    const duringSkill = unit?.id != null && (active.has(unit.id) ||
      (unit.skill?.active && unit.skill.kind !== 'passive'));
    hp.push({ t:battle.time, amount:hpRemoved, id:unit?.id, type:dmg?.type ?? null,
      skill:Boolean(dmg?.isSkill), duringSkill, route, target:target.id });
    if (route) log('taggedRouteHit');
  }, { priority:-1000 });

  return () => {
    for (const id of active.keys()) end({ id });
    const elapsed = battle.time;
    const damage = hp.reduce((n, hit) => n + hit.amount, 0);
    const perType = {};
    let taggedSkillDamage = 0, activeDamage = 0, taggedRouteDamage = 0;
    let left = 0, burst = 0, windowDamage = 0;
    const burstSeconds = Math.min(5, elapsed);
    for (const [right, hit] of hp.entries()) {
      const kind = hit.type ?? 'other';
      perType[kind] = (perType[kind] ?? 0) + hit.amount;
      if (hit.skill) taggedSkillDamage += hit.amount;
      if (hit.duringSkill) activeDamage += hit.amount;
      if (hit.route) taggedRouteDamage += hit.amount;
      windowDamage += hit.amount;
      while (left < right && hit.t - hp[left].t >= burstSeconds) windowDamage -= hp[left++].amount;
      burst = Math.max(burst, windowDamage);
    }
    let covered = 0, last = 0;
    for (const [start, finish] of activeWindows.sort((a,b) => a[0] - b[0])) {
      covered += Math.max(0, finish - Math.max(start, last));
      last = Math.max(last, finish);
    }
    const cycles = [...casts.entries()].filter(([, points]) => points.length >= 2).map(([id, points]) => {
      const start = points[0], end = points.at(-1);
      const total = hp.filter(hit => hit.id === id && hit.t >= start && hit.t < end)
        .reduce((n, hit) => n + hit.amount, 0);
      return { unitId:id, completed:points.length - 1, seconds:end - start, damage:total };
    }).filter(row => row.seconds > 0);
    const cycleSeconds = cycles.reduce((n, row) => n + row.seconds, 0);
    return { elapsed, damage, dps:elapsed > 0 ? damage / elapsed : null, perType,
      skillTaggedDamage:taggedSkillDamage, skillWindowDamage:activeDamage, skillWindowSeconds:covered,
      skillDps:covered > 0 ? activeDamage / covered : null,
      burstSeconds, burstDps:burstSeconds > 0 ? burst / burstSeconds : null,
      cycleDps:cycleSeconds > 0 ? cycles.reduce((n, row) => n + row.damage, 0) / cycleSeconds : null, cycles,
      taggedRouteDamage, damageEvents:hp.length, hitTargets:new Set(hp.map(hit => hit.target)).size,
      nestedExtra, nativeRedistributions, uncreditedEnemyHp, errors:battle.errorCount, counts, layerReasons, elementalGauge };
  };
}
