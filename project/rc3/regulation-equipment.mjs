import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const links = ['baseId', 'goldenId', 'upgradeChessId', 'fuseWith', 'fuseResult'];

export function addRegulationEquipment(data, regulation) {
  const items = { ...data.items };
  const current = Object.values(items);
  const reference = Object.values(regulation.items);
  const names = new Set(current.map(item => item.name));
  const missing = [...new Set(reference.filter(item => !names.has(item.name)).map(item => item.name))];
  assert.equal(missing.length, 32);

  // A native id from the new edition may belong to a different item in the current edition.
  // Keep every existing id so old rewards, loadouts and snapshots still resolve.
  const ids = Object.fromEntries(reference.map(item => [
    item.id,
    current.find(old => old.name === item.name && old.isGolden === item.isGolden)?.id
      ?? item.id.replace(/^chess_item_/, 'chess_item_reg_'),
  ]));
  const remapValue = value => {
    if (typeof value === 'string') return ids[value] ?? ids[value + '_a']?.replace(/_a$/, '') ?? value;
    if (Array.isArray(value)) return value.map(remapValue);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, remapValue(child)]));
    }
    return value;
  };

  for (const row of reference) {
    const id = ids[row.id];
    const item = { ...items[id], ...remapValue(row), id };
    item.regulationId = row.id;
    if (item.effectId === 'eff_acarm068' || item.effectId === 'eff_acgarm068') {
      item.desc += '。同名效果不可叠加。';
      item.descRaw += '。同名效果不可叠加。';
    }
    items[id] = item;
    assert.ok(regulation.effects[row.effectId], row.name);
    data.effects[row.effectId] = remapValue(regulation.effects[row.effectId]);
  }
  // Older snapshots and rewards can still carry an advanced form of a now non-upgradeable item.
  // Its regulation base shares the same effect and can be used in the same fusion.
  for (const old of current) {
    if (!old.isGolden || !names.has(old.name) || !reference.some(item => item.name === old.name) || items[old.id].regulationId) continue;
    const base = items[old.baseId];
    if (!base?.regulationId) continue;
    items[old.id] = { ...base, id:old.id, isGolden:true, price:old.price, baseId:base.id, goldenId:null, upgradeChessId:null };
    delete items[old.id].regulationId;
  }
  for (const row of Object.values(items)) {
    for (const key of links) if (row[key]) assert.ok(items[row[key]], row.id + ' ' + key);
  }
  data.items = items;
  const commands = Object.values(regulation.bands).flatMap(band => band.skills ?? []).map(remapValue);
  data.config.weishuHumanPlaytest.regulationEquipment = { missing, commands };
  for (const command of commands) {
    for (const buff of command.buffs ?? []) {
      if (buff.key !== 'auto_chess_effect_replace') continue;
      for (const effectId of Object.values(buff.bbStr ?? {})) {
        if (data.effects[effectId] || !regulation.effects[effectId]) continue;
        data.effects[effectId] = structuredClone(regulation.effects[effectId]);
      }
    }
  }
}

export function installRegulationEquipmentArt(root, engine, items) {
  const stage = path.join(root, '运行环境', 'v59-rc3-asset-stage', 'public');
  const manifest = path.join(engine, 'data/assets.json');
  const assets = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const files = new Set(['data/assets.json']);
  for (const row of Object.values(items)) {
    if (!row.regulationId || !row.iconId) continue;
    const relative = 'assets/item/' + row.iconId + '.png';
    const out = path.join(engine, 'public', relative);
    if (!fs.existsSync(out) && fs.existsSync(path.join(stage, relative))) {
      fs.mkdirSync(path.dirname(out), { recursive:true });
      fs.copyFileSync(path.join(stage, relative), out);
    }
    if (fs.existsSync(out)) {
      assets.items[row.iconId] = '/' + relative;
      files.add('public/' + relative);
    }
  }
  fs.writeFileSync(manifest, JSON.stringify(assets) + '\n');
  return [...files];
}
