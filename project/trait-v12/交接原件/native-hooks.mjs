// Use only on a generated isolated runtime tree. All context checks run before any writes.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const edits=[
 ['server/sim/content/garrisons/meta.js','    const rounds = ids(bbStr.round_list).map((x) => num(x, -1));',`    if (bbStr.weishu_round_parity === 'odd' && (!Number.isInteger(ctx.round) || ctx.round < 1 || ctx.round % 2 !== 1)) return;
    const rounds = ids(bbStr.round_list).map((x) => num(x, -1));`],
 ['server/match/effectsMeta.js',"    const bond = this.m.gd.bond('investShip');",`    const bond = this.m.gd.bond('investShip');
    if (bond?.weishuTraitFixedRepeat === 2) return 2;`],
 ['server/sim/content/garrisons/battle.js','const INSTALLERS = {\n  ...REGULATION_INSTALLERS,',`const INSTALLERS = {
  ...REGULATION_INSTALLERS,
  // Distinct status entries only; one gain per active shared bond, per owner and battle cap.
  weishu_trait_pepe(battle, list) {
    battle.on('statusApplied', ({ target, status, entered }) => {
      if (!entered || !target || !['sleep','stun'].includes(status)) return;
      if (!(target.side === 'enemy' || (target.side === 'ally' && S.isOp(target)))) return;
      for (const it of list) {
        const u=it.unit;
        if (!S.onField(u) || !S.inRange(u,target)) continue;
        const [r,c]=frontOf(u.tileR,u.tileC,u.dir,-1);
        const behind=battle.allyUnits.find(a=>a!==u && a.ownerId===u.ownerId && S.isOp(a) && S.onField(a) && a.tileR===r && a.tileC===c);
        const bonds=[...new Set([...S.unitBonds(u),...(behind?S.unitBonds(behind):[])])];
        S.gainLayers(battle,{playerId:u.ownerId,bonds,n:it.bb.bond_add_count,requireActive:true,source:u,reason:'garrison',cap:it.cap,capKey:it.capKey});
      }
    });
  },
  weishu_trait_viviana(battle, list) {
    battle.on('skillStart', ({ unit }) => {
      if (!unit || !S.isOp(unit)) return;
      for (const it of list) {
        const u=it.unit;
        if (u===unit || u.ownerId!==unit.ownerId || !S.onField(u)) continue;
        const other=new Set(S.unitBonds(unit));
        const bonds=S.unitBonds(u).filter(b=>other.has(b));
        S.gainLayers(battle,{playerId:u.ownerId,bonds,n:it.bb.bond_add_count,requireActive:true,source:u,reason:'garrison',cap:it.cap,capKey:it.capKey});
      }
    });
  },`],
];
export function installNativeTraitHooks(runtimeDir){
  assert.ok(!runtimeDir.endsWith('Stronghold-Protocol'),'use generated isolated runtime; do not edit original source');
  const staged=new Map();
  for(const [name,old,next] of edits){const p=path.join(runtimeDir,name);const s=staged.get(p)??fs.readFileSync(p,'utf8').replaceAll('\r\n','\n');if(s.includes(next))continue;assert.equal(s.split(old).length,2,'patch context drift '+name);staged.set(p,s.replace(old,next));}
  for(const [p,s] of staged)fs.writeFileSync(p,s);
  return [...staged.keys()].map(p=>path.relative(runtimeDir,p));
}
