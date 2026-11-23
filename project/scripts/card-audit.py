#!/usr/bin/env python3
import json,csv
from collections import Counter
from pathlib import Path
root=Path(__file__).resolve().parents[1]
items=json.loads((root/'data/cards.json').read_text(encoding='utf-8'))['cards']
legacy=json.loads((root/'upstream-adapter/data/V4.1_8卡实际技能与模组数值摘录.json').read_text(encoding='utf-8'))
print('V4.1 structure:',list(legacy)[:6] if isinstance(legacy,dict) else type(legacy))
names={x['name'] for x in items}
output=[]
for x in items:
 original=x['originalPanel'];sel=x['skill'];custom=x['customNormal'];elite=x['customElite']
 row={'名称':x['name'],'审计阶位':x['tier']['value'],'阶位状态':x['tier']['status'],
      '正式卡归属':','.join(x['membership']['major']) or '独立正式卡',
      '原作职业参考':x['job']['value'],'自定义职业状态':'待讨论',
      '原作E1面板已核':'是' if original['isVerifiedFromOriginal'] else '否',
      '技能资料名称':sel['referenceName'] or '',
      '主测技能':sel['selection'] or '',
      'CSV内有技能字段':'是' if sel['referenceName'] else '否',
      '实际技能执行已完整核验':'是' if sel['gameConfirmed'] else '否',
      '自定义普通面板已定稿':'是' if custom['status']=='已定稿' else '否',
      '自定义精锐面板已定稿':'是' if elite['status']=='已定稿' else '否',
      '个人特质资料状态':x['personalMechanism']['mechanismStatus'],
      '差异待审':'技能/SP/目标/控制/召唤/精锐/装备/叠层数值须逐项核对',
      '来源':'V0.6+2026-11-16交接'}
 output.append(row)
with (root/'reports/V5.0_六阶122卡逐卡核验台账.csv').open('w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=list(output[0]));w.writeheader();w.writerows(output)
summary=[]
for tier in range(1,7):
 rows=[r for r in output if r['审计阶位']==tier]
 summary.append({'tier':tier,'count':len(rows),'tierApproved':sum(r['阶位状态']=='已定稿' for r in rows),
   'originalPanelVerified':sum(r['原作E1面板已核']=='是' for r in rows),
   'referenceSkillFieldsInCSV':sum(r['CSV内有技能字段']=='是' for r in rows),
   'customNormalApproved':0,'customEliteApproved':0})
(root/'reports/V5.0_六阶核验分布.json').write_text(json.dumps({'scope':'122 V0.6 audited names only, not complete final implementation roster','summary':summary,'reportedPriorV06PartialSkillProxies':20,'importedCSVSkillNamesOnly':6,'referenceKjeragEight':8,'referenceKjeragIsNotCustomFinal':True},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(summary,ensure_ascii=False))
