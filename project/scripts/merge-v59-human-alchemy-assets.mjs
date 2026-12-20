import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

import { pngSize } from '../Stronghold-Protocol/tools/assets/formats.mjs';

const manifestPath = 'data/local-fx.json';
const effectsPath = 'public/assets/local/fx';
const catalogs = ['index.json', 'textures.json'];
const read = (root, file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const write = (root, file, value) => fs.writeFileSync(path.join(root, file), JSON.stringify(value) + '\n');

function mergeEffectEntries(prior, supplement) {
  const merged = {...prior};
  for (const [id,definition] of Object.entries(supplement ?? {})) {
    if (!merged[id] || (definition.uses?.length ?? 0) > (merged[id].uses?.length ?? 0)) merged[id] = definition;
  }
  return merged;
}

function mergeFx(extracted, bundle, validate, {addOnly=false,enrichUnits=false,replacePrefabs=null} = {}) {
  if (!fs.existsSync(path.join(extracted, 'local-fx.json'))) return null;

  const current = read(bundle, manifestPath);
  const incoming = read(extracted, 'local-fx.json');
  const index = read(bundle, `${effectsPath}/index.json`);
  const extra = read(extracted, 'local/fx/index.json');
  assert.equal(index.version, extra.version);
  assert.equal(current.version, incoming.version);

  const skills = Object.entries(extra.units).flatMap(([id, row]) =>
    Object.keys(row.skills ?? {}).map(skill => ({ id, skill })));
  validate(extra, skills);

  const files = [];
  for (const group of ['fx/prefabs', 'fx/tex', 'fx/mesh']) {
    const existing = current.groups[group] ??= {};
    for (const [id, entry] of Object.entries(incoming.groups[group] ?? {})) {
      // Preserve shared effects from the pinned build. Units and their new, named prefabs use the new client data.
      if (group === 'fx/prefabs' && replacePrefabs && !replacePrefabs.has(id)) continue;
      if (existing[id] && (addOnly || (group === 'fx/prefabs' && id.startsWith('common_') && !replacePrefabs)) &&
          [existing[id].path, existing[id].half].filter(Boolean).every(url=>fs.existsSync(path.join(bundle,'public'+url)))) continue;
      for (const url of [entry.path, entry.half].filter(Boolean)) {
        assert.match(url, /^\/assets\/local\/fx\/(prefabs|tex(?:\/half)?|mesh)\/[\w.-]+$/);
        const relative = 'public' + url;
        const from = path.join(extracted, url.slice('/assets/'.length));
        const to = path.join(bundle, relative);
        fs.mkdirSync(path.dirname(to), { recursive:true });
        fs.copyFileSync(from, to);
        files.push(relative);
      }
      existing[id] = entry;
    }
  }
  for (const group of ['units', 'projectiles', 'skills', 'skins']) {
    if (enrichUnits && group === 'skills') {
      index.skills = mergeEffectEntries(index.skills,extra.skills);
      continue;
    }
    for (const [key, value] of Object.entries(extra[group])) {
      if (!addOnly || !Object.hasOwn(index[group],key)) index[group][key] = value;
      else if (enrichUnits && group === 'units') {
        const current = index.units[key];
        const modes = new Map((current.modes ?? []).map(mode=>[mode.name,mode]));
        for (const mode of value.modes) {
          const prior = modes.get(mode.name);
          modes.set(mode.name,prior ? {...mode,...prior,
            attack:prior.attack ?? mode.attack ?? null,combat:prior.combat ?? mode.combat ?? null} : mode);
        }
        index.units[key] = {
          ...value,...current,modes:[...modes.values()],
          skills:mergeEffectEntries(current.skills,value.skills),talents:mergeEffectEntries(current.talents,value.talents),
          skillAliases:{...value.skillAliases,...current.skillAliases},
          refs:[...new Set([...(current.refs ?? []),...(value.refs ?? [])])],
          projectiles:[...new Set([...(current.projectiles ?? []),...(value.projectiles ?? [])])],
        };
      }
    }
  }
  for (const [id, row] of Object.entries(extra.prefabs)) {
    if (replacePrefabs && !replacePrefabs.has(id)) continue;
    if (index.prefabs[id] && (addOnly || (id.startsWith('common_') && !replacePrefabs))) continue;
    index.prefabs[id] = row;
  }
  const textures = read(bundle, `${effectsPath}/textures.json`);
  const newTextures = read(extracted, 'local/fx/textures.json');
  assert.equal(textures.version, newTextures.version);
  for (const [key, value] of Object.entries(newTextures.textures)) {
    if (!addOnly || !Object.hasOwn(textures.textures,key)) textures.textures[key] = value;
  }
  index.generic.keys = [...new Set([...index.generic.keys, ...extra.generic.keys])].filter(key => index.prefabs[key]).sort();
  current.groups.fx.index.prefabs = Object.keys(index.prefabs).length;
  current.groups.fx.textures.count = Object.keys(textures.textures).length;
  current.count = Object.values(current.groups).reduce((sum, group) => sum + Object.keys(group).length, 0);
  write(bundle, `${effectsPath}/index.json`, index);
  write(bundle, `${effectsPath}/textures.json`, textures);
  write(bundle, manifestPath, current);

  return {
    version:incoming.client, units:Object.keys(extra.units), skills,
    files:[manifestPath, ...catalogs.map(file => `${effectsPath}/${file}`), ...files].sort(),
  };
}

export function mergeAlchemyAssets(stage, bundle) {
  const alchemy = mergeFx(path.join(stage, 'alchemy-export'), bundle, (extra, skills) => {
    assert.equal(skills.length, 7);
    for (const { skill } of skills) {
      const projectile = extra.projectiles[skill.replace(/^skchr_/, 'projectile_chr_').replace(/_(\d)$/, '_s$1')];
      assert.ok(projectile?.onReached?.some(key => extra.prefabs[key]?.looping), skill);
    }
  });
  if (!alchemy) return null;
  const iconSource = path.join(stage,'supplement','alc-y.png');
  const iconManifest = 'data/local-assets.json';
  if (fs.existsSync(iconSource) && fs.existsSync(path.join(bundle,iconManifest))) {
    const icon = read(bundle,iconManifest);
    const entries = icon.groups.module ??= {};
    const url = '/assets/local/module/alc-y.png';
    const relative = 'public'+url;
    const bytes = fs.readFileSync(iconSource);
    const size = pngSize(bytes);
    assert.ok(size,'The ALC-Y sprite is not a PNG');
    if (!entries['alc-y']) icon.count++;
    entries['alc-y'] = { path:url, w:size.width, h:size.height, kind:'Sprite' };
    fs.mkdirSync(path.dirname(path.join(bundle,relative)),{recursive:true});
    fs.writeFileSync(path.join(bundle,relative),bytes);
    write(bundle,iconManifest,icon);
    alchemy.files.push(iconManifest,relative);
  }

  return alchemy;
}

export function mergeCombatFxAssets(stage, bundle) {
  return mergeFx(path.join(stage, 'december-combat-fx'), bundle, (extra) => {
    assert.ok(extra.units.char_4247_oxi?.skills?.skchr_oxi_3);
    for (const key of ['oxi_skill_03_trail_01', 'oxi_skill_03_hit_01']) assert.ok(extra.prefabs[key], key);
  });
}

export function mergeRosterFxAssets(stage, bundle) {
  return mergeFx(path.join(stage, 'roster-combat-fx'), bundle, extra => {
    assert.ok(extra.units.char_197_poca?.modes?.length, 'Missing Rosa attack modes');
  }, {addOnly:true});
}

export function mergeSummonEnemyFxAssets(stage, bundle) {
  return mergeFx(path.join(stage, 'summon-enemy-fx'), bundle, extra => {
    assert.ok(extra.units.enemy_1267_nhpbr?.talents?.PollutedDie);
    assert.ok(extra.projectiles.projectile_enemy_nhpbr_polluted);
    assert.ok(extra.units.token_10028_vigil_wolf?.modes?.length);
  }, {addOnly:true,enrichUnits:true});
}

export function mergeRemainingShaderFxAssets(stage, bundle) {
  return mergeFx(path.join(stage, 'remaining-fx-shaders'), bundle, extra => {
    assert.ok(extra.prefabs.token_mcnist_mcgraf_skill_03_buff_01);
    assert.ok(extra.prefabs.phatm2_skill_03_prison_01);
  });
}

export function mergeAllShaderFxAssets(stage, bundle) {
  const extracted = path.join(stage, 'all-fx-shaders');
  if (!fs.existsSync(path.join(extracted, 'local-fx.json'))) return null;
  const current = read(bundle, `${effectsPath}/index.json`);
  const incoming = read(extracted, 'local/fx/index.json');
  const audit = read(stage, 'all-fx-materials-before.json');
  const replacePrefabs = new Set();
  for (const [key, row] of Object.entries(incoming.prefabs)) {
    const repaired = read(extracted, `local/fx/${row.file}`);
    const unresolved = repaired.materials.filter(material => !material.shader).length;
    if (!current.prefabs[key]) {
      if (!unresolved) replacePrefabs.add(key);
      continue;
    }
    const prior = read(bundle, `${effectsPath}/${current.prefabs[key].file}`);
    const before = prior.materials.filter(material => !material.shader).length;
    if (unresolved < before || (!unresolved && audit.dependencyErrors[key])) {
      const materials = new Map(repaired.materials.map(material => [material.name, material]));
      for (const material of prior.materials) {
        const textures = materials.get(material.name)?.textures;
        for (const [name, texture] of Object.entries(material.textures ?? {})) {
          if (texture.tex && textures?.[name]) {
            assert.ok(textures[name].tex, `${key}: repaired material ${material.name} lost texture ${name}`);
          }
        }
      }
      replacePrefabs.add(key);
    }
  }
  return mergeFx(extracted, bundle, () => {}, {replacePrefabs});
}

export function mergeUnitMetadataFxAssets(stage, bundle) {
  const extracted = path.join(stage, 'unit-metadata-fx');
  if (!fs.existsSync(path.join(extracted,'unit-metadata.json'))) return null;
  const metadata = read(extracted,'unit-metadata.json');
  const effects = mergeFx(extracted, bundle, (extra) => {
    for (const key of metadata.missingPrefabs) assert.ok(extra.prefabs[key],key);
    for (const row of Object.values(extra.prefabs)) {
      assert.ok(read(extracted,'local/fx/'+row.file).materials.every(material=>material.shader),row.file);
    }
  }, {addOnly:true});
  const index = read(bundle,`${effectsPath}/index.json`);
  for (const [id, unit] of Object.entries(metadata.units)) {
    const prior = index.units[id];
    assert.equal(prior?.prefab,unit.prefab,id);
    assert.ok(unit.refs.every(key=>index.prefabs[key]),id+' missing effect');
    index.units[id] = {...prior,...unit,skills:{...prior.skills,...unit.skills},
      refs:[...new Set([...prior.refs,...unit.refs])].sort()};
  }
  for (const [id, skill] of Object.entries(metadata.skills)) {
    assert.ok(index.skills[id],id);
    index.skills[id] = skill;
  }
  write(bundle,`${effectsPath}/index.json`,index);
  return {version:metadata.client,units:Object.keys(metadata.units),
    skills:Object.entries(metadata.units).flatMap(([id,unit])=>Object.keys(unit.skills).map(skill=>({id,skill}))),
    files:[...new Set([...(effects?.files??[]),`${effectsPath}/index.json`])] };
}
export function recordFxAssets(bundle, receipt, group, effects) {
  if (!effects) return receipt;
  for (const file of effects.files) {
    const bytes = fs.readFileSync(path.join(bundle, file));
    receipt.inventory[file] = { bytes:bytes.length, sha256:createHash('sha256').update(bytes).digest('hex') };
  }
  receipt[group] = { version:effects.version, units:effects.units, skills:effects.skills };
  return receipt;
}

if (process.argv.some(arg => ['--install','--install-combat-fx','--install-roster-fx','--install-summon-enemy-fx','--install-remaining-shaders','--install-all-shaders','--install-unit-metadata'].includes(arg))) {
  const root = path.resolve(import.meta.dirname, '..', '运行环境');
  const stage = path.join(root, 'v59-rc3-asset-stage');
  const bundle = path.join(root, 'v59-rc3-human-assets');
  const receipt = read(bundle, 'asset-bundle.json');
  const combat = process.argv.includes('--install-combat-fx');
  const roster = process.argv.includes('--install-roster-fx');
  const summons = process.argv.includes('--install-summon-enemy-fx');
  const shaders = process.argv.includes('--install-remaining-shaders');
  const allShaders = process.argv.includes('--install-all-shaders');
  const unitMetadata = process.argv.includes('--install-unit-metadata');
  const effects = unitMetadata ? mergeUnitMetadataFxAssets(stage,bundle) : allShaders ? mergeAllShaderFxAssets(stage,bundle) : shaders ? mergeRemainingShaderFxAssets(stage,bundle) : summons ? mergeSummonEnemyFxAssets(stage, bundle) : roster ? mergeRosterFxAssets(stage, bundle)
    : combat ? mergeCombatFxAssets(stage, bundle) : mergeAlchemyAssets(stage, bundle);
  assert.ok(effects, 'Extract the local client effects first.');
  const group = unitMetadata ? 'unitMetadataFx' : allShaders ? 'allShaderFx' : shaders ? 'remainingShaderFx' : summons ? 'summonEnemyFx' : roster ? 'rosterFx' : combat ? 'combatFx' : 'alchemy';
  write(bundle, 'asset-bundle.json', recordFxAssets(bundle, receipt, group, effects));
  console.log(JSON.stringify({ version:effects.version, units:effects.units.length, skills:effects.skills.length, files:effects.files.length }));
}
