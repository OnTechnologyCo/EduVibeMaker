import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const dir='<repo-root>/tests/mini-kart-3d',out=dir+'/screenshots';
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,protocolTimeout:180000,args:process.env.SOFTWARE?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]});
const page=await browser.newPage(),errors=[];page.on('pageerror',e=>{errors.push(String(e));console.log('ERROR '+e)});page.on('console',m=>{if(m.type()==='error'&&errors.length<10){errors.push(m.text());console.log('ERROR '+m.text())}});
await page.setViewport({width:1280,height:800,deviceScaleFactor:1});
await page.evaluateOnNewDocument(()=>{try{if(!localStorage.getItem('mk_save'))localStorage.setItem('mk_save',JSON.stringify({version:1,coins:500,owned:['breeze','flare','comet'],car:'breeze',course:0,mode:'race',sound:false,assist:true,quality:'high',camera:'chase',records:{},wins:0}));}catch{}});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
 await page.goto('http://127.0.0.1:18190/mini-kart/?test=1',{waitUntil:'networkidle0',timeout:90000});await page.waitForFunction(()=>window.__mk&&document.getElementById('loading').hidden,{timeout:90000});
 console.log('GPU '+await page.evaluate(()=>{const g=document.getElementById('world').getContext('webgl2'),e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER);}));
 await sleep(900);await page.screenshot({path:out+'/high-menu.png'});console.log('menu shot');
 const reports=[];
 for(let i=0;i<3;i++){
   await page.click('#startBtn');await page.evaluate(()=>window.__mk.advance(6));await sleep(2000);await page.screenshot({path:out+'/high-course-'+i+'.png'});
   reports.push(await page.evaluate(()=>window.__mk.metrics()));console.log('course '+i+' '+JSON.stringify(reports.at(-1)));
   await page.keyboard.press('Escape');await page.click('#backMenuBtn');if(i<2)await page.click('#nextCourse');
 }
 await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});await sleep(600);await page.screenshot({path:out+'/high-mobile-menu.png'});
 await page.click('#startBtn');await page.evaluate(()=>window.__mk.advance(5));await sleep(1500);await page.screenshot({path:out+'/high-mobile-race.png'});
 fs.writeFileSync(dir+'/visual-report.json',JSON.stringify({errors,reports},null,2));
}catch(e){console.log('FAIL '+e.stack);fs.writeFileSync(dir+'/visual-report.json',JSON.stringify({errors,failure:e.stack},null,2));}
finally{await browser.close();}