import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const root='<repo-root>',dir=root+'/tests/mini-kart-3d',out=dir+'/screenshots';
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,protocolTimeout:150000,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage(),errors=[],metrics=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.setViewport({width:1280,height:768,deviceScaleFactor:1});
await page.evaluateOnNewDocument(()=>{try{localStorage.setItem('mk_save',JSON.stringify({version:1,coins:0,owned:['breeze'],car:'breeze',course:2,mode:'race',sound:false,assist:true,quality:'high',camera:'chase',records:{},wins:0}));}catch{}});
const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
try{
 await page.goto('http://127.0.0.1:18190/mini-kart/?test=1',{waitUntil:'domcontentloaded',timeout:60000});await page.waitForFunction(()=>window.__mk&&document.getElementById('loading').hidden,{timeout:90000});
 await page.evaluate(()=>{document.body.classList.add('cover-art');window.dispatchEvent(new Event('resize'));});await settle();
 const large=await page.screenshot({path:out+'/cover-full.png'});
 const image=await page.evaluate(async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const canvas=document.createElement('canvas');canvas.width=800;canvas.height=480;canvas.getContext('2d').drawImage(img,0,0,800,480);return canvas.toDataURL('image/png').split(',')[1];},Buffer.from(large).toString('base64'));
 fs.writeFileSync(root+'/titles/mini-kart/cover.png',Buffer.from(image,'base64'));
 await page.evaluate(()=>{document.body.classList.remove('cover-art');window.dispatchEvent(new Event('resize'));});
 for(const course of [2,0,1]){
  await page.click('#startBtn');await page.evaluate(()=>window.__mk.advance(7,{steer:0,drift:true,boost:true}));await settle();await page.screenshot({path:out+'/final-high-'+course+'.png'});metrics.push({course,...await page.evaluate(()=>window.__mk.metrics())});console.log('FINAL HIGH '+course+' '+JSON.stringify(metrics.at(-1)));
  await page.click('#pauseBtn');await page.click('#backMenuBtn');await page.click('#nextCourse');
 }
 fs.writeFileSync(dir+'/final-visual-report.json',JSON.stringify({at:new Date().toISOString(),renderer:'SwiftShader software WebGL 2',errors,metrics,cover:'titles/mini-kart/cover.png',passed:errors.length===0},null,2));if(errors.length)throw Error(JSON.stringify(errors));
}catch(e){console.error(e);fs.writeFileSync(dir+'/final-visual-error.json',JSON.stringify({errors,failure:String(e.stack||e)}));process.exitCode=1;}
finally{await browser.close();}