import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=fs.readFileSync(path.join(ROOT,'upstream-adapter/bin/run-native-v52.mjs'),'utf8');
test('V5.2.2 native buff applied only AFTER Battle.start()',()=>{
 const posStart=source.indexOf('    b.start();');
 const posManual=source.indexOf('for(const u of (b.allyUnits??[]))applyAttr(u);',posStart);
 const posStep=source.indexOf('while(!b.finished',posStart);
 assert.ok(posStart>=0 && posManual>posStart && posStep>posManual);
 assert.ok(source.includes('if(!u.alive || !u.deployed)return;'));
 assert.ok(source.includes("battle.on('deploy',({unit}={})=>applyAttr(unit))"));
});
test('V5.2.2 runs only 28 ATK tests and preserves old runner',()=>{
 const p=fs.readFileSync(path.join(ROOT,'scripts/run-v522-attr.mjs'),'utf8');
 assert.ok(p.includes("filter(j=>j.kind==='attribute-repair')"));
 assert.ok(p.includes('nativeBattlesPlanned:28'));
 assert.ok(p.includes('all.length===28'));
 assert.ok(fs.existsSync(path.join(ROOT,'scripts/run-v521-tests.mjs')));
});
