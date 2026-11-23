import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { getData, loadData, versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { loadSSOT } from '../src/ssot.mjs';
import { withResearchAurora } from '../src/v59-natural-rosters.mjs';
import { withHistoricalOperatorResearch } from '../src/v59-research-cards.mjs';
import { authorizeFirstBoss, checkFirstBossPackage, checkBossResult, withLockedFirstBossEconomy } from '../src/v59-formal-boss.mjs';
import { GameData } from '../Stronghold-Protocol/server/match/gamedata.js';

const root = fileURLToPath(new URL('../',import.meta.url));
const table = JSON.parse(fs.readFileSync(path.join(root,'reports/v59-integration/pending-approval.json'),'utf8'));
const ssot = loadSSOT(root);
const data = withLockedFirstBossEconomy(
  withHistoricalOperatorResearch(withResearchAurora(getData(),loadData(versionDataDir('act1autochess'),{ expected:[] }))),ssot.rules.economy);
const context = { root,data,ssot };
const valid = checkFirstBossPackage(table,context);

test('first Boss validates all 190 decision IDs against the pinned ABYSS profile', () => {
  assert.equal(valid.pack.fields.length,190);
  assert.equal(valid.baseline.poolHp,12000000);
  assert.equal(valid.baseline.leaderBase.def,600);
  assert.equal(valid.baseline.leaderBase.res,40);
});

test('formal roster uses only the locked base economy and leaves public vanilla untouched', () => {
  const native = new GameData(getData(),'mode_multi_normal');
  const formal = new GameData(data,'mode_multi_normal');
  assert.equal(native.income(1),4);
  assert.equal(native.income(50),12);
  assert.deepEqual([1,2,14,15,50].map(round => formal.income(round)),[6,7,19,19,19]);
  assert.equal(formal.chessPrice('chess_char_1_12_a'),3);
  assert.equal(formal.chessPrice('chess_char_3_13_a'),1);
  assert.equal(formal.sellPrice('chess_char_1_12_a'),1);
  assert.equal(formal.leftoverKeptBands.length,0);
});

test('a candidate or unrelated approval cannot authorize the run', () => {
  assert.throws(() => authorizeFirstBoss(valid,table.packages.firstBoss),/receipt/);
  const signed = { schema:'weishu.v59.user-approval/2',packageId:valid.pack.id,digest:valid.digest,
    approvedIds:[...valid.pack.fields],decision:'APPROVED',reference:'unit fixture only' };
  assert.doesNotThrow(() => authorizeFirstBoss(valid,signed));
  assert.throws(() => authorizeFirstBoss(valid,{ ...signed,digest:'a'.repeat(64) }),/different proposal/);
  assert.throws(() => authorizeFirstBoss(valid,{ ...signed,reference:'' }),/reference/);
  assert.throws(() => authorizeFirstBoss(valid,{ ...signed,approvedIds:signed.approvedIds.slice(1) }),/190 items/);
  assert.throws(() => authorizeFirstBoss(valid,{ ...signed,approvedIds:[...signed.approvedIds.slice(1),signed.approvedIds[1]] }),/Duplicate/);
  assert.throws(() => authorizeFirstBoss(valid,{ ...signed,approvedIds:[...signed.approvedIds.slice(1),'other'] }),/differ from package/);
});

test('invalid input IDs, missing fields, data drift and shared pool conflicts stop the gate', () => {
  const malformed = [
    [copy => { copy.packages.firstBoss.fields.pop(); },/approval scope/],
    [copy => { copy.decisions.find(row => row.blocksFirstBoss && row.id.endsWith('customElite')).fields.pop(); },/customElite/],
    [copy => { copy.packages.firstBoss.runtimeHash = '0'.repeat(64); },/Runtime drift/],
    [copy => { copy.packages.firstBoss.digest = '0'.repeat(64); },/Proposal digest/],
  ];
  for (const [change,pattern] of malformed) {
    const copy = structuredClone(table);
    change(copy);
    assert.throws(() => checkFirstBossPackage(copy,context),pattern);
  }
});

test('Boss report reconciles attribution and rejects coerced layer numbers', () => {
  const seats = valid.pack.seats.map(row => ({ playerId:row.player,majorLayers:313 }));
  const pairs = [valid.pack.seats.slice(0,2),valid.pack.seats.slice(2)];
  const fields = pairs.map(pair => ({ players:pair.map(row => row.player),errors:0,
    researchRouteEvents:Object.fromEntries(pair.map(row => [row.player,{ [row.routeId]:{ damageHits:1 } }])) }));
  const battleInputs = pairs.map(pair => ({ enemyScale:valid.baseline.enemyScale,
    players:pair.map(row => ({ playerId:row.player,bonds:{ [row.bondId]:{ layers:313 } } })) }));
  const trial = { ...valid.baseline,seats,fields,battleInputs,boss:valid.baseline.bossId,maxHp:valid.baseline.poolHp,
    hpLeft:9000000,requestedSeconds:60,seconds:60,thresholdMet:true,damage:3000000,
    endState:'WINDOW_ELAPSED',runnerCrashes:0,matchErrors:0,
    creditedBySeat:{ p_0:2700000 },bossHits:[{ player:'p_0',seconds:10,amount:2700000 },{ player:null,seconds:50,amount:300000 }] };
  assert.ok(checkBossResult(valid,trial).passed);
  assert.equal(checkBossResult(valid,{ ...trial,seconds:59 }).passed,false);
  assert.equal(checkBossResult(valid,{ ...trial,endState:'TEAM_DEFEAT' }).passed,false);
  assert.throws(() => checkBossResult(valid,{ ...trial,thresholdMet:false }),/false/);
  assert.throws(() => checkBossResult(valid,{ ...trial,creditedBySeat:{ p_0:3000000 } }),/p_0/);
  battleInputs[0].players[0].bonds[valid.pack.seats[0].bondId].layers = 300;
  assert.throws(() => checkBossResult(valid,trial),/changed the natural layer/);
});
