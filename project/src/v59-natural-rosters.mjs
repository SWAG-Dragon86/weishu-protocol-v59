import { buildStrictRoster, visibleName } from './v56-economy-policy.mjs';

// Keep the bundled first-season card and its kit together under unused shop IDs.
export function withResearchAurora(target, source) {
  const normal = source.chess.chess_char_3_02_a;
  const elite = source.chess[normal?.goldenId];
  if (normal?.charId !== 'char_422_aurora' || elite?.charId !== normal.charId ||
      !normal.bonds.includes('kjeragShip') || !target.bonds.kjeragShip) {
    throw Error('Exact pinned Aurora pair is unavailable');
  }
  const baseId = 'chess_x_weishu_aurora_a', goldenId = 'chess_x_weishu_aurora_b';
  const chess = { ...target.chess }, garrisons = { ...target.garrisons };
  for (const [record, chessId] of [[normal, baseId], [elite, goldenId]]) {
    if (Object.hasOwn(chess, chessId)) throw Error(`Stock already has ${chessId}`);
    for (const id of record.garrisonIds) {
      if (!source.garrisons[id] || Object.hasOwn(garrisons, id)) throw Error(`Aurora garrison conflict ${id}`);
      garrisons[id] = source.garrisons[id];
    }
    const { identifier, ...form } = record;
    chess[chessId] = { ...form, chessId, baseId, goldenId,
      upgradeChessId:record.isGolden ? null : goldenId, kitRef:'char_422_aurora' };
  }
  return { ...target, chess, garrisons };
}

export function selectAvailableRosters(match, majors, rules, preferred) {
  const off = new Set([...match.disabledBonds, ...match.staticInactiveBonds]);
  const candidates = Object.keys(majors).map(major => {
    const bondId = match.gd.bondIds.find(id => visibleName(match.gd.bond(id)) === major);
    return {
      ...buildStrictRoster(match.gd, match.pool, major, majors, rules, { bondId }),
      bondId,
      active: Boolean(bondId && !off.has(bondId)),
    };
  });
  const choices = candidates.filter(row => row.active && row.eightMapped)
    .sort((a, b) => {
      const preference = row => preferred.includes(row.major) ? preferred.indexOf(row.major) : preferred.length;
      const cost = row => row.chosen.reduce((total, card) => total + card.tier, 0);
      return preference(a) - preference(b) || cost(a) - cost(b);
    });
  const selected = preferred.map(major => {
    const same = choices.findIndex(row => row.major === major);
    if (same >= 0) return choices.splice(same, 1)[0];
    return null;
  });
  return {
    candidates,
    selected: selected.map((value, seat) => value ?? choices.shift() ??
      candidates.find(row => row.major === preferred[seat])),
  };
}
