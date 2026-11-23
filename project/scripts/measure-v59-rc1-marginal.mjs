import assert from 'node:assert/strict';
import { covenants, rcDigest } from '../src/v59-rc1-data.mjs';

export function measureRc1Marginal({ observed, records, sourceForRoute, profiles, runTrial }) {
  assert.equal(observed.rc1Digest, rcDigest);
  const targetFraction = 1 / 30;
  const rates = new Map(observed.growth.map(row => [row.bond, row.averageLayersPerRound]));
  const rows = [];
  for (const covenant of covenants) {
    const bondId = covenant.bondId;
    const rate = rates.get(bondId);
    assert.ok(rate > 0, covenant.covenant + ' needs a measured positive rate');
    const route = records.find(row => row.covenant === covenant.covenant);
    const { bundle, members } = sourceForRoute(route);
    const increment = Math.max(1, Math.round(rate));
    const actualPrimaryEffectFraction = rate * covenant.recommendedSlope / covenant.oldAt200;
    const experimentSlope = Math.abs(actualPrimaryEffectFraction / targetFraction - 1) > 0.5
      ? covenant.oldAt200 * targetFraction / rate : null;
    const rawRc = bundle.config.weishuRC1;
    const alternative = experimentSlope === null ? null : {
      ...bundle, config:{ ...bundle.config, weishuRC1:{ ...rawRc, bonds:{ ...rawRc.bonds,
        [bondId]:{ ...rawRc.bonds[bondId], slope:experimentSlope },
      } } },
    };
    const results = profiles.map(scenario => {
      const options = { scenario, bossBattle:scenario.boss, bondId, seconds:60,
        gear:['chess_item_1_01_e_b','chess_item_1_02_e_b'], flags:{ layerGainsEnabled:false } };
      function compare(data) {
        const lower = runTrial(data, members, { ...options, bondLayers:300 });
        const upper = runTrial(data, members, { ...options, bondLayers:300 + increment });
        assert.equal(lower.errors + upper.errors, 0);
        const effects = trial => ({
          dps:trial.dps, skillDps:trial.skillDps, burstDps:trial.burstDps, cycleDps:trial.cycleDps,
          allyDamageTaken:trial.operators.reduce((sum, unit) => sum + unit.taken, 0),
          healed:trial.operators.reduce((sum, unit) => sum + unit.healed, 0),
          nativeEvents:trial.counts,
        });
        return { low:effects(lower), high:effects(upper), dpsPerAdditionalRound:upper.dps - lower.dps,
          relativeDps:lower.dps > 0 ? (upper.dps - lower.dps) / lower.dps : null };
      }
      return { scenario:scenario.id, rc1:compare(bundle), isolatedResearch:alternative ? compare(alternative) : null };
    });
    rows.push({ bondId, name:covenant.covenant, feature:covenant.feature, increment, measuredLayersPerRound:rate,
      rc1Slope:covenant.recommendedSlope, actualPrimaryEffectFraction, targetFraction, experimentSlope, results });
  }
  return { status:'ISOLATED_RESEARCH', rc1Digest:rcDigest, unchangedBaseData:true, rows };
}
