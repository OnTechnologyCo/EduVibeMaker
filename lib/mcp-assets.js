'use strict';
// 업로드는 비공개 임시 영역에 보관하고 프로젝트 JSON 교체가 유일한 커밋 지점이다.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawnSync}=require('child_process');
const {atomic,hash,readJSON}=require('./admin-common'),ws=require('./game-workspace'),rights=require('./mcp-rights');
const LIMITS={file_bytes:8*1024*1024,edge:4096,pixels:16000000,images_bytes:64*1024*1024,package_bytes:64*1024*1024,files:2000,chunk_bytes:192*1024,active_per_client:4,active_global:16,temp_bytes:128*1024*1024,expires_hours:24};
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
function assetPath(p){try{ws.safePath(p);}catch{fail('INVALID_PATH','올바른 assets 상대경로를 사용하세요.');}if(!/^assets\/.+\.(png|jpe?g|webp|glb)$/.test(p))fail('INVALID_PATH','assets/ 아래 png/jpg/jpeg/webp/glb 확장자만 허용합니다.');return p;}
function safeDir(base,parts=[]){let p=base;if(fs.existsSync(p)&&fs.lstatSync(p).isSymbolicLink())fail('INVALID_PATH','링크 경로는 허용하지 않습니다.');for(const s of parts){p=path.join(p,s);if(fs.existsSync(p)&&fs.lstatSync(p).isSymbolicLink())fail('INVALID_PATH','링크 경로는 허용하지 않습니다.');fs.mkdirSync(p,{recursive:true});}return p;}
function createAssets({root,load,save,pending,checkRevision}){
 const base=safeDir(root,['data','mcp-assets']),uploads=safeDir(base,['uploads']),blobs=safeDir(base,['blobs']);
 const records=()=>fs.readdirSync(uploads).filter(n=>UUID.test(n)).map(n=>{safeDir(uploads,[n]);return readJSON(path.join(uploads,n,'upload.json'));});
 const persist=u=>atomic(path.join(uploads,u.id,'upload.json'),JSON.stringify(u));
 function clean(){for(const u of records())if(u.expires<Date.now()){const c=load(u.project_id);if(!c.assetReceipts?.[u.id])fs.rmSync(path.join(uploads,u.id),{recursive:true,force:true});}}
 function get(a,owner){if(!UUID.test(a.upload_id||''))fail('NOT_FOUND','업로드를 찾을 수 없습니다.');const f=path.join(uploads,a.upload_id,'upload.json');if(!fs.existsSync(f))fail('UPLOAD_EXPIRED','업로드가 없거나 24시간 보존기간이 지났습니다. 프로젝트 파일/해시를 확인하세요.');safeDir(uploads,[a.upload_id]);const u=readJSON(f);if(u.owner!==owner)fail('NOT_FOUND','업로드를 찾을 수 없습니다.');return u;}
 function read(c,p){const a=c.assets?.[p];if(!a)return null;const d=safeDir(blobs,[c.id]);const f=path.join(d,a.sha256);if(fs.lstatSync(f).isSymbolicLink())fail('INVALID_PATH','링크 파일은 허용하지 않습니다.');const b=fs.readFileSync(f);if(hash(b)!==a.sha256)fail('HASH_MISMATCH','프로젝트 리소스 무결성 오류');return b;}
 function budget(c,newAsset){const entries=new Map((c.source?.files||[]).map(f=>[f.path,f.bytes]));for(const [p,v]of Object.entries(c.files))entries.set(p,Buffer.byteLength(v));for(const [p,a]of Object.entries(c.assets||{}))entries.set(p,a.bytes);for(const [p,v]of Object.entries(c.rightsNotices||{}))entries.set(p,Buffer.byteLength(v));if(newAsset)entries.set(newAsset.path,newAsset.bytes);if(entries.size>LIMITS.files||[...entries.values()].reduce((s,b)=>s+b,0)>LIMITS.package_bytes)fail('TOO_LARGE','전체 프로젝트 한도: 64MiB/2000개. 기존 파일은 자동 삭제하지 않습니다.');}
 function result(u,c){const receipt=c.assetReceipts?.[u.id];return receipt||{upload_id:u.id,project_id:u.project_id,path:u.path,status:u.aborted?'aborted':'uploading',chunk_size_bytes:LIMITS.chunk_bytes,expires_at:new Date(u.expires).toISOString(),received_chunks:Object.keys(u.chunks).map(Number),missing_chunks:Array.from({length:Math.ceil(u.size_bytes/LIMITS.chunk_bytes)},(_,i)=>i).filter(i=>!u.chunks[i])};}
 function call(a,owner){
  if(!owner)fail('UNAUTHORIZED','인증 주체가 필요합니다.');clean();
  if(a.action==='begin'){
   const c=load(a.project_id);assetPath(a.path);
   if(!Number.isInteger(a.size_bytes)||a.size_bytes<1||a.size_bytes>LIMITS.file_bytes)fail('TOO_LARGE','리소스 최대 8MiB');
   const mime={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',glb:'model/gltf-binary'}[a.path.split('.').pop()];
   if(a.mime_type!==mime||!/^[a-f0-9]{64}$/.test(a.sha256||''))fail('INVALID_IMAGE','MIME/확장자/SHA-256을 확인하세요.');
   if(!/^[A-Za-z0-9_-]{1,100}$/.test(a.request_id||''))fail('INVALID_REQUEST','request_id는 영문/숫자/_/- 1~100자입니다.');
   if(typeof a.provenance!=='string'||a.provenance.length<10||a.provenance.length>4000)fail('PROVENANCE_REQUIRED','provenance에 제작 도구·출처·프롬프트 기록 위치·이용조건·필요 고지를 기록하세요.');
   const model=a.mime_type==='model/gltf-binary';let modelRights;if(model)modelRights=rights.parseRights(a.rights_json,true);
   const signature=hash(JSON.stringify([a.project_id,a.path,a.mime_type,a.size_bytes,a.sha256,a.provenance,...(a.rights_json?[a.rights_json]:[])]));
   const receipt=Object.values(c.assetReceipts||{}).find(r=>r.owner===owner&&r.request_id===a.request_id);
   if(receipt){if(receipt.signature!==signature)fail('REQUEST_CONFLICT','같은 request_id의 내용이 다릅니다.');return receipt;}
   const list=records(),old=list.find(u=>u.owner===owner&&u.project_id===a.project_id&&u.request_id===a.request_id);
   if(old){if(old.signature!==signature)fail('REQUEST_CONFLICT','같은 request_id의 내용이 다릅니다.');return result(old,c);}
   pending(c);if(model)checkRevision(c,a.expected_revision);const active=list.filter(u=>!u.aborted&&!load(u.project_id).assetReceipts?.[u.id]);
   if(active.length>=LIMITS.active_global||active.filter(u=>u.owner===owner).length>=LIMITS.active_per_client||active.reduce((s,u)=>s+u.size_bytes,0)+a.size_bytes>LIMITS.temp_bytes)fail('UPLOAD_LIMIT','임시 업로드 한도 초과. 완료하거나 abort 하세요.');
   const names=[...Object.keys(c.files),...Object.keys(c.assets||{}),...Object.keys(c.rightsNotices||{}),...(c.source?.files||[]).map(f=>f.path)];
   if(names.some(n=>n.toLowerCase()===a.path.toLowerCase()||n.toLowerCase().startsWith(a.path.toLowerCase()+'/')||a.path.toLowerCase().startsWith(n.toLowerCase()+'/')))fail('PATH_EXISTS','기존 파일 교체는 지원하지 않습니다. 새 경로를 사용하세요.');
   budget(c,{path:a.path,bytes:a.size_bytes});const u={...a,id:crypto.randomUUID(),owner,signature,expires:Date.now()+86400000,chunks:{}};safeDir(uploads,[u.id]);persist(u);return result(u,c);
  }
  const u=get(a,owner),c=load(u.project_id),receipt=c.assetReceipts?.[u.id];if(receipt)return receipt;
  if(u.expires<Date.now())fail('UPLOAD_EXPIRED','업로드가 만료되었습니다.');
  if(a.action==='status')return result(u,c);
  if(a.action==='abort'){u.aborted=true;for(const n of fs.readdirSync(path.join(uploads,u.id)))if(/^\d+\.chunk$/.test(n))fs.unlinkSync(path.join(uploads,u.id,n));u.chunks={};persist(u);return result(u,c);}
  if(u.aborted)fail('UPLOAD_ABORTED','취소된 업로드입니다. 새 request_id를 사용하세요.');
  if(a.action==='chunk'){
   const n=a.chunk_index,total=Math.ceil(u.size_bytes/LIMITS.chunk_bytes),b64=a.data_base64;
   if(!Number.isInteger(n)||n<0||n>=total)fail('INVALID_CHUNK','청크 번호 확인');
   if(typeof b64!=='string'||b64.length>Math.ceil(LIMITS.chunk_bytes/3)*4||!b64.length||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b64))fail('INVALID_BASE64','표준 base64 형식을 사용하세요.');
   const b=Buffer.from(b64,'base64');if(b.toString('base64')!==b64||b.length!==Math.min(LIMITS.chunk_bytes,u.size_bytes-n*LIMITS.chunk_bytes))fail('INVALID_CHUNK','청크 길이가 일치하지 않습니다.');
   const digest=hash(b);if(u.chunks[n]&&u.chunks[n]!==digest)fail('CHUNK_CONFLICT','이미 수신한 청크의 내용이 다릅니다.');
   atomic(path.join(uploads,u.id,n+'.chunk'),b);u.chunks[n]=digest;persist(u);return result(u,c);
  }
  if(a.action!=='commit')fail('INVALID_REQUEST','action 확인');pending(c);checkRevision(c,a.expected_revision);
  if(result(u,c).missing_chunks.length)fail('INCOMPLETE_UPLOAD','누락 청크를 먼저 전송하세요.');
  const b=Buffer.concat(Array.from({length:Math.ceil(u.size_bytes/LIMITS.chunk_bytes)},(_,i)=>fs.readFileSync(path.join(uploads,u.id,i+'.chunk'))));
  if(b.length!==u.size_bytes||hash(b)!==u.sha256)fail('HASH_MISMATCH','전체 바이트/SHA-256 불일치');
  const names=[...Object.keys(c.files),...Object.keys(c.assets||{}),...Object.keys(c.rightsNotices||{}),...(c.source?.files||[]).map(f=>f.path)];if(names.some(n=>n.toLowerCase()===u.path.toLowerCase()||n.toLowerCase().startsWith(u.path.toLowerCase()+'/')||u.path.toLowerCase().startsWith(n.toLowerCase()+'/')))fail('PATH_EXISTS','업로드 중 같은 경로가 생성되었습니다.');
  budget(c,{path:u.path,bytes:b.length});
  const model=u.mime_type==='model/gltf-binary';const modelRights=model?rights.parseRights(u.rights_json,true):null;if(model)rights.checkNotices(c,modelRights);
  const decoded=spawnSync(process.execPath,['--max-old-space-size=256',path.join(__dirname,model?'mcp-model-check.cjs':'mcp-image-check.cjs'),u.mime_type],{input:b,timeout:15000,maxBuffer:65536,windowsHide:true});
  if(decoded.status!==0){if(model){let error;try{error=JSON.parse(decoded.stderr);}catch{}fail(error?.code||'INVALID_MODEL',error?.message||'Model validation timeout/heap limit/failure');}fail('INVALID_IMAGE','이미지 전체 디코딩 실패/손상/크기/시간 제한: '+String(decoded.stderr||'').slice(0,200));}
  const info=JSON.parse(decoded.stdout),entry={path:u.path,sha256:u.sha256,bytes:b.length,mime_type:u.mime_type,...info,provenance:u.provenance,revision:c.revision+1};
  const d=safeDir(blobs,[c.id]),blob=path.join(d,u.sha256);if(fs.existsSync(blob)&&fs.lstatSync(blob).isSymbolicLink())fail('INVALID_PATH','링크 파일은 허용하지 않습니다.');
  atomic(blob,b);c.assets||={};c.assets[u.path]=entry;if(modelRights){c.rightsRecords||={};c.rightsRecords[u.path]=modelRights;}c.revision++;c.assetReceipts||={};c.assetReceipts[u.id]={upload_id:u.id,project_id:c.id,status:'committed',...entry,request_id:u.request_id,signature:u.signature,owner};
  // 장애 시 blob만 남을 수 있지만 manifest에 없는 blob은 파일 목록/preview/ZIP에 노출하지 않는다.
  save(c);for(const n of fs.readdirSync(path.join(uploads,u.id)))if(/^\d+\.chunk$/.test(n))fs.unlinkSync(path.join(uploads,u.id,n));return c.assetReceipts[u.id];
 }
 function attach(c,files){
  const names=[...Object.keys(c.files),...Object.keys(c.assets||{}),...Object.keys(c.rightsNotices||{}),...(c.source?.files||[]).map(f=>f.path)];
  for(const f of files){ws.safePath(f.path);if(names.some(n=>n.toLowerCase()===f.path.toLowerCase()||n.toLowerCase().startsWith(f.path.toLowerCase()+'/')||f.path.toLowerCase().startsWith(n.toLowerCase()+'/')))fail('PATH_EXISTS','Catalog path collision: '+f.path);names.push(f.path);}
  c.assets||={};c.rightsRecords||={};
  for(const f of files){if(f.starter)c.files[f.path]=f.data.toString('utf8');else{const d=safeDir(blobs,[c.id]),blob=path.join(d,f.sha256);if(fs.existsSync(blob)&&fs.lstatSync(blob).isSymbolicLink())fail('INVALID_PATH','Link blob');atomic(blob,f.data);c.assets[f.path]={path:f.path,sha256:f.sha256,bytes:f.bytes,mime_type:f.mime_type,provenance:f.rights.method,revision:c.revision+1,...(f.model_info||{})};}c.rightsRecords[f.path]=f.rights;}
  budget(c);
 }
 return {call,read,budget,attach};
}
module.exports={createAssets,LIMITS,assetPath};
