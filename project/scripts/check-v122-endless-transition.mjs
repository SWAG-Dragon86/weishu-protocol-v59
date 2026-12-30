import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(process.env,{SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V59_ROUTES:'research',SP_COMBAT:'server'});
const engine=new URL('../运行环境/v59-economy-v2-engine/',import.meta.url);
const {DATA,makeMatch}=await import(new URL('test/match/harness.js',engine));
const {Battle}=await import(new URL('server/sim/Battle.js',engine));
const control={...DATA,config:{...DATA.config,weishuHumanPlaytest:{...DATA.config.weishuHumanPlaytest,endlessMilestones:undefined}}};
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<Math.max(1e-7, Math.abs(expected)*1e-9),actual+' != '+expected);
const ordinaryRounds=new Set([20,22,40,41,60,61,80,81,100,101]);

function startAtRound(h, round) {
  const m=h.m;
  if(m.round!==round) m.startRound(round);
  if(m.round!==round) assert.ok(h.drive(()=>m.round===round,{ready:false}),'round offer settles');
  assert.equal(m.round,round);
}

function firstSpawn(battle, predicate) {
  assert.ok(battle instanceof Battle, 'native Battle only');
  for(let tick=0;tick<900;tick++){
    const unit=battle.enemies.find(predicate);
    if(unit){assert.equal(battle.errorCount,0);return unit;}
    battle.step();
  }
  assert.fail('expected enemy did not spawn in '+battle.fieldId);
}

function enterEndless(h) {
  // A controlled completed-boss boundary, using the live transition implementation.
  h.m.round=14;h.m.phase='FINAL_ASSAULT';h.m.finish({victory:true});
  assert.equal(h.m.round,15);
  assert.equal(h.m._v54.endlessStarted,true);
  assert.equal(h.m.gd.bossRound,21);
}

for(const difficulty of ['FUNNY','NORMAL','HARD','ABYSS']) test('native '+difficulty+': all four fields and recurring bosses across R20-R101',t=>{
  const opts={mode:'coop',humans:4,difficulty,seed:20261127,instant:false,captureFrames:false};
  const old=makeMatch({...opts,data:control}).start();
  const latest=makeMatch(opts).start();
  for(const h of [old,latest]){t.after(()=>h.m.dispose());h.toPrep(1);enterEndless(h);}
  const report={difficulty,ordinary:[],bosses:[]};
  for(let round=15;round<=101;round++){
    for(const h of [old,latest]) startAtRound(h,round);
    const stage=Math.floor((round-1)/20);
    const hpGrowth=1+.25*stage,atkGrowth=1+.10*stage;
    assert.equal(old.m.gd.bossRound,latest.m.gd.bossRound);
    if(round===latest.m.gd.bossRound){
      for(const h of [old,latest]){h.m.startFinalAssault(false);assert.equal(h.m.fields.length,2);h.m.runner.stop();}
      const pools=[old.m.bossPool,latest.m.bossPool];
      close(pools[1].maxHp,Math.round(pools[0].maxHp*hpGrowth));
      let leader='';
      for(let field=0;field<2;field++){
        const a=old.m.fields[field].battle,b=latest.m.fields[field].battle;
        const first=firstSpawn(a,e=>e.isBoss),second=firstSpawn(b,e=>e.isBoss);
        assert.equal(first.defId,second.defId);leader=second.defId;
        assert.equal(a.sharedBoss,pools[0]);assert.equal(b.sharedBoss,pools[1]);
        assert.equal(first.bossPool,pools[0]);assert.equal(second.bossPool,pools[1]);
        assert.equal(second.base.maxHp,pools[1].maxHp);
      }
      report.bosses.push({round,leader,oldHp:pools[0].maxHp,newHp:pools[1].maxHp,hpGrowth,fields:2});
      for(const h of [old,latest]) {
        // Complete the next controlled boss boundary to verify the real R+7 rotation.
        h.m.finish({victory:true});assert.equal(h.m.round,round+1);assert.equal(h.m.gd.bossRound,round+7);
      }
    } else if(ordinaryRounds.has(round)){
      let sample;
      for(let seat=0;seat<4;seat++){
        const a=firstSpawn(old.m._normalBattle(old.m.order[seat]),()=>true);
        const b=firstSpawn(latest.m._normalBattle(latest.m.order[seat]),()=>true);
        assert.equal(a.defId,b.defId);
        close(b.s.maxHp,a.s.maxHp*hpGrowth);close(b.s.atk,a.s.atk*atkGrowth);
        close(b.s.def,a.s.def);close(b.s.res,a.s.res);
        if(seat===0)sample={round,enemy:b.defId,oldHp:a.s.maxHp,hp:b.s.maxHp,oldAtk:a.s.atk,atk:b.s.atk,hpGrowth,atkGrowth,seats:4};
      }
      report.ordinary.push(sample);
    }
  }
  assert.equal(report.ordinary.length,ordinaryRounds.size);
  assert.deepEqual(report.bosses.map(b=>b.round),[21,28,35,42,49,56,63,70,77,84,91,98]);
  assert.deepEqual(old.logs.error,[]);assert.deepEqual(latest.logs.error,[]);
  t.diagnostic(JSON.stringify(report));
});
