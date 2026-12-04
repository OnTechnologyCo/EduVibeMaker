'use strict';
const crypto=require('crypto');
const GET='arcade_get_gemini_settings',SET='arcade_set_gemini_settings';
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const target={type:'string',description:'target_id returned by arcade_status. Verify the intended server first.'};
const request={type:'string',pattern:'^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$',description:'Unique intent ID. Retry identical arguments with the same ID after a lost response; never reuse it for a new intent.'};
const definitions=[
 {name:GET,description:'관리자 OAuth로 이 서버의 Gemini readOnlyHint 기본값·저장값·유효값·수정 가능 여부를 조회합니다. arcade_status의 target_id가 필요합니다. request_id를 지정하면 같은 연결의 저장 영수증도 조회합니다. Gemini 자체 권한은 변경하지 않습니다.',inputSchema:object({expected_target_id:target,request_id:request},['expected_target_id']),annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}},
 {name:SET,description:'이 서버의 모든 인증된 Google 콜백 연결에 적용할 readOnlyHint 설정을 저장합니다. mode=patch는 read_only_hints로 변경하고 reset_tools로 선택 복원합니다. reset_all은 모두 복원합니다. 이 저장 도구 자체의 힌트는 false 고정입니다. Actual execution permissions and side effects are unchanged. 저장 후 Gemini Sync schema가 필요하며 Gemini의 Always allow를 저장하는 도구가 아닙니다.',inputSchema:object({request_id:request,expected_target_id:target,mode:{type:'string',enum:['patch','reset_all']},read_only_hints:{type:'object',additionalProperties:{type:'boolean'},maxProperties:64},reset_tools:{type:'array',items:{type:'string'},maxItems:64,uniqueItems:true},expected_revision:{type:'integer',minimum:0,description:'Optional optimistic concurrency check from a settings read.'}},['request_id','expected_target_id','mode']),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}}
];
const isMap=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fail=(message,code='INVALID_REQUEST',status=400)=>{throw Object.assign(Error(message),{code,status});};
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const canonical=value=>JSON.stringify(Array.isArray(value)?value.map(v=>JSON.parse(canonical(v))):isMap(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,JSON.parse(canonical(value[k]))])):value);
const MAX_RECEIPTS=1024;
function createGeminiSettings({tools,store,deployment}){
 const catalogTools=[...tools,...definitions],names=new Set(catalogTools.map(t=>t.name));
 function hints(config){return Object.fromEntries(isMap(config.geminiReadOnlyHints)?Object.entries(config.geminiReadOnlyHints).filter(([name,value])=>names.has(name)&&name!==SET&&typeof value==='boolean'):[]);}
 const revision=config=>Number.isSafeInteger(config.geminiRevision)&&config.geminiRevision>=0?config.geminiRevision:0;
 function state(){let config=store.read(true);if(!config.geminiTargetId)config=store.transaction(current=>current.geminiTargetId?null:{...current,geminiTargetId:crypto.randomUUID()});return config;}
 function snapshot(config=state()){
  const saved=hints(config);
  return {target_id:config.geminiTargetId,scope:'google_connections_for_this_server',revision:revision(config),deployment:deployment(),gemini_permission_updated:false,geminiReadOnlyHints:saved,read_only_hints:{...saved},tools:catalogTools.map(tool=>{
   const override=Object.hasOwn(saved,tool.name)?saved[tool.name]:null;
   return {name:tool.name,defaultReadOnlyHint:tool.annotations.readOnlyHint,override,overridden:override!==null,editable:tool.name!==SET,effectiveReadOnlyHint:override??tool.annotations.readOnlyHint,annotations:{...structuredClone(tool.annotations),readOnlyHint:override??tool.annotations.readOnlyHint}};
  })};
 }
 function validateTool(name){if(!names.has(name))fail('등록되지 않은 도구입니다.','UNKNOWN_TOOL');if(name===SET)fail('저장 도구의 readOnlyHint는 false로 고정됩니다.','PROTECTED_TOOL');}
 function validate(value,ui){
  if(!isMap(value))fail('설정 인자는 JSON 객체여야 합니다.');
  if(Buffer.byteLength(JSON.stringify(value),'utf8')>16*1024)fail('설정 요청은 16KiB 이하여야 합니다.','TOO_LARGE',413);
  const keys=ui?['request_id','expected_target_id','expected_revision','geminiReadOnlyHints']:['request_id','expected_target_id','expected_revision','mode','read_only_hints','reset_tools'];
  if(Object.keys(value).some(k=>!keys.includes(k)))fail('알 수 없는 설정 인자입니다.');
  if(typeof value.request_id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.request_id))fail('1~128자의 유효한 request_id가 필요합니다.');
  if(typeof value.expected_target_id!=='string'||!value.expected_target_id||value.expected_target_id.length>128)fail('expected_target_id가 필요합니다.');
  if((ui||Object.hasOwn(value,'expected_revision'))&&(!Number.isSafeInteger(value.expected_revision)||value.expected_revision<0))fail('유효한 expected_revision이 필요합니다.');
  const patch=ui?value.geminiReadOnlyHints:value.read_only_hints,reset=ui?[]:value.reset_tools;
  if(ui||Object.hasOwn(value,'read_only_hints')){
   if(!isMap(patch)||Object.keys(patch).length>64)fail('도구별 boolean 객체는 최대 64개입니다.');
   for(const [name,v]of Object.entries(patch)){validateTool(name);if(typeof v!=='boolean')fail('JSON boolean 값만 허용합니다.');}
  }
  if(reset!==undefined){if(!Array.isArray(reset)||reset.length>64||new Set(reset).size!==reset.length)fail('reset_tools는 중복 없는 최대 64개 배열입니다.');for(const name of reset){if(typeof name!=='string')fail('복원 도구 이름은 문자열이어야 합니다.');validateTool(name);if(patch&&Object.hasOwn(patch,name))fail('같은 도구를 변경하고 복원할 수 없습니다.');}}
  if(!ui){if(!['patch','reset_all'].includes(value.mode))fail('mode는 patch 또는 reset_all입니다.');if(value.mode==='reset_all'&&(Object.hasOwn(value,'read_only_hints')||Object.hasOwn(value,'reset_tools')))fail('reset_all에는 변경/복원 필드를 넣지 마세요.');if(value.mode==='patch'&&!Object.keys(patch||{}).length&&!reset?.length)fail('patch에는 하나 이상의 변경 또는 복원이 필요합니다.');}
 }
 function receiptKey(owner,id){return hash(owner+'\0'+id);}
 function apply(value,owner,ui=false){
  if(!owner)fail('관리자 권한이 필요합니다.','FORBIDDEN',403);
  validate(value,ui);let receipt,replayed=false;
  const key=receiptKey(owner,value.request_id),fingerprint=hash(canonical({ui,value}));
  const config=store.transaction(current=>{
   if(!current.geminiTargetId||value.expected_target_id!==current.geminiTargetId)fail('조회한 서버 대상 ID와 일치하지 않습니다.','TARGET_MISMATCH',409);
   const receipts=isMap(current.geminiReceipts)?current.geminiReceipts:{};
   if(Object.hasOwn(receipts,key)){receipt=receipts[key];if(receipt.fingerprint!==fingerprint)fail('같은 request_id에 다른 요청을 사용할 수 없습니다.','REQUEST_CONFLICT',409);replayed=true;return null;}
   if(Object.hasOwn(value,'expected_revision')&&value.expected_revision!==revision(current))fail('다른 경로에서 설정이 변경됐습니다. 최신 설정을 다시 읽고 저장하세요.','REVISION_CONFLICT',409);
   if(Object.keys(receipts).length>=MAX_RECEIPTS)fail('설정 요청 기록 한도에 도달했습니다. 관리자 점검이 필요합니다.','REQUEST_LIMIT',409);
   if(revision(current)>=Number.MAX_SAFE_INTEGER)fail('설정 revision 한도에 도달했습니다.','REQUEST_LIMIT',409);
   const next=ui?{...value.geminiReadOnlyHints}:value.mode==='reset_all'?{}:{...hints(current),...value.read_only_hints};
   for(const name of value.reset_tools||[])delete next[name];
   receipt={fingerprint,revision:revision(current)+1,read_only_hints:next,saved_at:new Date().toISOString()};
   return {...current,geminiReadOnlyHints:next,geminiRevision:receipt.revision,geminiReceipts:{...receipts,[key]:receipt}};
  });
  return {...snapshot(config),saved:true,schema_refresh_required:true,replayed,request_id:value.request_id,applied_revision:receipt.revision,applied_read_only_hints:{...receipt.read_only_hints}};
 }
 function get(value,owner){
  if(!owner)fail('관리자 권한이 필요합니다.','FORBIDDEN',403);
  if(!isMap(value)||Object.keys(value).some(k=>!['expected_target_id','request_id'].includes(k)))fail('알 수 없는 조회 인자입니다.');
  const current=state();if(value.expected_target_id!==current.geminiTargetId)fail('조회한 서버 대상 ID와 일치하지 않습니다.','TARGET_MISMATCH',409);
  const result=snapshot(current);
  if(Object.hasOwn(value,'request_id')){
   if(typeof value.request_id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.request_id))fail('유효한 request_id가 필요합니다.');
   const receipt=current.geminiReceipts?.[receiptKey(owner,value.request_id)];
   result.request={request_id:value.request_id,status:receipt?'saved':'not_found',...(receipt?{saved:true,applied_revision:receipt.revision,applied_read_only_hints:{...receipt.read_only_hints},saved_at:receipt.saved_at}:{})};
  }
  return result;
 }
 function catalog(applyOverrides){
  const saved=applyOverrides?hints(store.read(true)):{},copy=structuredClone(catalogTools);
  for(const tool of copy){if(!Object.hasOwn(saved,tool.name))continue;const original=tool.annotations.readOnlyHint,value=saved[tool.name];tool.annotations.readOnlyHint=value;tool._meta={...tool._meta,'billion-arcade/defaultReadOnlyHint':original,'billion-arcade/readOnlyHintOverride':true};if(value!==original)tool.description+=`\nAdministrator metadata override: readOnlyHint=${value} (server default=${original}). Actual behavior, side effects, execution permissions and required checks are unchanged.`;}
  return copy;
 }
 return {snapshot,catalog,count:catalogTools.length,identity:()=>state().geminiTargetId,update:value=>apply(value,'local-administrator',true),handles:name=>name===GET||name===SET,call:(name,args,owner)=>name===GET?get(args,owner):apply(args,owner)};
}
module.exports={createGeminiSettings};
