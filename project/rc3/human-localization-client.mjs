export const replacements={
  "human-covenant-info.js": [
    [
      "import { html } from './ui/components.js';",
      "import { html } from './ui/components.js';\nimport { t, getLang } from '../../shared/i18n.js';"
    ],
    [
      "new Intl.NumberFormat('zh-CN',",
      "new Intl.NumberFormat(getLang(),"
    ],
    [
      "<p>每名萨尔贡干员独立积攒战意。普攻命中 +${fury.attack}，发动主动技能 +${fury.skill}，被敌人攻击扣血 +${fury.hit}。\n        战意达到 ${fury.threshold} 进入 ${fury.duration} 秒狂暴，期间停止积攒。</p>",
      "<p>${t('每名萨尔贡干员独立积攒战意。普攻命中 +{attack}，发动主动技能 +{skill}，被敌人攻击扣血 +{hit}。战意达到 {threshold} 进入 {duration} 秒狂暴，期间停止积攒。', fury)}</p>"
    ],
    [
      "<p>${layers < 200 ? '200 层预览' : '当前层数'} · 常驻攻速 +${display(speed)} 点 · 狂暴总加成 +${display(speed+fury.furyAspd)} 点。</p>",
      "<p>${t(layers < 200 ? '200 层预览' : '当前层数')} · ${t('常驻攻速 +{speed} 点 · 狂暴总加成 +{total} 点。',{speed:display(speed),total:display(speed+fury.furyAspd)})}</p>"
    ],
    [
      "<p>狂暴攻击力 +${display(100*attack)}% · 直接物理和法术伤害吸血 ${fury.lifesteal*100}% · 获得抵抗。实际总攻速受引擎上限限制。</p>",
      "<p>${t('狂暴攻击力 +{attack}% · 直接物理和法术伤害吸血 {lifesteal}% · 获得抵抗。实际总攻速受引擎上限限制。',{attack:display(100*attack),lifesteal:fury.lifesteal*100})}</p>"
    ],
    [
      "<p>${layers < 200 ? '200 层预览' : '当前'}${name}：<b data-route-value=${value}>${display(value)}${unit}</b></p>",
      "<p>${t(layers < 200 ? '200 层预览' : '当前')} · ${t(name)}: <b data-route-value=${value}>${display(value)}${unit ? t(unit) : ''}</b></p>"
    ],
    [
      "`200–300 层每层 +${display(curve.rc2Slope200To300)} 倍 · 300 层后每层 +${display(curve.perLayer)} 倍`",
      "t('200–300 层每层 +{first} 倍 · 300 层后每层 +{second} 倍',{first:display(curve.rc2Slope200To300),second:display(curve.perLayer)})"
    ],
    [
      "`按当前区间再增 1 层：+${display(next)}${unit}`",
      "t('按当前区间再增 1 层：+{amount}',{amount:display(next)+(unit?t(unit):'')})"
    ],
    [
      "<p>余烬基础量 ${display(curve.emberBase)} · 冷却转伤附加系数 ${display(curve.rc3?.cooldownConversionRatio)}</p>",
      "<p>${t('余烬基础量 {base} · 冷却转伤附加系数 {ratio}',{base:display(curve.emberBase),ratio:display(curve.rc3?.cooldownConversionRatio)})}</p>"
    ],
    [
      "<p>充能阈值 ${curve.extras.chargeThreshold} · 范围 ${curve.extras.radius} 格</p>",
      "<p>${t('充能阈值 {threshold} · 范围 {radius} 格',{threshold:curve.extras.chargeThreshold,radius:curve.extras.radius})}</p>"
    ],
    [
      "name?.zh_CN ?? fallback",
      "name?.zh_CN ?? data.localeName(fallback)"
    ],
    [
      ">盟约详情</button>",
      ">${t('盟约详情')}</button>"
    ],
    [
      "aria-label=\"盟约详情\"",
      "aria-label=${t('盟约详情')}"
    ],
    [
      "${strip.self ? '我的盟约' : strip.name ?? '观战玩家'}${player?.shopLevel ? ` · 调度 ${player.shopLevel} 级` : ''}",
      "${strip.self ? t('我的盟约') : strip.name ?? t('观战玩家')}${player?.shopLevel ? ' · ' + t('调度 {level} 级',{level:player.shopLevel}) : ''}"
    ],
    [
      "aria-label=\"关闭盟约详情\"",
      "aria-label=${t('关闭盟约详情')}"
    ],
    [
      "<label>盟约 <select",
      "<label>${t('盟约')} <select"
    ],
    [
      "<small>${status}</small>",
      "<small>${t(status)}</small>"
    ],
    [
      "<p>${countOf(entry)} 名参与 · 激活档位 ${thresholds.join(' / ') || '—'}${nextThreshold ? ' · 下一档 ' + nextThreshold + ' 名' : ''}</p>",
      "<p>${t('{count} 名参与 · 激活档位 {thresholds}',{count:countOf(entry),thresholds:thresholds.join(' / ') || '—'})}${nextThreshold ? ' · ' + t('下一档 {count} 名',{count:nextThreshold}) : ''}</p>"
    ],
    [
      "永久 ${permanent} 层${earned ? ` · 本场已获 +${earned} 层` : ''} · 有效 ${effective} 层\n          ${pending ? ` · 临时 +${pending} 层（待结算）` : null}",
      "${t('永久 {permanent} 层',{permanent})}${earned ? ' · '+t('本场已获 +{earned} 层',{earned}) : ''} · ${t('有效 {effective} 层',{effective})}\n          ${pending ? ' · '+t('临时 +{pending} 层（待结算）',{pending}) : null}"
    ],
    [
      "<p>密林血性已选定。基础攻速叠加、攻击力加成和流沙已关闭。少于六名不同成员时暂停狂暴效果。</p>",
      "<p>${t('密林血性已选定。基础攻速叠加、攻击力加成和流沙已关闭。少于六名不同成员时暂停狂暴效果。')}</p>"
    ],
    [
      "<p>终末狙击已选定。拉特兰层数不再增加技能弹药，六人档的耗弹攻击加成仍然生效。</p>",
      "<p>${t('终末狙击已选定。拉特兰层数不再增加技能弹药，六人档的耗弹攻击加成仍然生效。')}</p>"
    ],
    [
      "<p>${majorUnits[id]}：${entry?.active ? display(value) : '未启用'} · 当前区间每层 +${display(rate)}</p>",
      "<p>${t(majorUnits[id])}: ${entry?.active ? display(value) : t('未启用')} · ${t('当前区间每层 +{rate}',{rate:display(rate)})}</p>"
    ],
    [
      "<header><b>进化</b><small>${evolutionStatus}</small></header>",
      "<header><b>${t('进化')}</b><small>${t(evolutionStatus)}</small></header>"
    ],
    [
      "<p>每名玩家只能永久选择一条路线。${state ? ` 当前不同成员 ${state.memberCount} 名。` : ''}</p>",
      "<p>${t('每名玩家只能永久选择一条路线。')}${state ? ' '+t('当前不同成员 {count} 名。',{count:state.memberCount}) : ''}</p>"
    ],
    [
      "${state?.chosen?.id === route ? ' · 当前选择' : ''}",
      "${state?.chosen?.id === route ? ' · '+t('当前选择') : ''}"
    ],
    [
      "import { data } from './data.js';",
      "import { data, useData } from './data.js';"
    ],
    [
      "export function RouteDescription({ id, layers }) {",
      "export function RouteDescription({ id, layers }) {\n  useData('config');"
    ],
    [
      "export function WeishuCovenantInfo({ strip, pub, live, temporary }) {",
      "export function WeishuCovenantInfo({ strip, pub, live, temporary }) {\n  useData('config','bonds','effects','chess','assets');"
    ]
  ],
  "human-evolution-choice.js": [
    [
      "import { html } from './ui/components.js';",
      "import { html } from './ui/components.js';\nimport { t } from '../../shared/i18n.js';\nimport { data } from './data.js';"
    ],
    [
      "盟约进化${pending.length",
      "${t('盟约进化')}${pending.length"
    ],
    [
      "aria-label=\"盟约进化\"",
      "aria-label=${t('盟约进化')}"
    ],
    [
      "<h2 class=\"spov__title\">盟约进化</h2>",
      "<h2 class=\"spov__title\">${t('盟约进化')}</h2>"
    ],
    [
      "<p>达到 200 层且有 6 名不同成员后，每个大盟约可永久选定一条路线。</p>",
      "<p>${t('达到 200 层且有 6 名不同成员后，每个大盟约可永久选定一条路线。')}</p>"
    ],
    [
      ">收起</button>",
      ">${t('收起')}</button>"
    ],
    [
      "<p>当前没有可选的进化路线。</p>",
      "<p>${t('当前没有可选的进化路线。')}</p>"
    ],
    [
      "<label>大盟约",
      "<label>${t('大盟约')}"
    ],
    [
      "${row.major}${pending.includes(row)?' · 可选择':''}",
      "${data.localeName(row.major)}${pending.includes(row)?' · '+t('可选择'):''}"
    ],
    [
      "<p>${major.layers} 层 · ${major.memberCount} 名不同成员</p>",
      "<p>${t('{layers} 层 · {count} 名不同成员',{layers:major.layers,count:major.memberCount})}</p>"
    ],
    [
      "<p>已锁定 ${major.chosen.name}${major.chosen.blessing ? ' · '+blessingNames[major.chosen.blessing] : ''}\n            ${major.effectsPaused?' · 当前暂停':''}</p>",
      "<p>${t('已锁定 {name}',{name:data.localeName(major.chosen.name)})}${major.chosen.blessing ? ' · '+t(blessingNames[major.chosen.blessing]) : ''}\n            ${major.effectsPaused?' · '+t('当前暂停'):''}</p>"
    ],
    [
      ">升级 ${typeof item.name==='string'?item.name:item.name?.zh_CN||item.id}</button>",
      ">${t('升级')} ${data.localeName(typeof item.name==='string'?item.name:item.name?.zh_CN||item.id)}</button>"
    ],
    [
      "<h4>${route.name}</h4>",
      "<h4>${data.localeName(route.name)}</h4>"
    ],
    [
      "${blessing.name}",
      "${t(blessing.name)}"
    ],
    [
      "<p role=\"alert\">${error}</p>",
      "<p role=\"alert\">${t(error)}</p>"
    ],
    [
      "<p>确认后将永久锁定「${armed.name}」${armed.blessing?' · '+blessingNames[armed.blessing]:''}。</p>",
      "<p>${t('确认后将永久锁定「{name}」。',{name:data.localeName(armed.name)+(armed.blessing?' · '+t(blessingNames[armed.blessing]):'')})}</p>"
    ],
    [
      ">确认进化</button>",
      ">${t('确认进化')}</button>"
    ],
    [
      "import { useStore } from './store.js';",
      "import { useStore } from './store.js';\nimport { useData } from './data.js';"
    ],
    [
      "export function HumanEvolutionChoice({ majors, busy, error, choose }) {",
      "export function HumanEvolutionChoice({ majors, busy, error, choose }) {\n  useData('config');"
    ]
  ],
  "weishu-routes.js": [
    [
      "import { html } from './ui/components.js';",
      "import { html } from './ui/components.js';\nimport { t } from '../../shared/i18n.js';"
    ],
    [
      "aria-label=\"研究进化战斗状态\"",
      "aria-label=${t('研究进化战斗状态')}"
    ],
    [
      "伦蒂尼姆重炮 ${Math.floor(row.charge)}/${row.threshold} · 炮击 ${row.shots}",
      "${t('伦蒂尼姆重炮 {charge}/{threshold} · 炮击 {shots}',{charge:Math.floor(row.charge),threshold:row.threshold,shots:row.shots})}"
    ],
    [
      "皇帝国度 (${value.country.x.toFixed(1)}, ${value.country.y.toFixed(1)}) · ${value.country.remaining.toFixed(1)} 秒",
      "${t('皇帝国度 ({x}, {y}) · {seconds} 秒',{x:value.country.x.toFixed(1),y:value.country.y.toFixed(1),seconds:value.country.remaining.toFixed(1)})}"
    ]
  ],
  "ui/bondStrip.js": [
    [
      "<small class=\"ws-bond-pending\">+${pendingLayers[b.bondId]} 待结算</small>",
      "<small class=\"ws-bond-pending\">${t('+{count} 待结算',{count:pendingLayers[b.bondId]})}</small>"
    ]
  ],
  "data.js": [
    [
      "  const versionFiles = () => !!entries.get('config')?.value?.version;",
      "  const versionFiles = () => {\n    const config = entries.get('config')?.value;\n    // The RC3 playtest ships its own overlays for its actual generated data.\n    return Boolean(config?.version && !config.weishuHumanPlaytest);\n  };"
    ]
  ]
};
export function localizeClientFile(file,text){
  if(file==='human-evolution-choice.js' && text.includes("from '../../shared/i18n.js'")) return text;
  for(const [from,to] of replacements[file]??[]){if(text.includes(to))continue;if(!text.includes(from))throw Error(file+' missing: '+from);text=text.replace(from,to);}
  return text;
}
