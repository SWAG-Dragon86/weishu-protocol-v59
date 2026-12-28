// Voluntary departures after the initial final assault have their own settled result.
export const endlessRetirementPatches = {
  'server/lobby.js': [
    ["    this.removeMember(room, session.playerId);\n    return OK;\n  }\n\n  /**\n   * room.spectate",
     "    this.callMatch(room, 'settleEndlessRetirement', session.playerId);\n    this.removeMember(room, session.playerId);\n    return OK;\n  }\n\n  /**\n   * room.spectate"],
    ["    if (msg.t === 'g.leave') {\n      this.removeMember(room, session.playerId);",
     "    if (msg.t === 'g.leave') {\n      this.callMatch(room, 'settleEndlessRetirement', session.playerId);\n      this.removeMember(room, session.playerId);"],
  ],
  'server/match/match/platform.js': [
    ["import { syntheticResult } from '../fields.js';",
     "import { syntheticResult } from '../fields.js';\nimport { buildResult } from '../results.js';"],
    ["  onLeave(playerId) {",
     `  // Called only for an explicit leave request, while the seat can still receive its result.
  settleEndlessRetirement(playerId) {
    const ps = this.players.get(playerId);
    if (!this._v54?.endlessStarted || this.round < 15 || this.ended || this.disposed ||
        !ps?.alive || ps.left || ps.isBot || ps._weishuEndlessRetired) return;
    const roundsPassed = this.phase === PHASE.SETTLE ? this.round : this.round - 1;
    const result = buildResult(this, {
      victory: true, hiddenReached: this.hiddenReached, hiddenCleared: false,
      reason: 'endless-retired', retiringPlayerId: playerId, roundsPassed,
    });
    ps._weishuEndlessRetired = result.players.find(row => row.playerId === playerId);
    this.sendTo(playerId, { ...result, playerId });
    this.toast(ps, 'success', '模拟完成');
  }

  onLeave(playerId) {`],
    ["        this.finish({ victory: false, reason: 'abandoned' });",
     "        this.finish(ps._weishuEndlessRetired ? { victory: true, reason: 'endless-retired' } : { victory: false, reason: 'abandoned' });"],
  ],
  'server/match/match/intents.js': [
    ["case 'g.leave': this.onLeave(ps.playerId); return OK;",
     "case 'g.leave': this.settleEndlessRetirement(ps.playerId); this.onLeave(ps.playerId); return OK;"],
  ],
  'server/match/results.js': [
    ["  const teamRounds = victory ? gd.bossRound + (hiddenCleared ? 1 : 0) : Math.max(0, Math.min(m.round, gd.bossRound) - 1);",
     "  const teamRounds = outcome.roundsPassed ?? (outcome.reason === 'endless-retired' ? Math.max(14, m.round - 1, ...players.map(ps => ps._weishuEndlessRetired?.roundsPassed ?? 0)) : victory ? gd.bossRound + (hiddenCleared ? 1 : 0) : Math.max(0, Math.min(m.round, gd.bossRound) - 1));"],
    ["  const rows = players.map((ps) => {\n    const roundsPassed",
     "  const rows = players.map((ps) => {\n    if (ps._weishuEndlessRetired) return { ...ps._weishuEndlessRetired, left: ps.left };\n    const roundsPassed"],
    ["    const cleared = victory && ps.alive;",
     "    const cleared = victory && ps.alive && (outcome.retiringPlayerId == null || outcome.retiringPlayerId === ps.playerId);\n    // Endless rounds do not change the original R14 reward table.\n    const rewardRounds = outcome.reason === 'endless-retired' ? Math.min(14, roundsPassed) : roundsPassed;"],
    ["trophiesFor(gd, roundsPassed, cleared && hiddenCleared)", "trophiesFor(gd, rewardRounds, cleared && hiddenCleared)"],
    ["rewardFor(gd, roundsPassed),", "rewardFor(gd, rewardRounds),"],
    ["    roundsPassed: teamRounds,\n    hiddenReached,",
     "    roundsPassed: teamRounds,\n    ...(outcome.reason === 'endless-retired' ? { lastRound: m.round } : {}),\n    hiddenReached,"],
  ],
  'server/match/weishuV54.mjs': [
    ["    if(won && interval && endlessStarted && this.round===nextBoss && this.phase==='FINAL_ASSAULT'){",
     "    if(won && args?.reason!=='endless-retired' && interval && endlessStarted && this.round===nextBoss && this.phase==='FINAL_ASSAULT'){"],
  ],
};

