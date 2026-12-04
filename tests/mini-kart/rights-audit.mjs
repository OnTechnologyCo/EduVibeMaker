// 신규 게임 파일 목록/해시 검사. 법률 판단이나 프로젝트 전체 권리 감사가 아니다.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const here=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(here,'../../titles/mini-kart');
const expected=['CREDITS.txt','core.mjs','cover.png','game.json','game.mjs','icon.svg','index.html','render.mjs','style.css'].sort();
const actual=fs.readdirSync(root).filter(x=>x!=='RIGHTS_MANIFEST.json').sort();assert.deepEqual(actual,expected,'미검토 파일 반입 여부 확인');
const files=actual.map(file=>{const b=fs.readFileSync(path.join(root,file));return {path:file,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex'),provenance:file==='cover.png'?'Screenshot of this independently implemented game':'Independently authored for this project with AI assistance',externalSourceUsed:false,externalLicense:null};});
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');assert(html.includes("connect-src 'none'"));
for(const file of actual.filter(x=>/\.(mjs|css|html|svg)$/.test(x))){const text=fs.readFileSync(path.join(root,file),'utf8').replaceAll('http://www.w3.org/2000/svg','');assert(!/https?:\/\//i.test(text),'외부 URL: '+file);assert(!/\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/.test(text),'외부 통신 코드: '+file);}
const png=fs.readFileSync(path.join(root,'cover.png'));assert.equal(png.readUInt32BE(16),800);assert.equal(png.readUInt32BE(20),480);
const manifestPath=path.join(root,'RIGHTS_MANIFEST.json');
if(process.argv.includes('--refresh')){
 const manifest={schemaVersion:1,gameId:'mini-kart',gameVersion:'1.0.0',reviewedAt:new Date().toISOString(),scope:'Only the files in titles/mini-kart; excludes existing games, portal and runtime',aiAssisted:true,bundledThirdPartyMaterials:[],externalRuntimeDependencies:[],fonts:'System fonts only; no font files bundled',audio:'WebAudio synthesis; no audio files bundled',licenseGrant:'No new public license is granted by this manifest; existing owner rights are not waived',legalClearance:false,unreviewed:['Trademark availability of the new name','Patent, publicity and jurisdiction-specific legal clearance','Copyright/rights status of other existing games'],hashExclusion:'This manifest itself is excluded to avoid a self-referential hash',files};
 fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n','utf8');
}
const m=JSON.parse(fs.readFileSync(manifestPath,'utf8'));assert.deepEqual(m.files,files,'제작 기록 해시 불일치');
const result={checkedAt:new Date().toISOString(),passed:true,filesChecked:files.length,totalBytes:files.reduce((s,f)=>s+f.bytes,0),externalRuntimeUrls:0,thirdPartyBundles:0,cover:[800,480],legalClearance:false};
fs.writeFileSync(path.join(here,'rights-audit.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
