import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const root=path.resolve(import.meta.dirname,'..');
const engine=path.join(root,'运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const out=path.join(root,'reports/v59-rc3-human-playtest');
process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { Client,startRealServer }=await import(pathToFileURL(path.join(engine,'test/e2e/client.mjs')));
const puppeteer=createRequire(path.join(engine,'package.json'))('puppeteer-core');
const server=await startRealServer({env:{SP_VERSIONS:'act2autochess',SP_VERSION_DEFAULT:'act2autochess',
  SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_ASSET_INDEX:'0',SP_STUDIO:'off'}});
const client=new Client(puppeteer,server.base,'Feedback',{w:1440,h:900});
try {
  await client.open('?board=2d&lang=zh');
  await client.enter('Feedback');
  for (const [type,body] of [['room.create',{mode:'solo',difficulty:'FUNNY',version:'act2autochess'}],['room.start',{}]]) {
    await client.page.evaluate((t,b)=>globalThis.__SP__.net.request(t,b),type,body);
  }
  await client.waitFor(s=>s.phase==='INFO_CHECK','briefing');
  await client.page.evaluate(async()=> (await import('/js/ui/lang.js')).switchLang('ko'));
  await client.page.waitForFunction(()=>globalThis.__SP__.data.locale()==='ko');
  const results=[];
  for (const [bond,name] of [['ursusShip','우르수스'],['lethaniaShip','라이타니엔'],['iberiaShip','이베리아']]) {
    await client.click(`.brief-bond[data-bond="${bond}"] button`);
    await client.page.waitForFunction(value=>document.querySelector('.bpop__name')?.textContent===value,{},name);
    if (bond!=='ursusShip') await client.page.waitForFunction(id=>{
      const items=[...document.querySelectorAll('.bpop__sec .weishu-bond-units img')];
      const need=id==='lethaniaShip'?2:5;
      return items.length===need && items.every(img=>img.complete&&img.naturalWidth>0);
    },{timeout:8000},bond).catch(async error=>{
      console.error(await client.page.evaluate(()=>({
        icons:[...document.querySelectorAll('.bpop__sec .weishu-bond-units img')].map(i=>[i.src,i.naturalWidth]),
        cards:['chess_char_5_15_a','chess_x_weishu_rc1_op_042_a'].map(id=>{
          const c=globalThis.__SP__.data.lookup('chess',id);
          return [id,c?.name,c?.skills?.map(s=>s.skillId)];
        }),
        problems:document.querySelector('.bpop__name')?.textContent,
      })));
      throw error;
    });
    if(bond==='lethaniaShip') await client.page.waitForFunction(()=>
      [...document.querySelectorAll('.bpop__member img')].some(img=>img.currentSrc.includes('char_4109_baslin')&&img.naturalWidth>0));
    const record=await client.page.$eval('.match-bond-dialog',node=>({
      name:node.querySelector('.bpop__name').textContent,
      desc:node.querySelector('.bpop__desc').textContent,
      members:[...node.querySelectorAll('.bpop__mname')].map(x=>x.textContent),
      iconLabels:[...node.querySelectorAll('.weishu-bond-units span')].map(x=>x.textContent),
      icons:[...node.querySelectorAll('.weishu-bond-units img')].map(img=>img.getAttribute('src')),
    }));
    assert.doesNotMatch(record.desc,/\p{Script=Han}/u);
    assert.doesNotMatch(record.members.join(''),/\p{Script=Han}/u);
    if(bond==='iberiaShip') assert.doesNotMatch(record.iconLabels.join(''),/\p{Script=Han}/u);
    if(bond==='ursusShip') assert.equal(record.members.length,11);
    await client.page.evaluate(async()=>{
      const node=document.querySelector('.match-bond-dialog');
      await Promise.all(node.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})));
    });
    await client.page.screenshot({path:path.join(out,`feedback-${bond}-ko.png`)});
    results.push(record);
    await client.click('.bpop__close');
  }
  const alchemy=await client.page.evaluate(async ()=>{
    const { FxLibrary }=await import('/js/render/vfx/library.js');
    const { FX_BINDINGS, bindingEffects }=await import('/js/render/vfx/skills.js');
    const library=new FxLibrary();
    const index=await library.index();
    const checks={
      skchr_thorn2_1:'thorn2_skill_01_token', skchr_thorn2_2:'thorn2_skill_02_token', skchr_thorn2_3:'thorn2_skill_03_token',
      skchr_hbound_1:'hbound_skill1_range_01', skchr_hbound_2:'hbound_skill2_range_01',
      skchr_tinman_1:'tinman_skill_01_token_01', skchr_tinman_2:'tinman_skill_02_token_01',
    };
    return Promise.all(Object.entries(checks).map(async ([skill,prefab])=>{
      const bound=bindingEffects(index,FX_BINDINGS[skill].zone);
      const def=await library.load(prefab);
      const images=await Promise.all((def?.textures ?? []).map(key=>library.loadTexture(key,false)));
      return {skill,prefab,bound:bound.includes(prefab),textures:images.length,
        decoded:images.filter(row=>row?.image?.width>0).length};
    }));
  });
  for (const row of alchemy) {
    assert.ok(row.bound && row.textures>0,row.skill);
    assert.equal(row.decoded,row.textures,row.skill);
  }

  fs.writeFileSync(path.join(out,'feedback-browser.json'),JSON.stringify({passed:true, results,alchemy,problems:client.problems},null,2)+'\n');
  console.log(results.map(x=>[x.name,x.members.length,x.icons]));
} finally {
  await client.close();
  await server.stop();
}
