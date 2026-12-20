import { morphSlotPolicy } from './plugins/rules.js';

const idOf = item => typeof item === 'string' ? item : item?.id ?? item?.itemId ?? item?.trapId;
const pegasusPart = item => /^chess_item_(5_09|6_01)_e(?:_[ab])?$/.exec(idOf(item) ?? '')?.[1];

export function equipmentGroups(items, combine) {
  const groups = [];
  for (const item of items ?? []) {
    const part = combine && pegasusPart(item);
    const pair = part && groups.find(row=>row.length === 1 && pegasusPart(row[0]) && pegasusPart(row[0]) !== part);
    if (pair) pair.push(item);
    else groups.push([item]);
  }
  return groups;
}

export function equipmentPolicy(mode, isMorph, combine) {
  const base = morphSlotPolicy(mode,isMorph);
  if (!combine) return base;
  const slotsUsed = items => equipmentGroups(items,true).filter(group=>base.slotsUsed(group)>0).length;
  return {
    ...base,
    slotsUsed,
    occupies: (item, items) => base.occupies(item) && slotsUsed([...(items ?? []),item]) > slotsUsed(items),
    replacedItems(items, uid) {
      const index = base.replacedIndex(items,uid);
      return equipmentGroups(items,true).find(group=>group.includes(items[index])) ?? [];
    },
  };
}

export function takeEquipmentSlot(items, policy, uid) {
  const entries = policy.replacedItems?.(items,uid) ?? [items[policy.replacedIndex(items,uid)]];
  const taken = entries.map(piece=>({piece,idx:items.indexOf(piece)})).sort((a,b)=>a.idx-b.idx);
  for (const entry of [...taken].reverse()) items.splice(entry.idx,1);
  return taken;
}

