import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { installNativeTraitHooks } from './交接原件/native-hooks.mjs';

export function installTraitV12(engine) {
  assert.equal(path.basename(engine),'v59-trait-v12-engine');
  const files=installNativeTraitHooks(engine);
  const staged=new Map();
  const patch=(file,before,after)=>{
    const content=staged.get(file)??fs.readFileSync(path.join(engine,file),'utf8').replaceAll('\r\n','\n');
    assert.equal(content.split(before).length,2,`Patch context drift: ${file}`);
    staged.set(file,content.replace(before,()=>after));
  };
  patch('server/sim/content/garrisons/battle.js','const INSTALLERS = {',
    "import { TRAIT_INSTALLERS } from './weishu-trait-v12.mjs';\n\nconst INSTALLERS = {\n  ...TRAIT_INSTALLERS,");
  const module='server/sim/content/garrisons/weishu-trait-v12.mjs';
  staged.set(module,fs.readFileSync(new URL('./battle-installers.mjs',import.meta.url),'utf8'));
  patch('server/sim/battle/economy.js','    if (!this.flags.layerGainsEnabled || !(n > 0) || !Number.isFinite(n) || playerId == null) return 0;\n    const pp',
    '    if (this.data.raw.config?.weishuTraitV12?.blockedBonds.includes(bondId)) return 0;\n'+
    '    if (!this.flags.layerGainsEnabled || !(n > 0) || !Number.isFinite(n) || playerId == null) return 0;\n    const pp');
  patch('server/sim/battle/economy.js',"    this._ev(['layer', playerId, bondId, add]);\n    return add;",
    `    this._ev(['layer', playerId, bondId, add]);
    if(this._hooks.weishuLayerSettled)this.emit('weishuLayerSettled',{
      playerId,bondId,amount:add,reason,source,tile:ctx.tile,group:opts.weishuGroup??{},
    });
    return add;`);
  patch('server/sim/battle/economy.js','    if (typeof bondId !== \'string\' || !bondId) return 0;',
    `    if (this.data.raw.config?.weishuTraitV12?.blockedBonds.includes(bondId)) return 0;
    if (typeof bondId !== 'string' || !bondId) return 0;`);
  patch('server/sim/weishuResearchEvolution.js',"    const { source, tile } = ctx;\n    if (source?.kind",
    "    if(battle.data.raw.config?.weishuTraitV12)return;\n    const { source, tile } = ctx;\n    if (source?.kind");
  patch('server/sim/weishuResearchEvolution.js',"  battle.on('hit', ({ source, target, dmg }) => {\n    if (!isRestored(source, 'degen')",
    `  battle.on('hit', ({ source, target, dmg }) => {
    if (battle.data.raw.config?.weishuTraitV12 && isRestored(source,'degen') && source.mem.dgbFinale && dmg?.isSkill && isEnemy(target)) {
      battle.applyStatus(target,'cold',{source,duration:historicalOperatorCandidates.degen.finisherColdSeconds});
    }
    if (!isRestored(source, 'degen')`);
  patch('server/sim/weishuResearchEvolution.js',"    if (!isRestored(source, 'degen') || !source.mem.dgbFinale",
    "    if (battle.data.raw.config?.weishuTraitV12 || !isRestored(source, 'degen') || !source.mem.dgbFinale");
  patch('server/sim/content/bonds/regulation.js',"function installUrsus(battle, pid, effectId, members) {",
    `import { ursusTempExtra } from '../garrisons/regulation.js';

function installUrsus(battle, pid, effectId, members) {`);
  patch('server/sim/content/bonds/regulation.js',"  const bb = bbOf('ursusShip', effectId, K.ursus);",
    `  const bb = bbOf('ursusShip', effectId, K.ursus);
  battle.on('death',({unit,killer,reason})=>{
    if(reason!=='killed'||!killer||killer===unit||killer.ownerId!==pid||!members.includes(killer))return;
    const active=new Set(members.filter(S.onField).map(actor=>actor.def.charId));
    const power=active.size>=num(bb.power_bond_char_cnt,6);
    const base=num(bb[power?'temp_bond_stack_cnt[power]':'temp_bond_stack_cnt'],0);
    battle.addTempLayers(pid,'ursusShip',base+ursusTempExtra(battle,pid));
  });`);
  patch('server/sim/content/support/index.js','  let total = 0;\n  for (const b of list) {',
    '  let total = 0;\n  const weishuGroup = {};\n  for (const b of list) {');
  patch('server/sim/content/support/index.js','battle.addLayers(playerId, b, k, reason, { source })',
    'battle.addLayers(playerId, b, k, reason, { source, weishuGroup })');
  patch('server/sim/content/garrisons/meta.js','export const HANDLERS = Object.freeze(H);',
    `H.WEISHU_TRAIT_COUNT_GAINS = {
  run(ctx){
    if(!onBoard(selfView(ctx)))return;
    const f=ctx.source.bb.factor;
    const acquired=Math.max(0,ctx.roundStats().gainedChess|0);
    addAll(ctx,['yanShip'],Math.min(18*f,3*f*acquired),true);
    addAll(ctx,['miraShip'],Math.min(6*f,f*acquired),true);
  },
};
export const HANDLERS = Object.freeze(H);`);
  patch('server/sim/content/garrisons/meta.js','      const r = ctx.rollPool(bbStr.pool);\n      const id = r && r.kind === \'item\' ? r.id : ctx.rollItem({ maxTier: ctx.shopLevel() });',
    `      const r = bbStr.weishu_normal_equipment === '1' ? null : ctx.rollPool(bbStr.pool);
      const id = r && r.kind === 'item' ? r.id : ctx.rollItem({ maxTier: ctx.shopLevel() });`);
  patch('server/match/effectsMeta.js','    if (bond?.weishuTraitFixedRepeat === 2) return 2;',
    '    if (bond?.weishuTraitFixedRepeat === 2) return this._weishuInvestorExtra ? 1 : 2;');
  patch('server/match/effectsMeta.js','      try { fn.call(handler, ctx, ev); } catch (e) { this._report(key, hook, e); }',
    `      const wasExtra=this._weishuInvestorExtra;
      if(i>0&&hook==='onGain'&&this.m.gd.raw.config?.weishuTraitV12)this._weishuInvestorExtra=true;
      try { fn.call(handler, ctx, ev); } catch (e) { this._report(key, hook, e); }
      finally { this._weishuInvestorExtra=wasExtra; }`);
  patch('server/match/player/economy.js','    if (!this.gd.bond(bondId) || !Number.isFinite(n) || n <= 0) return 0;',
    `    if (this.gd.raw.config?.weishuTraitV12?.blockedBonds.includes(bondId)) return 0;
    if (!this.gd.bond(bondId) || !Number.isFinite(n) || n <= 0) return 0;`);
  patch('server/match/gamedata.js','return c && c.visible && !c.isGolden && !c.isDiy && !c.isHidden && Number.isInteger(c.tier);',
    `return c && c.visible && !c.isGolden && !c.isDiy && !c.isHidden && Number.isInteger(c.tier) &&
        (!this.raw.config?.weishuTraitV12 || c.weishuRC1Id);`);
  patch('server/match/player/acquire.js',"    const rec = this.gd.chess(chessId);\n    // a DIY slot",
    `    const profile=this.gd.raw.config?.weishuTraitV12;
    if(profile?.aliases[chessId])chessId=profile.aliases[chessId];
    const rec = this.gd.chess(chessId);
    if(profile&&rec&&!rec.weishuRC1Id&&!rec.isDiy)return null;
    // a DIY slot`);
  patch('server/match/player/acquire.js','    let list = Array.isArray(ids) ? [...new Set(ids)].filter((id) => this.gd.chess(id) && !this.m.chessExcluded(this.gd.chess(id))) : null;',
    `    const profile=this.gd.raw.config?.weishuTraitV12;
    const requested=profile&&Array.isArray(ids)?ids.map(id=>profile.aliases[id]??id).filter(id=>{
      const card=this.gd.chess(id);
      return card?.weishuRC1Id||card?.diyFor;
    }):ids;
    let list = Array.isArray(requested) ? [...new Set(requested)].filter((id) => this.gd.chess(id) && !this.m.chessExcluded(this.gd.chess(id))) : null;`);
  for(const [file,content] of staged)fs.writeFileSync(path.join(engine,file),content);
  return [...new Set([...files.map(file=>file.split(path.sep).join('/')),...staged.keys()])];
}
