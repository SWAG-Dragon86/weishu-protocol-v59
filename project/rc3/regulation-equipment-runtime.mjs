import { regulationBattlePatches } from './regulation-equipment-parity.mjs';

export function installRegulationEquipmentRules(patch) {
  const battle = 'server/sim/content/items/battle.js';
  patch(battle, [
    ...regulationBattlePatches,
    ['    const keys = sp ? Object.keys(sp).filter((k) => /^hammer_\\d+$/.test(k)).map((k) => itemKeyOf(sp[k])) : [];',
      `    const recipes = gameData().config?.weishuHumanPlaytest?.regulationEquipment
      ? Object.values(gameData().items).filter(rec => !rec.isGolden).map(rec => bp(rec, STEAM_BUFF)).filter(Boolean)
      : (sp ? [sp] : []);
    const keys = new Set(recipes.flatMap(recipe => Object.keys(recipe)
      .filter(k => /^hammer_\\d+$/.test(k)).map(k => itemKeyOf(recipe[k]))));`],
    ['regulation: false, refs: 0,', 'regulation: 0, regulationP: null, refs: 0,'],
    [`  if (hs.regulation && hs.steam > 0) {
    if (own > 0) return own;
    return fieldHammers(battle, rt, u.ownerId).has(type) ? 1 : 0;
  }
  const steam = hs.steam > 0 && memberOf(battle, u, 'victoriaShip') && fieldHammers(battle, rt, u.ownerId).has(type) ? 1 : 0;
  return own + steam;`,
      `  const onField = (hs.steam || hs.regulation) && fieldHammers(battle, rt, u.ownerId).has(type);
  const steam = onField && hs.steam > 0 && memberOf(battle, u, 'victoriaShip') ? 1 : 0;
  const ultimate = onField && hs.regulation > 0 ? 1 : 0;
  return Math.max(own + steam, ultimate);`],
    ['hs.params[type] ?? hs.steamP ?? null;', 'hs.params[type] ?? hs.regulationP ?? hs.steamP ?? null;'],
    [`  if (hs.regulation && hs.steam > 0 && onField(u)) {
    const per = num(hs.steamP && hs.steamP.atk_per_hammer);
    if (per) atk = per * fieldHammers(battle, rt, u.ownerId).size * hs.steam;
  }`,
      `  if (hs.regulation > 0 && onField(u)) {
    const per = num(hs.regulationP?.atk_per_hammer);
    if (per) atk = per * fieldHammers(battle, rt, u.ownerId).size * hs.regulation;
  }`],
    [`      hs.regulation = true;
      hs.steam++;
      if (!hs.steamP) hs.steamP = steamBuff;
      hammerRefresh(battle, rt, u, hs);
      S.onDispose(() => {
        hs.steam = Math.max(0, hs.steam - 1);
        if (hs.steam <= 0) hs.regulation = false;`,
      `      hs.regulation++;
      hs.regulationP ??= steamBuff;
      hammerRefresh(battle, rt, u, hs);
      S.onDispose(() => {
        hs.regulation--;
        if (hs.regulation === 0) hs.regulationP = null;`],
    [`    if (!(max > 0)) return;
    let used = 0;
    S.on('death', (c) => {
      if (c.unit !== u || used >= max || !reviveNow(battle, c, 'item')) return;`,
      `    if (!(max > 0)) return;
    if (gameData().config?.weishuHumanPlaytest?.regulationEquipment) {
      const rt = runtime(battle);
      rt.m3 ??= new WeakSet();
      if (rt.m3.has(u)) return;
      rt.m3.add(u);
      let used = 0;
      battle.on('death', c => {
        if (c.unit !== u || c.reason !== 'killed') return;
        let strongest = null;
        let limit = used;
        for (const grant of grantsOf(rt, u).values()) {
          if (behaviourKey(grant.id) !== 'eff_acarm068') continue;
          const armor = itemRecord(grant.id);
          const charges = num(bp(armor, 'act1autochess_equip_acarm068_global_buff')?.max_respawn_cnt, 1);
          if (charges > limit) { strongest = armor; limit = charges; }
        }
        if (!strongest || !reviveNow(battle, c, 'item')) return;
        used++;
        fxOn(battle, 'revive', u, 'item:chess_item_4_12_e', strongest.id, { left:limit - used });
      }, { owner:u, priority:PRIO_RESPAWN });
      return;
    }
    let used = 0;
    S.on('death', (c) => {
      if (c.unit !== u || used >= max || !reviveNow(battle, c, 'item')) return;`],
  ]);

  const acquire = 'server/match/player/acquire.js';
  patch(acquire, [
    [`  _itemFusionPartner(itemId) {`, `  _fusionLocations(id) {
    const legacyId = id.replace(/_a$/, '_b');
    const exact = this._itemLocations(id);
    if (legacyId !== id && this.gd.item(legacyId)?.canFuse) exact.push(...this._itemLocations(legacyId));
    return exact;
  }

  _itemFusionPartner(itemId) {`],
    ['return this._itemLocations(rec.fuseWith).find', 'return this._fusionLocations(rec.fuseWith).find'],
    ['const partner = this._itemLocations(rec.fuseWith).find', 'const partner = this._fusionLocations(rec.fuseWith).find'],
  ]);

  const commands = 'server/match/bandCommands.js';
  patch(commands, [
    ['export const skillRows = ps => Object.values(ps.gd.raw.bands || {}).flatMap(b => b.skills || []);',
      `const diceCommands = ps => ps.gd.raw.config.weishuHumanPlaytest?.regulationEquipment?.commands ?? [];
export const skillRows = ps => [...Object.values(ps.gd.raw.bands || {}).flatMap(b => b.skills || []), ...diceCommands(ps)];`],
    [`  ? !!commandSkill(ps)?.buffs.some(b => b.key === 'coin_carry_over')`,
      `  ? !!commandSkill(ps)?.buffs.some(b => b.key === 'coin_carry_over') ||
    (diceCommands(ps).length > 0 && ps.gd.leftoverKeptBands.includes(ps.bandId))`],
    [`  if (!band?.skills?.length) { if (ps.command) ps.command = null; return; }`,
      `  const dicePick = diceCommands(ps).length > 0 && ps.command?.swapped && ps.command.bandId === ps.bandId;
  if (!band?.skills?.length && !dicePick) { if (ps.command) ps.command = null; return; }`],
    [`  if (!player.command) return false;
  const pool = skillRows(player).filter(s => s.type === 'ACTIVE' && s.effectId !== player.command.currentEffectId);`,
      `  if (!player.command && !(choiceId === 'skill_change_1' && diceCommands(player).length)) return false;
  const pool = skillRows(player).filter(s => s.type === 'ACTIVE' && s.effectId !== player.command?.currentEffectId);`],
    [`  if (!skill) return fail(ERR.BAD_TARGET);
  activate(ps, skill);`,
      `  if (!skill) return fail(ERR.BAD_TARGET);
  ps.command ??= { bandId:ps.bandId, currentEffectId:null, records:{}, swapped:false };
  activate(ps, skill);`],
  ]);
  const views = 'server/match/player/views.js';
  patch(views, [
    ['...(this.command ? { command: commandView(this), commandDraft: commandDraftView(this) } : {}),',
      '...(this.command || this.commandDrafts?.length ? { command: commandView(this), commandDraft: commandDraftView(this) } : {}),'],
  ]);
  return [battle, acquire, commands, views];
}
