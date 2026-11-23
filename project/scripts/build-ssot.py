#!/usr/bin/env python3
"""Build a provenance-preserving V5.0 SSOT from authoritative historical handoff and audit.
Do not apply changes to existing canonical data without a recorded decision_id.
"""
from __future__ import annotations
import csv, hashlib, json, re, sys
from collections import defaultdict
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'sources'
DATA=ROOT/'data'
DATA.mkdir(exist_ok=True)
STATUS=('已定稿','待讨论','候选','废弃')
HANDOFF=SRC/'卫戍协议_新对话完整交接_2026-11-16.txt'
AUDIT=SRC/'卫戍协议_v3.2_已完成机制逐项审计.csv'
CARDINPUT=SRC/'卫戍协议_v0.6_可追溯单卡输入.csv'
V4RULE=ROOT/'upstream-adapter/data/project-rules.json'

def readcsv(file):
  with file.open(encoding='utf-8-sig',newline='') as fp: return list(csv.DictReader(fp))
def write(name,data):
  dest=DATA/name
  proposed=json.dumps(data,ensure_ascii=False,indent=2,sort_keys=False)+'\n'
  # An old import is NEVER authorized to overwrite the V5 canonical lock.
  if dest.exists() and dest.read_text(encoding='utf-8')!=proposed:
    if (DATA/'canonical.lock.json').exists() and not any(arg.startswith('--decision=') for arg in sys.argv):
      raise RuntimeError('SSOT write refused: '+name+' has changed. Provide explicit --decision=DEC-YYYYMMDD-... and reseal after human review')
  dest.write_text(proposed,encoding='utf-8')

def sha(file):return hashlib.sha256(file.read_bytes()).hexdigest()

def map_handoff(text):
  major={}; extras={}
  for ln in text.splitlines():
    m=re.match(r'^\d+\.\s+\*\*(.+?)（(\d+)）\*\*：(.*)',ln)
    if not m:continue
    cov,expected,raw=m.groups()
    # The first Chinese stop marks the end of the actual list, even when notes follow.
    raw=raw.split('。',1)[0]
    names=[]
    for token in raw.split('、'):
      token=token.strip().strip('。')
      level=re.search(r'（([IVX]+)阶）',token)
      token=re.sub(r'\*\*','',token)
      token=re.sub(r'（.*?）','',token).strip()
      if token:
        names.append(token)
        if level: extras[token]=len(level.group(1)) if set(level.group(1))=={'I'} else {'IV':4,'V':5,'VI':6,'III':3,'II':2,'I':1}.get(level.group(1))
    if len(names)!=int(expected):raise ValueError(f'{cov} member count {len(names)} != {expected}: {names}')
    major[cov]=names
  if len(major)!=11:raise ValueError('Not all 11 covenant lists parsed')
  return major,extras

text=HANDOFF.read_text(encoding='utf-8')
major,tier_exceptions=map_handoff(text)
rows=readcsv(CARDINPUT)
byName={r['name']:r for r in rows}
if len(byName)!=len(rows):raise ValueError('duplicate base candidate entries')
majorByPerson=defaultdict(list)
for cov,names in major.items():
  for name in names:majorByPerson[name].append(cov)
independents={'山','Mon3tr','史尔特尔','阿斯卡纶'}
missing=[n for n in majorByPerson if n not in byName]
if missing:raise ValueError(f'missing authoritative roster from v0.6: {missing}')
# The source is an audited shortlist, NOT a full unique final roster guarantee.
if not independents.issubset(byName):raise ValueError('Missing independent cards from v0.6')
manual_tiers={'山':5,'阿斯卡纶':5,'老鲤':5,'锏':6,'史尔特尔':6,'深律':5,'早露':4,'复奏':2,'佩佩':5,'缇缇':5,'水月':4,'薇薇安娜':5,'见行者':3,'焰影苇草':6,'白铁':4,'凯瑟琳':3, '地灵':1}
manual_tiers.update(tier_exceptions)
# Keep definitive tier per handoff or a verified audit; all other tier numbers remain candidate input.
personal={r['名称']:r for r in readcsv(AUDIT) if r['类目']=='个人特质/卡池特例'}
cards=[]
for row in rows:
  name=row['name'];ref=row.get('source') or None
  if name in manual_tiers: tier,st=manual_tiers[name],'已定稿'
  elif row['tier_verified']=='是':tier,st=int(row['tier']),'已定稿'
  else:tier,st=int(row['tier']),'候选'
  hp={k:(float(row[k]) if row[k] else None) for k in ('hp','atk','def','res','interval')}
  source_links=[x for x in [ref] if x]
  cards.append({
    'id':f'op_{len(cards)+1:03d}', 'name':name,'status':'已定稿',
    'membership':{'major':majorByPerson.get(name,[]),'status':'已定稿' if name in majorByPerson else '已定稿',
                  'evidence':'2026-11-16交接C/D; 2026-11-17 v0.6审计'},
    'tier':{'value':tier,'status':st,'evidence':'2026-11-16交接明确阶级' if name in manual_tiers else 'V0.6来源台账，未逐卡定稿'},
    'job':{'value':row.get('job') or None,'status':'候选','evidence':'原作职业参考，非卫戍协议自定义最终职业'},
    'role':{'value':row.get('role') or None,'status':'候选'},
    'skill':{'selection':row.get('selected_skill_v06') or None,'selectionStatus':'候选',
             'referenceName':row.get('skill_name') or None,'referenceLevel':row.get('skill_arkpedia_level') or None,
             'source':row.get('skill_selection_evidence') or None,'gameConfirmed':row.get('game_actual_skill_confirmed')=='是'},
    'originalPanel':{'value':hp,'status':'候选','isVerifiedFromOriginal':row.get('panel_verified_original')=='是','source':source_links},
    'customNormal':{'status':'待讨论','stats':None},
    'customElite':{'status':'待讨论','stats':None,'module':None},
    'personalMechanism':{'description':personal[name]['机制摘要'] if name in personal else None,
                         'mechanismStatus':'已定稿' if name in personal else '待讨论',
                         'numericStatus':'待讨论','source':personal[name]['主要依据'] if name in personal else None},
    'specialEconomy':({'buyPrice':1,'status':'已定稿','source':'2026-11-16 handoff C/F'} if name=='至简' else
       {'buyPrice':None,'status':'待讨论','description':'低价购买例外已确认，但确切价格须核' } if name=='真理' else None),
    'oldSourceCandidate':{'tier':row['tier'],'status':row['status'],'limitations':row.get('limitations','')},
  })
if len(cards)!=122: raise ValueError(f'Unexpected audited shortlist {len(cards)}')
write('cards.json',{'schema':'weishu.v5.cards/1','sourceAuthority':['2026-11-16 explicit user handoff','2026-11-17 V0.6 candidate ledger'],'scope':'122 names in v0.6 source candidate audit, NOT a fully sealed game roster','cards':cards})
write('covenants.json',{'schema':'weishu.v5.covenants/1','major':[{'id':f'major_{i+1:02d}','name':n,'status':'已定稿','members':mem,'memberStatus':'已定稿','balanceStatus':'待讨论'} for i,(n,mem) in enumerate(major.items())], 'source':'2026-11-16 authoritative handoff C'})

audit=readcsv(AUDIT)
mechanisms=[]; routes=[]; minors=[]
for idx,r in enumerate(audit,1):
  field=r['类目']; state=r['设计状态']
  if '废弃' in state: status='废弃'
  elif '已定稿' in state or '已确认' in state or '已确定' in state:status='已定稿'
  elif '推荐' in state or '候选' in state:status='候选'
  else:status='待讨论'
  # A mechanism may be approved while its coefficients are not.
  item={'id':f'legacy_rule_{idx:03d}', 'category':field,'name':r['名称'],
        'covenant':r['所属盟约'] or None,'status':status,
        'mechanism':r['机制摘要'],'numericStatus':'待讨论' if ('待' in state or '候选' in state) else '候选',
        'historicDesignStatus':state, 'historicImplementation':r['v32统一实现'],
        'sources':[r['主要依据'],r['历史验证']]}
  mechanisms.append(item)
  if field=='大盟约进化':routes.append(item)
  elif field=='小盟约':minors.append(item)
assert len(routes)==22, f'expecting 22 approved route definitions, got {len(routes)}'
assert len(minors)==16, f'expecting 16 minor bonds got {len(minors)}'
write('routes.json',{'schema':'weishu.v5.routes/1','source':'v3.2 audit (historical route description); numeric parameters are NOT approved','routes':routes})
write('minor-covenants.json',{'schema':'weishu.v5.minors/1','source':'v3.2 audit + authoritative handoff','minor':minors})
write('mechanisms.json',{'schema':'weishu.v5.mechanisms/1','mechanisms':mechanisms})

rejected=[('缄默德克萨斯','整张取消'),('寒檀','从既定卡池移除'),('水灯心','商店删除'),('普通诗怀雅','被风絮等替换'),('琳琅诗怀雅','被风絮等替换'),('鸿雪','由缇缇替换'),('酒神','由焰影苇草替换'),('远见','小盟约彻底删除'),('望','尚未纳入正式炎12人，候选而非废弃')]
write('rejections.json',{'schema':'weishu.v5.rejections/1','history':[{'name':n,'status':'候选' if n=='望' else '废弃','reason':why,'source':'2026-11-16 handoff C/D/E'} for n,why in rejected]})

orig=json.loads(V4RULE.read_text(encoding='utf-8'))
write('rules.json',{
 'schema':'weishu.v5.rules/1','status':'已定稿','scope':{'majorCovenants':11,'minorCovenants':16,'evolutionRoutes':22,'evolutionAtLayer':200,'noLayerHardCap999':True,'squadSize':8,'playerCount':4,'testLayer':300,'bossTestSeconds':60,'minSingleTeamShare':0.25},
 'economy':{'status':'已定稿','goldPerRound':{'start':6,'incrementPerRound':1,'cap':19,'capStartRound':14},'carryGold':False,'buyCommon':3,'sellCommon':1,'refresh':1,'freezeShop':0,'endlessFreeRefreshFromRound':15},
 'economyMissing':{'status':'待讨论','sharedStockCounts':None,'shopOddsMatrix':None,'shopTierUpgradeCostMatrix':None,'gearLootDistribution':None,'kjeragStackEventValues':None,'threeCopyEliteExceptions':None},
 'evolution':{'status':'已定稿','minimumUniqueMajorMembers':6,'bonusEligibleStackerCount':2,'bonusStackAccelerationStopsAfter200':True,'routeChosenOncePermanently':True},
 'combat':{'noRecursiveExtraDamage':True,'bossVirtualFreezeMayAct':True,'coldAloneTriggersBreak':False,'breakTriggerOnlyVirtualFrozen':True,'equipmentSlots':2},
 'kjerag':{'status':'已定稿','squad':orig['squad'],'modules':orig['moduleIds'],'skills':orig['skillIds'],'virtualFreeze':orig['virtualFreeze'], 'break':orig['break'],'eternal':orig['eternal'],'historicalColdMultiplier':orig['historicalColdMultiplier'], 'tests':{'status':'候选','experimentV44':'03_true_high only a sensitivity input, never approved'}},
 'knownCaveats':{'source':['2026-11-16 user handoff','V4.4 original experimental source records'], 'v44SourceRevision':'55f528e9fc4872388360ee85e13eca8594856204', 'originalPanelNotEqualCustom':True, 'approvedBreakCoefficients':False, 'approvedEternalCoefficients':False}
})

sources=[HANDOFF,AUDIT,CARDINPUT,SRC/'卫戍协议_逐阶单卡平衡阶段报告_v0.6.md',V4RULE]
write('source-provenance.json',{'schema':'weishu.v5.source-provenance/1','files':[{'name':str(p.relative_to(ROOT)),'sha256':sha(p),'purpose':desc} for p,desc in zip(sources,['authoritative user handoff','older route+system audit','v0.6 per-card research','v0.6 partial test report','v4.4 inherited Kjerag rule config'])], 'policy':'Newer authoritative decisions override older audits; unidentified conflicts are flagged, never silently resolved'})

conflicts=[]
for c in cards:
  if c['tier']['status']=='已定稿' and c['tier']['value']!=int(c['oldSourceCandidate']['tier']):
    conflicts.append({'card':c['name'],'field':'tier','approved':c['tier']['value'],'legacyCandidate':c['oldSourceCandidate']['tier'],'resolution':'approved handoff overrides v0.6 candidate','status':'已定稿'})
# The original chess versions differ in tiers; no merging into custom V5 tier.
conflicts += [
 {'card':'雪猎','field':'sourceChessTier','approved':None,'legacyCandidate':[2,3],'resolution':'do not substitute source chess tier for custom rank','status':'待讨论'},
 {'card':'初雪','field':'sourceChessTier','approved':None,'legacyCandidate':[3,4],'resolution':'v4.1 selected high-tier historical source for a REFERENCE only','status':'待讨论'},
 {'card':'银灰','field':'sourceChessTier','approved':None,'legacyCandidate':[4,5],'resolution':'v4.1 selected high-tier historical source for a REFERENCE only','status':'待讨论'},
]
write('conflicts.json',{'schema':'weishu.v5.conflicts/1','conflicts':conflicts})
print(json.dumps({'cards':len(cards),'major':len(major),'majorMemberships':sum(map(len,major.values())),'routes':len(routes),'minors':len(minors),'mechanisms':len(mechanisms),'conflicts':len(conflicts),'rejections':len(rejected)},ensure_ascii=False))
