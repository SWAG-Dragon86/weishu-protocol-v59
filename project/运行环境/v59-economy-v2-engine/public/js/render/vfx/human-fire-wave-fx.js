import { boardToUnity } from './math.js';

export const FIRE_WAVE_TRAIL = 'oxi_skill_03_trail_01';
export const FIRE_WAVE_IMPACT = 'oxi_skill_03_hit_01';

// The server supplies the launch and stop of each lane's fire wave. Rendering never decides what it hits.
export function fireWaveFx(wiring, kind, x, y, extra) {
  const impact = kind === 'blast' && extra.skill === 'oxi:heatwave';
  if (kind !== 'oxiWaveStart' && kind !== 'oxiWaveEnd' && !impact) return false;

  const key = `${extra.id}:${extra.shot}`;
  const waves = wiring.fireWaves ??= new Map();
  waves.get(key)?.stop();
  waves.delete(key);
  if (kind === 'oxiWaveEnd') return true;
  if (!wiring.ofx.active) return false;
  if (impact) {
    return !!wiring.playOn(FIRE_WAVE_IMPACT, wiring.skills._ground(x, y), { important:true });
  }
  const { dx, dy, speed, duration } = extra;
  if (![dx,dy,speed,duration].every(Number.isFinite) || !(duration > 0)) return false;

  const at = wiring.skills._ground(x, y);
  const handle = wiring.ofx.spawn(FIRE_WAVE_TRAIL, {
    pos:boardToUnity(x,y,at.z), groundZ:-at.z, yaw:Math.atan2(dy,dx),
  }, {
    loop:true, important:true,
    track:fx => {
      const distance = speed * Math.min(fx.time, duration);
      const spot = wiring.skills._ground(x + dx * distance, y + dy * distance);
      boardToUnity(spot.x, spot.y, spot.z, fx.anchor);
      fx.groundZ = -spot.z;
      if (fx.time >= duration) {
        fx.stop();
        if (waves.get(key) === fx.handle) waves.delete(key);
      }
    },
  });
  if (handle) waves.set(key,handle);
  return !!handle;
}
