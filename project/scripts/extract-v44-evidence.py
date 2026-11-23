#!/usr/bin/env python3
"""Read user-supplied V4.4 primary records; serialize small immutable evidence for Node tests.
No numerical tuning is applied. The 2% source attribution is an inference pending next native hpChanged trace.
"""
import json,zipfile,hashlib
from pathlib import Path
root=Path(__file__).resolve().parents[1]
file=root/'evidence/V4.4_一次性全套结果_发给ChatGPT.zip'
with zipfile.ZipFile(file) as z:
 names=sorted({p.split('\\')[0] for p in z.namelist() if '\\' in p})
 raw=[]
 for scenario in names:
  path=scenario+'\\V4.3_原生14场候选装备探索结果.json'
  if path not in z.namelist():continue
  for r in json.loads(z.read(path)):
   byType=r.get('nativeDamageByActorType',{})
   raw.append({k:r.get(k) for k in ['bossId','name','route','seed','scenario','totalBossHp','damage','ppBossDamage','rawDamageAttributionSum','routeExtraDamage','share','freezeCoveragePct','breakFrozen','deaths','leaks','survivors','upstreamErrorCount','formalAccepted','execStatus']} |
     {'nativeDamageLedgerByActor':r.get('nativeDamageLedgerByActor',{}),'perOperatorBossDamage':r.get('perOperatorBossDamage',{})})
assert len(raw)==112,len(raw)
out=root/'data/v44-audit-input.json'
out.write_text(json.dumps({'schema':'weishu.v5.v44-evidence/1','originalFile':file.name,'sha256':hashlib.sha256(file.read_bytes()).hexdigest(),
 'dataUsed':'original per-run engine results, not re-simulated','runs':raw},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('Evidence',len(raw),'cases',out.stat().st_size,'bytes')
