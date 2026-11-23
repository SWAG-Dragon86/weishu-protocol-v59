import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const script=fs.readFileSync(path.resolve(import.meta.dirname,'../scripts/Start-V5.0-Windows.ps1'),'utf8');
test('Windows InvokeNode does not leak Tee-Object stdout into return array',()=>{
  assert.match(script,/Tee-Object\s+-FilePath\s+\$path\s*\|\s*Out-Host/);
  assert.match(script,/return\s+\[int\]\$exit/);
});
test('Windows launcher uses a numeric exit code to gate native execution',()=>{
  assert.match(script,/if\(\[int\]\$localCode\s+-ne\s+0\)/);
  assert.match(script,/if\(\$exitCode\s+-eq\s+0\)/);
});
