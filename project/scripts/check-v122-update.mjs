import assert from 'node:assert/strict';
import { test } from 'node:test';
Object.assign(process.env,{SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V59_ROUTES:'research'});
const engine = new URL('../运行环境/v59-economy-v2-engine/',import.meta.url);
const {DATA,makeMatch}=await import(new URL('test/match/harness.js',engine));
const {bossPoolHp}=await import(new URL('server/match/finalAssault.js',engine));
const control={...DATA,config:{...DATA.config,weishuHumanPlaytest:{...DATA.config.weishuHumanPlaytest,endlessMilestones:undefined}}};
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<Math.max(1e-7,Math.abs(expected)*1e-9),String(actual)+' != '+String(expected));
for(const difficulty of ['NORMAL','ABYSS']) test('native '+difficulty+' endless milestones: scaling, real enemy spawn and shared boss pool',t=>{
 const opts={mode:'coop',humans:4,difficulty,seed:20261127};
 const old=makeMatch({...opts,data:control}).start(), updated=makeMatch(opts).start();
 for(const h of [old,updated]){t.after(()=>h.m.dispose());h.toPrep(1);}
 const samples=[];
 for(const r of [14,15,20,21,39,40,41,60,61,81,101]){
  const stage=Math.floor((r-1)/20);
  const a=old.m.gd.enemyScale(r),b=updated.m.gd.enemyScale(r);
  close(b.hpMul,a.hpMul*(1+.25*stage));close(b.atkMul,a.atkMul*(1+.10*stage));close(b.speedMul,a.speedMul);
  const bossId=old.m.bossId;assert.ok(bossId);
  old.m.round=r;updated.m.round=r;
  close(bossPoolHp(updated.m.gd,bossId,4),Math.round(bossPoolHp(old.m.gd,bossId,4)*(1+.25*stage)));
  samples.push({r,stage,hp:b.hpMul,atk:b.atkMul,boss:bossPoolHp(updated.m.gd,bossId,4)});
 }
 for(const r of [20,21,40,41,61]){
  const spawn=h=>{h.m.startRound(r);const battle=h.m._normalBattle(h.m.order[0]);for(let i=0;i<400&&!battle.enemies.length;i++)battle.step();assert.ok(battle.enemies.length,'native spawn R'+r);return battle.enemies[0];};
  const a=spawn(old),b=spawn(updated),stage=Math.floor((r-1)/20);
  assert.equal(a.defId,b.defId);close(b.s.maxHp,a.s.maxHp*(1+.25*stage));close(b.s.atk,a.s.atk*(1+.10*stage));
 }
 t.diagnostic(JSON.stringify(samples));
});
