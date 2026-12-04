'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const puppeteer=require('puppeteer-core');
const {fixture}=require('./oauth-fixture.cjs');
test('real admin UI saves, cancels, restores, reports failures and preserves edits across translation',async t=>{
 const f=await fixture(t,{admin:true}),browser=await puppeteer.launch({executablePath:process.env.CHROME_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage(),errors=[];let writes=0;page.on('pageerror',error=>errors.push(error.message));page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/mcp/gemini'))writes++;});
  await page.goto(f.adminOrigin,{waitUntil:'networkidle0'});await page.type('#password','fixture-password');await page.click('#loginForm button');await page.waitForSelector('#geminiTools select');
  await page.$eval('#geminiSettings',e=>e.open=true);
  assert.equal(await page.$$eval('#geminiTools select',e=>e.length),f.mcp.geminiSettings().tools.length);
  assert.equal(await page.$eval('#geminiTools select[name="arcade_set_gemini_settings"]',e=>e.disabled),true);
  const status='#geminiTools select[name="arcade_status"]',publish='#geminiTools select[name="arcade_publish_project"]';
  await page.select(status,'false');assert.deepEqual(f.mcp.geminiSettings().geminiReadOnlyHints,{});await page.click('#geminiCancel');assert.equal(await page.$eval(status,e=>e.value),'default');assert.equal(writes,0);
  await page.select(status,'false');await page.select(publish,'true');assert.equal(await page.$eval(publish,e=>e.closest('.gemini-tool').querySelector('.gemini-warning').hidden),false);
  await page.click('#geminiSave');await page.waitForFunction(()=>document.querySelector('#geminiMessage').textContent.startsWith('저장했습니다.'));
  assert.deepEqual(f.mcp.geminiSettings().geminiReadOnlyHints,{arcade_status:false,arcade_publish_project:true});
  await page.click('#geminiDefaults');assert.equal(await page.$eval(status,e=>e.value),'default');assert.equal(f.mcp.geminiSettings().geminiReadOnlyHints.arcade_status,false);assert.equal(writes,1);
  await page.click('#geminiCancel');assert.equal(await page.$eval(status,e=>e.value),'false');assert.equal(writes,1);
  await page.click('#geminiDefaults');await page.click('#geminiSave');await page.waitForFunction(()=>document.querySelector('#geminiMessage').textContent.startsWith('저장했습니다.'));assert.deepEqual(f.mcp.geminiSettings().geminiReadOnlyHints,{});
  const file=path.join(f.root,'data/mcp-settings.json'),held=file+'.held';fs.renameSync(file,held);fs.mkdirSync(file);
  try{await page.select(status,'false');await page.click('#geminiSave');await page.waitForFunction(()=>document.querySelector('#geminiMessage').textContent.startsWith('저장하지 못했습니다.'));assert.deepEqual(f.mcp.geminiSettings().geminiReadOnlyHints,{});assert.equal(await page.$eval(status,e=>e.value),'false');}finally{fs.rmdirSync(file);fs.renameSync(held,file);}
  await page.click('#geminiCancel');
  const client=(await f.register()).value,access=(await f.exchange(client,await f.approve(client))).value.access_token,current=f.mcp.geminiSettings();
  const remote=await f.rpc(access,'tools/call',{name:'arcade_set_gemini_settings',arguments:{request_id:'browser-remote-change',expected_target_id:current.target_id,mode:'patch',read_only_hints:{arcade_list_games:false}}});assert.equal(remote.value.result.isError,false);
  await page.select(status,'false');await page.click('#geminiSave');await page.waitForFunction(()=>document.querySelector('#geminiMessage').textContent.startsWith('다른 경로에서 설정이 변경됐습니다.'));
  assert.deepEqual(f.mcp.geminiSettings().read_only_hints,{arcade_list_games:false});assert.equal(await page.$eval(status,e=>e.value),'false');
  await page.click('#geminiReload');await page.waitForFunction(()=>document.querySelector('#geminiMessage').textContent==='최신 설정을 읽었습니다.');assert.equal(await page.$eval(status,e=>e.value),'default');
  // Lose a response after the real HTTP save, then retry the exact pending request.
  const before=f.mcp.geminiSettings().revision;
  await page.evaluate(()=>{const original=window.fetch;let lost=false;window.fetch=async(...args)=>{const response=await original(...args);if(!lost&&args[0]==='/api/mcp/gemini'&&args[1]?.method==='POST'){lost=true;throw Error('Synthetic response loss');}return response;};});
  await page.select(status,'false');await page.click('#geminiSave');await page.waitForFunction(()=>document.querySelector('#geminiMessage').textContent.startsWith('저장 결과를 확인하지 못했습니다.'));assert.equal(f.mcp.geminiSettings().revision,before+1);
  await page.click('#geminiSave');await page.waitForFunction(()=>document.querySelector('#geminiMessage').textContent.startsWith('저장했습니다.'));assert.equal(f.mcp.geminiSettings().revision,before+1);
  assert.equal(await page.$eval('#geminiTools select[name="arcade_set_gemini_settings"]',e=>e.disabled),true);
  await page.select(publish,'true');await page.evaluate(()=>I18n.setLanguage('en'));
  assert.equal(await page.$eval(publish,e=>e.value),'true');assert.equal(await page.$eval('#geminiDefaults',e=>e.textContent),'Reset all to defaults');const untranslated=await page.$eval('#geminiSettings',e=>{const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),values=[];while(w.nextNode())if(/[가-힣]/.test(w.currentNode.textContent))values.push(w.currentNode.textContent);return values;});assert.deepEqual(untranslated,[]);
  const checks=[];for(const [width,height]of [[360,800],[390,844],[1280,900]]){await page.setViewport({width,height});const dimensions=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));assert.equal(dimensions.width,dimensions.scrollWidth);checks.push(dimensions);}
  const shot=path.join(os.tmpdir(),'arcade-gemini-tools-en.png');await (await page.$('#geminiSettings')).screenshot({path:shot});await page.evaluate(()=>I18n.setLanguage('ko'));assert.equal(await page.$eval(publish,e=>e.value),'true');
  await page.setViewport({width:390,height:844});await (await page.$('#geminiSettings')).screenshot({path:path.join(os.tmpdir(),'arcade-gemini-tools-ko.png')});
  assert.deepEqual(errors,[]);console.log(JSON.stringify({checks,writes,pageErrors:errors,screenshot:shot,scope:'Synthetic admin and local Chrome; no real Gemini account'}));
 }finally{await browser.close();}
});
