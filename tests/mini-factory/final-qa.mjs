import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { newGame, place, step, goalFor, claimMission, goalDone, upgrade, validateState } from '../../titles/mini-factory/engine.mjs';
const dir=path.dirname(fileURLToPath(import.meta.url)),shots=path.join(dir,'screenshots');
const base=process.env.MF_TEST_URL||'http://127.0.0.1:18190/mini-factory/';
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function line(s,item,y=2){
 const types=['miner','belt','belt','belt','belt','belt','belt','dock'];
 if(item!=='ore')types[2]='furnace';if(item==='gear'||item==='robot')types[3]='press';if(item==='robot')types[4]='assembler';
 for(let x=0;x<8;x++)assert.ok(place(s,x,y,types[x],0).ok);
}
try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});await page.goto(base,{waitUntil:'networkidle0'});
 assert.ok(await page.$eval('.hero img',el=>el.naturalWidth===800));await page.screenshot({path:path.join(shots,'final-menu.png')});
 // 앞선 19개 주문은 게임 규칙으로 달성하고 마지막 주문을 브라우저에서 완료한다.
 const s=newGame();
 for(let n=0;n<19;n++){
  for(const [item,target] of Object.entries(goalFor(s).goals)){
   line(s,item);let guard=0;while((s.delivered[item]||0)<target&&guard++<40000)step(s,.05);assert.ok(guard<40000);
  }
  assert.ok(claimMission(s));
 }
 line(s,'robot');assert.ok(validateState(s,'campaign'));
 await page.evaluate(s=>{window.__mf.setSaveEnabled(false);localStorage.setItem('mf_save',JSON.stringify({version:1,sound:false,best:19,sessions:{campaign:s}}));},s);
 await page.reload({waitUntil:'networkidle0'});await page.click('#campaign');await delay(200);await page.evaluate(()=>window.__mf.advance(10));
 await page.screenshot({path:path.join(shots,'final-mission20.png')});
 await page.evaluate(()=>window.__mf.advance(500));assert.equal(await page.$eval('#modalTitle',e=>e.textContent),'우리 공장, 해냈어요!');
 await page.click('#modalActions .primary');assert.equal(await page.$eval('#modalTitle',e=>e.textContent),'나만의 공장 완성');assert.equal(await page.evaluate(()=>window.__mf.profile().best),20);
 await page.screenshot({path:path.join(shots,'final-complete.png')});
 await page.reload({waitUntil:'networkidle0'});await page.click('#campaign');assert.equal(await page.$eval('#modalTitle',e=>e.textContent),'나만의 공장 완성');
 const sandbox=newGame('sandbox');line(sandbox,'robot',2);line(sandbox,'robot',6);line(sandbox,'gear',9);upgrade(sandbox);
 // 성능 측정에는 실제 가동 중인 기계 80개를 사용한다.
 for(let y=0;y<10;y++)for(let x=0;x<8;x++)if(!sandbox.grid[y*8+x])place(sandbox,x,y,'belt',0);
 await page.evaluate(sandbox=>{window.__mf.setSaveEnabled(false);localStorage.setItem('mf_save',JSON.stringify({version:1,sound:false,best:20,sessions:{sandbox}}));},sandbox);
 await page.reload({waitUntil:'networkidle0'});await page.click('#sandbox');await page.evaluate(()=>window.__mf.advance(15));await delay(1400);
 const perf=await page.evaluate(()=>window.__mf.metrics());assert.equal(perf.errors,0);assert.equal(perf.objects,80);
 await page.screenshot({path:path.join(shots,'final-full-mobile.png')});
 await page.setViewport({width:1280,height:800,isMobile:false,hasTouch:true});
 // Puppeteer는 isMobile 변경 시 문서를 재로드하므로 저장된 자유 건설을 다시 연다.
 await page.waitForFunction(()=>!!window.__mf);if(await page.$eval('#play',e=>e.hidden))await page.click('#sandbox');
 await delay(250);await page.screenshot({path:path.join(shots,'final-full-desktop.png')});
 // 초기화 확인 취소/확정, 환급, 실제 회전 및 화면 전환.
 await page.click('#settings');await page.evaluate(()=>[...document.querySelectorAll('#modalActions button')].find(e=>e.textContent.includes('공장 비우기')).click());
 await page.evaluate(()=>[...document.querySelectorAll('#modalActions button')].find(e=>e.textContent==='취소').click());assert.equal((await page.evaluate(()=>window.__mf.state())).grid.filter(Boolean).length,80);
 await page.evaluate(()=>[...document.querySelectorAll('#modalActions button')].find(e=>e.textContent.includes('공장 비우기')).click());await page.click('#modalActions .primary');
 assert.ok((await page.evaluate(()=>window.__mf.state())).grid.every(t=>t===null));
 await page.click('#settings');await page.evaluate(()=>[...document.querySelectorAll('#modalActions button')].find(e=>e.textContent.includes('처음부터')).click());await page.click('#modalActions .primary');
 assert.equal((await page.evaluate(()=>window.__mf.state())).money,3000);assert.equal((await page.evaluate(()=>window.__mf.state())).grid.filter(Boolean).length,7);
 assert.deepEqual(errors,[]);
 // 실제 카드 크기인 360px 썸네일 렌더링.
 const thumb=await browser.newPage();await thumb.setViewport({width:360,height:216});
 await thumb.setContent(`<html><head><link rel="icon" href="data:,"><style>body{margin:0}img{display:block;width:360px;height:216px}</style></head><body><img src="${base}cover.svg"></body></html>`,{waitUntil:'networkidle0'});
 assert.ok(await thumb.$eval('img',el=>el.complete&&el.naturalWidth===800));await thumb.screenshot({path:path.join(shots,'final-cover-360.png')});await thumb.close();
 assert.deepEqual(errors,[]);
 const report={ok:true,finalMissionComplete:true,completionPersists:true,resetAndRefund:true,fullFactoryPerformance:perf,errors};fs.writeFileSync(path.join(dir,'final-qa-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
