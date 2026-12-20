import { historicalOperatorCandidates } from '../src/v59-research-evolution.mjs';

export function addSecondPlaytestFeedback(data, regulation) {
  const doc = regulation.bonds.docShip;
  data.bonds.docShip = structuredClone(doc);
  data.effects[doc.effectId] = structuredClone(regulation.effects[doc.effectId]);
  const settings = data.config.weishuHumanPlaytest;
  data.config.version = {
    ...data.config.version,
    rules: { ...data.config.version?.rules, equipHand: true },
  };
  settings.endlessBossInterval = 7;
  settings.endlessEntryItem = 'chess_item_6_08_e_a';
  for (const mode of Object.values(data.config.modes)) {
    if (mode.activeBondIds?.length && !mode.activeBondIds.includes('docShip')) mode.activeBondIds.push('docShip');
    if (mode.inactiveBondIds) mode.inactiveBondIds = mode.inactiveBondIds.filter(id => id !== 'docShip');
  }
  const { damagePerLayer, finisherColdSeconds } = historicalOperatorCandidates.degen;
  const desc = '【卡西米尔】与【谢拉格】取已激活盟约中层数较高者，每层使锏的直接伤害提高'+
    (damagePerLayer*100)+'%。「归于宁静」最后一刀命中前，施加'+finisherColdSeconds+'秒寒冷。';
  for (const card of Object.values(data.chess)) {
    if (card.weishuRC1Id !== 'op_122') continue;
    const garrisonId = 'weishu_playtest_degen_'+(card.isGolden?'elite':'normal');
    data.garrisons[garrisonId] = {
      garrisonId, operatorTrait:{ charId:card.charId, elite:card.isGolden, spec:{} },
      name:'终结斩', desc, descRaw:desc, eventType:'BATTLE', eventTypeDesc:'作战能力', eventTypeIcon:'s_icon_bond', buffs:[],
    };
    card.garrisonIds = [...(card.garrisonIds ?? []), garrisonId];
  }
}

