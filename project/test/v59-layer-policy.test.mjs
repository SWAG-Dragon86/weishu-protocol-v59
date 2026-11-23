import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeMatch } from '../Stronghold-Protocol/test/match/harness.js';
import { buildBattleSpec, createBattleFromSpec } from '../Stronghold-Protocol/server/sim/spec.js';
import { collectViolations } from '../Stronghold-Protocol/server/match/invariants.js';
import { validateClientResult } from '../Stronghold-Protocol/server/match/fields.js';
import { withLiveLayers } from '../Stronghold-Protocol/public/js/ui/watchBonds.js';

for (const custom of [true, false]) {
  test((custom ? 'custom' : 'original') + ' Match, Battle wire, validation, settlement and HUD agree at 999 layers', () => {
    const before = process.env.SP_WEISHU_V54;
    process.env.SP_WEISHU_V54 = custom ? '1' : '0';
    let harness;
    try {
      harness = makeMatch({ mode: 'coop', difficulty: 'NORMAL', humans: 4, fake: false,
        clientCombat: false, instant: true, botRehearsal: 0, captureFrames: false });
      const match = harness.m;
      harness.start();
      harness.toPrep(1);
      const player = match.order[0];
      const id = match.gd.bondIds.find(bond => player.bonds[bond]);
      assert.ok(id);
      // Boundary fixture only. An actual game accrues layers through ordinary rewards.
      player.layers[id] = 997;
      player.recompute();
      assert.equal(player.addLayers(id, 1), 1);
      const opts = match._normalOpts(player);
      const spec = JSON.parse(JSON.stringify(buildBattleSpec({ ...opts, battleId: 'layer-check' })));
      assert.equal(spec.flags.bondLayerCap, custom ? 0 : undefined);
      const battle = createBattleFromSpec(spec, match.ds, { quiet: true });
      battle.start();
      const gain = battle.addLayers(player.playerId, id, 4, 'boundary test');
      assert.equal(gain, custom ? 4 : 1);
      const nativeResult = battle.runToEnd(6000);
      const verified = validateClientResult(spec, nativeResult);
      assert.ok(verified.ok, verified.reason);
      const ownResult = nativeResult.perPlayer[player.playerId];
      assert.equal(ownResult.layerGains[id], gain);

      player.pendingLayerGains = { [id]: ownResult.layerGains[id] };
      const reached = custom ? 1002 : 999;
      assert.equal(player.bondsView()[id].layers, reached);
      const shown = withLiveLayers([{ bondId: id, layers: 998 }], { [id]: 1002 }, spec.flags.bondLayerCap);
      assert.equal(shown[0].layers, reached);
      match.lastResults = new Map([[player.playerId, ownResult]]);
      match.settle(null, null);
      assert.equal(player.layers[id], reached);
      assert.deepEqual(collectViolations(match), []);
    } finally {
      harness?.m.dispose();
      if (before === undefined) delete process.env.SP_WEISHU_V54;
      else process.env.SP_WEISHU_V54 = before;
    }
  });
}
