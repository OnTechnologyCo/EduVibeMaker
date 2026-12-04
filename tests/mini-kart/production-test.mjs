// 설치 서버에서 시간 가속 없이 실제 프레임·키보드로 완주한다. 사용자 Chrome 프로필은 사용하지 않는다.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const here=new URL('./',import.meta.url),base='http://127.0.0.1:18188',sleep=ms=>new Promise(r=>setTimeout(r,ms));
const report={startedAt:new Date().toISOString(),base,errors:[],externalRequests:[],passed:false};
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 assert.equal(await (await fetch(base+'/healthz')).text(),'ok');const games=await (await fetch(base+'/api/games')).json();assert(games.some(g=>g.id==='mini-kart'));report.portalGames=games.length;
 for(const file of ['','core.mjs','render.mjs','game.mjs','style.css','game.json','cover.png','icon.svg','CREDITS.txt','RIGHTS_MANIFEST.json'])assert.equal((await fetch(base+'/mini-kart/'+file)).status,200,file);
 const page=await browser.newPage();await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base+'/'))report.externalRequests.push(r.url())});
 await page.goto(base+'/mini-kart/',{waitUntil:'networkidle0'});await page.waitForFunction(()=>!!window.__mk);assert.equal(await page.evaluate(()=>typeof window.__mk.advance),'undefined');report.testHookDisabled=true;
 await page.screenshot({path:new URL('screenshots/production-menu.png',here).pathname.replace(/^\/([A-Za-z]:)/,'$1')});
 await page.click('#startBtn');await sleep(3600);await page.click('#pauseBtn');const paused=await page.evaluate(()=>window.__mk.snapshot().elapsed);await sleep(300);assert.equal(await page.evaluate(()=>window.__mk.snapshot().elapsed),paused);await page.click('#resumeBtn');
 const began=Date.now();await page.keyboard.down('ShiftLeft');await page.keyboard.down('Space');await sleep(6500);
 await page.screenshot({path:new URL('screenshots/production-race.png',here).pathname.replace(/^\/([A-Za-z]:)/,'$1')});
 await page.waitForFunction(()=>window.__mk.snapshot().view==='result',{timeout:120000});await page.keyboard.up('ShiftLeft');await page.keyboard.up('Space');
 report.wallSeconds=(Date.now()-began)/1000;report.result=await page.evaluate(()=>window.__mk.snapshot().result);report.metrics=await page.evaluate(()=>window.__mk.metrics());assert(report.result.time>35);assert(report.wallSeconds>35);assert((await page.evaluate(()=>window.__mk.snapshot().save.coins))>0);
 await page.screenshot({path:new URL('screenshots/production-result.png',here).pathname.replace(/^\/([A-Za-z]:)/,'$1')});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.externalRequests,[]);report.passed=true;
}catch(e){report.failure=String(e.stack||e);console.error(e)}finally{report.finishedAt=new Date().toISOString();fs.writeFileSync(new URL('production-results.json',here),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));await browser.close()}
if(!report.passed)process.exitCode=1;
