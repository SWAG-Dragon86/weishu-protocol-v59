// Research targets by identity. Keep the native roster as the source of eligibility and cost.
export const rosterStrategies = ['tier-first', 'role-first', 'role-layout'];
export const roleTargets = {
  '维多利亚': [
    ['慕斯','bridge','block'], ['哈洛德','heal'], ['凯瑟琳','gear','block'], ['白铁','gear','support'],
    ['风笛','grow','block'], ['号角','grow','damage'], ['维娜·维多利亚','grow','block'], ['焰影苇草','damage','support'],
  ],
  '萨尔贡': [
    ['莎草','heal','grow'], ['泡泡','block','bridge'], ['森蚺','gear','block'], ['百炼嘉维尔','grow','block'],
    ['异客','damage'], ['佩佩','grow','damage'], ['缇缇','grow','support'], ['真言','damage'],
  ],
  '拉特兰': [
    ['隐现','grow','bridge'], ['送葬人','grow','bridge'], ['能天使','damage','gear'], ['空弦','grow','support'],
    ['见行者','grow','block'], ['信仰搅拌机','block'], ['圣约送葬人','damage','block'], ['蕾缪安','damage'],
  ],
  '炎': [
    ['惊蛰','grow','bridge'], ['小满','grow','bridge'], ['风絮','heal'], ['余','block','grow'],
    ['仇白','block','damage'], ['录武官','grow','heal'], ['黍','grow','heal','block'], ['烛煌','damage'],
  ],
  '阿戈尔': [
    ['幽灵鲨','grow','bridge'], ['安哲拉','grow','bridge'], ['深巡','block','damage'], ['海霓','grow','support'],
    ['水月','damage','gear'], ['歌蕾蒂娅','support','block'], ['乌尔比安','grow','block'], ['浊心斯卡蒂','heal','support'],
  ],
  '叙拉古': [
    ['普罗旺斯','bridge','gear'], ['德克萨斯','bridge','block'], ['忍冬','grow','block'], ['伺夜','grow','support'],
    ['斥罪','grow','block'], ['安洁莉娜','support','heal'], ['铃兰','support','gear'], ['荒芜拉普兰德','damage'],
  ],
  '卡西米尔': [
    ['野鬃','grow','bridge'], ['砾','grow','block'], ['灰毫','grow','block'], ['瑕光','support','heal','block'],
    ['远牙','grow','damage'], ['玛恩纳','damage','block'], ['薇薇安娜','grow','damage'], ['耀骑士临光','damage','block'],
  ],
  '莱塔尼亚': [
    ['地灵','grow','bridge'], ['复奏','grow','bridge'], ['车尔尼','gear','block'], ['黑键','grow','damage'],
    ['艾雅法拉','damage','support'], ['深律','grow','heal','block'], ['纯烬艾雅法拉','grow','heal'], ['止颂','damage','block'],
  ],
  '伊比利亚': [
    ['深靛','grow','bridge'], ['安哲拉','grow','bridge'], ['瑰盐','grow','heal'], ['旅骨','grow','support'],
    ['流明','grow','heal'], ['棘刺','grow','block'], ['艾丽妮','grow','damage','block'], ['引星棘刺','damage'],
  ],
  '乌萨斯': [
    ['折桠','grow','bridge'], ['烈夏','grow','bridge'], ['乌啾','grow','heal'], ['奥尔佳','gear','support'],
    ['早露','grow','damage'], ['赫拉格','block','damage'], ['怒潮凛冬','block','damage'], ['塔露拉','grow','damage','block'],
  ],
  '谢拉格': [
    ['雪猎','grow','gear'], ['初雪','grow','support'], ['极光','block'], ['灵知','grow','support'],
    ['银灰','grow','damage'], ['凛御银灰','grow','block'], ['圣聆初雪','support'], ['锏','damage'],
  ],
};

export function roleRoster(major, available, canonicalNames = []) {
  const design = roleTargets[major];
  if (!design) throw Error('Missing research role roster: ' + major);
  // Official squad order still applies, with roles added only for diagnostics and placement.
  const names = major === '谢拉格' ? canonicalNames : design.map(([name]) => name);
  const chosen = [], missing = [];
  for (const name of names) {
    const card = available.find(row => row.name === name);
    const roles = design.find(([member]) => member === name)?.slice(1) ?? ['support'];
    if (card) chosen.push({ ...card, roles });
    else missing.push({ name, reason: 'research role target missing from the native pool or elite recipe' });
  }
  return { chosen, missing };
}

export function selectResearchRosters(match, majors, rules, preferred, strategy) {
  const baseline=selectAvailableRosters(match,majors,rules,preferred);
  if(strategy==='tier-first')return baseline;
  const candidates=baseline.candidates.map(row=>{
    const names=roleTargets[row.major].map(([name])=>name);
    const restricted={...majors,[row.major]:{...majors[row.major],members:names}};
    const native=buildStrictRoster(match.gd,match.pool,row.major,restricted,rules,{bondId:row.bondId});
    const {chosen,missing}=roleRoster(row.major,native.chosen,rules.kjerag.squad);
    return {...row,chosen,missing,eightMapped:chosen.length===8,strategy,bridgeChosen:row.chosen,
      mapBasis:row.canonicalEight?'V5.0 approved eight-operator squad with research roles':'V1.2 research role targets',
      replacedTierFirst:row.chosen.filter(member=>!chosen.some(card=>card.id===member.id)).map(card=>card.name),
      addedRoleTargets:chosen.filter(card=>!row.chosen.some(member=>member.id===card.id)).map(({name,roles})=>({name,roles}))};
  });
  // Use exactly the original covenant draw and fallback assignments for a same-seed comparison.
  return {candidates,selected:baseline.selected.map(row=>candidates.find(candidate=>candidate.major===row.major))};
}

export function roleBattleUnits(bundle, bondId, canonicalNames) {
  const available = Object.values(bundle.chess).filter(row => row.weishuRC1Id && row.visible && !row.isGolden &&
    row.bonds.includes(bondId) && bundle.chess[row.goldenId]?.isGolden);
  const { chosen, missing } = roleRoster(bundle.bonds[bondId].name, available, canonicalNames);
  if(chosen.length!==8)throw Error('Controlled role fixture is missing ' + missing.map(row=>row.name).join(', '));
  // Keep melee growth at contact points and reserve the rear center for healing.
  const priority = card => card.roles.includes('heal') && card.position==='RANGED' ? -20 :
    (card.roles.includes('grow') && card.tier>=4?10:0) + (card.position==='MELEE'?6:0) +
    (card.roles.includes('damage')?3:0);
  const tiles = [[10,6],[9,6],[11,6],[12,6],[9,5],[11,5],[12,5],[10,5]];
  const atk = 'chess_item_1_01_e_b', def = 'chess_item_1_02_e_b', sp = 'chess_item_6_11_e_b';
  return chosen.slice().sort((a,b)=>priority(b)-priority(a)).map((card,index)=>{
    const [row,col]=tiles[index], elite=bundle.chess[card.goldenId];
    const items=card.roles.includes('heal') || card.roles.includes('grow') ?
      [bondId==='siracusaShip'?sp:'chess_item_3_05_e_b',card.position==='MELEE'?def:atk] :
      card.roles.includes('block') ? [def,atk] : [atk,'chess_item_3_10_e_b'];
    if(items.some(id=>bundle.items[id]?.itemType!=='EQUIP'))throw Error('Missing controlled equipment');
    return {chessId:elite.chessId,row,col,dir:'RIGHT',skillIndex:elite.skill?.index,
      moduleId:elite.module?.id??null,items,roles:card.roles};
  });
}
import { buildStrictRoster } from './v56-economy-policy.mjs';
import { selectAvailableRosters } from './v59-natural-rosters.mjs';
