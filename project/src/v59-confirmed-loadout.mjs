import { visibleName } from './v56-economy-policy.mjs';

/** Build native loadout choices from exact skill and module IDs in the locked rules. */
export function confirmedLoadout(gd, ids, rules) {
  const entries = {};
  const available = new Map();
  for (const id of ids) {
    const normal = gd.chess(id);
    if (!normal?.charId || normal.isDiy || normal.isGolden || normal.isHidden || normal.visible === false) continue;
    const name = visibleName(normal);
    if (!rules.skills[name] || !rules.modules[name]) continue;
    const elite = gd.chess(gd.goldenIdOf(id));
    if (elite?.charId !== normal.charId || visibleName(elite) !== name) continue;
    const normalSkill = normal.skills?.find(skill => skill.skillId === rules.skills[name]);
    const eliteSkill = elite.skills?.find(skill => skill.skillId === rules.skills[name]);
    if (!Number.isInteger(normalSkill?.index) || normalSkill.index !== eliteSkill?.index ||
        !elite.modules?.some(module => module.uniEquipId === rules.modules[name])) continue;
    const matches = available.get(name) ?? [];
    matches.push({ id, skill: normalSkill.index, module: rules.modules[name] });
    available.set(name, matches);
  }
  for (const matches of available.values()) {
    if (matches.length !== 1) continue;
    const [{ id, skill, module }] = matches;
    entries[id] = { skill, module };
  }
  return entries;
}
