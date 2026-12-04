import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'node:url';
const testDir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(testDir,'../..');
const source=path.join(root,'titles/mini-factory'),installed='C:/Users/<user>/AppData/Local/BillionArcade/titles/mini-factory';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const manifest=JSON.parse(fs.readFileSync(path.join(source,'RIGHTS_MANIFEST.json'),'utf8'));
for(const item of manifest.files){assert.equal(sha(path.join(source,item.path)),item.sha256);assert.equal(sha(path.join(installed,item.path)),item.sha256);}
assert.equal(sha(path.join(source,'RIGHTS_MANIFEST.json')),sha(path.join(installed,'RIGHTS_MANIFEST.json')));
const base='http://127.0.0.1:18188',games=await (await fetch(base+'/api/games')).json();
const added=games.find(g=>g.id==='mini-factory');assert.equal(added?.title,'미니 팩토리');assert.equal(added.category,'전략');
for(const file of fs.readdirSync(source)){const r=await fetch(base+'/mini-factory/'+file);assert.equal(r.status,200,file);}
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const errors=[];
try{
 const page=await browser.newPage();await page.setViewport({width:1280,height:800});
 await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForSelector('a[href="/mini-factory/"]');
 const card=await page.$('a[href="/mini-factory/"]');await card.scrollIntoView();
 await page.waitForFunction(()=>{const img=document.querySelector('a[href="/mini-factory/"] img');return img&&img.complete&&img.naturalWidth>0;});
 await page.screenshot({path:path.join(testDir,'screenshots/deployed-hub.png')});
 await Promise.all([page.waitForNavigation({waitUntil:'networkidle0'}),card.click()]);assert.equal(page.url(),base+'/mini-factory/');
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.click('#campaign');await page.waitForFunction(()=>document.getElementById('board').width>0);
 const point=await page.evaluate(()=>window.__mf.cellCenter(2,2));await page.mouse.click(point.x,point.y);
 await page.evaluate(()=>window.__mf.advance(45));assert.equal(await page.$eval('#modalTitle',e=>e.textContent),'주문 납품 완료!');
 await page.screenshot({path:path.join(testDir,'screenshots/deployed-result.png')});assert.deepEqual(errors,[]);
 const report={ok:true,gameCount:games.length,cardAndCover:true,actualCardNavigation:true,firstOrderCompleted:true,matchingFiles:manifest.files.length+1,errors};
 fs.writeFileSync(path.join(testDir,'deployment-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
