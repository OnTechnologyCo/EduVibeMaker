'use strict';
const fs=require('fs'),path=require('path'),ws=require('./game-workspace');
const {hash}=require('./admin-common');
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const base=()=>path.join(__dirname,'game-kits/action-rpg-v1');
function catalog(){return JSON.parse(fs.readFileSync(path.join(base(),'catalog.json'),'utf8'));}
function read(a){const kit=catalog();if(a.kit_id&&a.kit_id!==kit.id)fail('NOT_FOUND','Unknown kit');if(a.action==='list')return {kits:[kit],reuse_policy:'Only hash-pinned individually reviewed kit files; installed games are not implicitly reusable'};const record=kit.files.find(f=>f.path===a.path);if(!record)fail('NOT_FOUND','Unknown catalog file');const file=path.join(base(),'files',ws.safePath(a.path));const b=fs.readFileSync(file);if(hash(b)!==record.sha256)fail('HASH_MISMATCH','Catalog file integrity');if(!/\.(html|m?js|css|json|txt|md)$/.test(a.path))return {...record,binary:true};const text=new TextDecoder('utf-8',{fatal:true}).decode(b),offset=a.offset||0,end=Math.min(text.length,offset+(a.limit||40000));return {...record,content:text.slice(offset,end),offset,next_offset:end,total_characters:text.length};}
function prepare(c,a){
 const kit=catalog();if(a.kit_id!==kit.id)fail('NOT_FOUND','Unknown kit');if(!/^[A-Za-z0-9_-]{1,100}$/.test(a.request_id||''))fail('INVALID_REQUEST','request_id required');if(a.include_starter&&(c.source||Object.keys(c.files).length||Object.keys(c.assets||{}).length))fail('PATH_EXISTS','Full starter installation requires an empty new project; install resources only in existing games');
 const result=[];for(const f of kit.files){if(f.starter&&!a.include_starter)continue;const b=fs.readFileSync(path.join(base(),'files',ws.safePath(f.path)));if(b.length!==f.bytes||hash(b)!==f.sha256)fail('HASH_MISMATCH','Kit integrity: '+f.path);result.push({...f,data:b});}return {kit,files:result};
}
module.exports={catalog,read,prepare};
