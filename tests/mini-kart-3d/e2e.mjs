import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir='<repo-root>/tests/mini-kart-3d',out=dir+'/screenshots';
const base=process.env.MK_URL||'http://127.0.0.1:18190/mini-kart/';
const report={startedAt:new Date().toISOString(),base,checks:[],layouts:[],errors:[],warnings:[],externalRequests:[],metrics:[],passed:false};
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,protocolTimeout:120000,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const context=await browser.createBrowserContext(),page=await context.newPage();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
page.on('pageerror',e=>report.errors.push(String(e)));
page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());if(m.type()==='warn'&&report.warnings.length<12)report.warnings.push(m.text());});
page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(new URL(base).origin))report.externalRequests.push(r.url());});
const state=()=>page.evaluate(()=>window.__mk.snapshot());
const ready=()=>page.waitForFunction(()=>window.__mk&&document.getElementById('loading').hidden,{timeout:90000});
const shot=async name=>{await page.screenshot({path:out+'/'+name+'.png'});};
const advance=async(seconds,controls={steer:0,drift:true,boost:true})=>page.evaluate((s,c)=>window.__mk.advance(s,c),seconds,controls);
const check=label=>{report.checks.push(label);console.log('PASS '+label);};
async function layout(screen){
 const row=await page.evaluate(()=>{
  const root=document.getElementById('overlay').hidden?'#raceUi':'#panel';const bad=[];
  for(const e of document.querySelectorAll(root+' button,'+root+' a,'+root+' input,'+root+' select')){
   const cs=getComputedStyle(e),r=e.getBoundingClientRect();if(cs.display==='none'||cs.visibility==='hidden'||!r.width||!r.height)continue;
   const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
   if(!hit||!e.contains(hit))bad.push({id:e.id||e.getAttribute('aria-label')||e.textContent.slice(0,30),x,y,hit:hit?.id||hit?.tagName});
  }
  return {w:innerWidth,h:innerHeight,scrollW:document.documentElement.scrollWidth,scrollH:document.documentElement.scrollHeight,bad};
 });report.layouts.push({screen,...row});assert(row.scrollW<=row.w+1,screen+' horizontal overflow');assert(row.scrollH<=row.h+1,screen+' vertical overflow');assert.deepEqual(row.bad,[],screen+' obscured controls');
}
try{
 await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:1});
 // 이전 1.0 저장 형식 그대로. 그래픽 필드가 없는 저장이 마이그레이션돼야 한다.
 await page.evaluateOnNewDocument(()=>{try{if(!localStorage.getItem('mk_save'))localStorage.setItem('mk_save',JSON.stringify({version:1,coins:500,owned:['breeze'],car:'breeze',course:0,mode:'race',sound:false,assist:true,records:{'garden:race':88.5},wins:3}));}catch{}});
 await page.goto(base+'?test=1',{waitUntil:'domcontentloaded',timeout:60000});await ready();
 assert.equal((await state()).save.coins,500);assert.equal((await state()).save.wins,3);assert.equal((await state()).save.records['garden:race'],88.5);assert.equal((await state()).save.quality,'auto');check('기존 v1 저장의 코인·보유차·최고기록·우승 횟수 유지');
 await page.click('#settingsBtn');await page.select('#qualitySelect','low');await layout('settings-390x844');await shot('qa-settings-phone');await page.select('#cameraSelect','close');await page.click('#soundToggle');assert.equal((await state()).save.sound,true);await page.click('#soundToggle');await page.click('#closeModal');await layout('menu-390x844');await shot('qa-menu-phone');
 await page.reload({waitUntil:'domcontentloaded'});await ready();assert.equal((await state()).save.quality,'low');assert.equal((await state()).save.camera,'close');assert.equal((await state()).save.sound,false);check('그래픽·카메라·음소거 설정 변경 및 재실행 유지');
 await page.click('#garageBtn');await layout('garage-390x844');await page.click('#car1');assert.equal((await state()).save.car,'flare');assert.equal((await state()).save.coins,280);await page.click('#car1');assert.equal((await state()).save.coins,280);await page.click('#car2');assert((await page.$eval('#garageMessage',e=>e.textContent)).includes('더 필요'));await shot('qa-garage-phone');await page.click('#closeModal');check('차량 구매·선택·잔액 부족·중복 차감 방지');
 await page.touchscreen.tap(...await page.$eval('#startBtn',e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];}));
 await advance(4,{steer:0});assert.equal((await state()).phase,'racing');await layout('race-390x844');
 const cdp=await page.createCDPSession();const rect=async id=>page.$eval(id,e=>{const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
 const left=await rect('#leftBtn'),drift=await rect('#driftBtn');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...left,radiusX:5,radiusY:5},{id:2,...drift,radiusX:5,radiusY:5}]});await sleep(200);
 assert.equal((await state()).input.steer,-1);assert.equal((await state()).input.drift,true);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.equal((await state()).input.steer,0);
 const boost=await rect('#boostBtn');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:3,...boost,radiusX:5,radiusY:5}]});await page.waitForFunction(()=>window.__mk.snapshot().player.boosts>=1,{timeout:10000});assert((await state()).input.boost);await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});assert.equal((await state()).input.boost,false);
 const brake=await rect('#brakeBtn');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:4,...brake,radiusX:5,radiusY:5}]});await sleep(120);assert.equal((await state()).input.brake,true);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.equal((await state()).input.brake,false);
 check('실제 다중 터치 조향+드리프트·부스터·브레이크·취소 처리');
 await page.keyboard.down('ArrowRight');assert.equal((await state()).input.steer,1);await page.keyboard.up('ArrowRight');await page.keyboard.down('KeyS');assert.equal((await state()).input.brake,true);await page.keyboard.up('KeyS');await page.keyboard.press('KeyC');assert.equal((await state()).save.camera,'hood');await page.keyboard.press('KeyC');assert.equal((await state()).save.camera,'chase');await page.keyboard.press('KeyR');assert((await state()).player.recoveries>=1);await page.keyboard.press('Escape');assert.equal((await state()).phase,'paused');await layout('pause-390x844');const paused=(await state()).elapsed;await sleep(250);assert.equal((await state()).elapsed,paused);await page.click('#resumeBtn');await page.evaluate(()=>window.dispatchEvent(new Event('blur')));assert.equal((await state()).phase,'paused');await page.click('#resumeBtn');check('실제 키보드 조향·제동·카메라·복귀·일시정지와 포커스 상실 자동정지');
 await advance(150);assert.equal((await state()).view,'result');await layout('result-390x844');await shot('qa-result-phone');const rewarded=(await state()).save.coins;await advance(30);assert.equal((await state()).save.coins,rewarded);await page.reload({waitUntil:'domcontentloaded'});await ready();assert.equal((await state()).save.coins,rewarded);check('3랩 완주→결과→보상 단일 지급→새로고침 기록 유지');
 for(const [w,h] of [[360,640],[1280,800],[844,390]]){
  await page.setViewport({width:w,height:h,isMobile:w<900,hasTouch:w<900,deviceScaleFactor:1});await ready();await sleep(150);await layout('menu-'+w+'x'+h);
  await page.click('#garageBtn');await layout('garage-'+w+'x'+h);await page.click('#closeModal');
  await page.click('#settingsBtn');await layout('settings-'+w+'x'+h);await shot('qa-settings-'+w+'x'+h);await page.click('#creditsBtn');await layout('credits-'+w+'x'+h);await page.click('#closeModal');await page.click('#closeModal');
  await page.click('#startBtn');await advance(6,{steer:0});await layout('race-'+w+'x'+h);await sleep(200);await shot('qa-race-'+w+'x'+h);await page.click('#pauseBtn');await layout('pause-'+w+'x'+h);await page.click('#resumeBtn');await advance(150);assert.equal((await state()).view,'result');await layout('result-'+w+'x'+h);await page.click('#resultMenu');
 }
 check('360×640·390×844·1280×800·844×390 주요 화면 넘침·버튼 가림 검사');
 await page.setViewport({width:800,height:600,deviceScaleFactor:1});await ready();
 for(let i=0;i<3;i++){
  await page.click('#timeMode');await page.click('#startBtn');await advance(9,{steer:0,drift:true,boost:true});await sleep(200);await shot('qa-course-'+i);await advance(155);assert.equal((await state()).view,'result');assert.equal((await state()).result.mode,'time');await page.click('#resultMenu');report.metrics.push(await page.evaluate(()=>window.__mk.metrics()));await page.click('#nextCourse');
 }
 check('3개 3D 코스 모두 기록 모드 정상 완주 및 기록 저장');
 await page.click('#settingsBtn');for(const q of ['medium','high','low','auto','low']){await page.select('#qualitySelect',q);assert.equal((await state()).save.quality,q);await sleep(60);}
 for(const c of ['chase','close','hood','chase']){await page.select('#cameraSelect',c);assert.equal((await state()).save.camera,c);}await page.click('#closeModal');check('높음·중간·낮음·자동 그래픽과 추적·근접·보닛 카메라 전환');
 await page.evaluate(()=>{window.__mk.setSaveEnabled(false);localStorage.setItem('mk_save','{broken');});await page.reload({waitUntil:'domcontentloaded'});await ready();assert.equal((await state()).save.coins,0);assert.equal(await page.evaluate(()=>localStorage.getItem('mk_corrupt_backup')),'{broken');check('손상 저장 자동 백업 및 복구');
 // 저장소 차단 검증은 storage-test.mjs에서 별도 브라우저로 실행한다.
 assert.equal((await state()).errorCount,0);assert.deepEqual(report.errors,[]);assert.deepEqual(report.externalRequests,[]);check('페이지·프레임 오류 0, 외부 런타임 요청 0');report.passed=true;
}catch(error){report.failure=String(error.stack||error);console.error(report.failure);await shot('qa-FAILED').catch(()=>{});}
finally{report.finishedAt=new Date().toISOString();fs.writeFileSync(dir+'/e2e-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));await browser.close();}
if(!report.passed)process.exitCode=1;