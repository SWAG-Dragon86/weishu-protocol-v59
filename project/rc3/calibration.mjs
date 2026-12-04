import assert from 'node:assert/strict';
import { validateAnchor } from './curve.mjs';

export const frozenRoutes = new Set(['legacy_rule_016','legacy_rule_017','legacy_rule_018','legacy_rule_019']);

export function installCalibrationRuntime(source) {
  for(const [hook,bond,route,args] of [
    ['weishuDevourInheritance','egir','devour','playerId, mods'],
    ['weishuLateranoAmmo','laterano','salvo','playerId, unit, skill'],
  ]){
    const line=`    battle.on('${hook}', ({ ${args} }) => {`;
    assert.equal(source.split(line).length,2,hook);
    source=source.replace(line,`${line}\n      if (activeRoute(playerId, ${bond}) !== ${route}) return;`);
  }
  const conversion="converted * rc1.cooldownConversionRatio,";
  assert.equal(source.split(conversion).length,2);
  return source.replace(conversion,`converted * (rc1.cooldownConversionRatio + anchorAdjustment({
          rc3: { anchorDelta: (rc1.rc3?.cooldownConversionRatio ?? rc1.cooldownConversionRatio) - rc1.cooldownConversionRatio },
        }, scope.player.bonds[bond].layers, 0)),`);
}

export function applyCalibration(balance, profile) {
  for (const [id, change] of Object.entries(profile.routes)) {
    const current=balance.routes[id];
    assert.ok(current&&!frozenRoutes.has(id),'Frozen or unknown route: '+id);
    for (const [key,value] of Object.entries(change)) {
      assert.ok(Number.isFinite(value)&&value>=0,id+'.'+key);
      if(key==='anchorDelta'){
        current.rc3={...current.rc3,anchorDelta:value};
      }else{
        assert.ok(id==='legacy_rule_014'&&key==='cooldownConversionRatio',id+'.'+key);
        current.rc3={...current.rc3,cooldownConversionRatio:value};
      }
    }
    validateAnchor(current);
  }
}
