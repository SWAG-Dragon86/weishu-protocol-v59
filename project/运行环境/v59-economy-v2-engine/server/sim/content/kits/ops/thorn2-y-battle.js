import { COLS } from '../../../constants.js';
import { hypot } from '../../../detmath.js';
import { toLocal } from '../../../dir.js';
import { enemyStealthed } from '../../../targeting.js';
import { AURA_DUR, AURA_IV, isOp, mods, on } from '../shared/tier5.js';

const EDGE_OFFSET = 0.325;
const THROW_SPEED = 10;
const EPS = 1e-9;
const SEA_START_DELAY = 0.5;
const cross = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const point = a => ({ x:a.x, y:a.y });

export function forwardAlchemyTile(battle, unit) {
  let best = null;
  let farthest = 0;
  for (const key of unit.rangeKeys ?? []) {
    const row = Math.floor(key / COLS);
    const col = key % COLS;
    if (!battle.grid.inRect(row, col)) continue;
    const [side, forward] = toLocal(row - unit.tileR, col - unit.tileC, unit.dir);
    if (side !== 0 || forward <= farthest) continue;
    best = { x:col, y:row };
    farthest = forward;
  }
  return best;
}

/** The outside boundary excludes interior and redundant collinear anchors. */
export function seaBoundary(points) {
  const sorted = [...points].sort((a,b) => a.x - b.x || a.y - b.y)
    .filter((p,i,all) => i === 0 || p.x !== all[i-1].x || p.y !== all[i-1].y);
  if (sorted.length < 3) return sorted;
  function chain(ordered) {
    const side = [];
    for (const p of ordered) {
      while (side.length >= 2 && cross(side.at(-2), side.at(-1), p) <= EPS) side.pop();
      side.push(p);
    }
    return side.slice(0,-1);
  }
  return [...chain(sorted), ...chain(sorted.reverse())];
}

export function inSea(vertices, p) {
  if (!vertices.length) return false;
  const [a,b] = vertices;
  if (!b) return Math.abs(p.x - a.x) <= EPS && Math.abs(p.y - a.y) <= EPS;
  if (vertices.length === 2) {
    const length = hypot(b.x - a.x, b.y - a.y);
    const along = (p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y);
    return along >= -EPS && along <= length * length + EPS &&
      Math.abs(cross(a,b,p)) <= EDGE_OFFSET * length + EPS;
  }
  return vertices.every((v,i) => {
    const next = vertices[(i+1) % vertices.length];
    return cross(v,next,p) >= -EDGE_OFFSET * hypot(next.x - v.x, next.y - v.y) - EPS;
  });
}

function seaTiles(battle, vertices) {
  const { r0,r1,c0,c1 } = battle.rect;
  const tiles = [];
  for (let row=r0; row<=r1; row++) {
    for (let col=c0; col<=c1; col++) {
      if (inSea(vertices, { x:col,y:row })) tiles.push([row,col]);
    }
  }
  return tiles;
}

const closeToBoundary = (node, r, c) => node?.landed && Math.abs(node.x-c) <= 1 && Math.abs(node.y-r) <= 1;
const flightTime = (from,to) => hypot(from.x-to.x,from.y-to.y) / THROW_SPEED;

export function createThorn2Y({ bb, sid, vision, ramp, extend, straightRun }) {
  function deploy(battle, unit, state) {
    const tile = forwardAlchemyTile(battle, unit);
    if (!tile) return;
    const node = { ...tile, landed:false, id:++state.serial };
    state.boundary = node;
    const duration = flightTime(unit,node);
    battle.fx('thorn2BoundaryThrow', { ...tile, id:unit.id, duration });
    battle.after(duration, () => {
      if (state.boundary === node && on(unit)) node.landed = true;
    });
  }

  function castSea(battle, unit, attack) {
    const state = unit.mem.thorn2Y;
    const carriers = battle.alliesFor(unit,unit.ownerId).filter(isOp)
      .sort((a,b) => a.s.blockCnt-b.s.blockCnt || b.deploySeq-a.deploySeq || a.id-b.id)
      .slice(0,bb.max_target_token);
    const duration = bb.projectile_delay_time + extend(battle,unit);
    const nodes = carriers.map(carrier => ({ ...point(carrier), carrier, deployment:carrier.deploySeq,
      landing:battle.time + flightTime(unit,carrier) }));
    if (!nodes.length) return;
    state.seas.push({
      id:++state.serial, nodes, boundary:state.boundary, attack,
      start:battle.time + Math.max(...nodes.map(n => n.landing-battle.time)) + SEA_START_DELAY,
      expires:battle.time + duration + Math.max(...nodes.map(n => n.landing-battle.time)),
      next:null, lastVisual:null, tiles:[],
    });
  }

  function visionTick(battle, unit, state) {
    if (!on(unit)) return;
    const key = 'thorn2:vision';
    function apply(target, value, extra, r, c) {
      const doubled = closeToBoundary(state.boundary,r,c) || straightRun(battle,r,c) >= vision.cnt;
      const aspd = value + (doubled ? extra : 0);
      const present = target.findBuff(key);
      if (present?.source !== unit && Math.abs(present?.mods?.aspd ?? 0) > Math.abs(aspd)) return;
      battle.addBuff(target,{ key, duration:AURA_DUR, source:unit, mods:{ aspd } });
      state.buffed.add(target);
    }
    for (const a of battle.alliesFor(unit)) apply(a,vision.attack_speed_ally,vision.attack_speed_ally_extra,a.tileR,a.tileC);
    for (const e of battle.enemies) {
      if (e.alive && !e.hidden) apply(e,vision.attack_speed_enemy,vision.attack_speed_enemy_extra,Math.round(e.y),Math.round(e.x));
    }
  }

  function updateSea(battle, unit, sea, nodes, strongest, hits) {
    const time = battle.time;
    const points = [];
    for (const node of sea.nodes) {
      if (time + EPS < node.landing) continue;
      const a = node.carrier;
      if (on(a) && a.deploySeq === node.deployment) Object.assign(node,point(a));
      points.push(node);
      nodes.push({ ...point(node), id:'sea-'+sea.id+'-'+a.id, effect:'thorn2_skill_03_token' });
    }
    if (time + EPS < sea.start) return;
    if (sea.boundary?.landed) points.push(sea.boundary);
    const vertices = seaBoundary(points);
    const coords = vertices.map(v => [v.x,v.y]);
    const signature = JSON.stringify(coords);
    if (signature !== sea.lastVisual) {
      sea.tiles = seaTiles(battle,vertices);
      sea.lastVisual = signature;
    }
    battle.fx('thorn2SeaArea', { ...point(unit), id:unit.id, key:'thorn2:sea:'+unit.id+':'+sea.id,
      vertices:coords, tiles:sea.tiles, duration:Math.min(0.65,sea.expires-time) });

    const interval = bb.interval;
    const steps = Math.min(bb.max_stack_cnt,Math.floor((time-sea.start+EPS)/interval));
    const due = sea.next === null || time + EPS >= sea.next;
    if (due) sea.next = sea.start + (steps+1) * interval;
    for (const e of battle.enemies) {
      if (!e.alive || e.hidden || e.s.flags.untargetable || enemyStealthed(e)) continue;
      const blocker = e.blockedBy;
      if (!inSea(vertices,e) && !(on(blocker) && blocker.kind !== 'device' && inSea(vertices,blocker))) continue;
      strongest.set(e,Math.max(steps,strongest.get(e) ?? -1));
      if (due) hits.push({ target:e, amount:sea.attack * ramp(bb.atk_scale,bb.atk_scale_per_interval,bb.max_atk_scale,steps) });
    }
  }

  function install(battle, unit) {
    const state = unit.mem.thorn2Y = { serial:0, boundary:null, seas:[], buffed:new Set() };
    const boundaryEffect = 'thorn2_token_0'+sid.at(-1)+'_buff';
    battle.on('deploy', ({ unit:a,move }) => { if (a === unit && !move) deploy(battle,unit,state); }, { owner:unit });
    battle.on('death', ({ unit:a }) => {
      if (a !== unit) return;
      state.boundary = null;
      for (const target of state.buffed) {
        const present = target.findBuff('thorn2:vision');
        if (present?.source === unit) battle.removeBuff(target,present);
      }
      state.buffed.clear();
    }, { owner:unit });

    // The liquids already thrown outlive the operator, including on permanent withdrawal.
    battle.every(AURA_IV, (_,timer) => {
      state.seas = state.seas.filter(sea => sea.expires > battle.time + EPS);
      if (unit.removed && !state.seas.length) { timer.cancel(); return; }
      visionTick(battle,unit,state);
      const nodes = [];
      const special = new Set(state.seas.map(sea => sea.boundary).filter(node => node?.landed));
      if (state.boundary?.landed) special.add(state.boundary);
      for (const node of special) nodes.push({ ...point(node), id:'boundary-'+node.id, effect:boundaryEffect });
      const strongest = new Map();
      const hits = [];
      for (const sea of state.seas) updateSea(battle,unit,sea,nodes,strongest,hits);
      for (const node of nodes) {
        battle.fx('thorn2AlchemyNode',{ ...node, id:unit.id, key:'thorn2:node:'+unit.id+':'+node.id, duration:0.65 });
      }
      for (const [e,steps] of strongest) {
        battle.addBuff(e,{ key:'thorn2:sea', duration:AURA_DUR, source:unit, visible:true, mods:mods({
          atkPct:ramp(bb.atk,bb.atk_per_interval,bb.max_atk,steps),
          defPct:ramp(bb.def,bb.def_per_interval,bb.max_def,steps),
          resMul:1 + ramp(bb.magic_resistance,bb.magic_resistance_per_interval,bb.max_magic_resistance,steps),
        }) });
      }
      for (const { target,amount } of hits) {
        if (target.alive) battle.dealDamage({ source:null,credit:unit,target,amount,type:'arts',attackType:'BUFF',
          isSkill:true,tags:['skill','mySea','alchemy','dot'] });
      }
    });
  }
  return { castSea, install };
}

