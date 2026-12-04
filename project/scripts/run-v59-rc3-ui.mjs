import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { engine, root, rc3Balance } from './prepare-v59-rc1.mjs';

assert.ok(rc3Balance);
const directory=path.join(engine,'test','ui');
const fixtures=path.join(directory,'rc3-test-cosmetics.mjs');
const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
assert.ok(fs.existsSync(chrome),chrome);
createRequire(path.join(engine,'package.json')).resolve('puppeteer-core');
const cosmeticFixtures = String.raw`
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const publicRoot=fileURLToPath(new URL('../../public/',import.meta.url));
const image='<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path fill="#677584" d="M0 0h16v16H0z"/><path fill="#aab3bd" d="M0 0h8v8H0zm8 8h8v8H8z"/></svg>';
const bitmap={contentType:'image/svg+xml',body:image};
const json=value=>({contentType:'application/json',body:JSON.stringify(value)});
const wave=Buffer.alloc(844,128);
wave.fill(0,0,44);wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);
wave.write('WAVEfmt ',8);wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);
wave.writeUInt16LE(1,22);wave.writeUInt32LE(8000,24);wave.writeUInt32LE(8000,28);
wave.writeUInt16LE(1,32);wave.writeUInt16LE(8,34);wave.write('data',36);wave.writeUInt32LE(wave.length-44,40);
const audio={contentType:'audio/wav',body:wave};
const existing=p=>fs.existsSync(path.join(publicRoot,p));
const atlas='/assets/rc3-test-only/diffuse.svg';
export const softwareWebGL=['--use-angle=swiftshader','--enable-unsafe-swiftshader'];
export async function installCosmetics(page,base,{board=false}={}){
  const origin=new URL(base).origin;
  const used=new Set();
  await page.setRequestInterception(true);
  page.on('request',request=>{
    const u=new URL(request.url());
    let fixture;
    if(u.origin===origin&&request.method()==='GET'){
      const file=decodeURIComponent(u.pathname);
      if(board&&file==='/data/local-assets.json'){
        fixture=json({groups:{'map/autochess':{TX_autochessi_D:{path:atlas}}}});
      }else if(board&&file===atlas)fixture=bitmap;
      else if(board&&file==='/assets/rc3-test-only/tiles.json')fixture=json({});
      else if(file==='/fonts/fonts.css'&&!existing(file))fixture={contentType:'text/css',body:'/* Test fixture uses system fonts. */'};
      else if(file.startsWith('/assets/')&&!existing(file)){
        const ext=path.extname(file).toLowerCase();
        if(['.png','.jpg','.jpeg','.gif','.svg','.webp'].includes(ext))fixture=bitmap;
        if(['.mp3','.ogg','.wav','.m4a'].includes(ext))fixture=audio;
      }else if(file.startsWith('/media/sfx/')||file.startsWith('/media/bgm/')){
        const actual=file.replace('/media/','/assets/audio/');
        if(![actual,actual+'.mp3',actual+'.ogg',actual+'.wav'].some(existing))fixture=audio;
      }
      if(fixture)used.add(file);
    }
    const response=fixture?request.respond({status:200,...fixture}):request.continue();
    return response.catch(error=>{
      if(!page.isClosed())console.error('Test asset routing:',error.message);
    });
  });
  return ()=>[...used].sort();
}
`;
fs.writeFileSync(fixtures,cosmeticFixtures,{flag:'wx'});
const created=[fixtures];
const inputs=['bench-overflow','version-equipment'];
const outputs=inputs.map(name=>path.join(directory,name+'.rc3-fixture.e2e.test.js'));
function swap(text,old,next){
  assert.equal(text.split(old).length,2,'Pinned browser test changed: '+old);
  return text.replace(old,next);
}
try{
  for(const [i,name] of inputs.entries()){
    let body=fs.readFileSync(path.join(directory,name+'.e2e.test.js'),'utf8').replaceAll('\r\n','\n');
    body="import { installCosmetics, softwareWebGL } from './rc3-test-cosmetics.mjs';\n"+body;
    if(i===0){
      body=swap(body,"'--no-sandbox', '--no-proxy-server']","'--no-sandbox', '--no-proxy-server', ...softwareWebGL]");
      body=swap(body,"    await page.setViewport","    const fixturePaths=await installCosmetics(page,srv.url,{board:mode==='3d'});\n    await page.setViewport");
      body=swap(body,"    h.invariants();","    if(mode==='3d'){\n      await page.waitForFunction(()=>globalThis.__SP_VIEW__.raw.stats().board3d.triangles>0);\n      assert.ok(fixturePaths().includes('/assets/rc3-test-only/diffuse.svg'));\n    }\n    console.log('COSMETIC_FIXTURES',mode,JSON.stringify(fixturePaths()));\n    h.invariants();");
    }else{
      body=swap(body,"      c = new Client(P, srv.url, 'equipment', { prefix: 'version-equipment' });",
        "      let fixturePaths;\n      const browser={launch:async opts=>{\n        const instance=await P.launch(opts);\n        fixturePaths=await installCosmetics((await instance.pages())[0],srv.url);\n        return instance;\n      }};\n      c = new Client(browser, srv.url, 'equipment', { prefix: 'version-equipment' });");
      body=swap(body,"      assert.deepEqual(problemsOf([c]), []);",
        "      console.log('COSMETIC_FIXTURES',version,JSON.stringify(fixturePaths()));\n      assert.deepEqual(problemsOf([c]), []);");
    }
    fs.writeFileSync(outputs[i],body,{flag:'wx'});
    created.push(outputs[i]);
  }
  const result=spawnSync(process.execPath,['--test','--test-concurrency=1',...outputs],{cwd:engine,encoding:'utf8',maxBuffer:20*1024*1024,
    env:{...process.env,SP_E2E:'1',CHROME_PATH:chrome}});
  if(result.error)throw result.error;
  const output=result.stdout+result.stderr;
  fs.writeFileSync(path.join(root,'reports','v59-rc3-calibration','ui-cosmetic-fixtures.log'),output);
  process.stdout.write(output.split('\n').filter(line=>!line.includes('COSMETIC_FIXTURES')).slice(-15).join('\n'));
  process.exitCode=result.status??1;
}finally{
  for(const file of created)fs.unlinkSync(file);
}
