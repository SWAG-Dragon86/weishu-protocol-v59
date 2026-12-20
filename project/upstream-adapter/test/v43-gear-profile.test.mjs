import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const p=JSON.parse(fs.readFileSync(new URL('../data/V4.3_候选装备_研究用途.json',import.meta.url),'utf8'));
const names=['雪猎','初雪','极光','灵知','银灰','凛御银灰','圣聆初雪','锏'];
test('each of eight elites has exactly two item ids',()=>{
 assert.deepEqual(Object.keys(p.equipment),names);
 for(const n of names){assert.equal(p.equipment[n].length,2);assert.equal(new Set(p.equipment[n]).size,2)}
});
test('every selected item is a documented golden equipment candidate',()=>{
 for(const v of Object.values(p.equipment))for(const id of v)assert.ok(p.items[id]);
});
test('research loadout explicitly disclaims economic proof',()=>{
 assert.equal(p.status.includes('未确认经济可得性'),true);
 assert.equal(p.status.includes('严禁当作300层定稿装备'),true);
});
