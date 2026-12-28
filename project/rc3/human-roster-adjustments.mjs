import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRecordOverlay, applyFileOverlay } from '../Stronghold-Protocol/shared/i18nData.js';

export const rosterAdjustments = {
  op_003: { tier:2, trait:'weakness' },
  op_016: { bond:'docShip' },
  op_020: { tier:3 },
  op_057: { tier:5 },
  op_064: { tier:3, bond:'steadShip' },
  op_091: { tier:4 },
  op_100: { trait:'next-round-funds' },
  op_101: { bond:'soloShip', trait:'iberia-attack' },
  op_132: { tier:1, bonds:['docShip'], trait:'sale-funds' },
  op_133: { bonds:['docShip'] },
  op_134: { bonds:['deputShip','docShip'] },
  op_135: { tier:4, bonds:['swiftShip'], trait:'swift-prep-layers' },
  op_136: { tier:5, bonds:['steadShip','emptyShip'] },
};

function newTrait(card, type) {
  const elite = card.isGolden;
  const id = `weishu_roster_${card.weishuRC1Id}_${elite?'b':'a'}`;
  if (type==='swift-prep-layers') {
    const count=elite?24:12;
    const desc=`<休整期结束时>使已激活的【迅捷】层数+${count}`;
    return {garrisonId:id,owners:[card.chessId],desc,descRaw:desc,eventType:'SERVER_PREP_FIN',eventTypeDesc:'持续叠加',
      eventTypeIcon:'icon_bond',effectType:'SERVER_ADD_BOND',effectKey:'SERVER_ADD_BOND',battleRuneKey:null,charLevel:0,
      bb:{count},bbStr:{bond:'swiftShip',conditionkey:'character_target_inboard'}};
  }
  const sale = type === 'sale-funds';
  const preparation = type === 'next-round-funds' || sale;
  const desc = type === 'iberia-attack' ? `<战斗中>伊比利亚每累计${elite?1:2}层，自身攻击力提高1%`
    : sale ? `<售出时>下回合额外获得${elite?2:1}资金`
    : preparation ? `<休整期结束时>下个休整期额外获得${elite?2:1}资金（整备区也可触发）`
    : '<战斗中>造成的伤害变为弱点伤害（根据敌人的防御力和法术抗性变换物理和法术伤害）';
  const effectKey = type === 'iberia-attack' ? 'act1autochess_gar_eff_attrByBond'
    : preparation ? 'SERVER_ONCE_GOLD' : 'act1autochess_gar_eff_chaos';
  const bb = type === 'iberia-attack' ? {divide_num:elite?1:2,atk:0.01}
    : preparation ? {count:elite?2:1} : {};
  const bbStr = preparation ? {} : {key:effectKey,garrison_key:id,
    ...(type==='iberia-attack'?{bond_id:'iberiaShip'}:{})};
  return {garrisonId:id,owners:[card.chessId],desc,descRaw:desc,
    eventType:sale?'SERVER_CHESS_SOLD':preparation?'SERVER_PREP_FIN':'IN_BATTLE',eventTypeDesc:preparation?'整备能力':'作战能力',
    eventTypeIcon:preparation?'icon_gold':'icon_battle',effectType:preparation?effectKey:'GAIN_BUFF',
    effectKey,battleRuneKey:preparation?null:'env_gbuff_new_with_verify',charLevel:0,bb,bbStr};
}

function restorePlaytestOperators(data) {
  // Retire the unused historical 远见 card from playtest selection; retain the same-identity research record.
  for (const form of ['a','b']) {
    const card=data.chess['chess_char_5_21_'+form];
    assert.equal(card.charId,'char_341_sntlla');
    card.visible=false;
    card.isHidden=true;
  }
  // Version-specific IDs overlap existing cards (the hidden allied support and 星熊).
  const dir=new URL('../Stronghold-Protocol/data/versions/act3autochess-v3_1/',import.meta.url);
  const regulation=JSON.parse(readFileSync(new URL('chess.json',dir),'utf8'));
  const regulationTokens=JSON.parse(readFileSync(new URL('tokens.json',dir),'utf8'));
  let identifier=Math.max(0,...Object.values(data.chess).map(card=>card.identifier??0));
  const additions=[['chnut','chess_char_1_15','char_4041_chnut','op_132'],['cqbw','chess_char_4_17','char_113_cqbw','op_135']];
  for (const [key,prefix,charId,rcId] of additions) {
    const baseId=`chess_x_weishu_playtest_${key}_a`,goldenId=`chess_x_weishu_playtest_${key}_b`;
    for (const [form,id] of [['a',baseId],['b',goldenId]]) {
      const source=regulation[prefix+'_'+form];
      assert.equal(source.charId,charId);
      if (data.chess[id]) assert.equal(data.chess[id].charId,charId);
      else data.chess[id]={...structuredClone(source),identifier:++identifier,chessId:id,baseId,goldenId,
        upgradeChessId:form==='a'?goldenId:null,weishuRC1Id:rcId,kitRef:charId,price:3,garrisonIds:[]};
      for (const tokenId of source.tokens??[]) {
        const token=regulationTokens[tokenId];
        if (!token?.variants?.[source.chessId]) continue;
        const backup=data.backups?.tokens?.[tokenId];
        const local=data.tokens[tokenId]??={...structuredClone(backup??token),owners:[],variants:structuredClone(backup?.variants??{})};
        if (!local.owners.includes(id)) local.owners.push(id);
        local.variants[id]=structuredClone(token.variants[source.chessId]);
      }
    }
  }
  // Existing same-identity forms were filtered out of the ordinary V1 pool.
  for (const [prefix,charId,rcId] of [['chess_char_2_02','char_108_silent','op_133'],['chess_char_2_14','char_181_flower','op_134'],['chess_char_5_11','char_202_demkni','op_136']]) {
    for (const form of ['a','b']) {
      const card=data.chess[prefix+'_'+form];
      assert.equal(card.charId,charId);
      assert.ok(!card.weishuRC1Id||card.weishuRC1Id===rcId);
      card.weishuRC1Id=rcId;
    }
  }
}

export function applyRequestedRosterChanges(data) {
  restorePlaytestOperators(data);
  const cards = Object.values(data.chess);
  const changed = [];
  for (const [id,change] of Object.entries(rosterAdjustments)) {
    const forms = cards.filter(card=>card.weishuRC1Id===id && !card.isHidden);
    assert.equal(forms.length,2,id);
    assert.equal(forms.filter(card=>card.isGolden).length,1,id);
    for (const card of forms) {
      if (change.tier) card.tier = change.tier;
      if (change.bonds) {
        for (const bond of change.bonds) assert.ok(data.bonds[bond],bond);
        card.bonds = [...change.bonds];
      }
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
  for (const bondId of ['soloShip','steadShip','docShip','deputShip','emptyShip','swiftShip']) {
    const bond = data.bonds[bondId];
    const members = cards.filter(card=>card.weishuRC1Id && card.visible && !card.isGolden && !card.isDiy && !card.isHidden && card.bonds.includes(bondId));
    bond.visibleMembers = members.map(card=>card.chessId);
    bond.members = [...new Set([...(bond.members??[]).filter(id=>data.chess[id]?.bonds.includes(bondId)),...bond.visibleMembers])];
  }
  data.config.weishuHumanPlaytest.preventAllDocRefresh = true;
  data.config.weishuHumanPlaytest.rosterAdjustments = structuredClone(rosterAdjustments);
  return changed;
}

function addChestnutTranslations(data,overlay,lang) {
  const labels = {
    en:['Chestnut','Wandering Medic','Accumulated Work','Bursting Earth','Feet on the Ground','Journey Memorial Lantern'],
    ko:['체스트넛','방랑 메딕','티끌 모아 태산','대지의 분출','땅에 발을 딛고','지상 여행 기념 등불'],
    ja:['チェストナット','放浪医','積み重ね','大地の噴出','地に足をつけて','地上巡旅の記念灯'],
    'zh-TW':['褐果','行醫','積微成著','厚土迸發','腳踏實地','地上巡旅紀念燈'],
  }[lang];
  const trait = n => ({en:`Restores HP and elemental damage equal to ${n}% of ATK (can restore elemental damage of allies at full HP).`,ko:`아군의 HP를 회복하고 공격력의 ${n}%만큼 원소 피해를 회복합니다 (HP가 가득 찬 아군도 회복 가능).`,ja:`味方のHPと攻撃力の${n}%に相当する元素損傷を回復する（HPが満タンの味方にも有効）。`,'zh-TW':`恢復友方單位生命，並回復相當於攻擊力${n}%的元素損傷（可以回復未受傷友方單位的元素損傷）`})[lang];
  const talent = (n, bonus='') => ({en:`When healing ground allies, elemental recovery increases by ${n}%${bonus}.`,ko:`지상 아군 치료 시 원소 피해 회복량 +${n}%${bonus}`,ja:`地上の味方を治療すると元素損傷回復量が${n}%${bonus}上昇`,'zh-TW':`治療地面單位，元素損傷回復量提高${n}%${bonus}`})[lang];
  const s1=(scale,count)=>({en:`Immediately heals once with elemental recovery increased to ${scale}%. Can store ${count} charge(s).`,ko:`즉시 1회 치료하며 원소 피해 회복량이 ${scale}%가 됩니다. ${count}회 충전 가능.`,ja:`直ちに1回治療し、元素損傷回復量が${scale}%になる。${count}回チャージ可能。`,'zh-TW':`立即進行一次治療，該次元素損傷回復量提升至${scale}%，可以充能${count}次`})[lang];
  const s2=(spd,scale)=>({en:`Range shrinks, ASPD +${spd}; consecutive heals on the same target restore HP and elemental damage at ${scale}%.`,ko:`공격 범위 감소, 공격 속도 +${spd}. 같은 대상 연속 치료 시 HP 및 원소 피해 회복량 ${scale}%.`,ja:`攻撃範囲縮小、攻撃速度+${spd}。同じ対象を連続治療するとHPと元素損傷回復量が${scale}%になる。`,'zh-TW':`攻擊範圍縮小，攻擊速度+${spd}，連續治療同一目標時生命及元素損傷回復量提高至${scale}%`})[lang];
  const records=overlay.files.chess??={};
  for (const [form,elite] of [['a',false],['b',true]]) {
    const id='chess_x_weishu_playtest_chnut_'+form;
    const card=data.chess[id];
    const leaves=[];
    function set(path,text) {
      const zh=path.reduce((object,key)=>object?.[key],card);
      if(typeof zh==='string') leaves.push({path,zh,en:text});
    }
    function desc(path,text) { set([...path,'desc'],text); set([...path,'descRaw'],text); }
    set(['name'],labels[0]); set(['subProfessionName'],labels[1]);
    desc(['trait'],trait(elite?60:50)); desc(['traitBase'],trait(50));
    for (const prefix of [['skill'],['skills',0]]) { set([...prefix,'name'],labels[2]); desc(prefix,s1(elite?250:200,elite?2:1)); }
    set(['skills',1,'name'],labels[3]); desc(['skills',1],s2(elite?100:90,elite?135:120));
    for (const key of ['talents','talentsBase']) {
      set([key,0,'name'],labels[4]); desc([key,0],talent(elite?23:13,' (+3%)'));
      desc([key,0,'potBelow'],talent(elite?20:10));
    }
    set(['module','name'],labels[5]); set(['modules',0,'name'],labels[5]); desc(['modules',0,'traitOverride'],trait(60));
    records[id]=buildRecordOverlay(leaves);
  }
  overlay.names??={}; overlay.names['褐果']=labels[0];
}

function addWTranslations(data,overlay,lang) {
  const backup=data.backups;
  const localized=applyFileOverlay(backup,overlay.files.backups).value;
  const keys= new Map();
  const collect=(zh,en)=>{
    if (typeof zh==='string' && typeof en==='string') keys.set(zh,en);
    else if (zh && typeof zh==='object') for (const [key,value] of Object.entries(zh)) collect(value,en?.[key]);
  };
  collect(backup.units.char_113_cqbw,localized.units.char_113_cqbw);
  collect(backup.tokens.token_10008_cqbw_box,localized.tokens.token_10008_cqbw_box);
  const apply=(record,prior)=>{
    const leaves=new Map();
    const existing=prior?applyFileOverlay({v:record},{v:prior}).value.v:null;
    const visit=(value,path=[],translated=existing)=>{
      if (typeof value==='string') {
        const en=keys.get(value)??translated;
        if (typeof en==='string'&&en!==value) leaves.set(path.join('\0'),{path,zh:value,en});
      } else if (value && typeof value==='object') for (const [key,v] of Object.entries(value)) visit(v,[...path,key],translated?.[key]);
    };
    visit(record);
    return buildRecordOverlay([...leaves.values()]);
  };
  for (const form of ['a','b']) {
    const id='chess_x_weishu_playtest_cqbw_'+form;
    overlay.files.chess[id]=apply(data.chess[id],overlay.files.chess[id]);
  }
  const tokenId='token_10008_cqbw_box';
  overlay.files.tokens[tokenId]=apply(data.tokens[tokenId],overlay.files.tokens[tokenId]);
}

export function addRosterAdjustmentTranslations(data, overlay, lang) {
  if (!['en','ko','ja','zh-TW'].includes(lang)) return overlay;
  addChestnutTranslations(data,overlay,lang);
  addWTranslations(data,overlay,lang);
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
      if (change.trait==='swift-prep-layers') {
        const n=elite?24:12;
        const texts={en:[`<At the end of preparation> Gain ${n} layers of active Swift.`,'Stacking ability'],ko:[`<정비 단계 종료 시> 활성화된 [신속] 중첩 +${n}`,'중첩 능력'],ja:[`<準備段階終了時> 発動中の【俊敏】の層数+${n}`,'累積能力'],'zh-TW':[`<休整期結束時>使已激活的【迅捷】層數+${n}`,'持續疊加']}[lang];
        records[garrisonId]=buildRecordOverlay(['desc','descRaw','eventTypeDesc'].map(key=>({path:[key],zh:record[key],en:texts[key==='eventTypeDesc'?1:0]})));
        continue;
      }
      const sale = change.trait==='sale-funds';
      const saleTexts={en:`<When sold> Gain ${count} extra funds next round.`,ko:`<판매 시> 다음 라운드에 자금 ${count} 추가 획득`,ja:`<売却時> 次のラウンドで資金${count}を追加獲得`,'zh-TW':`<售出時>下回合額外獲得${count}資金`};
      const index = change.trait==='iberia-attack'?0:(change.trait==='next-round-funds'||sale)?1:2;
      records[garrisonId] = buildRecordOverlay(['desc','descRaw','eventTypeDesc'].map(key=>({
        path:[key],zh:record[key],en:key==='eventTypeDesc'?texts[index===1?4:3]:sale?saleTexts[lang]:texts[index],
      })));
    }
  }
  return overlay;
}

// Apply the same ordinary-shop rule to rebuilt and already staged playtest engines.
export const docShopPatches = {
  'server/match/player/economy.js': [
    ['rollShop({ keepFrozen = false } = {}) {','rollShop({ keepFrozen = false, specialRefresh = false } = {}) {'],
    ["    for (let i = 0; i < nItem; i++) slots.push(keep(oldItems[i], 'item') ?? this._rollItemSlot());",
      `    // An ordinary full row must contain at least one non-Doc operator when available.
    // Keep frozen offers and intentional covenant refreshes (including reward charges).
    const doc = id => this.gd.chess(id)?.bonds?.includes('docShip');
    const queued = this.shop.bondRefresh?.length > 0;
    if (this.gd.raw.config.weishuHumanPlaytest?.preventAllDocRefresh && !specialRefresh && !queued &&
        nChess > 0 && fresh.size > 0 && slots.every(slot => slot?.kind === 'chess' && doc(slot.id))) {
      const i = [...fresh].at(-1);
      const id = this.m.pool.roll(this.m.rngShop, {
        maxTier: this.shop.level, extra: this.diyRollEntries(), weightScale, filter: id => !doc(id),
      });
      slots[i] = id ? { kind: 'chess', id, basePrice: this.gd.chessPrice(id), frozen: false, sold: false } : null;
    }
    for (let i = 0; i < nItem; i++) slots.push(keep(oldItems[i], 'item') ?? this._rollItemSlot());`],
  ],
  'server/match/bandCommandEffects.js': [['          ps.rollShop();','          ps.rollShop({ specialRefresh: true });']],
};
