import assert from 'node:assert/strict';
import { buildRecordOverlay } from '../Stronghold-Protocol/shared/i18nData.js';

export const rosterAdjustments = {
  op_003: { tier:2, trait:'weakness' },
  op_016: { bond:'docShip' },
  op_020: { tier:3 },
  op_057: { tier:5 },
  op_064: { tier:3, bond:'steadShip' },
  op_091: { tier:4 },
  op_100: { trait:'next-round-funds' },
  op_101: { bond:'soloShip', trait:'iberia-attack' },
};

function newTrait(card, type) {
  const elite = card.isGolden;
  const id = `weishu_roster_${card.weishuRC1Id}_${elite?'b':'a'}`;
  const preparation = type === 'next-round-funds';
  const desc = type === 'iberia-attack' ? `<战斗中>伊比利亚每累计${elite?1:2}层，自身攻击力提高1%`
    : preparation ? `<休整期结束时>下个休整期额外获得${elite?2:1}资金（整备区也可触发）`
    : '<战斗中>造成的伤害变为弱点伤害（根据敌人的防御力和法术抗性变换物理和法术伤害）';
  const effectKey = type === 'iberia-attack' ? 'act1autochess_gar_eff_attrByBond'
    : preparation ? 'SERVER_ONCE_GOLD' : 'act1autochess_gar_eff_chaos';
  const bb = type === 'iberia-attack' ? {divide_num:elite?1:2,atk:0.01}
    : preparation ? {count:elite?2:1} : {};
  const bbStr = preparation ? {} : {key:effectKey,garrison_key:id,
    ...(type==='iberia-attack'?{bond_id:'iberiaShip'}:{})};
  return {garrisonId:id,owners:[card.chessId],desc,descRaw:desc,
    eventType:preparation?'SERVER_PREP_FIN':'IN_BATTLE',eventTypeDesc:preparation?'整备能力':'作战能力',
    eventTypeIcon:preparation?'icon_gold':'icon_battle',effectType:preparation?effectKey:'GAIN_BUFF',
    effectKey,battleRuneKey:preparation?null:'env_gbuff_new_with_verify',charLevel:0,bb,bbStr};
}

export function applyRequestedRosterChanges(data) {
  const cards = Object.values(data.chess);
  const changed = [];
  for (const [id,change] of Object.entries(rosterAdjustments)) {
    const forms = cards.filter(card=>card.weishuRC1Id===id && !card.isHidden);
    assert.equal(forms.length,2,id);
    assert.equal(forms.filter(card=>card.isGolden).length,1,id);
    for (const card of forms) {
      if (change.tier) card.tier = change.tier;
      if (change.bond) {
        assert.ok(data.bonds[change.bond],change.bond);
        card.bonds = [...new Set([...card.bonds,change.bond])];
      }
      if (change.trait) {
        const trait = newTrait(card,change.trait);
        for (const oldId of card.garrisonIds ?? []) {
          const old = data.garrisons[oldId];
          if (old?.owners) old.owners = old.owners.filter(owner=>owner!==card.chessId);
        }
        data.garrisons[trait.garrisonId] = trait;
        card.garrisonIds = [trait.garrisonId];
      }
      changed.push({id:card.chessId,tier:card.tier,bonds:card.bonds,garrisonIds:card.garrisonIds});
    }
  }
  // Keep both the in-game catalogue and bond-member references aligned with the actual cards.
  for (const bondId of ['soloShip','steadShip','docShip']) {
    const bond = data.bonds[bondId];
    const members = cards.filter(card=>card.weishuRC1Id && card.visible && !card.isGolden && !card.isDiy && !card.isHidden && card.bonds.includes(bondId));
    bond.visibleMembers = members.map(card=>card.chessId);
    bond.members = [...new Set([...(bond.members??[]).filter(id=>data.chess[id]?.bonds.includes(bondId)),...bond.visibleMembers])];
  }
  data.config.weishuHumanPlaytest.rosterAdjustments = structuredClone(rosterAdjustments);
  return changed;
}

export function addRosterAdjustmentTranslations(data, overlay, lang) {
  if (!['en','ko','ja','zh-TW'].includes(lang)) return overlay;
  const records = overlay.files.garrisons ??= {};
  for (const [id,change] of Object.entries(rosterAdjustments)) {
    if (!change.trait) continue;
    for (const [form,elite] of [['a',false],['b',true]]) {
      const garrisonId = `weishu_roster_${id}_${form}`;
      const record = data.garrisons[garrisonId];
      const div = elite?1:2, count = elite?2:1;
      const texts = {
        en: [`<In battle> Gain 1% ATK for every ${div} Iberia layers.`, `<At the end of preparation> Gain ${count} extra funds next preparation phase (also works on the bench).`, '<In battle> Deal weakness damage, switching between physical and Arts damage based on the target’s DEF and RES.', 'Combat ability','Preparation ability'],
        ko: [`<전투 중> [이베리아] 중첩 ${div}회당 자신의 공격력 +1%`, `<정비 단계 종료 시> 다음 정비 단계에 자금 ${count} 추가 획득 (대기 구역에서도 발동)`, '<전투 중> 적의 방어력과 마법 저항에 따라 물리 또는 마법 피해를 입히는 약점 피해를 줍니다.', '전투 능력','정비 능력'],
        ja: [`<戦闘中> イベリアの層数${div}ごとに自身の攻撃力+1%`, `<準備段階終了時> 次の準備段階で資金${count}を追加獲得（待機エリアでも発動）`, '<戦闘中> 敵の防御力と術耐性に応じて物理・術ダメージを切り替える弱点ダメージを与える。', '戦闘能力','準備能力'],
        'zh-TW': [`<戰鬥中>伊比利亞每累計${div}層，自身攻擊力提高1%`, `<休整期結束時>下個休整期額外獲得${count}資金（整備區也可觸發）`, '<戰鬥中>造成的傷害變為弱點傷害（根據敵人的防禦力和法術抗性變換物理和法術傷害）', '作戰能力','整備能力'],
      }[lang];
      const index = change.trait==='iberia-attack'?0:change.trait==='next-round-funds'?1:2;
      records[garrisonId] = buildRecordOverlay(['desc','descRaw','eventTypeDesc'].map(key=>({
        path:[key],zh:record[key],en:key==='eventTypeDesc'?texts[index===1?4:3]:texts[index],
      })));
    }
  }
  return overlay;
}
