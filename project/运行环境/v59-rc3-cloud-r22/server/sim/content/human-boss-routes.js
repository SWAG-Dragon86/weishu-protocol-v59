import { planLeg } from '../ai.js';
import { TICK } from '../constants.js';
import { straightClear } from '../grid.js';

const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const nearest = (tiles,point) => tiles.reduce((best,tile) =>
  !best || distance(tile,point)<distance(best,point) ? tile : best,null);

// A spring's five-second pursuit still follows its moving gun, including across a new turn in the lane.
// Use the live grid for ground movement, keeping the chase's original speed and duration.
export function chaseGroundTarget(battle, enemy, target, distance, stepToward) {
  if (enemy.motion==='FLY') return stepToward(enemy,target.x,target.y,distance);
  const grid=battle.grid;
  const start=[Math.round(enemy.y),Math.round(enemy.x)];
  const end=[Math.round(target.y),Math.round(target.x)];
  if (!grid.groundPassable(...start)||!grid.groundPassable(...end)) return false;
  const path=grid.waypoints(...start,...end);
  if (!path) return false;
  const next=path[1]??path[0];
  const point={x:next[1],y:next[0]};
  if (!straightClear(grid,enemy.x,enemy.y,point)) return stepToward(enemy,start[1],start[0],distance);
  if (path.length<=1) return stepToward(enemy,target.x,target.y,distance);
  return stepToward(enemy,point.x,point.y,distance);
}

export function installLeaderCircuit(battle,enemy,rawRoute) {
  if (!battle.data.raw.config?.weishuHumanPlaytest ||
      (battle.kind!=='boss' && battle.kind!=='hidden') || !enemy.isBoss ||
      enemy.s.flags.noMove || !(enemy.s.moveSpeed>0) ||
      !rawRoute?.steps?.some(step=>step.t==='patrol')) return false;

  const route=enemy.route;
  const last=route.legs.at(-1);
  const first=route.legs.find(leg=>leg.t==='move');
  if (!last?.final || !first) return false;
  // Several templates repeat the same patrol checkpoints. Keep one circuit.
  const lap=[];
  for(const leg of route.legs.slice(0,-1)){
    if (lap.includes(first) && leg.t==='move' && leg.r===first.r && leg.c===first.c) break;
    lap.push(leg);
  }
  const lastPatrol=lap.findLast(leg=>leg.t==='move');
  const stairs=nearest(battle.grid.specialTiles('telin'),[lastPatrol.r,lastPatrol.c]);
  const entrance=nearest(battle.grid.specialTiles('start'),[enemy.spawnY,enemy.spawnX]) ??
    battle.grid.specialTiles('telout').at(-1);
  if (!stairs || !entrance) return false;
  route.legs=[...lap,{t:'move',r:stairs[0],c:stairs[1]},{t:'disappear'},
    {t:'wait',time:3*TICK},{t:'appear',r:entrance[0],c:entrance[1]}];
  route.weishuCircuit={stairs,entrance};
  return true;
}

export function leaderRoutesView(battle) {
  return battle.enemies.filter(enemy=>enemy.alive && enemy.route?.weishuCircuit).map(enemy=>{
    const route=enemy.route;
    if (route.routeView?.version===battle.grid.version) return route.routeView.view;
    const {stairs,entrance}=route.weishuCircuit;
    const [row,col]=entrance;
    const ghost={x:col,y:row,motion:enemy.motion,route:{}};
    const points=[[col,row]];
    for (const leg of route.legs) {
      if (leg.t==='disappear') break;
      if (leg.t!=='move') continue;
      planLeg(battle,ghost,leg);
      for (const point of ghost.route.pts) {
        const previous=points.at(-1);
        if (previous[0]!==point.x || previous[1]!==point.y) points.push([point.x,point.y]);
      }
      ghost.x=leg.c;
      ghost.y=leg.r;
    }
    const view={id:enemy.id,points,entrance,stairs};
    route.routeView={version:battle.grid.version,view};
    return view;
  });
}
