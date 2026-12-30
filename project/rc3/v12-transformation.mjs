import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildRecordOverlay, getPath, walkOverlay } from '../Stronghold-Protocol/shared/i18nData.js';

const removed = 'visiShip';
const languages = {
  en: { title:'Metamorphosis', strategy:'Change Strategy', dice:'Destroyed when equipped. Choose one of 3 available strategies to replace your current strategy.', ammo:(n)=>'<In battle> Whenever this Operator spends 7 bullets, +' + n + ' active Laterano stacks (up to 7 times per battle)', kills:n=>'<In battle> The first 3 kills grant +' + n + ' active Victoria and Resilient stacks', yan:n=>'<On acquisition> Yan stacks +' + n, pledge:'+8 Victoria and Resilient stacks for you and your teammates.' },
  ko: { title:'탈피', strategy:'전략 변경', dice:'장착 시 파괴됩니다. 선택 가능한 전략 3개 중 하나로 현재 전략을 교체합니다.', ammo:n=>'<전투 중> 탄약 7발을 소모할 때마다 활성화된 라테라노 중첩 +' + n + ' (전투당 최대 7회)', kills:n=>'<전투 중> 처음 적을 3회 처치할 때 활성화된 빅토리아 및 불굴 중첩 +' + n, yan:n=>'<획득 시> 염국 중첩 +' + n, pledge:'자신과 팀원의 빅토리아 및 불굴 중첩 +8.' },
  ja: { title:'変容', strategy:'戦略を変更', dice:'装備時に消滅する。選択可能な3つの戦略から1つ選び、現在の戦略と交換する。', ammo:n=>'<戦闘中> 弾薬を7発消費するごとに有効なラテラーノの層数+' + n + '（1戦闘につき最大7回）', kills:n=>'<戦闘中> 最初の3回の敵撃破で有効なヴィクトリアと不屈の層数+' + n, yan:n=>'<獲得時> 炎国の層数+' + n, pledge:'自分と味方のヴィクトリアと不屈の層数+8。' },
  'zh-TW': { title:'蛻變', strategy:'更換策略', dice:'裝備時銷毀，從3個可選策略中選擇1個替換目前策略', ammo:n=>'<戰鬥中>自身每消耗7發子彈，使已啟用的【拉特蘭】層數+' + n + '（每場戰鬥至多觸發7次）', kills:n=>'<戰鬥中>前3次擊倒敵人時，使已啟用的【維多利亞】【不屈】層數+' + n, yan:n=>'<獲得時>【炎】層數+' + n, pledge:'你的維多利亞和不屈盟約層數+8，若存在其他隊友則他們也獲得' },
};

export function applyV12Transformation(engine) {
  const touched = new Set();
  const read = file => fs.readFileSync(path.join(engine,file),'utf8');
  const write = (file,text) => {
    if(read(file)!==text) fs.writeFileSync(path.join(engine,file),text);
    touched.add(file);
  };
  const edit = (file,before,after) => {
    const source = read(file);
    if(source.includes(after)) { touched.add(file); return; }
    assert.ok(source.includes(before),file+' missing patch: '+before.slice(0,90));
    write(file,source.replace(before,after));
  };
  // Keep selections tied to skill identities, independent of a later data index change.
  edit('shared/constants.js', "export const RELEASE_LABEL = 'V1.0';", "export const RELEASE_LABEL = 'V1.2.2';");
  edit("shared/protocol.js", "export const LOADOUT_LIMITS = Object.freeze({ entries: 160, skillIndex: 9, ops: 256 });", "export const LOADOUT_LIMITS = Object.freeze({ entries: 256, skillIndex: 9, ops: 256 });");
  edit("public/js/ui/loadoutModel.js", "  return isObj(raw) && raw.v === 2 && isObj(raw.byChar) ? parseStored({ entries: raw.byChar }) : {};", "  if (!isObj(raw) || raw.v !== 2 || !isObj(raw.byChar)) return {};\n  const out = parseStored({ entries: raw.byChar });\n  for (const [id, entry] of Object.entries(raw.byChar)) {\n    if (UNSAFE_IDS.has(id) || !/^[A-Za-z0-9_\\-.:]{1,64}$/.test(id) || !isObj(entry)) continue;\n    if (typeof entry.skillId !== 'string' || !/^[A-Za-z0-9_\\-.:]{1,64}$/.test(entry.skillId)) continue;\n    if (!Object.hasOwn(out, id) && Object.keys(out).length >= LOADOUT_LIMITS.entries) continue;\n    out[id] = { ...out[id], skillId: entry.skillId };\n  }\n  return out;");
  edit("public/js/ui/loadoutModel.js", "  return { toChar, toChess };", "  const records = new Map(normal.map((c) => [c.chessId, c]));\n  return { toChar, toChess, records };");
  edit("public/js/ui/loadoutModel.js", "    if (id && isObj(e)) out[id] = { ...e };", "    if (!id || !isObj(e)) continue;\n    const { skillId, ...choice } = e;\n    const card = map.records?.get(id);\n    if (skillId && card) {\n      const skill = [...(card.skills || []), card.skill].find((s) => s?.skillId === skillId);\n      if (skill) choice.skill = skill.index;\n      else delete choice.skill;\n    }\n    if (Object.keys(choice).length) out[id] = choice;");
  edit("public/js/ui/loadoutModel.js", "export function rebaseByChar(byChar, prev, next, charOf) {", "export function rebaseByChar(byChar, prev, next, charOf, map = null) {");
  edit("public/js/ui/loadoutModel.js", "    if (typeof c === 'string' && c && !UNSAFE_IDS.has(c) && isObj(e)) out[c] = { ...e };", "    if (typeof c !== 'string' || !c || UNSAFE_IDS.has(c) || !isObj(e)) continue;\n    const choice = { ...e };\n    const saved = out[c];\n    // A module-only edit keeps the saved skill identity, even if that skill is currently unavailable.\n    if (saved?.skillId && before[id]?.skill === e.skill) {\n      choice.skillId = saved.skillId;\n      if (saved.skill !== undefined) choice.skill = saved.skill;\n    } else {\n      const record = skillRecord(map?.records?.get(id), e.skill);\n      if (record?.skillId) choice.skillId = record.skillId;\n    }\n    out[c] = choice;");
  edit("public/js/ui/loadoutModel.js", "// ---- 潜能 / 练度 (0.2.2) ------------------------------------------------------------------------------------------------", "// Attach stable identities to old index-only choices while the original data is available.\nexport function rememberSkillIds(byChar, map) {\n  const out = { ...(byChar || {}) };\n  for (const [charId, choice] of Object.entries(out)) {\n    if (choice.skillId || !Number.isInteger(choice.skill)) continue;\n    const record = skillRecord(map?.records?.get(map.toChess.get(charId)), choice.skill);\n    if (record?.skillId) out[charId] = { ...choice, skillId: record.skillId };\n  }\n  return out;\n}\n\n// ---- 潜能 / 练度 (0.2.2) ------------------------------------------------------------------------------------------------");
  edit("public/js/ui/loadoutSync.js", "  entriesView, rebaseByChar } from './loadoutModel.js';", "  entriesView, rebaseByChar, rememberSkillIds } from './loadoutModel.js';");
  edit("public/js/ui/loadoutSync.js", "    const view = entriesView(s.byChar, map);", "    let choices = s.byChar;\n    if (target === loadoutStore && appContentSet.get().kind == null && pageVersion() === DEFAULT_VERSION) {\n      const remembered = rememberSkillIds(choices, map);\n      if (!same(remembered, choices)) {\n        choices = remembered;\n        patch.byChar = choices;\n        storeLoadout(choices, s.ops);\n      }\n    }\n    const view = entriesView(choices, map);");
  edit("public/js/ui/loadoutSync.js", "  const byChar = rebaseByChar(s.byChar, from, next, charOfFor(map, lookup));", "  const byChar = rebaseByChar(s.byChar, from, next, charOfFor(map, lookup), map);");
  const data = {};
  const json = file => {
    if(!data[file]) {
      const original=read(file);
      data[file]={original,value:JSON.parse(original)};
    }
    return data[file].value;
  };
  const d = name => json('data/'+name+'.json');
  const filter = value => value.split(',').filter(id=>id!==removed).join(',');
  const chess=d('chess'), bonds=d('bonds'), garrisons=d('garrisons'), effects=d('effects');
  const config=d('config'), choices=d('choices'), items=d('items');
  const changedGarrisons=new Map(), deletedGarrisons=new Set();
  const stripText = text=>text.replace(/[、，]【远见】层数(?:<@ba\.vup>)?\+\d+(?:<\/>)?/g,'').replace(/【远见】/g,'').replace('分别至多','至多').replace('、远见和','和');
  for(const [id,row] of Object.entries(garrisons)) {
    if(row.bbStr?.bond===removed||row.bbStr?.bond_id===removed) { delete garrisons[id]; deletedGarrisons.add(id); continue; }
    for(const key of ['bond','bond_id']) if(typeof row.bbStr?.[key]==='string') row.bbStr[key]=filter(row.bbStr[key]);
    if(![row.desc,row.descRaw].some(s=>s?.includes('远见'))) continue;
    row.desc=stripText(row.desc); row.descRaw=stripText(row.descRaw);
    changedGarrisons.set(id,id.startsWith('garrison_23')?'ammo':id.startsWith('garrison_50')?'kills':'yan');
  }
  for(const card of Object.values(chess)) {
    if(card.bonds) card.bonds=card.bonds.filter(id=>id!==removed);
    if(card.garrisonIds) card.garrisonIds=card.garrisonIds.filter(id=>!deletedGarrisons.has(id));
  }
  for(const id of ['chess_char_6_18_a','chess_char_6_18_b']) {
    const card=chess[id]; assert.equal(card.name,'荒芜拉普兰德');
    if(!card.bonds.includes('arcaneShip')) card.bonds.push('arcaneShip');
  }
  for(const key of ['members','visibleMembers']) if(!bonds.arcaneShip[key].includes('chess_char_6_18_a')) bonds.arcaneShip[key].push('chess_char_6_18_a');
  delete bonds[removed]; delete effects.bondeffect_visi;
  for(const mode of Object.values(config.modes)) if(mode.inactiveBondIds) mode.inactiveBondIds=mode.inactiveBondIds.filter(id=>id!==removed);
  config.weishuHumanPlaytest.v12Transformation = true;
  config.weishuHumanPlaytest.endlessMilestones = {"rounds":20,"hpPerStage":0.25,"atkPerStage":0.1};
  edit("server/match/weishuV54.mjs", "  patch(m.gd,'baseEnemyScale',function(r){\n    const growth=this.mode.weishuEndlessGrowth;\n    const start=policy.endlessFromRound;\n    if (growth && interval && r>=start) {\n      const base=origEnemyScale(start);\n      const cycles=Math.floor((r-start)/interval);\n      return {...base,hpMul:base.hpMul*(1+cycles*growth.hpPerCycle),atkMul:base.atkMul*(1+cycles*growth.atkPerCycle)};\n    }\n    return origEnemyScale(r>=15 && (hiddenSuppressed||r!==hiddenRound) ? policy.waveReferenceRound : r);\n  });", "  // Additional endless tiers begin after R20, R40, R60, ...; preserve the existing cycle scaling.\n  const milestone = m.gd.raw.config.weishuHumanPlaytest?.endlessMilestones;\n  const stageAt = r => interval && milestone && r > milestone.rounds ? Math.floor((r-1)/milestone.rounds) : 0;\n  patch(m.gd,'baseEnemyScale',function(r){\n    const growth=this.mode.weishuEndlessGrowth;\n    const start=policy.endlessFromRound;\n    let base=origEnemyScale(r>=15 && (hiddenSuppressed||r!==hiddenRound) ? policy.waveReferenceRound : r);\n    if (growth && interval && r>=start) {\n      base=origEnemyScale(start);\n      const cycles=Math.floor((r-start)/interval);\n      base={...base,hpMul:base.hpMul*(1+cycles*growth.hpPerCycle),atkMul:base.atkMul*(1+cycles*growth.atkPerCycle)};\n    }\n    const stage=stageAt(r);\n    return stage ? {...base,hpMul:base.hpMul*(1+stage*milestone.hpPerStage),atkMul:base.atkMul*(1+stage*milestone.atkPerStage)} : base;\n  });\n  // Share the same growth across every field of the next endless boss; R14/R15 remain unchanged.\n  if (milestone && typeof m.gd.bossPoolShare === 'function') {\n    const nativeShare=patch(m.gd,'bossPoolShare',function(...args){\n      return nativeShare.apply(this,args)*(1+stageAt(m.round)*milestone.hpPerStage);\n    });\n  }");
  edit("public/css/weishu-routes.css", ".ws-evo-identity { min-height: 72px; }", ".ws-evo-identity { min-height: 72px; }\n\n/* Fixed desktop panel measurements. Narrow screens constrain the scrolling surface, not the text scale. */\n.weishu-info-panel { box-sizing:border-box; font-size:13px; line-height:1.5; width:420px; height:560px; max-width:calc(100vw - 24px); max-height:calc(100dvh - 210px); }\n.ws-evolution-choice .spov__inner.ws-evo-modal { box-sizing:border-box; width:1140px; height:760px; max-width:calc(100vw - 24px); max-height:calc(100dvh - 24px); gap:0; margin:0; }\n@media(max-height:650px), (max-width:650px) {\n  .weishu-info-panel { position:fixed; top:12px; right:12px; max-height:calc(100dvh - 24px); }\n}\n@media(max-width:900px), (max-height:520px) {\n  .ws-evolution-choice .ws-evo-title.spov__title { font-size:32px !important; }\n  .ws-evo-route-name, .ws-evo-idname, .ws-evo-seg-name { font-size:22px; }\n  .ws-evo-desc, .ws-evo-rule { font-size:13px; }\n  .ws-evo-confirm { min-width:168px; height:40px; }\n}");
  const pledge=effects.allybuff_select_2_3;
  pledge.desc=stripText(pledge.desc); pledge.descRaw=stripText(pledge.descRaw);
  pledge.params.bond_list=filter(pledge.params.bond_list);
  pledge.buffs[0].bbStr.bond_list=filter(pledge.buffs[0].bbStr.bond_list);
  const tactic=choices.cards.tactic.find(row=>row.effectId==='allybuff_select_2_3');
  tactic.desc=pledge.desc;
  delete d('assets').bonds[removed];
  delete d('local-assets').groups['ui/common'].icon_visiShip;
  const dice=items.chess_item_reg_5_06_e_a;
  dice.desc='装备时销毁，从3个可选策略中选择1个替换当前策略';
  dice.descRaw='<@ba.vdown>装备时销毁</>，从3个可选策略中选择1个替换当前策略';

  // Bellone shares his kill trait with his own Siracusa team in either form.
  const belloneRows = [
    { parent:'trait12_op_103_a_move_garrison_118_a', child:'trait12_op_103_a_group_kill', amount:2, cap:100 },
    { parent:'trait12_op_103_b_move_garrison_118_b', child:'trait12_op_103_b_move_garrison_117_b', amount:4, cap:200 },
  ];
  for(const {parent,child,amount,cap} of belloneRows) {
    const g=garrisons[parent];
    assert.ok(g,parent);
    const payload=garrisons[child] ?? { ...g, garrisonId:child, bb:{...g.bb}, bbStr:{...g.bbStr} };
    payload.desc='<战斗中>击倒一名敌人时，使已激活的【叙拉古】层数+'+amount+'（每场战斗至多增加'+cap+'层）';
    payload.descRaw='<战斗中>击倒一名敌人时，使已激活的【叙拉古】层数<@ba.vup>+'+amount+'</>（每场战斗至多增加'+cap+'层）';
    payload.effectKey='weishu_trait_bellone_group_kill';
    payload.battleRuneKey='env_gbuff_new_with_verify';
    payload.bb={check_cnt:1,bond_add_count:amount,max_add_count_per_battle:cap};
    payload.bbStr={key:payload.effectKey,bond_type:'bond_by_id',bond_id:'siracusaShip',bond_add_type:'by_count',garrison_key:child};
    garrisons[child]=payload;
    g.desc='<战斗中>所有我方【叙拉古】干员每击倒一名敌人，使已激活的【叙拉古】层数+'+amount+'（每名干员每场战斗至多增加'+cap+'层）';
    g.descRaw='<战斗中><@ba.vup>所有</>我方【叙拉古】干员每击倒一名敌人，使已激活的【叙拉古】层数<@ba.vup>+'+amount+'</>（每名干员每场战斗至多增加'+cap+'层）';
    g.effectKey='ADD_BOND';
    g.battleRuneKey='give_garrison_to_all';
    g.bb={};
    g.bbStr={check_bond_id:'siracusaShip',give_garrison_id:child};
  }
  const belloneText = {
    en:(n,cap,group)=>'<In battle> '+(group?'Whenever one of your [Siracusa] Operators defeats an enemy':'Whenever this Operator defeats an enemy')+', +'+n+' stacks to the active [Siracusa] Alliance (up to '+cap+' stacks per Operator per battle).',
    ko:(n,cap,group)=>'<전투 중> '+(group?'아군 [시라쿠사] 오퍼레이터가':'자신이')+' 적을 1명 처치할 때마다 활성화된 [시라쿠사] 맹약 중첩 +'+n+' (오퍼레이터당 전투당 최대 '+cap+'중첩).',
    ja:(n,cap,group)=>'<戦闘中>'+ (group?'味方の【シラクーザ】所属者が':'自身が')+'敵を1体撃破するたび、有効な【シラクーザ】の層数+'+n+'（オペレーター1人につき1戦闘で最大'+cap+'層）。',
    'zh-TW':(n,cap,group)=>'<戰鬥中>'+(group?'所有我方【敘拉古】幹員':'自身')+'每擊倒一名敵人，使已啟用的【敘拉古】層數+'+n+'（每名幹員每場戰鬥至多增加'+cap+'層）',
  };
  function updateOverlay(overlay, source, convert) {
    if(!overlay) return overlay;
    const leaves=[];
    walkOverlay(overlay,(parts,old)=>{
      const zh=getPath(source,parts);
      if(typeof zh==='string') leaves.push({path:parts,zh,en:convert(parts,old)});
    });
    return buildRecordOverlay(leaves);
  }
  for(const [lang,tr] of Object.entries(languages)) {
    const overlay=d('i18n/'+lang);
    delete overlay.names?.['远见'];
    delete overlay.files.bonds?.[removed];
    delete overlay.files.effects?.bondeffect_visi;
    for(const id of deletedGarrisons) delete overlay.files.garrisons?.[id];
    for(const [id,kind] of changedGarrisons) {
      const row=garrisons[id], n=row.bb.bond_add_count??row.bb.count;
      overlay.files.garrisons[id]=updateOverlay(overlay.files.garrisons[id],row,(parts,old)=>['desc','descRaw'].includes(parts[0])?tr[kind](n):old);
    }
    overlay.files.effects.allybuff_select_2_3=updateOverlay(overlay.files.effects.allybuff_select_2_3,pledge,(parts,old)=>['desc','descRaw'].includes(parts[0])?tr.pledge:old);
    overlay.files.choices.cards=updateOverlay(overlay.files.choices.cards,choices.cards,(parts,old)=>parts[0]==='tactic'&&choices.cards.tactic[Number(parts[1])]?.effectId==='allybuff_select_2_3'&&parts[2]==='desc'?tr.pledge:old);
    overlay.files.items[dice.id]=updateOverlay(overlay.files.items[dice.id],dice,(parts,old)=>['desc','descRaw'].includes(parts[0])?tr.dice:old);
    for(const {parent,child,amount,cap} of belloneRows) {
      const p=garrisons[parent],c=garrisons[child],trText=belloneText[lang];
      const convert=group=>(parts,old)=>['desc','descRaw'].includes(parts[0])?trText(amount,cap,group):old;
      const prior=overlay.files.garrisons[parent];
      overlay.files.garrisons[parent]=updateOverlay(prior,p,convert(true));
      overlay.files.garrisons[child]=updateOverlay(overlay.files.garrisons[child] ?? prior,c,convert(false));
    }
    const ui=json('public/i18n/'+lang+'.json'); ui['蜕变']=tr.title; ui['更换策略']=tr.strategy;
    for(const key of ['卫戍协议：盟约 · STRONGHOLD PROTOCOL','{name}邀请你加入卫戍协议：盟约·{version}【{difficulty}】','{name}邀请你加入卫戍协议：盟约【{difficulty}】']) {
      const translated=ui[key];
      if(typeof translated==='string')ui[key.replace('盟约','蜕变')]=translated.replace(/Alliance|ALLIANCE|동맹|盟約|盟約|盟約/g,tr.title);
    }

  }

  edit('server/sim/content/garrisons/battle.js','  act1autochess_gar_event_selfkillenemy(battle, list) {',"  weishu_trait_bellone_group_kill(battle, list) {\n    // A normal and an elite Bellone may coexist. Each recipient uses only the stronger grant.\n    const strongest = new Map();\n    for (const it of list) {\n      const previous = strongest.get(it.unit);\n      if (!previous || it.bb.bond_add_count > previous.bb.bond_add_count) strongest.set(it.unit, it);\n    }\n    battle.on('kill', ({ killer, victim }) => {\n      if (victim?.side !== 'enemy') return;\n      const it = strongest.get(killer);\n      if (it) fireGain(battle, it);\n    });\n  },\n  act1autochess_gar_event_selfkillenemy(battle, list) {");

  const lemuen='server/sim/content/kits/ops/chess_char_6_01-lemuen.js';
  edit(lemuen,'/** S3 bombardment: one shell every 0.3 s after the skill ends, for at most 10 s (PRTS S3 note, not in the data). */\nconst LEMUEN_SHELL_INTERVAL = 0.3;\nconst LEMUEN_SHELL_WINDOW = 10;','/** S3 fires one shell per stored lock every 0.3 s after the skill ends. */\nconst LEMUEN_SHELL_INTERVAL = 0.3;');
  edit(lemuen,' * Shell flight time [ASSUMED]: the first bombardment lands one interval after the skill ends, so every shell of the\n * PRTS count (≤ 33 in the 10 s window) lands inside it; the renderer draws the shell over this time (fx bombardShell).',' * Shell flight time: each bombardment lands one interval after firing; the renderer draws the shell over this\n * time (fx bombardShell). The queue preserves every stored lock.');
  edit(lemuen,'  // ATK cached when the skill ended ("缓存攻击力"); at most LEMUEN_SHELL_WINDOW s of shells ("最多产生33次轰炸").','  // ATK cached when the skill ended ("缓存攻击力"); the playtest fires all stored locks.');
  edit(lemuen,'const n = Math.min(locks.length, Math.floor(LEMUEN_SHELL_WINDOW / LEMUEN_SHELL_INTERVAL + 1e-9));','const n = locks.length;');
  edit('public/js/render/fx/locks.js',' * S3: ammo grants / reloads lock far more than the 5 base shots, ≤ 33 shells).',' * S3: ammo grants / reloads lock far more than the 5 base shots).');
  const bandsFile='server/match/bandCommands.js';
  edit(bandsFile,"  syncCommand(player);\n  if (!player.command", "  if (choiceId === 'skill_change_1' && player.gd.raw.config.weishuHumanPlaytest?.v12Transformation) {\n    const pool = availableStrategies(player);\n    const cards = (ctx?.rng || player.m.rngMeta).shuffle(pool).slice(0, 3);\n    if (!cards.length) return false;\n    (player.commandDrafts ||= []).push({ id: 'command.' + player.m.nextUid(), choiceId, kind: 'band', cards });\n    player.dirty();\n    return true;\n  }\n  syncCommand(player);\n  if (!player.command");
  edit(bandsFile,'export function pickCommandDraft(ps, id, idx) {',`function availableStrategies(ps) {
  return ps.gd.bandIds().filter(id => id !== ps.bandId &&
    !ps.m.order.some(other => other !== ps && other.bandId === id));
}

export function pickCommandDraft(ps, id, idx) {`);
  edit(bandsFile,'  const skill = skillRows(ps).find(s => s.effectId === draft.cards[idx]);',`  if (draft.kind === 'band') {
    const next = draft.cards[idx];
    if (!availableStrategies(ps).includes(next)) {
      const pool = availableStrategies(ps);
      draft.cards = ps.m.rngMeta.shuffle(pool).slice(0, 3);
      ps.dirty();
      return fail(ERR.BAD_TARGET);
    }
    ps.bandId = next;
    if (ps.m.draft?.picks) ps.m.draft.picks[ps.playerId] = next;
    // Existing acquired rewards and health remain; future strategy hooks use the new strategy.
    syncCommand(ps);
    ps.commandDrafts.shift();
    ps.recompute();
    ps.dirty();
    ps.m.markPrivate(ps);
    ps.m.markPublic();
    return OK;
  }
  const skill = skillRows(ps).find(s => s.effectId === draft.cards[idx]);`);
  edit(bandsFile,'  if (!draft) return null;\n  return { ...draft, cards: draft.cards.map(id => {',`  if (!draft) return null;
  if (draft.kind === 'band') return { ...draft, cards: draft.cards.map(id => {
    const band = ps.gd.band(id);
    return { effectId: id, name: band.name, desc: band.desc, descRaw: band.descRaw, iconId: band.iconId };
  }) };
  return { ...draft, cards: draft.cards.map(id => {`);
  const commandUi='public/js/ui/bandCommand.js';
  edit(commandUi,"title=${t('更换指令')}","title=${t(draft.kind === 'band' ? '更换策略' : '更换指令')}");
  edit(commandUi,"      <${RichText} as=\"p\" text=${commandText(c)} /><p>${t('消耗 {n}', { n: c.cost })}</p>", "      ${draft.kind === 'band' ? html`<${BandIcon} bandId=${c.effectId} /><b>${data.lookup('bands', c.effectId)?.name || c.name}</b><${RichText} as=\"p\" text=${data.lookup('bands', c.effectId)?.descRaw || c.descRaw || c.desc} />` : html`<${RichText} as=\"p\" text=${commandText(c)} /><p>${t('消耗 {n}', { n: c.cost })}</p>`}");

  const settle='server/match/match/settle.js';
  if(!read(settle).includes('  _applyBattleLayers(ps, r) {')) {
    const source=read(settle);
    const start=source.indexOf('      // IN_BATTLE layer gains');
    const middle=source.indexOf('      this._charDamageTickers(ps, r);',start);
    const tempStart=source.indexOf('      // 规程: temporary layers',middle);
    const end=source.indexOf('      try {',tempStart);
    assert.ok(start>0&&middle>start&&tempStart>middle&&end>tempStart,settle);
    const layers=source.slice(start,middle).replace(/^  /gm,'').replace('normal battles only','normal and enabled boss battles');
    const temp=source.slice(tempStart,end).replace(/^  /gm,'');
    const methods='  _applyBattleLayers(ps, r) {\n'+layers+'  }\n\n  _applyBattleTempLayers(ps, r) {\n'+temp+'  }\n\n';
    write(settle,source.slice(0,start)+'      this._applyBattleLayers(ps, r);\n      this._charDamageTickers(ps, r);\n      this._applyBattleTempLayers(ps, r);\n'+source.slice(end).replace('  /**\n   * CHAR_DAMAGE',methods+'  /**\n   * CHAR_DAMAGE'));
  } else touched.add(settle);
  const boss='server/match/match/bossRounds.js';
  edit(boss,'    this.lastResults = new Map();','    this.lastResults = new Map();\n    this._finalSettled = false;');
  edit(boss,'    if (this.phase !== (hidden ? PHASE.HIDDEN_CORE : PHASE.FINAL_ASSAULT)) return;\n    this._stopClientCombat();','    if (this._finalSettled || this.phase !== (hidden ? PHASE.HIDDEN_CORE : PHASE.FINAL_ASSAULT)) return;\n    this._finalSettled = true;\n    this._stopClientCombat();');
  edit(boss,'flags: { layerGainsEnabled: false, ...this.gd.dp, enemyScale: this.gd.enemyScale(this.round) },','flags: { layerGainsEnabled: !!this.gd.raw.config.weishuHumanPlaytest?.v12Transformation, ...this.gd.dp, ...(this._v54 ? { bondLayerCap: this._v54.bondLayerCap } : {}), enemyScale: this.gd.enemyScale(this.round) },');
  edit(boss,"        if (pp && ps) this.dispatch(ps, 'onBattleResult', { result: pp, lpLoss: 0, perfect: !!pp.perfect, boss: true });",`        if (pp && ps) {
          const settleLayers = this.gd.raw.config.weishuHumanPlaytest?.v12Transformation && !res.synthetic;
          if (settleLayers) {
            this._applyBattleLayers(ps, pp);
            this._applyBattleTempLayers(ps, pp);
          }
          try {
            this.dispatch(ps, 'onBattleResult', { result: pp, lpLoss: 0, perfect: !!pp.perfect, boss: true });
          } finally {
            if (settleLayers) delete ps.tempLayers;
          }
          if (settleLayers) ps.recompute();
        }`);
  edit('server/match/match/intents.js','layerGainsEnabled: !bossRound,','layerGainsEnabled: !bossRound || !!this.gd.raw.config.weishuHumanPlaytest?.v12Transformation,');
  const skills='server/sim/skills.js';
  edit(skills,'      if (prof && (prof.noAttack || (prof.noAttackUnlessSkill && !this.active))) {','      if (this.healSkill && (this.isTimed || !this.spec.attack)) {\n        if (this.triggerAllies ? this._allyTriggerSatisfied() : this._defaultCondition()) this.activate(\'DEFAULT\');\n      } else if (prof && (prof.noAttack || (prof.noAttackUnlessSkill && !this.active))) {');
  edit(skills,'      return b.enemiesInKeys(keys, u, { canHitFly: true }).length > 0 || this._allyTargetIn(this._trigSet);','      if (this.healSkill) return this._defaultCondition(keys);\n      return b.enemiesInKeys(keys, u, { canHitFly: true }).length > 0 || this._allyTargetIn(this._trigSet);');
  edit(skills,'      return b.anyEnemyInKeys(this._triggerKeys(), u) || this._allyTargetIn(this._trigSet);','      if (this.healSkill) return this._defaultCondition(this._triggerKeys());\n      return b.anyEnemyInKeys(this._triggerKeys(), u) || this._allyTargetIn(this._trigSet);');
  const haruka='server/sim/content/kits/ops/op-haruka.js';
  edit(haruka,"[S1]: { kind: 'duration', mods:","[S1]: { kind: 'duration', heal: true, trigger: { rule: 'DEFAULT', enemies: true }, mods:");
  edit(haruka,"kind: 'duration', attack: healAttack(healTargets +","kind: 'duration', heal: true, trigger: { rule: 'DEFAULT', enemies: true }, attack: healAttack(healTargets +");
  edit(haruka,"          kind: 'duration',\n          mods: { atkPct: num(b3.atk)","          kind: 'duration', heal: true, trigger: { rule: 'ACTIVE_RANGE', grid: s3?.rangeGrid, enemies: true },\n          mods: { atkPct: num(b3.atk)");
  const eyja='server/sim/content/kits/ops/chess_char_6_20-agoat2.js';
  edit(eyja,"          if (ctx.attacker !== unit || !unit.skill?.active || !ctx.targets.length || ctx.targets.length >= shots) return;","          if (ctx.attacker !== unit || unit.skill?.id !== 'skchr_agoat2_3' || !unit.skill.active || !ctx.targets.length || ctx.targets.length >= shots) return;");
  edit(eyja,"          if (a.hp < a.s.maxHp) battle.heal(unit, a, unit.s.atk, { skillHeal: true });","          if (a.hp < a.s.maxHp) {\n            const healed = battle.heal(unit, a, unit.s.atk, { skillHeal: true });\n            if (healed > 0) battle.fx('heal', { x: a.x, y: a.y, id: a.id });\n          }");
  edit(eyja,"    S.agoatVeils = (S.agoatVeils ?? []).filter(v => v.src !== unit);","        S.agoatVeils = (S.agoatVeils ?? []).filter(v => v.src !== unit);");
  edit(eyja, "          const b = battle.addBuff(t, {\n            key: \x60agoat2:mist:${unit.id}\x60,", "          const key = \x60agoat2:mist:${unit.id}\x60;\n          const already = t.buffs.some(b => b.key.startsWith('agoat2:mist:'));\n          const clear = ({ unit: target }) => {\n            if (!target.buffs.some(b => b.key.startsWith('agoat2:mist:'))) battle.fx('agoat2Mist',{x:target.x,y:target.y,id:unit.id,target:target.id,on:false});\n          };\n          const b = battle.addBuff(t, {\n            key, onExpire:clear, onRemove:clear,");
  edit(eyja,"          if (b) b.data.atk = unit.s.atk;","          if (b) {\n            b.data.atk = unit.s.atk;\n            if (!already) battle.fx('agoat2Mist',{x:t.x,y:t.y,id:unit.id,target:t.id,on:true});\n          }");
  edit('public/js/render/vfx/wiring.js',"    if (thorn2Fx(this, kind, x, y, extra ?? {})) return true;","    if (thorn2Fx(this, kind, x, y, extra ?? {})) return true;\n    if (kind === 'agoat2Mist') return this.humanHeldEffect(this.view(extra?.target),'agoat2_recover_01',!!extra?.on);");
  const app='public/js/render/app.js';
  edit(app,'bars: new P.Container(), text: new P.Container(), screen: new P.Container(),','bars: new P.Container(), items: new P.Container(), text: new P.Container(), screen: new P.Container(),');
  edit(app,'  layers.units.sortableChildren = true;','  layers.units.sortableChildren = true;\n  layers.items.sortableChildren = true;');
  edit(app,'layers.fxAdd, layers.vfxOver, layers.bars, layers.text);','layers.fxAdd, layers.vfxOver, layers.bars, layers.items, layers.text);');
  edit(app,'    const best = pickOnTile(units, groundTile(x, y))?.entry;',`    // Item plates are drawn above chess models; use the same visible bounds for pointer priority.
    let itemHit = null, depth = -Infinity;
    for (const e of prepPieces) {
      if (e.piece.kind !== 'item') continue;
      const v = views.get(e.key);
      if (!v?.placed || !v.alive || v.destroyed || v.lift > 0) continue;
      const b = v.bounds();
      if (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height && v.root.zIndex >= depth) {
        itemHit = e;
        depth = v.root.zIndex;
      }
    }
    const best = itemHit ?? pickOnTile(units, groundTile(x, y))?.entry;`);
  edit('public/js/render/units.js',"    ctx.layers.units.addChild(this.root);\n    this.plate = new P.Sprite(itemTexture", "    ctx.layers.items.addChild(this.root);\n    this.plate = new P.Sprite(itemTexture");
  edit('public/js/screens/title.js',"'REGULATION' : 'ALLIANCE'","'REGULATION' : 'METAMORPHOSIS'");
  edit('public/js/screens/title.js',"t('规程') : t('盟约')","t('规程') : t('蜕变')");
  edit('public/js/screens/lobby.js','<b>ALLIANCE</b>','<b>METAMORPHOSIS</b>');
  edit('public/js/screens/lobby.js',"<em>${t('盟约')}</em>","<em>${t('蜕变')}</em>");
  edit('public/js/ui/lang.js',"t('卫戍协议：盟约 · STRONGHOLD PROTOCOL')","t('卫戍协议：蜕变 · STRONGHOLD PROTOCOL')");
  for (const version of ['·{version}','']) edit('public/js/screens/room.js',
    "{name}邀请你加入卫戍协议：盟约"+version+"【{difficulty}】","{name}邀请你加入卫戍协议：蜕变"+version+"【{difficulty}】");
  for(const file of ['public/index.html','server/http/boot.js','server/http/common.js']) {
    const text=read(file);
    write(file,text.replaceAll('卫戍协议：盟约','卫戍协议：蜕变').replaceAll('Stronghold Protocol: Alliance','Stronghold Protocol: Metamorphosis'));
  }
  for(const [file,{original,value}] of Object.entries(data)) {
    // Retain the original compact or indented serialization style.
    const pretty=original.trim().includes('\n')?2:undefined;
    const next=JSON.stringify(value,null,pretty)+(original.endsWith('\n')?'\n':'');
    if(next!==original) write(file,next);
    else touched.add(file);
  }
  const releaseNotes=read('CHANGELOG.md');
  if(!releaseNotes.startsWith('## V1.2.2 更新')) write('CHANGELOG.md', "## V1.2.2 更新\n\n- 干员调配按干员和技能的稳定身份保存，更新后保留原有技能及模组选择。\n- 无尽模式从第21回合开始，每20回合额外增加一档敌人强度。每档额外生命倍率+25%、攻击倍率+10%，Boss共享血池同步增加生命倍率。\n- 盟约详情和进化选项固定桌面尺寸，小屏幕通过内容滚动适配。\n\n"+releaseNotes);
  const manifest='rc1-build.json';
  if(fs.existsSync(path.join(engine,manifest))) {
    const build=JSON.parse(read(manifest));
    assert.equal(build.pin,'55f528e9fc4872388360ee85e13eca8594856204');
    for(const file of touched) build.sha256[file]=createHash('sha256').update(fs.readFileSync(path.join(engine,file))).digest('hex');
    fs.writeFileSync(path.join(engine,manifest),JSON.stringify(build,null,2)+'\n');
  }
  return [...touched];
}

