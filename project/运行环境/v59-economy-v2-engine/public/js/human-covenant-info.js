import { html } from './ui/components.js';
import { t, getLang } from '../../shared/i18n.js';
import { useState } from '../vendor/hooks.module.js';
import { data, useData } from './data.js';
import { assets } from './assets.js';
import { bondEffectRecord } from './ui/bondEffect.js';
import { formatBondEffect } from './ui/richText.js';
import { RichText } from './ui/gameComponents.js';
import { enemyIconUrl, skillRecordIconUrl, subProfIconUrl } from './ui/assetUrls.js';
import { anchorAdjustment } from '/sim/weishuRc3Curve.js';

const display = value => Number.isFinite(value) ? new Intl.NumberFormat(getLang(), { maximumFractionDigits: 6 }).format(value) : '—';
const routeKeys = {
  legacy_rule_012: ['弹药强化系数', ''], legacy_rule_013: ['狙击强化系数', ''],
  legacy_rule_014: ['冷却期转伤基本系数', ''], legacy_rule_015: ['武道强化系数', ''],
  legacy_rule_016: ['冻结期间每秒真实伤害', ''], legacy_rule_017: ['破冰倍率', '倍'],
  legacy_rule_018: ['装备进化强化系数', ''], legacy_rule_019: ['重炮伤害基数', ''],
  legacy_rule_020: ['额外增益持续时间', '秒'], legacy_rule_021: ['流沙强化系数', ''],
  legacy_rule_022: ['吞噬继承额外系数', ''], legacy_rule_023: ['成长转化系数', ''],
  legacy_rule_024: ['暗影突袭强化系数', ''], legacy_rule_025: ['血债触发伤害倍率', '倍'],
  legacy_rule_026: ['冠军强化系数', ''], legacy_rule_027: ['誓约反击额外系数', ''],
  legacy_rule_028: ['失谐音符强化系数', ''], legacy_rule_029: ['命运变奏强化系数', ''],
  legacy_rule_030: ['猎潮伤害系数', ''], legacy_rule_031: ['深潮蔓延强化系数', ''],
  legacy_rule_032: ['战功强化系数', ''], legacy_rule_033: ['国度强化系数', ''],
};
const majorUnits = {
  lateranoShip:'额外弹药比例', yanShip:'攻击加成比例', kjeragShip:'额外伤害倍率',
  victoriaShip:'装备单位伤害倍率', sargonShip:'攻击增益持续秒数', egirShip:'最大生命增益比例',
  siracusaShip:'突袭伤害', kazimierzShip:'再部署攻击增益', lethaniaShip:'攻击增益比例',
  iberiaShip:'持续伤害攻击倍率', ursusShip:'攻击增益比例',
};

export function routeNumberAt(curve, layers) {
  const extra = layers - 200;
  if (curve.rc2Slope200To300 !== undefined) {
    return Math.min(curve.cap ?? Infinity, curve.base + Math.min(extra, 100) * curve.rc2Slope200To300 +
      Math.max(extra - 100, 0) * curve.perLayer + anchorAdjustment(curve, layers, curve.perLayer));
  }
  const tail = curve.tail;
  const amount = tail && layers > tail.afterLayer ? tail.valueAt3000 + tail.slopeAbove3000 * (layers - tail.afterLayer) :
    curve.base + extra * curve.perLayer + (curve.quadratic ?? 0) * extra * extra;
  return Math.min(curve.cap ?? Infinity, amount + anchorAdjustment(curve, layers, curve.perLayer));
}

function routeDescriptions(id) {
  return data.get('config')?.weishuHumanPlaytest?.information.routes[id];
}

export function RouteDescription({ id, layers }) {
  useData('config');
  const config = data.get('config');
  const curve = config?.weishuRC1?.routes[id];
  const catalog = routeDescriptions(id);
  if (!curve || !catalog) return null;
  const fury = id === 'legacy_rule_020' && config.weishuHumanPlaytest?.sargonFury;
  if (fury) {
    const speed = Math.max(200,layers) * fury.aspdPerLayer;
    const attack = fury.atkBase + Math.max(200,layers) * fury.atkPerLayer;
    return html`<div class="weishu-info-route" data-route-detail=${id}>
      <p>${t('每名萨尔贡干员独立积攒战意。普攻命中 +{attack}，发动主动技能 +{skill}，被敌人攻击扣血 +{hit}。战意达到 {threshold} 进入 {duration} 秒狂暴，期间停止积攒。', fury)}</p>
      <p>${t(layers < 200 ? '200 层预览' : '当前层数')} · ${t('常驻攻速 +{speed} 点 · 狂暴总加成 +{total} 点。',{speed:display(speed),total:display(speed+fury.furyAspd)})}</p>
      <p>${t('狂暴攻击力 +{attack}% · 直接物理和法术伤害吸血 {lifesteal}% · 获得抵抗。实际总攻速受引擎上限限制。',{attack:display(100*attack),lifesteal:fury.lifesteal*100})}</p>
    </div>`;
  }
  const [name, unit] = routeKeys[id] ?? ['效果系数', ''];
  const at = Math.max(200, layers);
  const value = routeNumberAt(curve, at);
  const next = routeNumberAt(curve, at + 1) - value;
  return html`<div class="weishu-info-route" data-route-detail=${id}>
    <p>${catalog.mechanism}</p>
    <p>${t(layers < 200 ? '200 层预览' : '当前')} · ${t(name)}: <b data-route-value=${value}>${display(value)}${unit ? t(unit) : ''}</b></p>
    <p>${id === 'legacy_rule_017'
      ? t('200–300 层每层 +{first} 倍 · 300 层后每层 +{second} 倍',{first:display(curve.rc2Slope200To300),second:display(curve.perLayer)})
      : t('按当前区间再增 1 层：+{amount}',{amount:display(next)+(unit?t(unit):'')})}</p>
    ${id === 'legacy_rule_014' ? html`<p>${t('余烬基础量 {base} · 冷却转伤附加系数 {ratio}',{base:display(curve.emberBase),ratio:display(curve.rc3?.cooldownConversionRatio)})}</p>` : null}
    ${id === 'legacy_rule_019' && curve.extras ? html`<p>${t('充能阈值 {threshold} · 范围 {radius} 格',{threshold:curve.extras.chargeThreshold,radius:curve.extras.radius})}</p>` : null}
  </div>`;
}

const entryName = (id, fallback) => {
  const name = data.lookup('bonds', id)?.name;
  return typeof name === 'string' ? name : name?.zh_CN ?? data.localeName(fallback);
};
const countOf = entry => entry?.count ?? 0;

const iberiaAlchemyCards = ['chess_char_5_15_a', 'chess_x_weishu_rc1_op_042_a'];

function iberiaAlchemyIcons(art) {
  return iberiaAlchemyCards.flatMap(id => {
    const card = data.lookup('chess', id);
    return (card?.skills ?? []).map(skill => [
      `${card.name} · ${data.localeName(skill.name)}`,
      skillRecordIconUrl(art, skill, { empty:false }),
      skill.skillId,
    ]).filter(([, url]) => url);
  });
}

export function CovenantUnitIcons({ bondId }) {
  if (!data.get('config')?.weishuHumanPlaytest) return null;
  const art = data.get('assets');
  let entries = bondId === 'lethaniaShip' ? [
    [data.localeName('“一个小节”'), enemyIconUrl(art, 'enemy_9025_aclts'), 'enemy_9025_aclts'],
    [data.localeName('“一个乐部”'), enemyIconUrl(art, 'enemy_9026_acltm'), 'enemy_9026_acltm'],
  ] : bondId === 'iberiaShip' ? iberiaAlchemyIcons(art) : [];
  if (bondId === 'iberiaShip' && !entries.length) {
    entries = [[data.localeName('炼金单元'), subProfIconUrl(art, { subProfessionId:'alchemist' }), 'alchemist']];
  }
  return entries.some(([, url]) => url) ? html`<div class="weishu-bond-units">
    ${entries.filter(([, url]) => url).map(([name, url, id]) => html`
      <span key=${id} data-unit-icon=${id}><img src=${url} alt="" width="24" height="24" />${name}</span>`)}
  </div>` : null;
}

export function WeishuCovenantInfo({ strip, pub, live, temporary }) {
  useData('config','bonds','effects','chess','assets');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState('');
  const config = data.get('config');
  const info = config?.weishuHumanPlaytest?.information;
  if (!info || !strip?.ownerId) return null;
  const player = pub?.players?.find(row => row.playerId === strip.ownerId);
  const ownerId = strip.ownerId;
  const states = pub?.weishuEvolution?.publicStates?.[ownerId] ?? {};
  const entries = [...Object.entries(info.majors), ...Object.entries(info.minors)];
  const id = selected || strip.bonds?.find(entry => entry.active)?.bondId || entries[0]?.[0];
  const entry = strip.bonds?.find(row => row.bondId === id);
  const original = player?.bonds?.find(row => row.bondId === id);
  const permanent = pub?.weishuEvolution?.permanentLayers?.[ownerId]?.[id] ?? original?.layers ?? states[id]?.layers ?? 0;
  const effective = Math.max(permanent, live?.[ownerId]?.[id] ?? entry?.layers ?? 0);
  const earned = effective - permanent;
  const pending = temporary?.[ownerId]?.[id] ?? 0;
  const state = states[id];
  const major = info.majors[id];
  const minor = info.minors[id];
  const record = data.lookup('bonds', id);
  const thresholds = entry?.thresholds ?? record?.thresholds ?? [];
  const nextThreshold = thresholds.find(count => count > countOf(entry));
  const effect = record && bondEffectRecord(record, data.lookup('effects', entry?.effectId || record.effectId), effective);
  const growth = config.weishuRC1?.bonds[id];
  const finalShot = id === 'lateranoShip' && state?.chosen?.id === 'legacy_rule_013';
  const furyChosen = id === 'sargonShip' && state?.chosen?.id === 'legacy_rule_020' && config.weishuHumanPlaytest.sargonFury;
  const rate = growth ? (effective < 200 ? growth.oldSlope : effective >= 300 ? (growth.rc3?.longSlope ?? growth.slope) :
    growth.slope + (growth.rc3?.anchorDelta ?? 0) / 100) : null;
  const value = growth ? growth.oldBase + Math.min(effective, 200) * growth.oldSlope +
    Math.max(0, effective - 200) * growth.slope + anchorAdjustment(growth, effective, growth.slope) : null;
  const badge = assets.bondIcon(id);
  const status = entry?.off || minor?.disabled ? '本局禁用' :
    minor?.registered === false ? '当前配置未映射' : entry?.active ? '已激活' : '未激活';
  const evolutionStatus = !state?.chosen ? '六名不同成员 · 200 层' :
    !state.chosen.effectsActive ? '已选择 · 当前未生效' :
    state.effectsPaused ? '已选择 · 当前暂停' : '已选择 · 已激活';
  return html`<div class="weishu-covenant-info" data-info-owner=${ownerId}>
    <button type="button" class="ws58-open weishu-info-button" aria-expanded=${open}
      onClick=${() => setOpen(!open)}>${t('盟约详情')}</button>
    ${open ? html`<div class="ws58-panel weishu-info-panel" role="dialog" aria-label=${t('盟约详情')}>
      <div class="ws58-heading"><strong>${strip.self ? t('我的盟约') : strip.name ?? t('观战玩家')}${player?.shopLevel ? ' · ' + t('调度 {level} 级',{level:player.shopLevel}) : ''}</strong>
        <button type="button" aria-label=${t('关闭盟约详情')} onClick=${() => setOpen(false)}>×</button></div>
      <label>${t('盟约')} <select value=${id} onChange=${event => setSelected(event.currentTarget.value)}>
        ${entries.map(([key, row]) => html`<option value=${key} key=${key}>${entryName(key, row.name)}</option>`)}
      </select></label>
      <section>
        <header>${badge && typeof badge === 'string' && badge.startsWith('/') ? html`<img src=${badge} alt="" width="22" height="22" />` : null}
          <b>${entryName(id, major?.name ?? minor?.name)}</b><small>${t(status)}</small></header>
        <p>${t('{count} 名参与 · 激活档位 {thresholds}',{count:countOf(entry),thresholds:thresholds.join(' / ') || '—'})}${nextThreshold ? ' · ' + t('下一档 {count} 名',{count:nextThreshold}) : ''}</p>
        ${record?.noStack ? null : html`<p data-permanent=${permanent} data-earned=${earned} data-temporary=${pending} data-effective=${effective}>
          ${t('永久 {permanent} 层',{permanent})}${earned ? ' · '+t('本场已获 +{earned} 层',{earned}) : ''} · ${t('有效 {effective} 层',{effective})}
          ${pending ? ' · '+t('临时 +{pending} 层（待结算）',{pending}) : null}</p>`}
        ${furyChosen ? html`<p>${t('密林血性已选定。基础攻速叠加、攻击力加成和流沙已关闭。少于六名不同成员时暂停狂暴效果。')}</p>` :
          finalShot ? html`<p>${t('终末狙击已选定。拉特兰层数不再增加技能弹药，六人档的耗弹攻击加成仍然生效。')}</p>` :
          record?.desc ? html`<${RichText} as="p" text=${record.descRaw || record.desc} />` : null}
        <${CovenantUnitIcons} bondId=${id} />
        ${minor && entry?.active && effect ? html`<${RichText} as="p" text=${formatBondEffect(effect, effective)} />` : null}
        ${minor?.mechanism && id !== 'miraShip' ? html`<p>${minor.mechanism}</p>` : null}
        ${growth && !finalShot && !furyChosen ? html`<p>${t(majorUnits[id])}: ${entry?.active ? display(value) : t('未启用')} · ${t('当前区间每层 +{rate}',{rate:display(rate)})}</p>` : null}
      </section>
      ${major ? html`<section>
        <header><b>${t('进化')}</b><small>${t(evolutionStatus)}</small></header>
        <p>${t('每名玩家只能永久选择一条路线。')}${state ? ' '+t('当前不同成员 {count} 名。',{count:state.memberCount}) : ''}</p>
        ${major.routes.map(route => html`<details key=${route} open=${state?.chosen?.id === route || undefined} data-evolution-card=${route}>
          <summary>${info.routes[route].name}${state?.chosen?.id === route ? ' · '+t('当前选择') : ''}</summary>
          <${RouteDescription} id=${route} layers=${effective} />
        </details>`)}
      </section>` : null}
    </div>` : null}
  </div>`;
}
