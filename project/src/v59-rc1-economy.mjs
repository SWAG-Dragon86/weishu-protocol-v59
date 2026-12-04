import assert from 'node:assert/strict';

export function observeRc1Funds(match) {
  const changes = [];
  const opening = new Map(match.order.map(player => [player.playerId, player.funds]));
  for (const player of match.order) {
    let value = player.funds;
    let operation;
    Object.defineProperty(player, 'funds', {
      enumerable:true,
      get:() => value,
      set(after) {
        assert.ok(Number.isSafeInteger(after) && after >= 0, 'Invalid wallet for ' + player.playerId);
        if (after === value) return;
        assert.ok(operation, 'Untracked wallet mutation for ' + player.playerId);
        if (operation.name === 'addFunds') {
          assert.equal(after, Math.max(0, value + Math.trunc(operation.args[0])));
        } else if (operation.name === 'spend') {
          assert.equal(after, value - Math.max(0, Math.trunc(operation.args[0])));
        } else {
          assert.equal(after, 0, 'Only the native round reset or elimination may erase funds');
        }
        changes.push({ player:player.playerId, round:match.round, phase:match.phase,
          operation:operation.name, reason:operation.args[1]?.reason ?? null, before:value, after });
        value = after;
      },
    });
    for (const name of ['addFunds', 'spend', 'endPrep', 'eliminate']) {
      const original = player[name];
      assert.equal(typeof original, 'function', name);
      player[name] = function (...args) {
        const previous = operation;
        operation = { name, args };
        try { return original.apply(this, args); }
        finally { operation = previous; }
      };
    }
  }
  return () => {
    const closing = new Map(opening);
    for (const row of changes) {
      assert.equal(closing.get(row.player), row.before, 'Wallet continuity');
      closing.set(row.player, row.after);
    }
    for (const player of match.order) assert.equal(closing.get(player.playerId), player.funds);
    return { opening:Object.fromEntries(opening), closing:Object.fromEntries(closing), changes };
  };
}

export function observeNativeEquipmentReturns(match, events) {
  const dispatcher = match.dispatcher;
  const invoke = dispatcher._call;
  dispatcher._call = function (player, key, handler, hook, source, ...args) {
    if (key !== 'garrison:SERVER_UPGRADE_SELF_EQUIP') {
      return invoke.call(this, player, key, handler, hook, source, ...args);
    }
    const carried = (source.piece?.items ?? []).map(({ uid, id }) => ({ uid, id }));
    const result = invoke.call(this, player, key, handler, hook, source, ...args);
    for (const { uid, id: from } of carried) {
      const returned = player.find(uid);
      const id = returned?.piece.id;
      if (returned && returned.area !== 'equipped' && id !== from) {
        events.push({ round:match.round, player:player.playerId, hook:'itemUpgrade', kind:'item',
          uid, from, id, source:key, garrisonId:source.garrisonId, holderUid:source.piece.uid });
      }
    }
    return result;
  };
}
