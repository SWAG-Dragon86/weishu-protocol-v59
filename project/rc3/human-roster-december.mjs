import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const decemberPatch = JSON.parse(readFileSync(new URL('./regulation-v3-1-1-new-operators.json',import.meta.url),'utf8'));

function copyGarrison(data, source, id, owner, overrides = {}) {
  const trait = structuredClone(source);
  const bbStr = { ...trait.bbStr, ...overrides.bbStr };
  if (bbStr.garrison_key === trait.garrisonId) bbStr.garrison_key = id;
  data.garrisons[id] = { ...trait, ...overrides, bbStr, garrisonId:id, owners:[owner] };
  return id;
}

export function applyDecemberPlaytestRoster(data, regulation, original) {
  const retired = {op_027:'char_4221_ju', op_080:'char_222_bpipe', op_087:'char_4039_horn'};
  for (const card of Object.values(data.chess)) {
    const id = retired[card.weishuRC1Id];
    if (id) {
      assert.equal(card.charId,id);
      delete data.chess[card.chessId];
    }
    if (card.weishuRC1Id === 'op_063') {
      const garrisonId = 'weishu_playtest_poca_'+(card.isGolden?'elite':'normal');
      const desc = '<战斗中>「雪崩击」每锁定一名不同敌人，乌萨斯永久层数+1。同次释放对同一敌人只计一次。';
      data.garrisons[garrisonId] = {garrisonId,owners:[card.chessId],name:'雪崩锁定',desc,descRaw:desc,
        eventType:'IN_BATTLE',eventTypeDesc:'作战能力',eventTypeIcon:'s_icon_battle',buffs:[]};
      card.garrisonIds = [...card.garrisonIds,garrisonId];
    }
    if (card.weishuRC1Id === 'op_095') {
      const healScale = card.isGolden ? 1.5 : 1.3;
      const skill = {skillId:'skchr_baslin_1',iconId:'skchr_demkni_1',name:'急救',index:0,
        desc:`下次攻击改为治疗周围生命值不超过一半的一名友方单位，恢复相当于攻击力${healScale*100}%的生命。`,
        skillType:'AUTO',spType:'INCREASE_WITH_TIME',initSp:0,spCost:5,durationType:'INSTANT',duration:0,
        maxChargeTime:card.isGolden ? 2 : 1,bb:{heal_scale:healScale}};
      skill.descRaw = skill.desc;
      card.kitRef = 'char_4109_baslin';
      card.skill = {...card.skill,iconId:card.skill.skillId,descRaw:card.skill.descRaw??card.skill.desc};
      card.skills = [skill,card.skill];
    }
  }
  for (const card of Object.values(data.chess).filter(card => card.weishuRC1Id === 'op_052')) {
    const form = card.isGolden ? 'b' : 'a';
    const trait = original.garrisons[`garrison_43_${form}`];
    assert.equal(trait.bbStr.bond_id, 'sargonShip');
    card.garrisonIds = [copyGarrison(data, trait, `weishu_playtest_philae_${form}`, card.chessId)];
  }

  const additions = [
    { charId:'char_4133_logos', key:'logos', rcId:'op_124', bonds:['arcaneShip'], primary:92, gain:217 },
    { charId:'char_4202_haruka', key:'haruka', rcId:'op_125', bonds:['docShip','miraShip'], primary:113 },
    { charId:'char_1042_phatm2', key:'phatm2', rcId:'op_126' },
    { charId:'char_4177_brigid', key:'brigid', rcId:'op_127' },
    { charId:'char_4078_bdhkgt', key:'bdhkgt', rcId:'op_129', source:decemberPatch },
    { charId:'char_4169_caledo', key:'caledo', rcId:'op_130', source:decemberPatch },
    { charId:'char_1047_halo2', key:'halo2', rcId:'op_131', source:decemberPatch, existing:'chess_char_6_16' },
  ];
  let identifier = Math.max(0,...Object.values(data.chess).map(card => card.identifier ?? 0));
  for (const { charId, key, rcId, bonds, primary, gain, source: roster = regulation, existing } of additions) {
    const chessPrefix = existing ?? `chess_x_weishu_playtest_${key}`;
    const baseId = `${chessPrefix}_a`;
    const goldenId = `${chessPrefix}_b`;
    const cards = Object.values(roster.chess).filter(card => card.charId === charId && card.visible && !card.isDiy);
    assert.equal(cards.length, 2, charId);
    for (const card of cards) {
      const form = card.isGolden ? 'b' : 'a';
      const id = card.isGolden ? goldenId : baseId;
      if (existing) {
        assert.equal(data.chess[id]?.charId,charId);
        assert.ok(!data.chess[id].weishuRC1Id);
      } else assert.ok(!data.chess[id]);
      const sources = primary ? [`garrison_${primary}_${form}`] : key === 'phatm2' ? card.garrisonIds.slice(0,1) : card.garrisonIds;
      const garrisonIds = sources.map((source,index) => {
        const native = roster.garrisons[source];
        const overrides = {};
        if (primary) {
          const desc = native.desc.replace(/，【远见】层数\+\d+/g, '').replaceAll('【远见】', '').replaceAll('【奇迹】', '');
          Object.assign(overrides, { bbStr:{ bond_id:bonds[0] }, desc, descRaw:desc });
        }
        if (key === 'phatm2') {
          // User chose personal damage from Victoria layers. The slope is a playtest candidate.
          const perLayer = card.isGolden ? 0.001 : 0.0005;
          const desc = `<战斗中>已激活的【维多利亚】每层使酒神自身造成的伤害提高${100*perLayer}%（试玩候选）`;
          const effectKey = 'WEISHU_VICTORIA_PERSONAL_DAMAGE';
          Object.assign(overrides, { desc, descRaw:desc, eventType:'IN_BATTLE', eventTypeDesc:'作战能力',
            eventTypeIcon:'s_icon_bond', effectType:effectKey, effectKey, bb:{perLayer}, bbStr:{conditionkey:undefined} });
        }
        return copyGarrison(data, native, `weishu_playtest_${key}_${form}${index ? '_'+index : ''}`, id, overrides);
      });
      if (gain) {
        garrisonIds.push(copyGarrison(data, roster.garrisons[`garrison_${gain}_${form}`],
          `weishu_playtest_${key}_gain_${form}`, id));
      }
      data.chess[id] = { ...structuredClone(card), identifier:++identifier, chessId:id, baseId, goldenId,
        upgradeChessId:card.isGolden ? null : goldenId, weishuRC1Id:rcId, kitRef:existing ? baseId : charId,
        bonds:bonds ?? card.bonds, garrisonIds };
      for (const tokenId of card.tokens ?? []) {
        const token = roster.tokens?.[tokenId];
        if (!token?.variants?.[card.chessId]) continue;
        const backup = data.backups?.tokens?.[tokenId];
        // A shop token shadows the fallback lookup, so retain the DIY loadout variants.
        const local = data.tokens[tokenId] ??= { ...structuredClone(backup ?? token), owners:[],
          variants:structuredClone(backup?.variants ?? {}) };
        if (!local.owners.includes(id)) local.owners.push(id);
        local.variants[id] = structuredClone(token.variants[card.chessId]);
      }
    }
  }
}
