import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { engine, root, traitDigest } from './prepare-v59-rc1.mjs';
import { loadSSOT } from '../src/ssot.mjs';
import { withLockedFirstBossEconomy } from '../src/v59-formal-boss.mjs';
import { selectAvailableRosters } from '../src/v59-natural-rosters.mjs';
import { roleBattleUnits, roleTargets, selectResearchRosters } from '../src/v59-trait-rosters.mjs';

assert.ok(traitDigest,'Use --trait-v12');
const load = file => import(pathToFileURL(join(engine,file)));
const [{getData},{makeMatch}]=await Promise.all([load('server/data.js'),load('test/match/harness.js')]);
const {rules,covenants}=loadSSOT(root);
const bundle=withLockedFirstBossEconomy(getData(),rules.economy);
const majors=Object.fromEntries(covenants.major.map(row=>[row.name,row]));
const preferred=['维多利亚','伊比利亚','萨尔贡','阿戈尔'];
const results=[];
for(const seed of [20261124,20261126,20261127]){
  const {m}=makeMatch({mode:'coop',difficulty:'NORMAL',humans:4,bots:0,seed,data:bundle,fake:false,instant:true});
  try {
    const old=selectAvailableRosters(m,majors,rules,preferred);
    const role=selectResearchRosters(m,majors,rules,preferred,'role-first');
    const layout=selectResearchRosters(m,majors,rules,preferred,'role-layout');
    assert.deepEqual(old.selected.map(row=>row.major),role.selected.map(row=>row.major));
    assert.deepEqual(role.selected.map(row=>row.chosen),layout.selected.map(row=>row.chosen));
    assert.equal(role.candidates.length,11);
    for(const roster of role.candidates){
      if(!roster.active)continue;
      assert.equal(roster.chosen.length,8,roster.major);
      assert.equal(new Set(roster.chosen.map(row=>row.id)).size,8,roster.major);
      assert.ok(roster.chosen.some(row=>row.roles.includes('grow')));
      assert.ok(roster.chosen.some(row=>row.roles.includes('damage')));
      assert.ok(roster.chosen.some(row=>row.roles.includes('block')));
      assert.deepEqual(roster.bridgeChosen,old.candidates.find(row=>row.major===roster.major).chosen);
      const fixture=roleBattleUnits(bundle,roster.bondId,rules.kjerag.squad);
      assert.deepEqual(new Set(fixture.map(row=>m.gd.baseIdOf(row.chessId))),new Set(roster.chosen.map(row=>row.id)));
      for(const member of roster.chosen){
        assert.ok(m.pool.entries.get(member.id).cap>0);
        assert.ok(m.gd.mergeCount(member.id)>1);
        assert.ok(m.gd.goldenIdOf(member.id));
      }
      if(roster.major==='谢拉格')assert.deepEqual(roster.chosen.map(row=>row.name),rules.kjerag.squad);
    }
    for(const major of ['维多利亚','萨尔贡']){
      const roster=role.candidates.find(row=>row.major===major);
      if(!roster.active)continue;
      assert.deepEqual(roster.chosen.map(row=>row.name),roleTargets[major].map(([name])=>name));
      assert.equal(roster.addedRoleTargets.length,3,major);
    }
    results.push({seed,covenants:role.selected.map(row=>row.major),roles:role.candidates.length});
  }finally{m.dispose();}
}
console.log(JSON.stringify({passed:true,traitDigest,results}));
