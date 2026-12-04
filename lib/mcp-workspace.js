'use strict';
// 외부 모델은 파일 내용만 전달합니다. 셸·서버 설정·회원 DB 접근 도구는 제공하지 않습니다.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),vm=require('vm');
const {createAssets,LIMITS}=require('./mcp-assets');
const {createSiteTools}=require('./mcp-site');
const rights=require('./mcp-rights'),modelCheck=require('./mcp-model-check.cjs'),resources3d=require('./mcp-3d');
const ws=require('./game-workspace'),{zipFiles}=require('./zip');
const {atomic,readJSON,hash,token,validatePath}=require('./admin-common');
const ID=/^[a-z0-9][a-z0-9-]{0,59}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const RESERVED=new Set(['admin','api','healthz','hub','preview','studio','account','manual','mcp','oauth','ui','mcp-preview','mcp-view','teacher','community','pages']);
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const str={type:'string'},pid={project_id:str},rev={...pid,expected_revision:{type:'integer',minimum:0}};
const definitions=[
 ['arcade_3d_resources','권리 검토된 로컬 3D 키트를 조회/읽기/원자적으로 복사합니다. 전체 스타터는 빈 신규 작업에만 설치합니다.',{action:{type:'string',enum:['list','read','apply']},project_id:str,expected_revision:{type:'integer',minimum:0},kit_id:str,request_id:str,include_starter:{type:'boolean'},path:str,offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:100000}},['action'],false],
 ['arcade_record_rights','원본 고지를 보존하며 새 파일의 권리 기록과 ASSET_NOTICES 원문을 추가합니다.',{...rev,request_id:str,entries_json:str,notices_json:str},['project_id','expected_revision','request_id'],false],
 ['arcade_inspect_game','수정 사본 생성 없이 설치된 수업 활동 파일 목록/문서를 읽습니다. 바이너리는 메타데이터만 반환합니다.',{game_id:str,path:str,offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:100000}},['game_id'],true],
 ['arcade_upload_asset','PNG/JPEG/WebP 및 self-contained GLB를 인증된 분할 전송으로 반입합니다. begin/chunk/commit/status/abort. 상세 절차는 mcp 가이드.',{action:{type:'string',enum:['begin','chunk','commit','status','abort']},project_id:str,path:str,mime_type:{type:'string',enum:['image/png','image/jpeg','image/webp','model/gltf-binary']},size_bytes:{type:'integer',minimum:1,maximum:8388608},sha256:str,request_id:str,provenance:str,rights_json:str,upload_id:str,chunk_index:{type:'integer',minimum:0},data_base64:str,expected_revision:{type:'integer',minimum:0}},['action'],false],
 ['arcade_status','EduVibeMaker 교실 서버 상태와 외부 연결 주소를 확인합니다.',{},[],true],
 ['arcade_read_guide','수업 활동(교육 게임/시뮬레이션/퀴즈) 제작 전에 반드시 EduVibeMaker 제작 가이드(lesson)와 권리 정책(rights)을 읽습니다.',{document:{type:'string',enum:['lesson','game','rights','mcp','assets','examples','3d']}},['document'],true],
 ['arcade_list_games','설치된 수업 활동 목록(숨김 포함)을 조회합니다.',{},[],true],
 ['arcade_list_projects','검색/페이지로 MCP 수업 작업 목록을 조회합니다.',{query:str,offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:100}},[],true],
 ['arcade_open_project','새 수업 활동 초안 또는 기존 수업 활동의 수정 사본을 만듭니다. 같은 작업은 반환된 project_id로 계속합니다.',{game_id:str,mode:{type:'string',enum:['new','update']},title:str},['game_id','mode'],false],
 ['arcade_get_project','파일 목록·revision·등록 결과·미리보기 주소와 교실 홈 링크가 있는 preview_host_url을 확인합니다.',pid,['project_id'],true],
 ['arcade_read_file','프로젝트 파일을 읽습니다. 큰 파일은 offset/limit으로 나누어 읽고 반환 sha256을 확인하세요.',{...pid,path:str,offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:100000}},['project_id','path'],true],
 ['arcade_write_files','UTF-8 웹 파일을 초안에 저장합니다. 기존 활동의 바이너리·라이브러리·권리 고지는 보존합니다. 최신 revision이 필요합니다.',{...rev,files:{type:'array',minItems:1,maxItems:80,items:object({path:str,content:str},['path','content'])}},['project_id','expected_revision','files'],false],
 ['arcade_validate_project','필수 파일·메타데이터·JavaScript 기본 문법·원본 변경 여부를 검사합니다. 브라우저 실행 검사를 대신하지 않습니다.',pid,['project_id'],true],
 ['arcade_publish_project','선생님이 요청한 수업 활동 등록/업데이트를 ZIP으로 제출합니다. 브라우저 확인·권리 확인 후 reviewed=true로 호출하고 queued와 installed를 구분하세요.',{...rev,reviewed:{type:'boolean'}},['project_id','expected_revision','reviewed'],false],
 ['arcade_site_read','포털 메인 페이지(hub/index.html), 커스텀 페이지(/pages/<slug>), 실시간 접속자·방문자·게임 조회수 통계(/api/stats)를 조회합니다.',{action:{type:'string',enum:['status','read_hub','read_page','stats']},slug:str,path:str,offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:100000}},['action'],true],
 ['arcade_site_write','포털 메인 페이지(data/hub/index.html) 수정·복원 또는 커스텀 사이트 페이지(/pages/<slug>, 예: 통계 페이지 /pages/stats)를 생성·수정·삭제합니다. 수정 후 재시작 없이 즉시 반영됩니다.',{action:{type:'string',enum:['update_hub','reset_hub','write_page','delete_page']},content:str,expected_sha256:str,allow_layout_rewrite:{type:'boolean'},slug:str,files:{type:'array',minItems:1,maxItems:40,items:object({path:str,content:str},['path','content'])}},['action'],false]
];
function validateArgs(schema,args){
 if(!args||typeof args!=='object'||Array.isArray(args))throw Error('인자는 JSON 객체여야 합니다.');
 for(const k of Object.keys(args))if(!Object.hasOwn(schema.properties,k))throw Error('알 수 없는 인자: '+k);
 for(const k of schema.required)if(!Object.hasOwn(args,k))throw Error('필수 인자: '+k);
 for(const [k,v]of Object.entries(args)){
  const s=schema.properties[k];if(s.type==='string'&&(typeof v!=='string'||v.length>800000))throw Error('문자열 인자 확인: '+k);
  if(s.type==='boolean'&&typeof v!=='boolean')throw Error('불리언 인자 확인: '+k);
  if(s.type==='integer'&&(!Number.isInteger(v)||v<(s.minimum??-Infinity)||v>(s.maximum??Infinity)))throw Error('숫자 인자 확인: '+k);
  if(s.enum&&!s.enum.includes(v))throw Error('인자 선택값 확인: '+k);
  if(s.type==='array'){if(!Array.isArray(v)||v.length<s.minItems||v.length>s.maxItems)throw Error('배열 크기 확인: '+k);for(const item of v)validateArgs(s.items,item);}
 }
}
function createWorkspace({root,publicUrl,status,analytics}){
 const dir=path.join(root,'data','mcp-projects');fs.mkdirSync(dir,{recursive:true});
 const site=createSiteTools({root,publicUrl,analytics});
 const file=id=>{if(!UUID.test(id||''))throw Error('잘못된 프로젝트 ID');return path.join(dir,id+'.json');};
 const load=id=>readJSON(file(id)),save=c=>{c.updatedAt=new Date().toISOString();atomic(file(c.id),JSON.stringify(c));};
 const all=()=>fs.readdirSync(dir).filter(n=>UUID.test(n.slice(0,-5))&&n.endsWith('.json')).map(n=>load(n.slice(0,-5)));
 function publication(c){
  if(!c.publication)return null;const pub=c.publication;
  try{const meta=readJSON(path.join(root,'titles',c.gameId,'game.json'));if(meta.studioId===c.id&&meta.studioRevision===pub.revision)return {...pub,status:'installed',url:publicUrl()+'/'+c.gameId+'/'};}catch{}
  const failed=path.join(root,'import','failed');
  if(fs.existsSync(failed)){const f=fs.readdirSync(failed).find(n=>n.startsWith(pub.basename)&&n.endsWith('.txt'));if(f)return {...pub,status:'failed',error:fs.readFileSync(path.join(failed,f),'utf8').slice(0,1500)};}
  const done=path.join(root,'import','done');
  if(fs.existsSync(done)&&fs.readdirSync(done).some(n=>n.startsWith(pub.basename)&&n.endsWith('.zip')))return {...pub,status:'failed',error:'import/done ZIP은 있으나 설치본 project/revision이 일치하지 않습니다.'};
  if(!fs.existsSync(path.join(root,'import',pub.basename+'.zip')))return {...pub,status:'failed',error:'등록 ZIP을 찾을 수 없습니다. 동일 revision으로 다시 등록하세요.'};
  return pub;
 }
 function view(c){
  const files=Object.entries(c.files).map(([p,v])=>({path:p,bytes:Buffer.byteLength(v),sha256:hash(v),editable:true}));
  files.push(...Object.entries(c.rightsNotices||{}).map(([path,v])=>({path,bytes:Buffer.byteLength(v),sha256:hash(v),editable:false})));
  files.push(...Object.values(c.assets||{}).map(a=>({...a,editable:false})));
  if(c.source)files.push(...c.source.files.filter(f=>!Object.hasOwn(c.files,f.path)).map(f=>({...f,editable:false})));
  return {project_id:c.id,game_id:c.gameId,mode:c.kind==='update'?'update':'new',title:c.title,revision:c.revision,updatedAt:c.updatedAt,files,rights_records:c.rightsRecords||{},last_validation:c.validation||null,needs_validation:c.validation?.revision!==c.revision,publication:publication(c),preview_host_url:publicUrl()+'/mcp-view/'+c.id+'/'+c.previewToken+'/',preview_url:publicUrl()+'/mcp-preview/'+c.id+'/'+c.previewToken+'/index.html'};
 }
 function pending(c){if(publication(c)?.status==='queued')throw Error('등록 처리 중입니다. 트레이 완료 후 새 작업으로 진행하세요.');if(publication(c)?.status==='installed')throw Error('등록이 완료된 작업입니다. mode=update로 새 작업을 여세요.');}
 function checkRevision(c,r){if(c.revision!==r)throw Object.assign(Error('다른 요청이 초안을 변경했습니다. arcade_get_project로 최신 revision을 확인하세요.'),{code:'REVISION_CONFLICT'});}
 const assets=createAssets({root,load,save,pending,checkRevision});
 function validate(c){
  const errors=[],warnings=['이 검사는 브라우저 실제 조작·시각·성능·권리 검토를 수행하지 않습니다. 미리보기에서 별도 확인하세요.'];
  let meta;for(const n of ['index.html','game.json',...(c.kind==='game'?['CREDITS.txt','RIGHTS_MANIFEST.json']:[])])if(!c.files[n]?.trim())errors.push(n+' 파일이 필요합니다.');
  try{meta=JSON.parse(c.files['game.json']);if(typeof meta.title!=='string'||!meta.title.trim())throw Error();}catch{errors.push('game.json의 제목과 JSON 형식을 확인하세요.');}
  if(c.kind==='game')try{const m=JSON.parse(c.files['RIGHTS_MANIFEST.json']);if(!m||!Array.isArray(m.files))throw Error();for(const name of [...Object.keys(c.files),...Object.keys(c.assets||{})].filter(n=>n!=='RIGHTS_MANIFEST.json'))if(!c.rightsRecords?.[name]&&!m.files.some(f=>f.path===name&&typeof f.method==='string'&&f.method.trim()))errors.push('파일별 제작/출처 기록이 필요합니다: '+name);}catch{errors.push('RIGHTS_MANIFEST.json에는 files 배열과 각 파일의 path/method가 필요합니다.');}
  for(const [name,content]of Object.entries(c.files)){
   try{if(name.endsWith('.json'))JSON.parse(content);else if(name.endsWith('.js')&&!/^\s*(?:import |export )/m.test(content))new vm.Script(content,{filename:name});
    else if(name.endsWith('.html')){for(const m of content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(/\bsrc\s*=|\btype\s*=\s*["'](?:module|application\/)/i.test(m[1]))continue;new vm.Script(m[2],{filename:name});}}
   }catch(e){errors.push(name+': '+e.message);}
  }
  try{assets.budget(c);for(const r of Object.values(c.rightsRecords||{}))rights.checkNotices(c,r);for(const n of Object.keys(c.assets||{}))assets.read(c,n);}catch(e){errors.push(e.message);}
  const available=new Set([...Object.keys(c.files),...Object.keys(c.assets||{}),...Object.keys(c.rightsNotices||{}),...(c.source?.files||[]).map(f=>f.path)]);
  for(const [name,content] of Object.entries(c.files)){
   if(/\.m?js$/.test(name)){const cp=require('child_process').spawnSync(process.execPath,['--input-type='+(/\.mjs$/.test(name)||/^\s*(?:import |export )/m.test(content)?'module':'commonjs'),'--check'],{input:content,timeout:5000,windowsHide:true});if(cp.status!==0)errors.push(name+': MODULE_SYNTAX '+String(cp.stderr).slice(0,600));}
   const refs=[];if(/\.html$/.test(name))for(const m of content.matchAll(/<(?:img|script|link|source)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi))refs.push(m[1]);
   if(/\.(css|html)$/.test(name))for(const m of content.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/g))refs.push(m[1]);
   if(/\.m?js$/.test(name))for(const m of content.matchAll(/(?:from\s*|import\s*(?:\(\s*)?)["'](\.[^"']+)["']/g))refs.push(m[1]);
   for(const ref of refs){if(/^(?:data:|blob:|https?:|#|\/)/.test(ref))continue;const resolved=path.posix.normalize(path.posix.join(path.posix.dirname(name),ref.split(/[?#]/)[0]));if(!available.has(resolved))errors.push(name+': MISSING_RESOURCE '+ref);}
  }
  if(c.source)try{if(ws.fingerprint(ws.scan(ws.gameDir(root,c.gameId)))!==c.source.baseHash)errors.push('설치 게임이 작업 시작 후 변경되었습니다. 새 업데이트 작업을 여세요.');}catch(e){errors.push(e.message);}
  return {valid:!errors.length,errors,diagnostics:errors.map(message=>({code:message.includes('MISSING_RESOURCE')?'MISSING_RESOURCE':message.includes('SYNTAX')?'MODULE_SYNTAX':'VALIDATION_ERROR',message})),warnings,revision:c.revision,checks:['metadata','rights','syntax','literal-resource-paths','asset-hashes','budget','source-fingerprint']};
 }
 function dispatch(name,a,owner){
  const def=tools.find(t=>t.name===name);if(!def)throw Error('알 수 없는 도구');validateArgs(def.inputSchema,a);
  if(name==='arcade_site_read')return site.read(a);
  if(name==='arcade_site_write')return site.write(a);
  if(name==='arcade_status')return {...status(),capabilities:{version:'2.4.0',site_editing:{tools:['arcade_site_read','arcade_site_write'],hub:'data/hub/index.html',custom_pages:'/pages/<slug>/',stats_api:'/api/stats'},image_upload:{tool:'arcade_upload_asset',formats:['image/png','image/jpeg','image/webp'],animated:false,replace:false,limits:LIMITS},model_upload:{tool:'arcade_upload_asset',formats:['model/gltf-binary'],self_contained:true,gltf_bundle:false,replace:false,extensions:modelCheck.SUPPORTED,limits:modelCheck.LIMITS,rights_required:true,validation:'bounded child; Khronos static validation + meshopt/image decoding; actual browser playback separate'},runtime_3d:{webgl:'probe canvas.getContext in the actual browser',webgl2:'probe canvas.getContext in the actual browser',storage_in_opaque_preview:false},text:{file_bytes:800000,draft_bytes:2097152,files:200,batch:80},preview:{storage:false,sandbox:true,popups:false,home_url:publicUrl()+'/',home_navigation:'trusted-host-link',host_url_field:'preview_host_url'},asset_catalog:{tool:'arcade_3d_resources',kits:[{id:'action-rpg-v1',engine:'three.js r170',engine_license:'MIT',model:'reviewed runner derivative with authored attack; owner modifications retained',status:'reference starter; separate from Cloud Mender conversion'}]},module_check:'node --check and literal relative imports; dynamic references require browser'}};
  if(name==='arcade_upload_asset')return assets.call(a,owner);
  if(name==='arcade_3d_resources'&&a.action!=='apply')return resources3d.read(a);
  if(name==='arcade_read_guide'){const f={lesson:'LESSON_DEV_GUIDE.md',game:'LESSON_DEV_GUIDE.md',rights:'LICENSING_POLICY.md',mcp:'docs/MCP_GUIDE.md',assets:'docs/MCP_ASSETS.md',examples:'docs/MCP_GAME_DATA_EXAMPLES.md','3d':'docs/MCP_3D.md'}[a.document];return {document:a.document,text:fs.readFileSync(path.join(root,f),'utf8')};}
  if(name==='arcade_inspect_game'){const d=ws.gameDir(root,a.game_id),list=ws.scan(d);if(!a.path)return {game_id:a.game_id,files:list,read_only:true};ws.safePath(a.path);const f=list.find(f=>f.path===a.path);if(!f)throw Error('File not found');if(!/\.(html|m?js|css|json|svg|txt|md)$/i.test(a.path)||f.bytes>800000)return {...f,binary:! /\.(html|m?js|css|json|svg|txt|md)$/i.test(a.path),metadata_only:true};const b=fs.readFileSync(path.join(d,a.path));if(hash(b)!==f.sha256)throw Error('File changed; retry inspection');const text=new TextDecoder('utf-8',{fatal:true}).decode(b),offset=a.offset||0,end=Math.min(text.length,offset+(a.limit||40000));return {...f,content:text.slice(offset,end),offset,next_offset:end,total_characters:text.length};}
  if(name==='arcade_list_games')return {games:ws.installedGames(root)};
  if(name==='arcade_list_projects'){const list=all().filter(c=>!a.query||JSON.stringify([c.gameId,c.title,c.files['DEVELOPMENT.md']||'']).toLowerCase().includes(a.query.toLowerCase())).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)),offset=a.offset||0,limit=a.limit||100;return {total:list.length,next_offset:offset+limit<list.length?offset+limit:null,projects:list.slice(offset,offset+limit).map(c=>({project_id:c.id,game_id:c.gameId,title:c.title,revision:c.revision,updatedAt:c.updatedAt,publication:publication(c)}))};}
  if(name==='arcade_open_project'){
   if(!ID.test(a.game_id)||RESERVED.has(a.game_id))throw Error('사용할 수 없는 게임 ID입니다.');
   if(all().filter(c=>!['installed','failed'].includes(publication(c)?.status)).length>=100)throw Error('활성 프로젝트 한도(100개)를 초과했습니다.');
   if(a.mode==='new'&&(fs.existsSync(path.join(root,'titles',a.game_id))||all().some(c=>c.gameId===a.game_id&&!['failed'].includes(publication(c)?.status))))throw Error('이미 존재하거나 작업 중인 ID입니다. update 또는 다른 ID를 사용하세요.');
   const c={id:crypto.randomUUID(),gameId:a.game_id,kind:a.mode==='update'?'update':'game',title:a.title||a.game_id,revision:0,provider:'external-mcp',previewToken:token(),files:{}};
   if(c.kind==='update')Object.assign(c,ws.capture(root,c));save(c);return view(c);
  }
  const c=load(a.project_id);
  if(name==='arcade_get_project')return view(c);
  if(name==='arcade_3d_resources'){const signature=hash(JSON.stringify([a.kit_id,!!a.include_starter]));const old=c.kitReceipts?.[a.request_id];if(old){if(old.signature!==signature)throw Object.assign(Error('Kit request changed'),{code:'REQUEST_CONFLICT'});return old;}pending(c);checkRevision(c,a.expected_revision);const pkg=resources3d.prepare(c,a);assets.attach(c,pkg.files);if(a.include_starter){c.files['game.json']=JSON.stringify({id:c.gameId,title:c.title||'3D Action RPG Starter',category:'액션',hidden:true});c.files['CREDITS.txt']='3D Action RPG reference starter. Independently authored project code with AI assistance. See appended component and model credits. No new public license is granted to project code.\n';c.files['RIGHTS_MANIFEST.json']=JSON.stringify({files:Object.keys(c.files).filter(p=>p!=='RIGHTS_MANIFEST.json').map(path=>({path,method:'AI-assisted independent reference starter code; owner rights retained'}))});}for(const r of Object.values(c.rightsRecords||{}))rights.checkNotices(c,r);assets.budget(c);c.revision++;const receipt={project_id:c.id,status:'applied',kit_id:pkg.kit.id,revision:c.revision,signature,request_id:a.request_id,files:pkg.files.map(f=>({path:f.path,sha256:f.sha256,bytes:f.bytes}))};c.kitReceipts||={};c.kitReceipts[a.request_id]=receipt;save(c);return receipt;}
  if(name==='arcade_record_rights'){const signature=hash(JSON.stringify([a.entries_json||'[]',a.notices_json||'[]']));const old=c.rightsReceipts?.[a.request_id];if(old){if(old.signature!==signature)throw Object.assign(Error('Rights request content changed'),{code:'REQUEST_CONFLICT'});return old;}pending(c);checkRevision(c,a.expected_revision);const receipt=rights.record(c,a);assets.budget(c);c.revision++;c.rightsReceipts||={};c.rightsReceipts[a.request_id]=receipt;save(c);return receipt;}
  if(name==='arcade_read_file'){
   ws.safePath(a.path);if(Object.hasOwn(c.rightsNotices||{},a.path)){const text=c.rightsNotices[a.path],offset=a.offset||0,end=Math.min(text.length,offset+(a.limit||40000));return {path:a.path,content:text.slice(offset,end),offset,next_offset:end,total_characters:text.length,sha256:hash(text),revision:c.revision};}if(c.assets?.[a.path]){const entry={...c.assets[a.path],rights:c.rightsRecords?.[a.path],revision:c.revision};if(!/\.(m?js|css|json|txt|md)$/i.test(a.path))return {...entry,binary:true};const text=new TextDecoder('utf-8',{fatal:true}).decode(assets.read(c,a.path)),offset=a.offset||0,end=Math.min(text.length,offset+(a.limit||40000));return {...entry,content:text.slice(offset,end),offset,next_offset:end,total_characters:text.length};}let text;if(Object.hasOwn(c.files,a.path))text=c.files[a.path];else if(c.source){const bytes=ws.readOriginal(root,c,a.path);if(!/\.(html|m?js|css|json|svg|txt|md)$/i.test(a.path))return {path:a.path,binary:true,bytes:bytes.length,sha256:hash(bytes)};text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}else throw Error('파일이 없습니다.');
   const offset=a.offset||0,end=Math.min(text.length,offset+(a.limit||40000));return {path:a.path,content:text.slice(offset,end),offset,next_offset:end,total_characters:text.length,sha256:hash(text),revision:c.revision};
  }
  if(name==='arcade_validate_project'){const v=validate(c);c.validation={revision:c.revision,valid:v.valid,at:new Date().toISOString()};save(c);return {...v,preview_url:view(c).preview_url};}
  if(name==='arcade_write_files'){
   pending(c);checkRevision(c,a.expected_revision);const next={...c.files},seen=new Set();
   for(const f of a.files){validatePath(f.path);if(Object.keys(c.rightsNotices||{}).some(n=>n.toLowerCase()===f.path.toLowerCase()||n.toLowerCase().startsWith(f.path.toLowerCase()+'/')||f.path.toLowerCase().startsWith(n.toLowerCase()+'/')))throw Error('Rights notice path collision');if(Object.keys(c.assets||{}).some(n=>n.toLowerCase()===f.path.toLowerCase()||n.toLowerCase().startsWith(f.path.toLowerCase()+'/')||f.path.toLowerCase().startsWith(n.toLowerCase()+'/')))throw Error('이미지 경로와 충돌합니다.');const lower=f.path.toLowerCase();if(seen.has(lower)||Object.keys(next).some(n=>(n.toLowerCase()===lower&&n!==f.path)||n.startsWith(f.path+'/')||f.path.startsWith(n+'/')))throw Error('중복/충돌 파일 경로');seen.add(lower);if(Buffer.byteLength(f.content)>800000)throw Error('파일당 최대 800KB');next[f.path]=f.content;}
   if(Object.keys(next).length>200||Buffer.byteLength(JSON.stringify(next))>2*1024*1024)throw Error('초안은 최대 200개 파일·2MB입니다.');
   if(c.source){c.contextPaths=Object.keys(c.files);c.files=ws.prepareUpdate(c,next);}else c.files=next;
   assets.budget(c);c.revision++;save(c);return view(c);
  }
  if(name==='arcade_publish_project'){
   checkRevision(c,a.expected_revision);if(c.publication?.revision===c.revision&&publication(c)?.status!=='failed')return publication(c);
   pending(c);if(a.reviewed!==true)throw Error('플레이·권리 확인 후 reviewed=true가 필요합니다.');const v=validate(c);if(!v.valid)throw Error(v.errors.join('\n'));
   if(all().some(other=>other.id!==c.id&&other.gameId===c.gameId&&publication(other)?.status==='queued'))throw Error('같은 게임의 등록/업데이트가 이미 대기 중입니다.');
   let files;if(c.source)files=ws.bundle(root,c,true);else {
    if(fs.existsSync(path.join(root,'titles',c.gameId)))throw Error('같은 ID의 게임이 생겼습니다. update로 다시 여세요.');
    files={...c.files};const meta={...JSON.parse(files['game.json']),id:c.gameId,hidden:false,studioId:c.id,studioRevision:c.revision,studioCreate:true};delete meta.studioUpdate;files['game.json']=JSON.stringify(meta,null,2)+'\n';
    const manifest=JSON.parse(files['RIGHTS_MANIFEST.json']);manifest.gameId=c.gameId;manifest.reviewStatus='mcp-client-reviewed';manifest.files=Object.entries(files).filter(([n])=>n!=='RIGHTS_MANIFEST.json').map(([n,b])=>({...manifest.files.find(f=>f.path===n),path:n,sha256:hash(b),bytes:Buffer.byteLength(b)}));files['RIGHTS_MANIFEST.json']=JSON.stringify(manifest,null,2);
   }
   for(const [name,text]of Object.entries(c.rightsNotices||{}))files[name]=Buffer.from(text);
   for(const name of Object.keys(c.assets||{}))files[name]=assets.read(c,name);
   if(Object.keys(c.assets||{}).length){const m=JSON.parse(files['RIGHTS_MANIFEST.json']);for(const a of Object.values(c.assets)){m.files=m.files.filter(f=>f.path!==a.path);m.files.push({...a,...c.rightsRecords?.[a.path],method:c.rightsRecords?.[a.path]?.method||a.provenance});}files['RIGHTS_MANIFEST.json']=JSON.stringify(m,null,2);}
   if(Object.keys(c.rightsRecords||{}).length||Object.keys(c.rightsNotices||{}).length){files['CREDITS.txt']=Buffer.from(rights.credits(c,files['CREDITS.txt']?.toString('utf8')));const m=JSON.parse(files['RIGHTS_MANIFEST.json']);for(const [name,b]of Object.entries(files).filter(([p])=>p!=='RIGHTS_MANIFEST.json')){const old=m.files.find(e=>e.path===name)||{};m.files=m.files.filter(e=>e.path!==name);m.files.push({...old,...c.rightsRecords?.[name],path:name,method:c.rightsRecords?.[name]?.method||old.method||'Appended client-supplied rights notice',sha256:hash(b),bytes:Buffer.byteLength(b)});}files['RIGHTS_MANIFEST.json']=JSON.stringify(m,null,2);}
   if(Object.values(files).reduce((n,b)=>n+Buffer.byteLength(b),0)>LIMITS.package_bytes||Object.keys(files).length>LIMITS.files)throw Error('패키지 한도 초과: 64MiB/2000개');
   const basename=c.gameId+'-mcp-'+c.id+'-r'+c.revision;
   c.publication={status:'queued',revision:c.revision,basename,url:publicUrl()+'/'+c.gameId+'/'};
   // Save first; a retried call returns the same queued result instead of importing twice.
   save(c);try{atomic(path.join(root,'import',basename+'.zip'),zipFiles(files));}catch(e){c.publication=null;save(c);throw e;}
   atomic(path.join(root,'data','mcp-last-publish.json'),JSON.stringify({at:new Date().toISOString(),project_id:c.id,game_id:c.gameId,revision:c.revision}));
   fs.appendFileSync(path.join(root,'data','mcp-audit.jsonl'),JSON.stringify({at:new Date().toISOString(),action:'publish',project_id:c.id,game_id:c.gameId,revision:c.revision})+'\n');
   return c.publication;
  }
 }
 const tools=definitions.map(([name,description,properties,required,readOnlyHint])=>({name,description,inputSchema:object(properties,required),annotations:{title:name,readOnlyHint,destructiveHint:name==='arcade_publish_project',idempotentHint:readOnlyHint||name==='arcade_publish_project',openWorldHint:false}}));
 function preview(id,key,name){const c=load(id);if(key!==c.previewToken)throw Error('Not found');ws.safePath(name);return Object.hasOwn(c.rightsNotices||{},name)?Buffer.from(c.rightsNotices[name]):Object.hasOwn(c.files,name)?Buffer.from(c.files[name]):c.assets?.[name]?assets.read(c,name):c.source?ws.readOriginal(root,c,name):null;}
 function call(name,a,owner){
  // 파일 잠금은 같은 root의 두 서버 프로세스도 직렬화한다. 중단된 프로세스의 잠금만 회수.
  const lock=path.join(dir,'workspace.lock');let fd;
  try{try{fd=fs.openSync(lock,'wx');}catch(e){if(e.code!=='EEXIST')throw e;const pid=Number(fs.readFileSync(lock,'utf8'));if(!pid)throw Error('WORKSPACE_BUSY');try{process.kill(pid,0);throw Error('WORKSPACE_BUSY');}catch(e){if(e.code!=='ESRCH')throw e;}fs.unlinkSync(lock);fd=fs.openSync(lock,'wx');}fs.writeFileSync(fd,String(process.pid));return dispatch(name,a,owner);}finally{if(fd!==undefined){fs.closeSync(fd);fs.unlinkSync(lock);}}
 }
 return {tools,call,preview};
}
module.exports={createWorkspace};
