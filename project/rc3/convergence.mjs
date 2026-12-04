import assert from 'node:assert/strict';
import { validateAnchor } from './curve.mjs';

const routeIds=(numbers)=>new Set(numbers.map(n=>'legacy_rule_'+String(n).padStart(3,'0')));
export const frozenConvergence=routeIds([14,16,17,18,19,22,25,29,30,31,32,33]);
export const openConvergence=routeIds([12,13,15,20,21,23,24,26,27,28]);
const settings={
  legacy_rule_012:new Set(['attackSpeedPerBonus']),
  legacy_rule_013:new Set(['instantSeconds']),
  legacy_rule_021:new Set(['slowCeiling']),
  legacy_rule_026:new Set(['championSeconds']),
};

export function applyConvergence(balance,profile){
  for(const [id,fields] of Object.entries(profile.routes)){
    assert.ok(openConvergence.has(id)&&!frozenConvergence.has(id),id);
    const route=balance.routes[id];
    route.rc3={...route.rc3};
    for(const [field,value] of Object.entries(fields)){
      assert.ok(Number.isFinite(value)&&value>=0&&(field==='anchorDelta'||settings[id]?.has(field)),id+'.'+field);
      route.rc3[field]=value;
    }
    validateAnchor(route);
  }
}

export function installConvergenceNumbers(source){
  // These fields tune constants of existing events. They use the same 200-to-300 ramp as the prior candidate.
  const helper=`  function routeNumber(owner, id, key, base) {
    const candidate=battle.data.raw.config?.weishuRC1?.routes?.[id]?.rc3?.[key];
    if(candidate==null)return base;
    const L=battle.getPlayer(owner)?.bonds[candidates[id].bond]?.layers ?? 200;
    return base+(candidate-base)*Math.min(1,Math.max(0,(L-200)/100));
  }`;
  for(const [from,to] of [
    ['  if ([...routes.values()].some(player => player.get(egir) === devour)) {',
      helper+'\n  if ([...routes.values()].some(player => player.get(egir) === devour)) {'],
    ['0.95 - ctx.slow','routeNumber(ctx.playerId, sargonQuicksand, \'slowCeiling\', 0.95) - ctx.slow'],
    ['(bonus - candidates[salvo].base) * 100','(bonus - candidates[salvo].base) * routeNumber(playerId, salvo, \'attackSpeedPerBonus\', 100)'],
    ['    if (byBond.get(kazimierz) === champion) {','    scope.number=(id,key,base)=>routeNumber(owner,id,key,base);\n    if (byBond.get(kazimierz) === champion) {'],
    ["{ key: buffKey, duration: 6, refresh: 'replace',", "{ key: buffKey, duration: routeNumber(owner, champion, 'championSeconds', 6), refresh: 'replace',"],
    ['duration: skill.isTimed ? Infinity : 2,','duration: skill.isTimed ? Infinity : scope.number(\'legacy_rule_013\', \'instantSeconds\', 2),'],
  ]){
    assert.equal(source.split(from).length,2,from);
    source=source.replace(from,to);
  }
  return source;
}
