import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { walkOverlay, getPath, textHash2 } from '../运行环境/v59-economy-v2-engine/shared/i18nData.js';

const root = path.resolve(import.meta.dirname, '..');
const plan = JSON.parse(fs.readFileSync(path.join(root, 'rc3/v1-tier-balance.json'), 'utf8'));
const engines = [
  'v59-rc3-human-playtest-engine/v59-trait-v12-engine',
  'v59-economy-v2-engine',
  'v59-rc3-cloud-r22',
  'v59-rc3-cloud-r22-upload',
].map(dir => path.join(root, '运行环境', dir));
const dryRun = process.argv.includes('--dry-run');
const checkOnly = process.argv.includes('--check');
const langs = ['en', 'ko', 'ja', 'zh-TW'];
const sha = text => createHash('sha256').update(text).digest('hex');
const read = file => fs.readFileSync(file, 'utf8');

function updateSkillText(record, from, to, key, alreadyApplied) {
  const oldPercent = Math.round(from * 100);
  const newPercent = Math.round(to * 100);
  const pattern = value => new RegExp('(?<![0-9.])' + value + '\\s*[%％]', 'g');
  for (const leaf of ['desc', 'descRaw']) {
    const value = record?.[leaf];
    assert.equal(typeof value, 'string', key + '.' + leaf);
    if (alreadyApplied) {
      assert.ok(value.match(pattern(newPercent))?.length, key + '.' + leaf + ' missing updated value');
    } else {
      assert.equal(value.match(pattern(oldPercent))?.length, 1, key + '.' + leaf + ' ambiguous old value');
      record[leaf] = value.replace(pattern(oldPercent), match => match.replace(String(oldPercent), String(newPercent)));
    }
  }
}

function updateSkillHashes(overlay, source, skillIndex, label) {
  const oldHashes = overlay._h;
  assert.equal(typeof oldHashes, 'string', label + ' leaf hashes');
  let index = 0;
  let touched = 0;
  let hashes = '';
  walkOverlay(overlay, parts => {
    const old = oldHashes.slice(index, index + 2);
    index += 2;
    const isSkillText = parts.length === 2 && parts[0] === 'skill' && ['desc', 'descRaw'].includes(parts[1]);
    const isBranchText = parts.length === 3 && parts[0] === 'skills' && Number(parts[1]) === skillIndex &&
      ['desc', 'descRaw'].includes(parts[2]);
    if (isSkillText || isBranchText) {
      const value = getPath(source, parts);
      assert.equal(typeof value, 'string', label + ' source text');
      const next = textHash2(value);
      if (checkOnly) assert.equal(old, next, label + ' stale translation source hash');
      hashes += next;
      touched++;
    } else {
      hashes += old;
    }
  });
  assert.equal(index, oldHashes.length, label + ' hash order');
  assert.equal(touched, 4, label + ' changed text count');
  overlay._h = hashes;
}

// Validate every runtime before writing any of them.
const prepared = [];
for (const engine of engines) {
  const buildPath = path.join(engine, 'rc1-build.json');
  const build = JSON.parse(read(buildPath));
  assert.equal(build.pin, '55f528e9fc4872388360ee85e13eca8594856204');
  const files = ['data/chess.json', 'data/tokens.json', ...langs.map(lang => 'data/i18n/' + lang + '.json')];
  const contents = Object.fromEntries(files.map(file => [file, read(path.join(engine, file))]));
  const values = Object.fromEntries(files.map(file => [file, JSON.parse(contents[file])]));
  for (const file of files) {
    assert.equal(sha(contents[file]), build.sha256[file], 'manifest drift ' + engine + '/' + file);
  }
  const chess = values['data/chess.json'];
  const tokens = values['data/tokens.json'];
  for (const card of plan.cards) for (const form of card.forms) {
    const record = chess[form.id];
    assert.ok(record?.weishuRC1Id && !record.isHidden, form.id);
    assert.equal(record.tier, card.tier);
    for (const change of form.diff) {
      const label = form.id + '.' + change.key;
      if (change.kind === 'stat') {
        const current = record.stats[change.key];
        assert.ok(current === change.from || current === change.to, label + ' unexpected stat');
        const applied = current === change.to;
        if (record.statsBase) assert.equal(record.statsBase[change.key], applied ? change.baseTo : change.baseFrom, label + ' base');
        if (!applied) {
          assert.ok(!checkOnly, label + ' not applied');
          record.stats[change.key] = change.to;
          if (record.statsBase) record.statsBase[change.key] = change.baseTo;
          // Lower-potential absolute stat leaves retain their existing difference.
          for (const step of Object.values(record.potDown || {})) {
            for (const k of ['stats.' + change.key, 'statsBase.' + change.key]) {
              if (Number.isFinite(step[k])) step[k] += change.delta;
            }
          }
        }
      } else if (change.kind === 'skill') {
        assert.equal(record.skill.skillId, change.skillId, label);
        const i = record.skills.findIndex(s => s.index === change.index && s.skillId === change.skillId);
        assert.ok(i >= 0, label + ' default skill branch');
        const current = record.skill.bb[change.key];
        assert.ok(current === change.from || current === change.to, label + ' skill mismatch');
        assert.equal(record.skills[i].bb[change.key], current, label + ' duplicate skill record');
        const applied = current === change.to;
        if (!applied) assert.ok(!checkOnly, label + ' not applied');
        for (const [skill, key] of [[record.skill, label + '.skill'], [record.skills[i], label + '.skills']]) {
          updateSkillText(skill, change.from, change.to, key, applied);
          skill.bb[change.key] = change.to;
        }
        for (const lang of langs) {
          const translated = values['data/i18n/' + lang + '.json'].files.chess[form.id];
          updateSkillText(translated.skill, change.from, change.to, label + '.' + lang + '.skill', applied);
          updateSkillText(translated.skills[i], change.from, change.to, label + '.' + lang + '.skills', applied);
          updateSkillHashes(translated, record, i, label + '.' + lang);
        }
      } else if (change.kind === 'token') {
        const skill = tokens[change.tokenId]?.variants?.[form.id]?.skill;
        assert.ok(skill, label + ' missing owner-specific summon variant');
        const current = skill.bb[change.key];
        assert.ok(current === change.from || current === change.to, label + ' token mismatch');
        if (current !== change.to) assert.ok(!checkOnly, label + ' not applied');
        skill.bb[change.key] = change.to;
      } else {
        throw new Error('Unknown change kind: ' + change.kind);
      }
    }
  }
  const changed = [];
  for (const file of files) {
    const value = JSON.stringify(values[file]) + (contents[file].endsWith('\n') ? '\n' : '');
    if (value === contents[file]) continue;
    changed.push({ file, value });
    build.sha256[file] = sha(value);
  }
  if (changed.length) changed.push({ file: 'rc1-build.json', value: JSON.stringify(build, null, 2) + '\n' });
  prepared.push({ engine, changed });
}
for (const { engine, changed } of prepared) {
  if (!dryRun && !checkOnly) for (const { file, value } of changed) fs.writeFileSync(path.join(engine, file), value);
  console.log(JSON.stringify({ engine, mode: dryRun ? 'dry-run' : checkOnly ? 'check' : 'apply', forms: plan.cards.reduce((n, c) => n + c.forms.length, 0), files: changed.map(x => x.file) }));
}
