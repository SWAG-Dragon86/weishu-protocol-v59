import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('Windows launcher never redirects active logs into output-cleanup directory',()=>{
  const ps=readFileSync(path.join(root,'scripts/Start-V5.3.1-Windows.ps1'),'utf8');
  assert.match(ps,/\$Logs=Join-Path \$Project 'results\\v531-launcher-logs'/);
  for(const output of ['stdout','stderr','out2','err2'])
    assert.match(ps,new RegExp('\\$'+output+"=Join-Path \\$Logs "));
  assert.match(ps,/V5\.3\.1_失败诊断_发给ChatGPT\.zip/);
  assert.match(ps,/Get-Content -LiteralPath \$err2 -Encoding UTF8 -Tail 35/);
});
test('V5.3.1 cleanup limits deletions to exact generated report filenames',()=>{
  const script=readFileSync(path.join(root,'scripts/run-v531-study.mjs'),'utf8');
  assert.match(script,/const GENERATED_REPORTS = \[/);
  assert.match(script,/for \(const file of GENERATED_REPORTS\) fs\.rmSync\(path\.join\(out,file\),\{force:true\}\);/);
  assert.doesNotMatch(script,/readdirSync\(out\).*rmSync/);
  assert.doesNotMatch(script,/GENERATED_REPORTS = \[[\s\S]*?'V5\.3\.1_模拟错误\.log'/);
});
