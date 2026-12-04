import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const source='<repo-root>',install='C:/Users/<user>/AppData/Local/BillionArcade',dir=path.join(source,'tests/point-wing-joystick'),game=path.join(source,'titles/point-wing');
const json=async p=>JSON.parse((await fs.readFile(p,'utf8')).replace(/^\uFEFF/,''));const hash=async p=>crypto.createHash('sha256').update(await fs.readFile(p)).digest('hex');
const unit=await json(path.join(dir,'unit-report.json')),browser=await json(path.join(dir,'dev-browser-report.json')),smoke=await json(path.join(source,'tests/point-wing/smoke-report.json')),qa=await json(path.join(source,'tests/point-wing/qa-report.json'));
assert.ok(unit.pass&&browser.pass&&!smoke.failure&&qa.pass);assert.equal(browser.errors.length+smoke.errors.length+qa.errors.length,0);
const baseline=await json(path.join(dir,'baseline.json')),changed=['input.mjs','app.mjs','style.css','index.html','game.json','CREDITS.txt','RIGHTS_MANIFEST.json'],report={version:'1.0.1',existingChecked:0,unexpectedChanges:[],unitSamples:unit.samples};
for(const [root,map] of Object.entries(baseline.hashes))for(const [rel,expected] of Object.entries(map)){const allowed=root.replaceAll('\\','/')===source&&rel.startsWith('titles\\point-wing\\')&&changed.includes(path.basename(rel));if(allowed)continue;report.existingChecked++;if(await hash(path.join(root,rel))!==expected)report.unexpectedChanges.push({root,rel});}
assert.deepEqual(report.unexpectedChanges,[],'Concurrent/unrelated changes detected');
const meta=await json(path.join(game,'game.json'));assert.equal(meta.version,'1.0.1');assert.equal(meta.hidden,false);const manifest=await json(path.join(game,'RIGHTS_MANIFEST.json'));manifest.gameVersion=meta.version;manifest.generatedAt=new Date().toISOString();manifest.scope='point-wing 1.0.1 exact bundled files; relative joystick update';
for(const f of manifest.files){const p=path.join(game,f.path);f.sha256=await hash(p);f.bytes=(await fs.stat(p)).size;if(changed.includes(f.path))f.modifications='1.0.1: independently authored relative floating joystick, lifecycle stop, visual controls or associated interface/metadata updates; no third-party assets introduced.';}
assert.equal((await fs.readdir(game)).length,manifest.files.length+1);await fs.writeFile(path.join(game,'RIGHTS_MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');report.files=manifest.files.length+1;report.backup=baseline.backup;report.pass=true;await fs.writeFile(path.join(dir,'release-report.json'),JSON.stringify(report,null,2));console.log('RELEASE PASS',JSON.stringify(report));
