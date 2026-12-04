import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const dir='<repo-root>/tests/mini-kart-3d';
fs.mkdirSync(dir+'/screenshots',{recursive:true});
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage();const errors=[],warns=[],requests=[];
page.on('pageerror',e=>{errors.push(String(e));console.log('PAGEERROR '+e)});
page.on('console',m=>{if(m.type()==='error'&&errors.length<12){errors.push(m.text());console.log('CONSOLE '+m.text())}if(m.type()==='warn'&&warns.length<8)warns.push(m.text())});
page.on('requestfailed',r=>console.log('FAILED '+r.url()+' '+r.failure()?.errorText));
page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1:18190'))requests.push(r.url());});
await page.setViewport({width:1280,height:800,deviceScaleFactor:1});
await page.evaluateOnNewDocument(()=>{try{if(!localStorage.getItem('mk_save'))localStorage.setItem('mk_save',JSON.stringify({version:1,coins:0,owned:['breeze'],car:'breeze',course:0,mode:'race',sound:false,assist:true,quality:'low',camera:'chase',records:{},wins:0}));}catch{}});
try{
 await page.goto('http://127.0.0.1:18190/mini-kart/?test=1',{waitUntil:'networkidle0',timeout:60000});
 await page.waitForFunction(()=>window.__mk&&document.getElementById('loading').hidden,{timeout:60000});
 await new Promise(r=>setTimeout(r,500));
 await page.screenshot({path:dir+'/screenshots/initial-menu.png'});
 console.log('MENU '+JSON.stringify(await page.evaluate(()=>({state:window.__mk.snapshot(),metrics:window.__mk.metrics()}))));
 await page.click('#startBtn');await page.evaluate(()=>window.__mk.advance(4.3));await new Promise(r=>setTimeout(r,900));
 await page.screenshot({path:dir+'/screenshots/initial-race.png'});
 console.log('RACE '+JSON.stringify(await page.evaluate(()=>({state:window.__mk.snapshot(),metrics:window.__mk.metrics()}))));
 await page.evaluate(()=>window.__mk.advance(7,{steer:0,drift:true,boost:true}));await new Promise(r=>setTimeout(r,500));await page.screenshot({path:dir+'/screenshots/initial-drive.png'});
}catch(e){console.log('FAIL '+e.stack);await page.screenshot({path:dir+'/screenshots/initial-fail.png'}).catch(()=>{});}
finally{fs.writeFileSync(dir+'/initial-report.json',JSON.stringify({errors,warns,externalRequests:requests},null,2));console.log(JSON.stringify({errors,warns,externalRequests:requests}));await browser.close();}