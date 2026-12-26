import { html } from './ui/components.js';
import { t, N_ } from '../../shared/i18n.js';
import { useEffect, useRef, useState } from '../vendor/hooks.module.js';
import { RouteDescription } from './human-covenant-info.js';
import { useStore } from './store.js';
import { data, useData } from './data.js';
import { bondIconUrl } from './ui/assetUrls.js';

const blessingNames = { martial:N_('武道'), forge:N_('铸造'), harvest:N_('丰收') };
const LAYER_NEED = 200;
const MEMBER_NEED = 6;
const MAJOR_EN = {
  拉特兰:'LATERANO', 炎:'YAN', 谢拉格:'KJERAG', 维多利亚:'VICTORIA', 萨尔贡:'SARGON',
  阿戈尔:'AEGIR', 叙拉古:'SIRACUSA', 卡西米尔:'KAZIMIERZ', 莱塔尼亚:'LEITHANIEN',
  伊比利亚:'IBERIA', 乌萨斯:'URSUS',
};

/** Decision copy derived only from the repository mechanism text of each route. */
export const ROUTE_PRESENTATION = {
  legacy_rule_012: {
    position:N_('持续火力清线 · 弹药不断档'),
    tags:[['gain',N_('弹药扩容')],['gain',N_('高频齐射')],['neutral',N_('沿用原弹药')]],
    targets:[N_('集群杂兵'),N_('多波次压境'),N_('低中甲快攻')],
    desc:N_('强化原弹药容量与高频齐射，不新增独立弹药系统，输出节奏更稳。'),
  },
  legacy_rule_013: {
    position:N_('单点破甲攻坚 · 高风险爆发'),
    tags:[['gain',N_('技能触发越律')],['gain',N_('穿防 / 穿抗')],['cost',N_('高风险爆发')]],
    targets:[N_('高防重甲'),N_('高法抗精英'),N_('单点领袖 / Boss')],
    desc:N_('技能触发越律，持续技全程、瞬发短时；穿防 / 穿抗，只继承瞄准进度。'),
    risk:N_('越律期间降低自身 DEF / RES，且不增加弹药，需前排掩护。'),
  },
  legacy_rule_014: {
    position:N_('专注灼燃输出 · 放弃炎佑召唤'),
    tags:[['gain',N_('专注灼燃')],['cost',N_('炎佑消失')]],
    targets:[N_('可被持续灼烧的敌人'),N_('高生命目标')],
    desc:N_('选择后专注灼燃输出。'),
    risk:N_('选择该路线后炎佑立即消失，本局永久不再召唤。'),
  },
  legacy_rule_015: {
    position:N_('三祝福择一 · 保留炎佑与九炎'),
    tags:[['gain',N_('三选一祝福')],['neutral',N_('保持炎佑')],['neutral',N_('九炎双龙')]],
    targets:[N_('需要祝福质变的战线'),N_('炎佑仍可召唤的对局')],
    desc:N_('从三种祝福选择一种；保持炎佑、九炎双龙；三祝福九炎均有质变。'),
  },
  legacy_rule_016: {
    position:N_('寒冷冻结控制 · 不假定领袖可冻'),
    tags:[['gain',N_('寒冷')],['gain',N_('冻结')]],
    targets:[N_('可被冻结的敌人'),N_('推进中的波次')],
    desc:N_('沿用已有寒冷、冻结控制路线。'),
    risk:N_('不假定 Boss 能被冻住。'),
  },
  legacy_rule_017: {
    position:N_('借寒冷冻结条件强攻增伤'),
    tags:[['gain',N_('寒冷 / 冻结增伤')],['gain',N_('强攻')]],
    targets:[N_('已被寒冷或冻结的敌人'),N_('高生命目标')],
    desc:N_('利用已有寒冷/冻结条件增伤进行强攻。'),
  },
  legacy_rule_018: {
    position:N_('保留重锤与装备升级成长'),
    tags:[['gain',N_('维式重锤')],['gain',N_('装备升级')]],
    targets:[N_('依赖装备输出的战线'),N_('可升级装备的构筑')],
    desc:N_('保留维式重锤与装备升级机制；仅存在1件可进化装备时可自动进化。'),
  },
  legacy_rule_019: {
    position:N_('充能范围炮击 · 清聚集目标'),
    tags:[['gain',N_('充能重炮')],['gain',N_('范围炮击')]],
    targets:[N_('集群敌人'),N_('聚集目标')],
    desc:N_('维多利亚军团路线，以充能重炮对范围内目标炮击。'),
  },
  legacy_rule_020: {
    position:N_('战意狂暴 · 强调持续作战'),
    tags:[['gain',N_('战意狂暴')],['gain',N_('持续作战')]],
    targets:[N_('持久战波次'),N_('高压连续进攻')],
    desc:N_('保留原萨尔贡技能叠攻速，路线强调实战持续作战。'),
  },
  legacy_rule_021: {
    position:N_('流沙迟钝 · 延缓地面推进'),
    tags:[['gain',N_('流沙')],['gain',N_('迟钝')]],
    targets:[N_('推进中的地面敌人'),N_('需要减速的波次')],
    desc:N_('保留萨尔贡既有流沙与迟钝机制，不新增追猎转移。'),
  },
  legacy_rule_022: {
    position:N_('每战吞食前方友军 · 继承属性阻挡'),
    tags:[['gain',N_('吞食继承')],['neutral',N_('属性与阻挡不变')],['cost',N_('不跨回合保留')]],
    targets:[N_('需要前排阻挡的战线'),N_('高阻挡压力波次')],
    desc:N_('每战重新吞食前方友军，原有属性类型与阻挡继承不变。'),
    risk:N_('不全队共鸣、不跨回合保留。'),
  },
  legacy_rule_023: {
    position:N_('参与击杀即时永久成长'),
    tags:[['gain',N_('击杀成长')],['gain','ATK / HP / DEF'],['cost',N_('出售失去成长')]],
    targets:[N_('可连续击杀的普通敌人'),N_('精英与 Boss 分级目标')],
    desc:N_('参与击杀即时永久成长ATK、HP、DEF，普通/精英/Boss分级；同一敌人一次。'),
    risk:N_('出售该干员会失去成长。'),
  },
  legacy_rule_024: {
    position:N_('击杀再隐匿 · 破隐强化与暗杀'),
    tags:[['gain',N_('重新隐匿')],['gain',N_('破隐强化')],['gain',N_('Boss 暗杀进度')]],
    targets:[N_('可被击杀的敌人'),N_('领袖暗杀窗口')],
    desc:N_('击杀后重新隐匿，破隐强化与群攻，并积累 Boss 暗杀进度。'),
    risk:N_('不靠杀小兵才能反复产生所有收益。'),
  },
  legacy_rule_025: {
    position:N_('异常状态积蓄 · 血债触发清算'),
    tags:[['gain',N_('异常状态')],['gain',N_('血债触发')]],
    targets:[N_('带异常状态的敌人'),N_('可叠加血债的目标')],
    desc:N_('基于已有异常状态及血债触发累积，保留Boss/召唤物/形态转换规则。'),
  },
  legacy_rule_026: {
    position:N_('共享声望轮替 · 限时冠军核心'),
    tags:[['gain',N_('共享声望')],['gain',N_('限时冠军')],['neutral',N_('可存机会并轮替')]],
    targets:[N_('需要集火的目标'),N_('可轮替核心的战线')],
    desc:N_('任意友方部署积累共享声望；最近部署的卡西米尔限时成为冠军；可存新机会并轮替。'),
  },
  legacy_rule_027: {
    position:N_('阻挡与同目标攻击协同'),
    tags:[['gain',N_('守护减伤')],['gain',N_('全范围真伤')],['neutral',N_('晕眩保留')]],
    targets:[N_('需要阻挡的推进敌人'),N_('高威胁近身目标')],
    desc:N_('卡西米尔阻挡者与攻击同一目标的攻击者协同：守护减伤与原有全范围真伤强化、晕眩保留。'),
  },
  legacy_rule_028: {
    position:N_('积失谐后逆律反制敌方出手'),
    tags:[['gain',N_('失谐积蓄')],['gain',N_('法术反噬')],['gain',N_('降攻')]],
    targets:[N_('高频攻击的敌人'),N_('会施法的敌人')],
    desc:N_('我方攻击与敌方攻击/施法积失谐；达阈值后敌下次攻击逆律：法术反噬、降攻、附近共鸣。'),
    risk:N_('Boss 不中断。'),
  },
  legacy_rule_029: {
    position:N_('莱塔尼亚技能推进乐章循环'),
    tags:[['gain',N_('强奏 / 舒缓 / 高潮')],['neutral',N_('仅技能推进')]],
    targets:[N_('需要技能节奏的战线'),N_('可反复释放技能的对局')],
    desc:N_('强奏→舒缓→高潮→强奏，只有莱塔尼亚放技能推进。'),
    risk:N_('高潮固定时长，不因乐句产生而持续。'),
  },
  legacy_rule_030: {
    position:N_('持续输出找弱点后处决'),
    tags:[['gain',N_('寻找弱点')],['gain',N_('处决')]],
    targets:[N_('高生命敌人'),N_('领袖 / Boss')],
    desc:N_('持续输出寻找弱点后处决，不改为瞬间必杀或新补刀追猎。'),
  },
  legacy_rule_031: {
    position:N_('法术持续伤害 · 减速与弹射'),
    tags:[['gain',N_('法术 DOT')],['gain',N_('减速')],['gain',N_('弹射')]],
    targets:[N_('集群敌人'),N_('可被减速的推进波次')],
    desc:N_('保留伊比利亚原有法术DOT、减速与弹射。'),
    risk:N_('额外伤害不得递归。'),
  },
  legacy_rule_032: {
    position:N_('击杀叠战功的成长路线'),
    tags:[['gain',N_('击杀叠战功')],['neutral',N_('临时层数规则保持')]],
    targets:[N_('可连续击杀的波次'),N_('需要成长的持久战')],
    desc:N_('击杀叠战功的成长路线，已有乌萨斯临时层数规则保持。'),
  },
  legacy_rule_033: {
    position:N_('技能展开国度场域 · 削弱范围内敌人'),
    tags:[['gain',N_('国度场域')],['gain',N_('范围削弱')]],
    targets:[N_('聚集在场域内的敌人'),N_('需要范围压制的波次')],
    desc:N_('乌萨斯进化的第二条路线：技能展开皇帝国度场域，位置与继承保持不变。'),
  },
};

const isActiveMajor = (major) => {
  if (!major) return false;
  if (major.chosen) return true;
  if (typeof major.majorActive === 'boolean') return major.majorActive;
  return !(major.eligibility?.reasons || []).includes('MAJOR_NOT_ACTIVE');
};

function gapText(major, routeName) {
  if (!major) return t('当前没有可选的进化路线。');
  if (major.chosen) return t('已锁定 {name}', { name: data.localeName(major.chosen.name) });
  const layers = Math.max(0, LAYER_NEED - (major.layers || 0));
  const members = Math.max(0, MEMBER_NEED - (major.memberCount || 0));
  const picked = routeName ? t('已选：{major} · {route}', { major: data.localeName(major.major), route: data.localeName(routeName) }) : t('尚未选择路线');
  if (!layers && !members) return `${picked} · ${t('已满足进化条件')}`;
  if (layers && members) return `${picked} · ${t('还差 {layers} 层与 {members} 名不同成员即可进化', { layers, members })}`;
  if (layers) return `${picked} · ${t('还差 {layers} 层即可进化', { layers })}`;
  return `${picked} · ${t('还差 {members} 名不同成员即可进化', { members })}`;
}

const MAJOR_BOND = {
  拉特兰:'lateranoShip', 炎:'yanShip', 谢拉格:'kjeragShip', 维多利亚:'victoriaShip', 萨尔贡:'sargonShip',
  阿戈尔:'egirShip', 叙拉古:'siracusaShip', 卡西米尔:'kazimierzShip', 莱塔尼亚:'lethaniaShip',
  伊比利亚:'iberiaShip', 乌萨斯:'ursusShip',
};

function MajorEmblem({ major }) {
  const [failed, setFailed] = useState(false);
  const src = !failed ? bondIconUrl(data.get('assets'), MAJOR_BOND[major]) : null;
  return html`<div class="ws-evo-emblem" aria-hidden="true">
    ${src
      ? html`<img src=${src} alt="" onError=${() => setFailed(true)} />`
      : html`<svg viewBox="0 0 26 26" fill="none">
          <path d="M13 2.5 L22.5 8 V18 L13 23.5 L3.5 18 V8 Z" stroke="#3CE6B1" stroke-width="1.3"/>
          <path d="M13 7 L18.5 10.2 V15.8 L13 19 L7.5 15.8 V10.2 Z" stroke="#3CE6B1" stroke-width="1" opacity="0.6"/>
          <circle cx="13" cy="13" r="1.8" fill="#3CE6B1"/>
        </svg>`}
  </div>`;
}

function IdentityBar({ major, testMatch }) {
  const layers = Math.min(LAYER_NEED, major.layers || 0);
  const members = Math.min(MEMBER_NEED, major.memberCount || 0);
  return html`<div class="ws-evo-identity">
    <div class="ws-evo-idcard">
      <${MajorEmblem} major=${major.major} />
      <div>
        <div class="ws-evo-idk">${t('当前大盟约')}</div>
        <div class="ws-evo-idname">${data.localeName(major.major)}${testMatch ? html`<span class="testmark ws-evo-testmark">${t('测试')}</span>` : null}</div>
        <div class="ws-evo-locknote">${major.chosen ? t('已锁定 {name}', { name: data.localeName(major.chosen.name) }) : t('达到 200 层且有 6 名不同成员后可进化')}</div>
      </div>
    </div>
    <${Meters} major=${major} layers=${layers} members=${members} />
  </div>`;
}

function Meters({ major, layers, members }) {
  return html`<div class="ws-evo-meters">
    <div class="ws-evo-meter">
      <div class="ws-evo-meter-row"><span>${t('盟约层数')}</span><span><b>${major.layers || 0}</b> / ${LAYER_NEED}</span></div>
      <div class="ws-evo-track" aria-hidden="true"><i style=${`width:${(layers / LAYER_NEED) * 100}%`}></i></div>
    </div>
    <div class="ws-evo-meter">
      <div class="ws-evo-meter-row"><span>${t('不同成员')}</span><span><b>${major.memberCount || 0}</b> / ${MEMBER_NEED}</span></div>
      <div class="ws-evo-segs" aria-hidden="true">${Array.from({ length: MEMBER_NEED }, (_, i) => html`<span key=${i} class=${i < members ? 'on' : ''}></span>`)}</div>
    </div>
  </div>`;
}

function DualSwitcher({ majors, current, onSelect }) {
  const touch = useRef(null);
  const move = (dir) => {
    const index = majors.findIndex(row => row.major === current.major);
    const next = majors[(index + dir + majors.length) % majors.length];
    if (next) onSelect(next.major);
  };
  return html`<div class="ws-evo-dual"
    onTouchStart=${event => { touch.current = event.changedTouches[0]?.clientX ?? null; }}
    onTouchEnd=${event => {
      if (touch.current == null) return;
      const dx = (event.changedTouches[0]?.clientX ?? touch.current) - touch.current;
      touch.current = null;
      if (Math.abs(dx) > 36) move(dx < 0 ? 1 : -1);
    }}>
    <div class="ws-evo-dual-label">
      <span>${t('已激活大盟约')} <b>(${majors.length})</b></span>
      <span>${t('点击或左右切换查看已激活大盟约')}</span>
    </div>
    <div class="ws-evo-switcher" style=${`grid-template-columns:repeat(${Math.min(majors.length, 3)},minmax(0,1fr))`}>
      ${majors.map(row => html`<button type="button" key=${row.major} class=${'ws-evo-seg' + (row.major === current.major ? ' is-on' : '')}
        onClick=${() => onSelect(row.major)}>
        <span class="ws-evo-seg-name">${data.localeName(row.major)}</span>
        <span class="ws-evo-seg-stat">${row.layers || 0} / ${LAYER_NEED} · ${row.memberCount || 0} / ${MEMBER_NEED}</span>
      </button>`)}
    </div>
    <${Meters} major=${current} layers=${Math.min(LAYER_NEED, current.layers || 0)} members=${Math.min(MEMBER_NEED, current.memberCount || 0)} />
  </div>`;
}

function RouteCard({ route, major, selected, busy, onPick }) {
  const [openDetail, setOpenDetail] = useState(false);
  const view = ROUTE_PRESENTATION[route.id] || { position: route.name, tags: [], targets: [], desc: '' };
  const catalog = data.get('config')?.weishuHumanPlaytest?.information.routes?.[route.id];
  return html`<article class=${'ws-evo-card' + (selected ? ' is-sel' : '')}>
    <div class="ws-evo-card-top">
      <span class="ws-evo-route-id">${route.id === major.routes[0]?.id ? 'ROUTE 01' : 'ROUTE 02'}</span>
      <span class=${'ws-evo-badge' + (selected ? ' is-on' : '')}>${selected ? t('已选中') : t('未选中')}</span>
    </div>
    <div class="ws-evo-route-name">${data.localeName(route.name)}</div>
    <div class="ws-evo-tags">${view.tags.map(([kind, label]) => html`<span key=${label} class=${'ws-evo-tag is-' + kind}>${t(label)}</span>`)}</div>
    <div class="ws-evo-position"><span></span>${t(view.position)}</div>
    <div class="ws-evo-decide">
      <div class="ws-evo-decide-head"><span>${t('推荐应对目标')}</span><small>RECOMMENDED TARGETS</small></div>
      <div class="ws-evo-targets">${view.targets.map(label => html`<div key=${label} class="ws-evo-target">${t(label)}</div>`)}</div>
    </div>
    <p class="ws-evo-desc">${catalog?.mechanism ? catalog.mechanism : t(view.desc)}</p>
    ${view.risk ? html`<div class="ws-evo-risk">${t(view.risk)}</div>` : html`<div class="ws-evo-risk is-none" aria-hidden="true"></div>`}
    <div class="ws-evo-card-action">
      ${(route.blessings?.length ? route.blessings : [{ id:null, name: selected ? N_('已选此路线') : N_('选择此路线') }]).map(blessing => html`
        <button key=${blessing.id ?? route.id} class=${'ws-evo-pick' + (selected ? ' is-picked' : '')} type="button"
          disabled=${busy || !!major.chosen} onClick=${() => onPick({ id: route.id, name: route.name, blessing: blessing.id })}>
          ${blessing.id ? t(blessing.name) : selected ? t('已选此路线') : t('选择此路线')}
        </button>`)}
      <button type="button" class="ws-evo-detail-toggle" aria-expanded=${openDetail} onClick=${() => setOpenDetail(!openDetail)}>
        ${openDetail ? t('收起详细数值系数 ▴') : t('查看详细数值系数 ▾')}
      </button>
      ${openDetail ? html`<div class="ws-evo-detail"><${RouteDescription} id=${route.id} layers=${major.layers} /></div>` : null}
    </div>
  </article>`;
}

export function HumanEvolutionChoice({ majors, busy, error, choose }) {
  useData('config');
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [armed, setArmed] = useState(null);
  const [selected, setSelected] = useState(null);
  const shown = useRef(new Set());
  const privateState = useStore(state => state.match?.private);
  const testMatch = useStore(state => !!state.match?.public?.test);
  const active = (majors || []).filter(isActiveMajor);
  const evolved = active.filter(major => major.chosen);
  const pending = active.filter(major => !major.chosen && major.routes?.some(route => route.selectable));
  const pool = evolved.length && !pending.length ? evolved : active;
  const dual = pool.length >= 2 && !(evolved.length && !pending.length);
  const major = pool.find(row => row.major === selected) ?? pool[0] ?? null;
  const newChoices = pending.map(row => row.major).join('|');

  useEffect(() => {
    if (privateState?.shop?.rewardOffer || privateState?.choice) return;
    const unseen = newChoices.split('|').filter(name => name && !shown.current.has(name));
    if (!unseen.length) return;
    for (const name of unseen) shown.current.add(name);
    setSelected(unseen[0]);
    setOpen(true);
  }, [newChoices, privateState?.shop?.rewardOffer, privateState?.choice]);
  useEffect(() => {
    if (!open) { setVisible(false); return undefined; }
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, [open]);
  useEffect(() => {
    if (armed && !pending.some(row => row.routes.some(route => route.id === armed.id && route.selectable))) setArmed(null);
  }, [newChoices, majors, armed]);

  function close() {
    setVisible(false);
    setArmed(null);
    const wait = window.matchMedia?.('(max-width: 900px), (max-height: 520px)')?.matches ? 280 : 180;
    window.setTimeout(() => setOpen(false), wait);
  }
  async function confirm() {
    if (!armed || busy || !major || major.chosen) return;
    const route = major.routes.find(row => row.id === armed.id);
    if (route && await choose(route, armed.blessing ? { blessing: armed.blessing } : {})) close();
  }

  const unlocked = !!(major && !major.chosen && (major.layers || 0) >= LAYER_NEED && (major.memberCount || 0) >= MEMBER_NEED);
  const canConfirm = !!(unlocked && armed && major.routes.some(route => route.id === armed.id && route.selectable) && !busy);
  const confirmHint = canConfirm ? t('可确认') : unlocked ? t('请先选路线') : t('未解锁');
  const subtitle = `COVENANT EVOLUTION // ${MAJOR_EN[major?.major] || 'ALLIANCE'}`;

  return html`<div class="ws58-routes">
    <button type="button" class="ws58-open" aria-expanded=${open} onClick=${() => open ? close() : setOpen(true)}>
      ${t('盟约进化')}${pending.length ? ' · ' + pending.length : ''}
    </button>
    ${open ? html`<div class=${'spov ws-evolution-choice' + (visible ? ' is-open' : '')} role="dialog" aria-modal="true" aria-label=${t('盟约进化')}
      onKeyDown=${event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } if (dual && event.key === 'ArrowRight') setSelected(pool[(pool.findIndex(row => row.major === major.major) + 1) % pool.length].major); if (dual && event.key === 'ArrowLeft') setSelected(pool[(pool.findIndex(row => row.major === major.major) - 1 + pool.length) % pool.length].major); }}>
      <div class="spov__veil" aria-hidden="true"></div>
      <div class="spov__inner ws-evo-modal">
        <header class="ws-evo-head">
          <div class="ws-evo-title-block">
            <div class="ws-evo-accent"></div>
            <div>
              <h2 class="spov__title ws-evo-title">${t('盟约进化')}</h2>
              <div class="ws-evo-sub">${subtitle}</div>
              <p class="ws-evo-rule">${t('达到 200 层且有 6 名不同成员后，每个大盟约可永久选定一条路线。')}</p>
            </div>
          </div>
          <button class="ws-evo-close" type="button" onClick=${close}>${t('收起')} <span>×</span></button>
        </header>
        <div class="ws-evo-body">
          ${!major ? html`<p class="ws-evo-empty">${t('当前没有已激活的大盟约。')}</p>` : html`
            ${dual ? html`<${DualSwitcher} majors=${pool} current=${major} onSelect=${name => { setSelected(name); setArmed(null); }} />`
              : html`<${IdentityBar} major=${major} testMatch=${testMatch} />`}
            ${major.chosen ? html`<p class="ws-evo-locked">${t('已锁定 {name}', { name: data.localeName(major.chosen.name) })}${major.chosen.blessing ? ' · ' + t(blessingNames[major.chosen.blessing]) : ''}${major.effectsPaused ? ' · ' + t('当前暂停') : ''}</p>` : null}
            ${major.upgradeOptions?.map(item => html`<button class="ws58-open" key=${item.uid} disabled=${busy} type="button"
              onClick=${() => choose({ id: major.chosen.id, selectable: true }, { itemUid: item.uid })}>${t('升级')} ${data.localeName(typeof item.name === 'string' ? item.name : item.name?.zh_CN || item.id)}</button>`)}
            <div class="ws-evo-routes">${major.routes.map(route => html`<${RouteCard} key=${route.id} route=${route} major=${major}
              selected=${armed?.id === route.id || major.chosen?.id === route.id} busy=${busy}
              onPick=${pick => { if (!major.chosen) setArmed(pick); }} />`)}</div>
          `}
        </div>
        <footer class="ws-evo-foot">
          <div class="ws-evo-status">
            ${error ? html`<p role="alert">${t(error)}</p>` : html`<p>${gapText(major, armed?.name || major?.chosen?.name)}</p>`}
          </div>
          <button class=${'ws-evo-confirm' + (canConfirm ? ' is-ready' : '')} data-testid="evolution-confirm" type="button"
            disabled=${!canConfirm} onClick=${confirm}>${t('确认进化')}<small>${confirmHint}</small></button>
        </footer>
      </div>
    </div>` : null}
  </div>`;
}
