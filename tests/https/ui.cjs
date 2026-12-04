'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert/strict'),puppeteer=require('puppeteer-core');
const {createHttpsManager}=require('../../lib/https-manager'),{createStudio}=require('../../lib/studio'),{passwordHash}=require('../../lib/admin-common');
const repo=path.resolve(__dirname,'../..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-https-ui-')),port=19491,url='http://127.0.0.1:'+port;
for(const d of ['admin','ui'])fs.cpSync(path.join(repo,d),path.join(root,d),{recursive:true});fs.mkdirSync(path.join(root,'data'));
fs.writeFileSync(path.join(root,'data/admin.json'),JSON.stringify({salt:'fixture',password:passwordHash('fixture-password-123','fixture')}));
const manager=createHttpsManager({root,gamePort:19490,accountPort:19493,adminPort:port}),studio=createStudio({root,port,portalPort:19490,httpsManager:manager});let browser;
(async()=>{try{
 await new Promise(r=>studio.server.listen(port,'127.0.0.1',r));browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox']});
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url+'/https.html',{waitUntil:'networkidle0'});
 await page.type('#password','fixture-password-123');await page.click('#loginForm button');await page.waitForSelector('#content:not([hidden])');
 const checks=[];for(const width of [360,390,1280]){await page.setViewport({width,height:800});const size=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(size<=width,'overflow '+size+'/'+width);checks.push({width,scrollWidth:size});}
 await page.select('#mode','letsencrypt');assert.ok((await page.$eval('#modeHelp',e=>e.textContent)).includes('공인 인증서'));
 await page.type('#hosts','192.168.1.5');await page.click('#settingsForm button.primary');await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('공인 IP'));assert.equal(manager.snapshot().mode,'local');
 await page.select('#mode','local');await page.click('#settingsForm button.primary');await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('저장했습니다'));assert.deepEqual(manager.snapshot().hosts,['192.168.1.5']);assert.equal(manager.snapshot().enabled,false);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({result:'PASS',checks,login:true,invalidPublicHostRejected:true,saved:true,pageErrors:errors}));
}finally{if(browser)await browser.close();await manager.close();studio.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});}})().catch(e=>{console.error(e);process.exitCode=1;});
