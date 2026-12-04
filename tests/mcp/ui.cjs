'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert/strict');
const puppeteer=require('puppeteer-core');
const {createStudio}=require('../../lib/studio'),{passwordHash}=require('../../lib/admin-common');
const repo=path.resolve(__dirname,'../..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-mcp-ui-'));
const port=19391,url=`http://127.0.0.1:${port}`;let browser;
for(const d of ['admin','ui'])fs.cpSync(path.join(repo,d),path.join(root,d),{recursive:true});
fs.mkdirSync(path.join(root,'data'));fs.writeFileSync(path.join(root,'data/admin.json'),JSON.stringify({salt:'fixture',password:passwordHash('fixture-password-123','fixture')}));
const cfg={version:1,siteName:'Fixture',products:[]};const platform={overview:()=>({hash:'fixture',config:cfg,counts:{members:1,guests:0,testOrders:0},members:[{id:'test',displayName:'테스트 회원',disabled:false}]})};
const studio=createStudio({root,port,portalPort:19390,platform});
studio.setMcp({status:()=>({enabled:true,url:'https://example.com/mcp',publicReady:true,message:'연결 준비됨',clients:[],tools:10}),diagnostics:()=>[{time:'2026-11-16T00:00:00.000Z',stage:'client_registration',status:400,reason:'callback_invalid'}]});
(async()=>{try{
 await new Promise(r=>studio.server.listen(port,'127.0.0.1',r));browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox']});
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url,{waitUntil:'networkidle0'});await page.type('#password','fixture-password-123');await page.click('#loginForm button');await page.waitForSelector('#content:not([hidden])');await page.waitForFunction(()=>document.querySelector('#mcpUrl').value==='https://example.com/mcp');
 assert.ok(await page.$eval('#oauthDiagnostics',e=>e.textContent.includes('client_registration')&&e.textContent.includes('callback_invalid')));await page.$eval('#oauthDiagnostics',e=>e.closest('details').open=true);
 const checks=[];for(const [width,height]of [[360,640],[390,844],[1280,800]]){await page.setViewport({width,height});await new Promise(r=>setTimeout(r,150));const layout=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,legacy:!!document.querySelector('#provider'),mcp:document.querySelector('#mcpUrl').value}));assert.ok(layout.scrollWidth<=width,JSON.stringify(layout));checks.push({width,height,...layout});}
 const shot=path.join(os.tmpdir(),'arcade-mcp-admin.jpg');await page.screenshot({path:shot,type:'jpeg',quality:65,fullPage:true});assert.equal(errors.length,0,errors.join('\n'));console.log(JSON.stringify({result:'PASS',checks,pageErrors:errors,screenshot:shot}));
}finally{if(browser)await browser.close();studio.close();fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
