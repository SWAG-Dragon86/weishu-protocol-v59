import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {selectEightElites} from '../src/source-ledger.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const rules=JSON.parse(fs.readFileSync(path.join(root,'data/project-rules.json'),'utf8'));
const audit=JSON.parse(fs.readFileSync(path.join(root,'data/upstream-audit-20261117.json'),'utf8'));
const sources=['current','act2','act1'].map(version=>({version,records:Object.fromEntries(audit.operatorCandidates.filter(o=>o.source===version).map(o=>[
 o.chessId,{name:o.name,chessId:o.chessId,isGolden:true,tier:o.tier,charId:o.charId,stats:o.stats,status:o.status,
 skills:[{skillId:o.skillId}],modules:o.moduleId?[{uniEquipId:o.moduleId,level:o.moduleLevel}]:[]}
]))}));

test('all 8 custom Kjerag slots have real elite entries with selected skill and module',()=>{
 const x=selectEightElites(sources,rules);
 assert.deepEqual(x.errors,[]);
 assert.equal(x.entries.length,8);
 assert.equal(x.entries.filter(e=>e.moduleLevel>0).length,8);
 assert.equal(new Set(x.entries.map(e=>e.id)).size,8);
 assert.equal(Object.keys(x.records).length,8);
});

test('reference high-tier priority does not downgrade historical SilverAsh or Pramanix',()=>{
 const x=selectEightElites(sources,rules);
 const pick=name=>x.entries.find(e=>e.name===name);
 assert.equal(pick('银灰').version,'act1'); assert.equal(pick('银灰').tier,5);
 assert.equal(pick('初雪').version,'act1'); assert.equal(pick('初雪').tier,4);
 assert.equal(pick('极光').version,'act1');
 assert.equal(pick('凛御银灰').version,'current');
 assert.equal(pick('凛御银灰').moduleId,'uniequip_002_svash2');
 assert.ok(x.conflicts.some(c=>c.name==='银灰'&&c.kind==='tier-divergence'));
 assert.ok(x.conflicts.some(c=>c.name==='初雪'&&c.kind==='tier-divergence'));
});

test('all records preserve upstream skill+module, but are uniquely identified',()=>{
 const x=selectEightElites(sources,rules);
 for(const e of x.entries){
  const rec=x.records[e.id];
  assert.ok(rec.skills.some(s=>s.skillId===e.skillId));
  assert.ok(rec.modules.some(m=>m.uniEquipId===e.moduleId));
  assert.ok(rec.kitRef);
  assert.ok(rec.chessId.startsWith('custom_kjerag_'));
  assert.equal(rec.isGolden,true);
 }
});

test('no module in both current and chosen source must be treated as failure',()=>{
 const edited=sources.map(s=>({version:s.version,records:structuredClone(s.records)}));
 for(const s of edited)for(const rec of Object.values(s.records))if(rec.name==='灵知')rec.modules=[];
 const x=selectEightElites(edited,rules);
 assert.ok(x.errors.some(s=>s.includes('灵知')&&s.includes('模组')));
});

test('absence of elite operator must block a full eight-person run',()=>{
 const edited=sources.map(s=>({version:s.version,records:structuredClone(s.records)}));
 for(const s of edited)for(const [id,rec] of Object.entries(s.records))if(rec.name==='锏')delete s.records[id];
 const x=selectEightElites(edited,rules);
 assert.equal(x.entries.length,7);assert.ok(x.errors.some(s=>s.includes('锏')));
});

test('legacy option remains available without silently using it for high-tier selection',()=>{
 const x=selectEightElites(sources,rules,{policy:'legacy'});
 assert.equal(x.entries.length,8);
 assert.equal(x.entries.find(e=>e.name==='初雪').tier,3);
 assert.equal(x.entries.find(e=>e.name==='银灰').tier,5);
 assert.ok(x.errors.some(err=>err.includes('凛御银灰')&&err.includes('模组')));
});

test('records cannot declare a non-elite E1 phase as an elite operator',()=>{
 const edited=sources.map(s=>({version:s.version,records:structuredClone(s.records)}));
 for(const s of edited)for(const rec of Object.values(s.records))if(rec.name==='雪猎')rec.status.phase=1;
 const x=selectEightElites(edited,rules);
 assert.ok(x.errors.some(s=>s.includes('雪猎')));
});
