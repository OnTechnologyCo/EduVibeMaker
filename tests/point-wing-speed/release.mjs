import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const source='<repo-root>',dir=path.join(source,'tests/point-wing-speed'),game=path.join(source,'titles/point-wing');
const json=async p=>JSON.parse((await fs.readFile(p,'utf8')).replace(/^\uFEFF/,'')),hash=async p=>crypto.createHash('sha256').update(await fs.readFile(p)).digest('hex');
const unit=await json(path.join(dir,'unit-report.json')),browser=await json(path.join(dir,'dev-browser-report.json')),qa=await json(path.join(source,'tests/point-wing/qa-report.json'));assert.ok(unit.pass&&browser.pass&&qa.pass);assert.equal(browser.errors.length+qa.errors.length,0);
const baseline=await json(path.join(dir,'baseline.json')),changed=['input.mjs','app.mjs','index.html','game.json','CREDITS.txt','RIGHTS_MANIFEST.json'],report={version:'1.0.2',speedScale:.5,unchangedChecked:0,unexpectedChanges:[]};
for(const [root,map] of Object.entries(baseline.hashes))for(const [rel,expected] of Object.entries(map)){if(root.replaceAll('\\','/')===source&&rel.startsWith('titles\\point-wing\\')&&changed.includes(path.basename(rel)))continue;report.unchangedChecked++;if(await hash(path.join(root,rel))!==expected)report.unexpectedChanges.push({root,rel});}assert.deepEqual(report.unexpectedChanges,[]);
const meta=await json(path.join(game,'game.json'));assert.equal(meta.version,'1.0.2');meta.hidden=false;await fs.writeFile(path.join(game,'game.json'),JSON.stringify(meta,null,2)+'\n');const manifest=await json(path.join(game,'RIGHTS_MANIFEST.json'));manifest.gameVersion='1.0.2';manifest.generatedAt=new Date().toISOString();manifest.scope='point-wing 1.0.2 exact bundled files; input movement speed reduced to 50%';
for(const f of manifest.files){const file=path.join(game,f.path);f.sha256=await hash(file);f.bytes=(await fs.stat(file)).size;if(changed.includes(f.path))f.modifications=(f.modifications?f.modifications+' ':'')+'1.0.2: input-only movement speed scale or associated version/credits; no third-party assets introduced.';}
await fs.writeFile(path.join(game,'RIGHTS_MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');report.files=manifest.files.length+1;report.backup=baseline.backup;report.pass=true;await fs.writeFile(path.join(dir,'release-report.json'),JSON.stringify(report,null,2));console.log('RELEASE PASS',JSON.stringify(report));
