import zipfile,json,csv,statistics as st,collections,hashlib,pathlib,glob,math,sys
src=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else pathlib.Path('卫戍协议_V5.9_RC1_下一阶段验证工程.zip')
z=zipfile.ZipFile(src); p='./project/'; rep=p+'reports/v59-rc1-next/'
read=lambda f:json.loads(z.read(f))
A=read(rep+'admission.json')['runs']; G=read(rep+'growth-and-route-summary.json')['growth']; M=read(p+'results/v59-combat-matrix-JIVO7X/rc1-marginal.json')['rows']; D={(r['source'].split('/')[1],r['seed']):read(p+r['source']) for r in A}
R=read(p+'results/v59-combat-matrix-VY6W3U/route-endurance.json')['rows']; B=read(rep+'boss-matrix.json')['trials']; C=read(p+'results/v59-combat-matrix-VY6W3U/route-acceptance.json')['rows']; T=read(p+'results/v59-combat-matrix-VY6W3U/route-conditions.json')['rows']; K=read(rep+'runtime-diff.json'); F=read(rep+'runtime-check.json')
out=pathlib.Path(sys.argv[2]) if len(sys.argv)>2 else pathlib.Path('RC2_recomputed');out.mkdir(parents=True,exist_ok=True)
def savecsv(name,rows):
 with (out/name).open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
def jdump(name,data): (out/name).write_text(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False),encoding='utf8')
proposals={
'拉特兰':('条件候选，仅1成熟席，两个场景零增量，先修正攻击/弹药离散测试',[.0105,.0141]),
'炎':('优先测试；3成熟席，四场景均正但偏低；保留人间百艺与灼燃独立规则',[.0135,.0182]),
'谢拉格':('仅主盟约；2个可计算场景，1成熟席；永冻已批准不动',[.0082,.0072]),
'维多利亚':('不改；0成熟席，合法构筑失败优先；六成员样本只有1席，不以全样本低速率加倍率',[]),
'萨尔贡':('不改；60秒窗口持续时长已饱和，记录技能叠攻速覆盖率和更长周期',[]),
'阿戈尔':('不改；最大生命效用未测，实际Boss水月占比高，排查乘算、吞噬和装备',[]),
'叙拉古':('优先隔离斜率扫描；现有替代15.317仍然偏高，不可假设线性；不动既定血债机制',[15.317286652078772,8.0]),
'卡西米尔':('不改；部署后攻击上限饱和或未达，先记录实际加成与冠军攻击时窗',[]),
'莱塔尼亚':('小幅条件候选；1成熟席，先补种子',[.0073]),
'伊比利亚':('优先测试；7成熟席，四场景正收益，主盟约与猎潮路线分别测试',[.0004,.000434]),
'乌萨斯':('维持0.00416；成熟归一约3.01%，接近参考目标，战功仍须独立计',[])}
rows=[]; opts=[]
for b,r in zip(G,M):
 assert b['bond']==r['bondId']
 samples=[]; mature=[]; eligible=[]; ms=set();es=set()
 for t in b['samples']:
  lookup={(x['player'],x['round']):x for x in D[(t['group'],t['seed'])]['rounds']}
  key=(t['group'],t['seed'],t['player'])
  for e in t['intervals']:
   rr=lookup[(t['player'],e['round'])];n=rr['nativeBond'];samples.append(e)
   if n['count']>=6 and n['layers']>=200:
    eligible.append(e);es.add(key)
    if rr['eliteTargets']>=8:mature.append(e);ms.add(key)
 def rate(a):return sum(x['persistent'] for x in a)*90/sum(x['seconds'] for x in a) if a else None
 ra, re, rm=map(rate,[samples,eligible,mature]);vs=[x['rc1']['relativeDps'] for x in r['results'] if x['rc1']['relativeDps'] is not None];med=st.median(vs) if vs else None
 proxy=med*rm/r['increment'] if rm is not None and med is not None else None
 simple=r['rc1Slope']/30/proxy if proxy and proxy>0 else None
 decision,trial=proposals[b['name']]
 row={'盟约':b['name'],'ID':b['bond'],'有效回合':len(samples),'观察席次':len(b['samples']),'全样本层每回合':b['averageLayersPerRound'],'全样本层每90战斗秒':ra,'6人200层席次':len(es),'6人200层有效回合':len(eligible),'6人200层层每90秒':re,'8目标精锐6人200层席次':len(ms),'8目标精锐6人200层回合':len(mature),'8目标精锐6人200层层每90秒':rm,'RC1斜率':r['rc1Slope'],'有效DPS场景数':len(vs),'配对DPS中位变化百分比':med*100 if med is not None else None,'成熟速率折算DPS变化百分比_近似':proxy*100 if proxy is not None else None,'简单比例反推斜率_仅算术':simple,'试验斜率_不含对照':';'.join(map(str,trial)),'决定':decision}
 for x in r['results']:
  a=x['rc1'];row[x['scenario']+'原生DPS变化%']=a['relativeDps']*100 if a['relativeDps'] is not None else None
 rows.append(row)
 opts.append({'bondId':b['bond'],'name':b['name'],'controlSlope':r['rc1Slope'],'testSlopes':trial,'status':'ISOLATED_TRIAL_ONLY' if trial else 'HOLD','reason':decision,'matureRate90':rm,'proxyFraction':proxy})
savecsv('11盟约_阶段化速率与RC2斜率.csv',rows)
seats=[]; runrows=[]
for r in A:
 d=D[(r['source'].split('/')[1],r['seed'])];preview=d.get('bossPreview'); group=r['source'].split('/')[1][-1]
 runrows.append({'组':group,'种子':r['seed'],'到达回合':r['reached'],'存活席数':sum(s['alive'] for s in r['seats']),'准入席数':sum(not s['failures'] for s in r['seats']),'全局技术准入':r['technicallyAdmitted'],'Boss研究削血比例':preview.get('share') if preview else None})
 for s in r['seats']:
  seats.append({'组':group,'种子':r['seed'],'席位':s['player'],'盟约':s['major'],'存活':s['alive'],'淘汰回合':s['eliminationRound'],'永久层数':s['layers'],'目标精锐':s['targetElite'],'装备':s['equipment'],'在场盟约成员':s['bondState']['count'],'准入':not s['failures'],'失败原因':';'.join(s['failures']),'缺少精锐及普通副本':';'.join(f"{c['name']}:{c['normalCopies']}" for c in s['missingTargetElites'])})
savecsv('12局准入复核.csv',runrows);savecsv('48席逐席准入与缺卡.csv',seats)
rr=[]
for x in R:
 if x['layers'] not in [200,300,1001,1600,3000,10000]:continue
 c=x['control'];v=x['candidate'];rr.append({'路线ID':x['route'],'路线':x['name'],'层数':x['layers'],'环境':x['scenario'],'对照DPS':c['dps'],'进化DPS':v['dps'],'增量DPS':x['routeDpsDelta'],'路线标记伤害':v['taggedRouteDamage'],'进化击中目标数':v['hitTargets'],'对照有攻击干员数':sum(o['attacks']>0 for o in c['operators']),'进化有攻击干员数':sum(o['attacks']>0 for o in v['operators']),'进化机制计数':json.dumps(v.get('researched'),ensure_ascii=False)})
savecsv('22路线_6层4环境_原生复核.csv',rr)
br=[]
for x in B:
 br.append({'BossID':x['boss'],'Boss':x['name'],'隐藏':x['hidden'],'层数':x['layers'],'血池':x['pool'],'实扣':x['removed'],'削血百分比':x['removed']/x['pool']*100,'按25%比较线':x['removed']>=x['pool']*.25,**{f'p_{i}扣血':x['creditedBySeat'].get(f'p_{i}',0) for i in range(4)}})
savecsv('10Boss_60场_血池复核.csv',br)
# route candidate is an experiment, not formal configuration
jdump('RC2_数值候选与验证边界.json',{'status':'PROPOSED_ISOLATED_EXPERIMENT_NOT_APPLIED_NOT_FORMAL','baselineCommit':'b14c360','rc1Digest':K['rcDigest'],'unitTimeReferenceGameSeconds':90,'referenceRelativeDpsGain':1/30,'referenceIsDesignHeuristic':True,'source':'uploaded b14c360 archive, existing native logs, no new Battle run','keepOriginalToLayer200':True,'bondTrials':opts,'routeTrials':[{'route':'legacy_rule_014','name':'灼燃','controlEmberBase':8000,'candidateEmberBases':[10000,11500],'perLayer':5,'onlyIfActualEngineFieldMatches':True,'reason':'真实Boss单席165883-133804=32079差距；10次余烬结算下，增加3500每跳的名义增量35000；实际受抗性/存活影响。标准夹具差距更大，需用八人口验证。保持转化曲线/18%/10秒/永久取消炎佑不变。'},{'route':'legacy_rule_017','name':'破冰','controlBase':38,'controlPerLayer':0.27,'candidateCurves':[{'base':38,'slope200To300':.62,'at300':100,'slopeAbove300':.27,'formula':'38+0.62*min(L-200,100)+0.27*max(L-300,0)'},{'base':38,'slope200To300':.77,'at300':115,'slopeAbove300':.27,'formula':'38+0.77*min(L-200,100)+0.27*max(L-300,0)'}],'reason':'真实单席实际Boss增量86431.95 vs 永冻130007.85；假定事件数及触发攻击力不变，300层系数约97.77持平，约112.42领先15%。先比较100与115，200层锚点不变，高层需实测。 300层之后暂保留0.27成长斜率，避免在未经验证的高层把成长整体提高2-3倍；仅L>=200。'}], 'routeHold':['legacy_rule_016','legacy_rule_019','legacy_rule_030','legacy_rule_031','all other routes pending valid scenario evidence'],'locks':['早露S3同一次释放不同目标永久叠层；同次重复不计；跨回合保留','永冻30000+125*(L-200)，无单笔封顶','Boss单笔30万取消机制禁止恢复','原190项与10个V5.0锁不动','保留历史全部机制、无额外伤害递归'],'note':'所有试验保持RC1对照；不可直接批量落正式值。没有新原生运行；DPS模型仅局部敏感度近似。'})
check=[('R01','PASS','runtime-check.json rosa: 两形态各2目标+2'),('R02','NOT_RUN','不同次释放同一目标缺独立证据'),('R03','PASS','runtime-check.json 跨R2仍+2，包含技能结束后保留'),('R04','NOT_RUN','服务端跨R2+2已证实，但该项完整要求的显示、存储与效果一致缺早露专属证据；仅补客户端专项'),('R05','PASS','README 同次持续复查仍+2；依据已有技能去重探针'),('R06','NOT_RUN','一般重连通过，未找到早露专属永久层数重连证据'),('R07','NOT_RUN','缺早露专属新局清零和存档对照'),('R08','NOT_RUN','缺早露专属合法条件失效恢复对照'),('G01','PASS','admission.json 12局逐席缺口'),('G02','FAIL','12局仅1满足四席全精锐16装备及其他技术准入；现有日志不能审计未购报价'),('G03','PASS','admission.json 包含全部12局'),('S01','FAIL','11盟约有速率，但拉特兰、谢拉格、卡西米尔、莱塔尼亚不足4种子；成熟维多利亚0席'),('S02','NOT_RUN','route-conditions 有合法吞噬；完整牺牲/复活净效用未闭合'),('S03','NOT_RUN','route-conditions 有合法战功；跨战生命周期未闭合'),('S04','NOT_RUN','有冠军事件但攻击窗口与实际贡献未闭合'),('P01','PASS','route-endurance 704对、要求层数、22路线触发；只代表覆盖非平衡'),('P02','PASS','自然与标准化分别记录，300层boss_5标准化削血超过25%；不代表正式验收'),('P03','PASS','eternal-attribution 3000/10000永冻破冰实扣；不等于无限层形式化证明'),('P04','PASS','boss-matrix 60场十Boss账本；只代表覆盖非全通关'),('N01','PASS','README及browser报告一般联机重连通过'),('A01','PASS','old-formal-verification.log、locked-ssot.log；RC1正式0')]
savecsv('21项专项_已有证据映射.csv',[{'ID':a,'当前证据状态':b,'理由':c} for a,b,c in check])
# input checksum and member presence
jdump('来源与口径.json',{'archive':src.name,'archiveSha256':hashlib.file_digest(src.open('rb'),'sha256').hexdigest(),'records':{'naturalRuns':len(A),'seatRecords':len(seats),'routePairsOriginal':len(R),'routePairsSelected':len(rr),'bossTrials':len(B),'permanentIntervals':sum(x['有效回合'] for x in rows)},'files':[rep+'admission.json',rep+'growth-and-route-summary.json',p+'results/v59-combat-matrix-JIVO7X/rc1-marginal.json',p+'results/v59-combat-matrix-VY6W3U/route-endurance.json',p+'results/v59-combat-matrix-VY6W3U/route-acceptance.json',p+'results/v59-combat-matrix-VY6W3U/route-conditions.json',rep+'boss-matrix.json',rep+'runtime-check.json',rep+'runtime-diff.json',p+'scripts/run-v59-native-paired.mjs']})
print('generated',out,len(seats),len(rr),len(br),collections.Counter(b for _,b,_ in check))
