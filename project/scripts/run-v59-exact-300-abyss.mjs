import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Match } from '../Stronghold-Protocol/server/match/Match.js';
import { GameData } from '../Stronghold-Protocol/server/match/gamedata.js';
import { auditSSOT } from '../src/ssot.mjs';

const { values } = parseArgs({ options:{ out:{ type:'string' } } });
const root = fileURLToPath(new URL('../',import.meta.url));
const out = values.out ? path.resolve(values.out) :
  path.join(root,'results','v59-exact-300-abyss-' + Date.now());
const table = JSON.parse(fs.readFileSync(path.join(root,'reports/v59-integration/pending-approval.json'),'utf8'));
const pack = table.packages.firstBoss;
const curve = table.decisions.find(row => row.id === 'route.legacy_rule_016').recommended;
const expected = table.decisions.find(row => row.id === 'boss.pilot-20261127.scaling').recommended;
assert.ok(auditSSOT(root).ok);
assert.equal(expected.nativeDifficulty,'ABYSS');

// The native paired entry owns the fresh R1 ledger and copies the main bond at 300.
// Select ABYSS for the terminal research encounter while leaving the natural Match policy intact.
const original = Match.prototype.startFinalAssault;
let researchOpens = 0;
Match.prototype.startFinalAssault = function (hidden) {
  if (hidden || !this._v54?.audit().endlessStarted) return original.call(this,hidden);
  researchOpens++;
  const naturalData = this.gd;
  const naturalNewBattle = this.newBattle;
  this.gd = new GameData(this.data,'mode_multi_abyss');
  this.newBattle = function (opts,...rest) {
    return naturalNewBattle.call(this,{ ...opts,flags:{ ...opts.flags,weishuEternalLeaderCurve:curve } },...rest);
  };
  try { return original.call(this,hidden); }
  finally {
    this.gd = naturalData;
    this.newBattle = naturalNewBattle;
  }
};

const nativeEntry = fileURLToPath(new URL('./run-v59-native-paired.mjs',import.meta.url));
process.argv = [process.execPath,nativeEntry,'--seed-list',String(pack.seed),'--rounds','50',
  '--bridge-only','--mature-bridge','--reuse-gear','--adaptive-rosters','--adapt-layout',
  '--historical-operators','--approved-loadouts','--locked-economy','--boss-preview','--strict-300','--out',out];
try { await import('./run-v59-native-paired.mjs'); }
finally { Match.prototype.startFinalAssault = original; }

const ledger = path.join(out,pack.seed + '-mature-bridge-adaptive-layout.json');
const trace = JSON.parse(fs.readFileSync(ledger,'utf8'));
const study = trace.bossPreview;
assert.ok(trace.executionPassed,trace.error);
assert.equal(researchOpens,1);
assert.equal(study.maxHp,expected.poolHp);
assert.equal(study.boss,expected.bossId);
assert.equal(study.scenarioRound,expected.scenarioRound);
assert.equal(study.requestedSeconds,60);
assert.equal(study.status,'RESEARCH_EXACT_300');
assert.equal(study.sourceRound,50);
assert.equal(trace.formalBossAccepted,0);
assert.equal(study.battleInputs.length,2);
assert.deepEqual(study.battleInputs.flatMap(field=>field.players.map(seat=>seat.playerId)).sort(),pack.seats.map(seat=>seat.player).sort());
const seats = pack.seats.map(seat => {
  const receipt = trace.receipts.find(row=>row.player === seat.player);
  const field = study.fields.find(row=>row.players.includes(seat.player));
  const input = study.battleInputs.flatMap(row=>row.players).find(row=>row.playerId === seat.player);
  assert.equal(input.bonds[seat.bondId].layers,300);
  assert.ok(input.weishuResearchRoutes.some(route=>route.routeId === seat.routeId));
  assert.ok(receipt.majorLayers >= 300 && receipt.targetEliteOnBoard === 8 && receipt.targetEliteGearOnBoard === 16 && receipt.equipmentProven);
  const untouched = study.seats.find(row=>row.playerId === seat.player);
  assert.deepEqual(input.units.map(({ uid,chessId,items,skillIndex,moduleId })=>({ uid,chessId,items,skillIndex,moduleId })),
    untouched.units.map(({ uid,chessId,items,skillIndex,moduleId })=>({ uid,chessId,items,skillIndex,moduleId })));
  return { player:seat.player,major:seat.major,naturalLayers:receipt.majorLayers,studyLayers:300,
    routeId:seat.routeId, route:field.researchRouteEvents[seat.player]?.[seat.routeId] ?? {},
    creditedHpRemoved:study.creditedBySeat[seat.player] ?? 0 };
});
const unattributed = study.bossHits.filter(hit=>!hit.player).reduce((sum,hit)=>sum+hit.amount,0);
const result = { status:'RESEARCH_EXACT_300_ABYSS',formalBossTrials:0,formalBossAccepted:0,
  seed:pack.seed,provenanceDigest:pack.digest,curve,pool:study.maxHp,requestedSeconds:study.requestedSeconds,
  seconds:study.seconds,hpRemoved:study.damage,hpLeft:study.hpLeft,share:study.share,thresholdMet:study.thresholdMet,
  unattributed,hitCaps:study.hitCaps.length,seats,ledger:path.basename(ledger) };
fs.writeFileSync(path.join(out,'research-summary.json'),JSON.stringify(result,null,2)+'\n',{ flag:'wx' });
console.log(JSON.stringify(result));
