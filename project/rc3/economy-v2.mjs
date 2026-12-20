import { createHash } from 'node:crypto';

export const economyV2 = Object.freeze({ cap: 15, upgradePrices: [5, 7, 10, 10, 10], freeRefreshes: 5 });
export function incomeV2(round, cap = economyV2.cap) {
  if (round === 0) return 0;
  return round <= 5 ? 5 + round : Math.min(cap, 10 + Math.floor((round - 5) / 2));
}

// Apply only to a separate candidate data bundle. Existing approved and RC3 data are left intact.
export function applyEconomyV2(config, chess, { cap = 15, freeRefreshes = 5 } = {}) {
  const next = structuredClone(config);
  const settings = next.weishuHumanPlaytest;
  if (!settings || settings.feedbackRevision !== 22) throw new Error('Expected human playtest revision 22');
  const income = Array.from({ length: 51 }, (_, round) => incomeV2(round, cap));
  const upgradePrices = [...economyV2.upgradePrices];
  const removedFixedPrices = [];
  // The current instruction sets every normal shop base price to 3 and every normal sale to 1.
  // Preserve elite-specific prices and all existing trait discounts/extra income hooks.
  for (const key of ['fixedChessPrices', 'fixedChessBuyPrices']) {
    for (const [id, value] of Object.entries(settings[key] ?? {})) {
      if (chess[id] && !chess[id].isGolden) {
        removedFixedPrices.push({ key, id, name: chess[id].name, old: value, buy: 3, sell: 1 });
        delete settings[key][id];
      }
    }
  }
  for (const mode of Object.values(next.modes)) {
    const economy = mode.economy = { ...mode.economy, income, incomeCap: cap, refreshPrice: 1 };
    for (const [key, normal] of [['chessPrice', 3], ['chessSell', 1]]) {
      economy[key] = { ...economy[key] };
      for (let tier = 1; tier <= 6; tier++) economy[key][tier] = { ...economy[key][tier], normal };
    }
    mode.upgradePrices = upgradePrices;
  }
  const profile = { status: 'RESEARCH_CANDIDATE', baseRevision: settings.feedbackRevision, cap, income, upgradePrices,
    normalBuy: 3, normalSell: 1, refreshPrice: 1, freeRefreshes, freeRefreshFromRound: 15, removedFixedPrices };
  profile.digest = createHash('sha256').update(JSON.stringify(profile)).digest('hex');
  next.weishuEconomyV2 = profile;
  settings.income = income;
  settings.upgradePrices = upgradePrices;
  settings.economyDigest = profile.digest;
  delete settings.upgradePriceApprovalId;
  delete settings.approvedPackage;
  return next;
}
