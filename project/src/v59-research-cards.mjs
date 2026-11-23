// Optional 规程 research stock. The canonical roster and the supplied edition files stay read-only.
import { diyRecord } from '../Stronghold-Protocol/shared/diy.js';

export const researchEdition = 'act3autochess@V3_1';
export const researchCardIds = Object.freeze({ rosa:'chess_x_weishu_poca_a', echo:'chess_x_weishu_echo_a' });
const rosa = 'char_197_poca';
const echo = 'char_x_weishu_echo';
const echoSkillId = 'skx_weishu_echo';

// Opt-in source overlay for the confirmed identities and rules. Values remain research-only.
export function withHistoricalOperatorResearch(editionData) {
  const chess = { ...editionData.chess };
  for (const [id, card] of Object.entries(chess)) {
    if (card.isDiy || card.isHidden || !card.charId) continue;
    if (card.charId === 'char_4116_blkkgt') {
      const garrisonIds = card.garrisonIds?.filter(id => {
        const garrison = editionData.garrisons[id];
        return garrison?.eventType !== 'SERVER_GAIN' && garrison?.bbStr?.key !== 'act2autochess_gar_event_onstart';
      }) ?? [];
      chess[id] = { ...card, garrisonIds, bonds:['kjeragShip','kazimierzShip','swiftShip'], weishuHistoricalOperator:'degen' };
    } else if (card.charId === 'char_437_mizuki') {
      chess[id] = { ...card, bonds:['egirShip','skillfulShip'], weishuHistoricalOperator:'mizuki' };
    } else if (card.charId === 'char_1045_svash2') {
      const garrisonIds = card.garrisonIds?.filter(id => {
        const { key, garrison_trigger_buff_key:child } = editionData.garrisons[id]?.bbStr ?? {};
        return !/^garrison_126_[ab]$/.test(id) &&
          key !== 'act3autochess_gar_effect_bondstackmax' && child !== 'act3autochess_gar_effect_bondstackmax';
      }) ?? [];
      chess[id] = { ...card, garrisonIds, weishuHistoricalOperator:'silverash2' };
    }
  }
  return { ...editionData, chess };
}

function addPair(data, baseId, bond, tier, build) {
  const goldenId = baseId.replace(/_a$/, '_b');
  const stock = Object.values(data.chess).find(c => c.visible && !c.isGolden && c.tier === tier);
  if (!stock || !data.bonds[bond]) throw Error(`Research stock needs tier ${tier} and ${bond}`);
  for (const [isGolden, chessId] of [[false, baseId], [true, goldenId]]) {
    if (Object.hasOwn(data.chess, chessId)) throw Error(`Repeated research stock ID ${chessId}`);
    const form = build(isGolden);
    if (!form?.skill) throw Error(`Missing research skill for ${chessId}`);
    data.chess[chessId] = {
      ...form, chessId, baseId, goldenId, tier, isGolden, bonds:[bond], price:stock.price,
      sellPrice:stock.sellPrice, upgradeNum:isGolden ? 0 : stock.upgradeNum,
      upgradeChessId:isGolden ? null : goldenId, visible:!isGolden, isDiy:false, isHidden:false,
      chessType:'PRESET', garrisonIds:[], weishuResearchCard:true,
    };
  }
}

function rosaForm(data, isGolden) {
  const slot = Object.entries(data.backups.diy.slots).find(([, def]) => def.tier === 5)?.[0];
  const form = diyRecord(slot, { charId:rosa, skillIndex:2,
    ...(isGolden ? { uniEquipId:'uniequip_002_poca' } : {}) }, { elite:isGolden, data });
  if (!form || form.charId !== rosa || form.skill?.skillId !== 'skchr_poca_3') {
    throw Error('No exact 早露 S3, normal/elite form or module in regulation data');
  }
  const { diyFor, diyProto, diyRequirement, backup, identifier, ...record } = form;
  return { ...record, skills:[form.skill], kitRef:rosa };
}

function echoForm(isGolden) {
  const factor = isGolden ? 1.35 : 1;
  const skill = {
    skillId:echoSkillId, name:'深沉回响', desc:'治疗一名友方干员，并为其附加法术护盾（研究）',
    index:0, skillType:'MANUAL', durationType:'INSTANT', duration:0, spType:'INCREASE_WITH_TIME',
    spCost:20, initSp:10, maxChargeTime:1, bb:{}, trigger:{ rule:'DEFAULT' },
  };
  return {
    charId:echo, name:'深律', rarity:5, nationId:'leithania', profession:'MEDIC',
    subProfessionId:'physician', position:'RANGED',
    stats:{ maxHp:1500*factor, atk:300*factor, def:100*factor, res:10, bat:2.85,
      aspd:100, cost:15, blockCnt:1, spRecovery:1, respawnTime:60, moveSpeed:1 },
    rangeGrid:[[0,0],[0,1],[0,2],[0,3],[-1,1],[-1,2],[1,1],[1,2]],
    attackKind:'ranged', dmgType:'heal', trait:{ desc:'恢复友方单位生命（研究）', bb:{} },
    talents:[{ index:0, name:'深沉回响', desc:'莱塔尼亚层数提高生命与防御（研究）', bb:{} }],
    skill, skills:[skill], module:null, modules:[], assets:{},
  };
}

export function withResearchCards(editionData) {
  const data = { ...editionData, chess:{ ...editionData.chess } };
  addPair(data, researchCardIds.rosa, 'ursusShip', 4, isGolden => rosaForm(data, isGolden));
  addPair(data, researchCardIds.echo, 'lethaniaShip', 5, echoForm);
  return data;
}
