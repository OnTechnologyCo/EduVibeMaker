import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const source='<repo-root>',install='C:/Users/<user>/AppData/Local/BillionArcade',dir=path.join(source,'tests/point-wing-joystick');
const json=async p=>JSON.parse((await fs.readFile(p,'utf8')).replace(/^\uFEFF/,''));const hash=async p=>crypto.createHash('sha256').update(await fs.readFile(p)).digest('hex');
const baseline=await json(path.join(dir,'baseline.json')),report={files:0,hashDifferences:[],otherFiles:0,otherDifferences:[],errors:[]};
for(const file of await fs.readdir(path.join(source,'titles/point-wing'))){report.files++;if(await hash(path.join(source,'titles/point-wing',file))!==await hash(path.join(install,'titles/point-wing',file)))report.hashDifferences.push(file);}
for(const [root,map] of Object.entries(baseline.hashes))for(const [rel,expected] of Object.entries(map)){if(rel.startsWith('titles\\point-wing\\'))continue;report.otherFiles++;if(await hash(path.join(root,rel))!==expected)report.otherDifferences.push({root,rel});}
const manifest=await json(path.join(install,'titles/point-wing/RIGHTS_MANIFEST.json'));for(const f of manifest.files)assert.equal(await hash(path.join(install,'titles/point-wing',f.path)),f.sha256);
const live=await (await fetch('http://127.0.0.1:18188/point-wing/game.json')).json();assert.equal(live.version,'1.0.1');assert.equal(live.hidden,false);const games=await (await fetch('http://127.0.0.1:18188/api/games')).json();assert.ok(games.some(g=>g.id==='point-wing'));report.gameVersion=live.version;report.installVersion=(await fs.readFile(path.join(install,'VERSION.txt'),'utf8')).trim();
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{const p=await browser.newPage();p.on('pageerror',e=>report.errors.push(String(e)));await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});await p.goto('http://127.0.0.1:18188/point-wing/',{waitUntil:'networkidle0'});assert.equal(await p.evaluate(()=>typeof window.__pw),'undefined');assert.ok(await p.$eval('.version',e=>e.textContent.includes('1.0.1')));await p.click('#campaignButton');await p.waitForFunction(()=>!document.getElementById('play').hidden&&document.getElementById('countdown').hidden);await p.click('#pauseButton');await p.waitForSelector('#dialog[open]');report.normalEntry=true;}finally{await browser.close();}
assert.deepEqual(report.hashDifferences,[]);assert.deepEqual(report.otherDifferences,[]);assert.deepEqual(report.errors,[]);report.pass=true;await fs.writeFile(path.join(dir,'deployment-report.json'),JSON.stringify(report,null,2));console.log('DEPLOYMENT VERIFIED',JSON.stringify(report));
