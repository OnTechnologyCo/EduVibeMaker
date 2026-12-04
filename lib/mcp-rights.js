'use strict';
const ws=require('./game-workspace');
const {hash}=require('./admin-common');
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
function parseRights(text,model=false){
 let r;try{r=JSON.parse(text);}catch{fail('RIGHTS_REQUIRED','rights_json must contain a rights record');}
 if(!r||typeof r!=='object'||Array.isArray(r)||Buffer.byteLength(text)>16000)fail('RIGHTS_REQUIRED','Rights record must be an object, at most 16KB');
 for(const k of ['method','author','source_url','version','acquired_at','license','changes','credits'])if(typeof r[k]!=='string'||!r[k].trim())fail('RIGHTS_REQUIRED','Rights field required: '+k);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(r.acquired_at))fail('RIGHTS_REQUIRED','acquired_at: YYYY-MM-DD');
 for(const k of ['commercial_use','modification','redistribution'])if(r[k]!==true)fail('RIGHTS_REQUIRED','Review and explicitly confirm '+k+'; this is a client declaration, not server legal clearance');
 if(!Array.isArray(r.license_files)||!r.license_files.length||r.license_files.length>20)fail('RIGHTS_REQUIRED','Include local LICENSE/NOTICE text paths');
 for(const p of r.license_files)ws.safePath(p);
 if(r.generated){for(const k of ['tool','prompt','references','terms'])if(typeof r.generated[k]!=='string'||!r.generated[k].trim())fail('RIGHTS_REQUIRED','Generated models need tool, actual prompt, references and terms');}
 return {...r,review_status:'client-declared; no automatic legal clearance',model:!!model};
}
function credits(c,original){const lines=Object.entries(c.rightsRecords||{}).map(([p,r])=>p+'\n'+r.credits+'\nSource: '+r.source_url+'\nLicense: '+r.license+'; notices: '+r.license_files.join(', '));return lines.length?String(original||'')+'\n\nMCP ASSET ADDITIONS (original notices retained)\n'+lines.join('\n\n')+'\n':original;}
function checkNotices(c,r){for(const p of r.license_files)if(!Object.hasOwn(c.files,p)&&!Object.hasOwn(c.rightsNotices||{},p)&&!Object.hasOwn(c.assets||{},p)&&!(c.source?.files||[]).some(f=>f.path===p))fail('RIGHTS_REQUIRED','Missing local license/notice: '+p);}
function record(c,a){
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(a.request_id||''))fail('INVALID_REQUEST','request_id required');
 const signature=hash(JSON.stringify([a.entries_json||'[]',a.notices_json||'[]']));const old=c.rightsReceipts?.[a.request_id];if(old){if(old.signature!==signature)fail('REQUEST_CONFLICT','Rights request content changed');return old;}
 let entries,notices;try{entries=JSON.parse(a.entries_json||'[]');notices=JSON.parse(a.notices_json||'[]');}catch{fail('RIGHTS_REQUIRED','entries_json/notices_json must be JSON arrays');}
 if(!Array.isArray(entries)||!Array.isArray(notices)||entries.length>80||notices.length>20||!entries.length&&!notices.length)fail('RIGHTS_REQUIRED','Provide 1..80 records or 1..20 notices');
 c.rightsNotices||={};c.rightsRecords||={};const names=[...Object.keys(c.files),...Object.keys(c.assets||{}),...(c.source?.files||[]).map(f=>f.path),...Object.keys(c.rightsNotices)];
 for(const n of notices){ws.safePath(n.path);if(!/^ASSET_NOTICES\/[A-Za-z0-9][A-Za-z0-9_.-]*\.txt$/.test(n.path)||typeof n.content!=='string'||!n.content.trim()||Buffer.byteLength(n.content)>65536)fail('RIGHTS_REQUIRED','Notices: new ASSET_NOTICES/name.txt, at most 64KiB');if(names.some(p=>p.toLowerCase()===n.path.toLowerCase()||p.toLowerCase().startsWith(n.path.toLowerCase()+'/')||n.path.toLowerCase().startsWith(p.toLowerCase()+'/')))fail('PATH_EXISTS','Notice path already exists');names.push(n.path);c.rightsNotices[n.path]=n.content;}
 for(const e of entries){ws.safePath(e.path);if((c.source?.files||[]).some(f=>f.path===e.path)||c.rightsRecords[e.path])fail('RIGHTS_REQUIRED','Original or existing rights records are append-only; use a versioned asset path');if(!Object.hasOwn(c.files,e.path)&&!Object.hasOwn(c.assets||{},e.path))fail('RIGHTS_REQUIRED','Record an existing newly authored/imported file');const r=parseRights(JSON.stringify(e));checkNotices(c,r);c.rightsRecords[e.path]=r;}
 if(Buffer.byteLength(JSON.stringify([c.rightsRecords,c.rightsNotices]))>400000)fail('TOO_LARGE','Rights additions budget 400KB');
 return {signature,request_id:a.request_id,project_id:c.id,status:'recorded',revision:c.revision+1};
}
module.exports={parseRights,checkNotices,credits,record};
