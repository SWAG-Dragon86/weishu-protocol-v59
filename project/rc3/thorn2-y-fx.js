// Standalone alchemy units refresh their official reached effects from Battle.
export function thorn2Fx(wiring, kind, x, y, extra) {
  if (!wiring.ofx.active) return false;
  if (kind === 'thorn2BoundaryThrow') {
    const source = wiring.view(extra.id);
    if (!source || !(extra.duration > 0)) return false;
    wiring.skills._flyThrown({ id:extra.id, v:source }, { projectile:'projectile_chr_thorn2' },x,y);
    return true;
  }
  if (kind !== 'thorn2AlchemyNode') return false;
  const nodes = wiring.thorn2Nodes ??= new Map();
  const pt = wiring.skills._ground(x,y);
  const active = nodes.get(extra.key);
  const until = wiring.ofx.time + extra.duration;
  if (active?.handle.alive) {
    Object.assign(active.point,pt);
    active.until = until;
    return true;
  }
  const target = { ...pt, id:extra.key };
  const handle = wiring.playOn(extra.effect,target,{ loop:true, follow:true, important:true });
  if (!handle) return false;
  nodes.set(extra.key,{ handle, point:target, until });
  return true;
}

