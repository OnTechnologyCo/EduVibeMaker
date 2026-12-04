'use strict';
const fs=require('fs');
const {atomic,readJSON}=require('./admin-common');
const failure=(message,code,status=503)=>Object.assign(Error(message),{code,status});
// Serialize both shared HTTP/HTTPS handlers and separate processes using this settings file.
function createSettingsStore(file,config){
 function read(cached=false){try{const value=fs.existsSync(file)?readJSON(file):{...config};if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid settings');return value;}catch{if(cached)return {...config};throw failure('MCP 설정을 읽지 못했습니다.','SETTINGS_STORAGE_FAILED');}}
 function transaction(change){
  const lock=file+'.lock';let fd;
  try{
   fs.mkdirSync(require('path').dirname(file),{recursive:true});
   try{fd=fs.openSync(lock,'wx',0o600);}catch(e){
    if(e.code!=='EEXIST')throw e;
    // Never steal a lock. After a crash an operator can remove it while the server is stopped.
    throw failure('다른 설정 저장이 진행 중입니다. 지속되면 서버를 중지하고 설정 잠금을 점검하세요.','SETTINGS_BUSY',409);
   }
   fs.writeFileSync(fd,String(process.pid));
   const current=read(),next=change(current);
   if(next)atomic(file,JSON.stringify(next));
   Object.assign(config,next||current);
   return next||current;
  }catch(e){if(e.status)throw e;throw failure('MCP 설정을 저장하지 못했습니다. 기존 설정을 유지합니다.','SETTINGS_STORAGE_FAILED');}
  finally{if(fd!==undefined){try{fs.closeSync(fd);}catch{}try{fs.unlinkSync(lock);}catch{}}}
 }
 return {read,transaction};
}
module.exports={createSettingsStore};
