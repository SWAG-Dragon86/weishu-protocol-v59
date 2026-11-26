import assert from 'node:assert/strict';
import { applyTraitStage1 } from './交接原件/trait-overlay.mjs';

export function applyTraitV12(input, upstream) {
  const { data, plan, changes } = applyTraitStage1(input, upstream);
  const byId = new Map(plan.operators.map(row => [row.id, row]));
  const forms = Object.values(data.chess).filter(card => card.weishuRC1Id);
  const blockedBonds = Object.entries(data.bonds).filter(([id, bond]) =>
    id === 'visiShip' || bond.name === '罗德岛' || bond.effectName === '罗德岛').map(([id]) => id);
  const isBlocked = id => blockedBonds.includes(id);
  const split = value => String(value ?? '').split(',').filter(Boolean);
  const make = (card, key, eventType, bb, bbStr, desc) => {
    const garrisonId = `trait12_final_${card.chessId}_${key}`;
    data.garrisons[garrisonId] = { garrisonId, owners:[card.chessId], desc, descRaw:desc,
      eventType, effectType:key, effectKey:key, charLevel:card.isGolden?1:0, bb, bbStr };
    return garrisonId;
  };
  const family = new Map(forms.map(card => [`${card.charId}:${Boolean(card.isGolden)}`,card.chessId]));
  const aliases = Object.fromEntries(Object.values(data.chess).flatMap(card => {
    const official = family.get(`${card.charId}:${Boolean(card.isGolden)}`);
    return !card.weishuRC1Id && !card.isDiy && official ? [[card.chessId,official]] : [];
  }));
  const implemented = [];
  for (const card of forms) {
    const row = byId.get(card.weishuRC1Id), e = Boolean(card.isGolden), d = e?2:1;
    const desc = e?row.elite:row.normal;
    const add = (key, event, bb = {}, bbStr = {}) => make(card,key,event,bb,bbStr,desc);
    const battle = (kind, bb={}, bbStr={}) => [add(`weishu_trait_${kind}`, 'IN_BATTLE', bb, bbStr)];
    const source = kind => card.garrisonIds.filter(id => data.garrisons[id].effectKey === kind);
    let ids = null;
    switch (row.id) {
      case 'op_034':
        ids = [...source('act1autochess_gar_eff_chaos'),add('SERVER_ADD_MULTIPLE_BOND','SERVER_PREP_FIN',{},
          { bond:'siracusaShip,miraShip',count:`${3*d},${2*d}`,conditionkey:'character_target_inboard' })];
        break;
      case 'op_035':
        ids=card.garrisonIds.map(id=>{
          const old=data.garrisons[id];
          return add(old.effectKey,old.eventType,old.bb,{...old.bbStr,weishu_normal_equipment:'1'});
        });
        break;
      case 'op_062': {
        const donor=byId.get('op_034');
        ids=(e?donor.oldEliteGarrison:donor.oldNormalGarrison).filter(g=>g.effectKey==='act1autochess_gar_event_selfkillenemy')
          .map(g=>make(card,`${g.effectKey}_${g.bbStr.bond_id}`,'IN_BATTLE',g.bb,g.bbStr,desc));
        for(const id of ids){
          data.garrisons[id].effectType=data.garrisons[id].effectKey='act1autochess_gar_event_selfkillenemy';
          data.garrisons[id].bbStr={...data.garrisons[id].bbStr,garrison_key:id};
        }
        break;
      }
      case 'op_067': ids=battle('skill_layers',{bond_add_count:3*d,max_add_count_per_battle:12*d},{bond_id:'iberiaShip,deputShip'});break;
      case 'op_082': ids=battle('first_layer_copy',{opportunities:d});break;
      case 'op_083': ids=battle('knockout_layers',{bond_add_count:3*d,max_add_count_per_battle:24*d},{bond_id:'egirShip'});break;
      case 'op_086': ids=battle('front_layer_bonus',{ratio:e?1:0.5},{bond_id:'kjeragShip,skillfulShip'});break;
      case 'op_088': ids=card.garrisonIds.filter(id=>!split(data.garrisons[id].bbStr?.bond_id).includes('visiShip'));break;
      case 'op_091': ids=[add('WEISHU_TRAIT_COUNT_GAINS','SERVER_PREP_FIN',{factor:d},{conditionkey:'character_target_inboard'})];break;
      case 'op_095': ids=battle('skill_layers',{bond_add_count:4*d,max_add_count_per_battle:20*d},{bond_id:'lethaniaShip'});break;
      case 'op_097': ids=battle('row_skill_layers',{factor:d,max_add_count_per_battle:30*d});break;
      case 'op_100': {
        const old=data.garrisons[card.garrisonIds[0]];
        ids=[add(old.effectKey,old.eventType,old.bb,{...old.bbStr,bond_id:'yanShip'})];
        break;
      }
      case 'op_106': ids=battle('ally_skill_layers',{bond_add_count:d,max_add_count_per_battle:24*d},{bond_id:'yanShip'});break;
      case 'op_109': ids=battle('row_damage',{base:0.1*d,per:0.01*d},{bond_id:'lateranoShip'});break;
      case 'op_111': ids=battle('stats',{step:5,atkPct:0.01*d,summon:true},{bond_id:'yanShip,arcaneShip'});break;
      case 'op_114': ids=battle('stats',{step:5,atkPct:0.01*d,skillResist:e?0.25:0.15},{bond_id:'lethaniaShip'});break;
      case 'op_116': ids=battle('stats',{step:5,atkPct:0.01*d,defPct:0.01*d},{bond_id:'yanShip'});break;
      case 'op_121': ids=battle('skill_damage',{step:5,scale:0.01*d},{bond_id:'lateranoShip'});break;
    }
    if (ids) {
      data.chess[card.chessId]={...card,garrisonIds:ids};
      implemented.push(row.name);
    }
  }
  // Imported season-local parent rows can name a same-spelled but different payload in the default catalogue.
  for(const card of forms.map(card=>data.chess[card.chessId])){
    const local=new Map(card.garrisonIds.map(id=>[data.garrisons[id].garrisonId,id]));
    for(const id of card.garrisonIds){
      const parent=data.garrisons[id];
      for(const key of ['garrison_trigger_buff_garrison_key','give_garrison_id']){
        const raw=parent.bbStr?.[key], payloadId=local.get(raw);
        if(!payloadId||payloadId===raw)continue;
        const payload=data.garrisons[payloadId];
        data.garrisons[payloadId]={...payload,garrisonId:payloadId,bbStr:{...payload.bbStr,garrison_key:payloadId}};
        data.garrisons[id]={...data.garrisons[id],bbStr:{...data.garrisons[id].bbStr,[key]:payloadId}};
      }
    }
  }
  assert.ok(data.bonds.skillfulShip?.name==='灵巧', '凛御银灰的小盟约定位不符');
  // Source cards and catalogues remain available to fixed-wave content and history. Playable stock is gated in Match.
  for(const [id,card] of Object.entries(data.chess)){
    if(!card.bonds?.some(isBlocked))continue;
    const isRhodes=card.bonds.some(b=>b!=='visiShip'&&isBlocked(b));
    data.chess[id]={...card,bonds:[...new Set([...card.bonds.filter(b=>!isBlocked(b)),...(isRhodes?['emptyShip']:[])])]};
  }
  data.choices={...data.choices,pools:{...data.choices.pools}};
  for(const [id,pool] of Object.entries(data.choices.pools)){
    if(pool.kind!=='chess')continue;
    const canonical=key=>aliases[key]??key;
    const live=key=>Boolean(data.chess[key]?.weishuRC1Id);
    data.choices.pools[id]={...pool,
      ...(Array.isArray(pool.items)?{items:[...new Set(pool.items.map(canonical).filter(live))]}:{}),
      ...(Array.isArray(pool.weighted)?{weighted:pool.weighted.map(([key,weight])=>[canonical(key),weight])
        .filter(([key])=>live(key))}:{}),
    };
  }
  data.config.weishuTraitV12={status:'RESEARCH_ONLY',baseTarget:plan.targetCommit,blockedBonds,aliases,
    cards:123,forms:246,changed:[...new Set([...changes,...implemented])]};
  return { data, plan, changes:data.config.weishuTraitV12.changed };
}
