import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = path.join(root, '运行环境/v59-economy-v2-engine');
const langs = ['en', 'ko', 'ja', 'zh-TW'];
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const keysOf = (pack) => Object.keys(pack).filter((key) => !key.startsWith('_')).sort();
const fullwidth = /[；。，、：！？（）]/;
const han = /\p{Script=Han}/u;

const required = [
  '盟约进化', '确认进化', '查看详细数值系数 ▾', '推荐应对目标', '已激活大盟约',
  '点击或左右切换查看已激活大盟约', '还差 {layers} 层与 {members} 名不同成员即可进化',
  '集群杂兵', '高防重甲', '未解锁', '可确认', '请先选路线',
];

test('playtest UI packs share the same keys and include the evolution redesign strings', () => {
  const packs = Object.fromEntries(langs.map((lang) => [lang, read(path.join(engine, 'public/i18n', lang + '.json'))]));
  const baseline = keysOf(packs.en);
  for (const lang of langs) {
    assert.deepEqual(keysOf(packs[lang]), baseline, lang + ' keys');
    for (const key of required) assert.equal(typeof packs[lang][key], 'string', lang + ' missing ' + key);
  }
});

test('English and Korean UI strings do not keep Chinese characters or Chinese fullwidth punctuation', () => {
  for (const lang of ['en', 'ko']) {
    const pack = read(path.join(engine, 'public/i18n', lang + '.json'));
    for (const [key, value] of Object.entries(pack)) {
      if (key.startsWith('_') || typeof value !== 'string') continue;
      assert.equal(han.test(value), false, lang + ' leftover Han in ' + key + ': ' + value);
      assert.equal(fullwidth.test(value), false, lang + ' leftover Chinese punctuation in ' + key + ': ' + value);
    }
  }
});

test('human localization catalog covers every redesign string in all four languages', () => {
  const ui = read(path.join(root, 'rc3/human-localization/ui.json'));
  for (const lang of langs) {
    for (const key of required) assert.equal(typeof ui[lang][key], 'string', lang + ' catalog missing ' + key);
  }
});
