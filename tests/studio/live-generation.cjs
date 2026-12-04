// A real CLI -> artifact -> playable preview check, in a disposable workspace. Nothing is published.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict');
const { createStudio } = require('../../lib/studio');
const puppeteer = require('puppeteer-core');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-live-test-'));
const port = 19493, origin = `http://127.0.0.1:${port}`; let studio, cookie = '', browser;
async function api(url, value) {
  const response = await fetch(origin + url, { method: value ? 'POST' : 'GET', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1', Cookie: cookie }, ...(value ? { body: JSON.stringify(value) } : {}) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error); return { data, response };
}
(async()=>{
  try{
    for(const d of ['admin','hub']) fs.cpSync(path.join(repo,d),path.join(root,d),{recursive:true});
    for(const f of ['GAME_DEV_GUIDE.md','LICENSING_POLICY.md','MANUAL.html']) fs.copyFileSync(path.join(repo,f),path.join(root,f));
    studio=createStudio({root,port,portalPort:18192});await new Promise(r=>studio.server.listen(port,'127.0.0.1',r));
    const login=await api('/api/setup',{code:fs.readFileSync(path.join(root,'data/admin-setup.txt'),'utf8'),password:'temporary-test-password-123'});cookie=login.response.headers.get('set-cookie').split(';')[0];
    let c=(await api('/api/conversations',{kind:'game',gameId:'studio-test-only',provider:'claude'})).data;
    await api(`/api/conversations/${c.id}/messages`,{provider:'claude',message:'통합 검증용의 작은 3x3 숫자 순서 보드게임 초안을 만들어 주세요. 1부터 9까지 순서대로 누르면 성공, 틀리면 다시 시도. 시작 버튼, 홈, 소리, 일시정지, 최고 기록, 다시하기 포함. 아주 간결한 HTML 한 파일로 하고 cover.svg와 game.json도 작성하세요. 외부 자료 없이 코드로만 그려 주세요. 아직 실제 테스트하지 않았다고 설명하세요. 버튼에 명확한 한국어 텍스트를 넣으세요.'});
    for(let i=0;i<180;i++){await new Promise(r=>setTimeout(r,1000));c=(await api('/api/conversations/'+c.id)).data;if(c.job.status!=='running')break;}
    assert.equal(c.job.status,'done',c.job.error);assert(c.files.some(f=>f.path==='index.html'));
    browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});const page=await browser.newPage();
    await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`${origin}/preview/${c.id}/${c.previewToken}/index.html`,{waitUntil:'networkidle0'});
    const title=await page.title();assert(await page.$('button'));
    const buttons=await page.$$('button');let started=false;for(const b of buttons){if(/시작/.test(await b.evaluate(e=>e.textContent))){await b.click();started=true;break;}}
    assert(started,'start button');await new Promise(r=>setTimeout(r,300));
    await page.screenshot({path:path.join(__dirname,'shots/live-generated-preview.png')});
    assert.equal(errors.length,0,errors.join('\n'));
    const report={at:new Date().toISOString(),provider:'claude',status:c.job.status,title,files:c.files,playStart:started,browserErrors:errors,published:false};
    fs.writeFileSync(path.join(__dirname,'live-generation-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  }finally{if(browser)await browser.close();if(studio)await studio.close();fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
