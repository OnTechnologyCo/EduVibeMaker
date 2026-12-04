import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),shots=path.join(dir,'screenshots');fs.mkdirSync(shots,{recursive:true});
const base=process.env.MF_TEST_URL||'http://127.0.0.1:18190/mini-factory/';
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-first-run','--autoplay-policy=no-user-gesture-required']});
const errors=[],external=[],results=[];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function capture(page,label){await delay(120);await page.screenshot({path:path.join(shots,label+'.png')});}
async function assertLayout(page,label){
 const problem=await page.evaluate(()=>{
  const issues=[];
  if(document.documentElement.scrollWidth>innerWidth+1||document.documentElement.scrollHeight>innerHeight+1)issues.push('페이지 넘침');
  const overlay=document.getElementById('modal');
  const controls=overlay.hidden?[...document.querySelectorAll('#menu button,#menu a,#play button')]:[...overlay.querySelectorAll('button,a')];
  for(const el of controls){
   if(el.disabled||!el.getClientRects().length)continue;
   const r=el.getBoundingClientRect();if(r.width===0||r.height===0)continue;
   if(r.bottom>innerHeight+1||r.top<0||r.left<0||r.right>innerWidth+1){if(overlay.hidden)issues.push((el.id||el.textContent.trim())+': 잘림');continue;}
   const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   if(hit!==el&&!el.contains(hit))issues.push((el.id||el.textContent.trim())+': 가려짐');
  }
  return issues;
 });assert.deepEqual(problem,[],label);results.push(label);
}
async function tapCell(page,x,y,touch=true){const p=await page.evaluate((x,y)=>window.__mf.cellCenter(x,y),x,y);if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);}
async function clickText(page,text){await page.evaluate(text=>{const b=[...document.querySelectorAll('#modalActions button')].find(el=>el.textContent===text);if(!b)throw Error('버튼 없음 '+text);b.click();},text);}
try{
 const page=await browser.newPage();
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 page.on('request',r=>{if(!r.url().startsWith(new URL(base).origin)&&!r.url().startsWith('data:'))external.push(r.url());});
 for(const [width,height] of [[390,844],[360,640],[1280,800],[844,390]]){
  await page.setViewport({width,height,isMobile:width<720,hasTouch:true,deviceScaleFactor:1});await page.goto(base,{waitUntil:'networkidle0'});
  await page.evaluate(()=>{window.__mf.setSaveEnabled(false);localStorage.clear();});await page.reload({waitUntil:'networkidle0'});
  assert.ok(await page.$eval('.hero img',el=>el.complete&&el.naturalWidth>0),'썸네일 이미지 로딩');
  await assertLayout(page,`${width}x${height}:menu`);await capture(page,`${width}x${height}-menu`);
  await page.click('#campaign');await delay(150);await assertLayout(page,`${width}x${height}:play`);
  await tapCell(page,2,2);assert.equal((await page.evaluate(()=>window.__mf.state())).grid[18].type,'belt');
  await page.evaluate(()=>window.__mf.advance(10));assert.ok((await page.evaluate(()=>window.__mf.state())).totalShipped>0);
  await capture(page,`${width}x${height}-play`);
  await page.click('#settings');await assertLayout(page,`${width}x${height}:settings`);await capture(page,`${width}x${height}-settings`);
  await page.click('#settingSound');await page.click('#modalClose');
  await page.evaluate(()=>window.__mf.advance(60));assert.match(await page.$eval('#modalTitle',el=>el.textContent),/완료/);
  await assertLayout(page,`${width}x${height}:result`);await capture(page,`${width}x${height}-result`);
  await clickText(page,'다음 주문 받기 →');assert.equal((await page.evaluate(()=>window.__mf.state())).mission,1);
  await page.click('[data-tool="furnace"]');await tapCell(page,3,2);await page.evaluate(()=>window.__mf.advance(70));
  assert.match(await page.$eval('#modalTitle',el=>el.textContent),/완료/);await clickText(page,'다음 주문 받기 →');
  await page.evaluate(()=>window.__mf.save());await page.reload({waitUntil:'networkidle0'});await page.click('#campaign');assert.equal((await page.evaluate(()=>window.__mf.state())).mission,2);
  await page.click('#pause');assert.ok(await page.evaluate(()=>window.__mf.paused()));await assertLayout(page,`${width}x${height}:pause`);
  await clickText(page,'생산 계속하기 →');
  await page.click('#help');await assertLayout(page,`${width}x${height}:help`);await page.click('#modalClose');
  await page.click('#missions');await assertLayout(page,`${width}x${height}:missions`);await page.click('#modalClose');
  await page.click('#settings');await clickText(page,'게임 시작 화면');await page.click('#sandbox');await delay(150);
  await assertLayout(page,`${width}x${height}:sandbox`);await capture(page,`${width}x${height}-sandbox`);
  assert.equal((await page.evaluate(()=>window.__mf.state())).mode,'sandbox');
  await page.click('[data-tool="belt"]');
  const a=await page.evaluate(()=>window.__mf.cellCenter(1,4)),b=await page.evaluate(()=>window.__mf.cellCenter(4,4));
  const client=await page.createCDPSession();
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x,y:a.y}]});
  await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:b.x,y:b.y}]});
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const s=await page.evaluate(()=>window.__mf.state());for(let x=1;x<=4;x++)assert.equal(s.grid[4*8+x]?.type,'belt','실제 터치 드래그');
  await page.click('#rotate');assert.equal((await page.evaluate(()=>window.__mf.state())).grid[36].dir,1);
  await page.keyboard.press('r');assert.equal((await page.evaluate(()=>window.__mf.state())).grid[36].dir,2);
  await page.click('[data-tool="erase"]');const before=(await page.evaluate(()=>window.__mf.state())).money;await tapCell(page,4,4,false);assert.equal((await page.evaluate(()=>window.__mf.state())).grid[36],null);assert.ok((await page.evaluate(()=>window.__mf.state())).money>=before+5);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));assert.ok(await page.evaluate(()=>window.__mf.paused()));await clickText(page,'생산 계속하기 →');
  await delay(400);results.push({viewport:[width,height],metrics:await page.evaluate(()=>window.__mf.metrics())});
 }
 // 모드별 진행 분리, 설정 저장, 깨진 저장 백업, 접근 불가 저장소에서도 플레이.
 await page.evaluate(()=>{window.__mf.setSaveEnabled(false);localStorage.setItem('mf_save','{corrupted');});await page.reload({waitUntil:'networkidle0'});
 assert.equal(await page.evaluate(()=>localStorage.getItem('mf_corrupt_backup')),'{corrupted');await page.click('#campaign');assert.equal((await page.evaluate(()=>window.__mf.state())).mission,0);
 const isolated=await browser.newPage();isolated.on('pageerror',e=>errors.push(e.message));
 await isolated.evaluateOnNewDocument(()=>{Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError');}});});
 await isolated.goto(base,{waitUntil:'networkidle0'});await isolated.click('#campaign');await delay(200);assert.equal((await isolated.evaluate(()=>window.__mf.state())).mission,0);await isolated.close();
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const report={ok:true,errors,external,results,screenshots:shots};fs.writeFileSync(path.join(dir,'e2e-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
