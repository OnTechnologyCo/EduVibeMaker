import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const url=process.env.PW_URL||'http://127.0.0.1:18192/point-wing/',tag=url.includes(':18188/')?'production':'dev',out=new URL('./',import.meta.url),report={url,measurements:[],checks:[],errors:[],external:[]},sleep=ms=>new Promise(r=>setTimeout(r,ms));await fs.mkdir(new URL('./screenshots/',out),{recursive:true});
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking']}),page=await browser.newPage(),client=await page.createCDPSession();
page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(new URL(url).origin))report.external.push(r.url());});
const snap=()=>page.evaluate(()=>({x:__pw.engine.p.x,y:__pw.engine.p.y,t:__pw.engine.time,baseSpeed:__pw.engine.p.speed,stickHidden:document.getElementById('joystickLayer').hidden}));
const touch=(type,p)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{id:1,x:p.x,y:p.y,radiusX:4,radiusY:4,force:1}]:[]});
const shot=n=>page.screenshot({path:fileURLToPath(new URL(`./screenshots/${tag}-${n}.png`,out))});
const noMove=(a,b)=>assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-7);
try{
for(const [w,h] of [[390,844],[360,640],[844,390],[1280,800]]){
 await page.setViewport({width:w,height:h,isMobile:w<900,hasTouch:true,deviceScaleFactor:1});await page.goto(url+'?test=1',{waitUntil:'networkidle0'});await page.waitForFunction(()=>!!window.__pw);assert.ok(await page.$eval('.version',e=>e.textContent.includes('1.0.2')));await page.evaluate(()=>{__pw.start();Object.assign(__pw.engine.p,{x:120,tx:120,y:480,ty:480,inv:999});});
 const a=await page.$eval('#gameCanvas',c=>{const r=c.getBoundingClientRect();return {x:r.x+r.width*.18,y:r.y+r.height*.86};});
 for(const [dx,fraction] of [[24,.25],[42,.5]]){
  const init=await snap();await touch('touchStart',a);await sleep(80);noMove(init,await snap());await touch('touchMove',{x:a.x+dx,y:a.y});const first=await snap();await sleep(280);const last=await snap(),dt=last.t-first.t;assert.ok(dt>0);const speed=(last.x-first.x)/dt;assert.ok(Math.abs(speed-last.baseSpeed*fraction)<.1,JSON.stringify({w,h,dx,speed,expected:last.baseSpeed*fraction}));report.measurements.push({size:[w,h],deflection:dx,speed,expected:last.baseSpeed*fraction});await touch('touchEnd');const stop=await snap();await sleep(90);noMove(stop,await snap());assert.equal((await snap()).stickHidden,true);
 }
 const layout=await page.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth,boardBottom:document.getElementById('gameCanvas').getBoundingClientRect().bottom}));assert.ok(layout.scroll<=w);assert.ok(layout.boardBottom<=h);await shot(`play-${w}x${h}`);
}
report.checks.push('real touch at four viewports: half/full joystick deflection = 25%/50% of old maximum; first touch stationary; immediate release stop');
await page.evaluate(()=>{Object.assign(__pw.engine.p,{x:240,tx:240,y:520,ty:520,inv:999});});await page.keyboard.down('ArrowUp');const k0=await snap();await sleep(240);const k1=await snap();assert.ok(Math.abs((k0.y-k1.y)/(k1.t-k0.t)-k1.baseSpeed*.5)<.1);await page.keyboard.up('ArrowUp');const k2=await snap();await sleep(90);noMove(k2,await snap());report.checks.push('keyboard speed reduced by 50%, no drift on keyup');
await page.click('#pauseButton');const saved=await snap();await page.reload({waitUntil:'networkidle0'});await page.waitForFunction(()=>!!window.__pw);await page.click('#continueButton');await page.waitForFunction(()=>__pw.engine.phase==='playing');noMove(saved,await snap());await page.click('#pauseButton');await page.click('[data-action="settings"]');await shot('settings');await page.click('#dialogClose');await page.click('[data-action="resume"]');await page.waitForFunction(()=>__pw.engine.phase==='playing');report.checks.push('saved sortie and pause/settings/resume maintain aircraft position');
await page.evaluate(()=>{__pw.engine.p.inv=0;__pw.engine.p.shield=0;__pw.engine.p.hp=1;__pw.engine.hit();});await page.waitForFunction(()=>__pw.modal==='result');await shot('result');await page.click('[data-action="retry"]');await page.waitForFunction(()=>__pw.engine.phase==='playing');await page.click('#pauseButton');await page.click('[data-action="menu"]');await shot('menu');report.checks.push('defeat/reward/retry/menu');
report.metrics=await page.evaluate(()=>__pw.metrics());assert.equal(report.metrics.errorCount,0);assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.pass=true;console.log('SPEED BROWSER PASS',JSON.stringify(report));
}catch(e){report.failure=String(e);await shot('failure').catch(()=>{});throw e;}finally{await fs.writeFile(new URL(tag+'-browser-report.json',out),JSON.stringify(report,null,2));await browser.close();}
