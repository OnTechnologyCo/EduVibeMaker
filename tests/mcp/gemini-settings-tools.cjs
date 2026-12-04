'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const {fixture,callbacks,digest}=require('./oauth-fixture.cjs');
const GET='arcade_get_gemini_settings',SET='arcade_set_gemini_settings';
async function auth(f,uris=callbacks){const client=(await f.register('none',uris)).value;return (await f.exchange(client,await f.approve(client,uris[0]),uris[0])).value.access_token;}
async function call(f,access,name,args){const r=await f.rpc(access,'tools/call',{name,arguments:args});assert.equal(r.status,200);return r.value.result;}
const data=result=>{assert.equal(result.isError,false,JSON.stringify(result));return result.structuredContent;};
async function setup(t){const f=await fixture(t,{admin:true}),access=await auth(f),status=data(await call(f,access,'arcade_status',{}));return {f,access,target:status.target_id};}
const command=(target,extra={})=>({expected_target_id:target,request_id:crypto.randomUUID(),mode:'patch',read_only_hints:{arcade_status:false},...extra});
const error=(result,code)=>{assert.equal(result.isError,true);assert.equal(result.structuredContent.error.code,code,JSON.stringify(result));};

test('authenticated discovery routes both tools and reports target, defaults, effective values and write protection',async t=>{
 const {f,access,target}=await setup(t),list=(await f.rpc(access,'tools/list',{})).value.result.tools;
 assert.equal(list.length,18);for(const name of [GET,SET,'arcade_site_read','arcade_site_write'])assert.ok(list.find(tool=>tool.name===name));
 const view=data(await call(f,access,GET,{expected_target_id:target}));assert.equal(view.target_id,target);assert.equal(view.scope,'google_connections_for_this_server');assert.equal(view.gemini_permission_updated,false);
 const setter=view.tools.find(tool=>tool.name===SET);assert.equal(setter.editable,false);assert.equal(setter.annotations.readOnlyHint,false);assert.equal(view.tools.find(tool=>tool.name===GET).annotations.readOnlyHint,true);
 assert.deepEqual(view,f.mcp.geminiSettings());assert.equal(view.deployment.version,'development');
});
test('remote patches, selective resets and full resets share the UI store and preserve other tools',async t=>{
 const {f,access,target}=await setup(t);
 let result=data(await call(f,access,SET,command(target,{read_only_hints:{arcade_status:false,arcade_publish_project:true}})));
 assert.equal(result.saved,true);assert.equal(result.schema_refresh_required,true);assert.equal(result.gemini_permission_updated,false);assert.equal(result.applied_revision,1);
 result=data(await call(f,access,SET,command(target,{read_only_hints:{[GET]:false},reset_tools:['arcade_status']})));
 assert.deepEqual(result.read_only_hints,{arcade_publish_project:true,[GET]:false});
 assert.deepEqual((await f.request(f.adminOrigin+'/api/mcp/gemini',{headers:f.adminHeaders})).value.read_only_hints,result.read_only_hints);
 const catalog=(await f.rpc(access,'tools/list',{})).value.result.tools;assert.equal(catalog.find(t=>t.name===GET).annotations.readOnlyHint,false);assert.equal(catalog.find(t=>t.name===SET).annotations.readOnlyHint,false);
 const ui=await f.request(f.adminOrigin+'/api/mcp/gemini',{json:{expected_target_id:target,expected_revision:result.revision,request_id:'ui-integration',geminiReadOnlyHints:{arcade_status:false}},headers:f.adminHeaders});assert.equal(ui.status,200);
 assert.deepEqual(data(await call(f,access,GET,{expected_target_id:target})).read_only_hints,{arcade_status:false});
 result=data(await call(f,access,SET,{expected_target_id:target,request_id:'reset-all',mode:'reset_all'}));assert.deepEqual(result.read_only_hints,{});
});
test('invalid remote input is rejected atomically, including protected tool, conflicts, bounds and unknown keys',async t=>{
 const {f,access,target}=await setup(t);data(await call(f,access,SET,command(target)));const before=f.mcp.geminiSettings();
 const cases=[
  [null,'INVALID_REQUEST'],[[],'INVALID_REQUEST'],[{},'INVALID_REQUEST'],
  [command(target,{read_only_hints:{[SET]:true}}),'PROTECTED_TOOL'],[command(target,{read_only_hints:{[SET]:false}}),'PROTECTED_TOOL'],[command(target,{reset_tools:[SET]}),'PROTECTED_TOOL'],
  [command(target,{read_only_hints:{not_a_tool:true}}),'UNKNOWN_TOOL'],[command(target,{read_only_hints:{arcade_status:'true'}}),'INVALID_REQUEST'],[command(target,{read_only_hints:{arcade_status:null}}),'INVALID_REQUEST'],[command(target,{read_only_hints:[] }),'INVALID_REQUEST'],[command(target,{read_only_hints:{}}),'INVALID_REQUEST'],
  [command(target,{reset_tools:['arcade_status']}),'INVALID_REQUEST'],[command(target,{reset_tools:['arcade_list_games','arcade_list_games']}),'INVALID_REQUEST'],[command(target,{reset_tools:[null]}),'INVALID_REQUEST'],[command(target,{reset_tools:null}),'INVALID_REQUEST'],
  [command(target,{mode:'reset_all'}),'INVALID_REQUEST'],[command(target,{mode:'other'}),'INVALID_REQUEST'],[command(target,{extra:true}),'INVALID_REQUEST'],[command(target,{expected_revision:-1}),'INVALID_REQUEST'],[command(target,{request_id:'a'.repeat(129)}),'INVALID_REQUEST'],
  [command(target,{read_only_hints:Object.fromEntries(Array.from({length:65},(_,i)=>['unknown'+i,true]))}),'INVALID_REQUEST'],[command(target,{reset_tools:Array.from({length:65},(_,i)=>'unknown'+i)}),'INVALID_REQUEST'],[command(target,{read_only_hints:{['x'.repeat(17000)]:true}}),'TOO_LARGE']
 ];
 for(const [args,code]of cases){error(await call(f,access,SET,args),code);assert.deepEqual(f.mcp.geminiSettings(),before);}
 error(await call(f,access,SET,command('other-server')),'TARGET_MISMATCH');error(await call(f,access,GET,{expected_target_id:'other-server'}),'TARGET_MISMATCH');
 error(await call(f,access,GET,{expected_target_id:target,extra:true}),'INVALID_REQUEST');
});
test('same-ID retry and receipt queries survive restart without overwriting later edits or exposing another owner receipt',async t=>{
 const {f,access,target}=await setup(t),other=await auth(f),args=command(target,{request_id:'stable-intent'});
 const first=data(await call(f,access,SET,args));assert.equal(first.replayed,false);
 data(await call(f,other,SET,command(target,{read_only_hints:{arcade_status:true}})));
 f.restart();const replay=data(await call(f,access,SET,{read_only_hints:args.read_only_hints,mode:args.mode,request_id:args.request_id,expected_target_id:target}));
 assert.equal(replay.replayed,true);assert.equal(replay.applied_revision,first.applied_revision);assert.equal(replay.revision,2);assert.equal(replay.read_only_hints.arcade_status,true);assert.equal(replay.applied_read_only_hints.arcade_status,false);
 error(await call(f,access,SET,{...args,read_only_hints:{arcade_status:true}}),'REQUEST_CONFLICT');
 assert.equal(data(await call(f,access,GET,{expected_target_id:target,request_id:args.request_id})).request.status,'saved');
 assert.equal(data(await call(f,other,GET,{expected_target_id:target,request_id:args.request_id})).request.status,'not_found');
 data(await call(f,other,SET,{...args,read_only_hints:{arcade_list_games:false}}));assert.equal(f.mcp.geminiSettings().revision,3);
});
test('unauthenticated, wrong-scope, expired, revoked and disabled calls cannot save settings',async t=>{
 const {f,access,target}=await setup(t),args=command(target),file=path.join(f.root,'data/mcp-auth.json');
 assert.equal((await call(f,undefined,SET,args)).isError,true);
 for(const patch of [{scope:'arcade:read'},{scope:'arcade:manage',expires:Date.now()-1}]){const db=JSON.parse(fs.readFileSync(file));Object.assign(db.tokens[digest(access)],patch);fs.writeFileSync(file,JSON.stringify(db));f.restart();assert.equal((await call(f,access,SET,args)).isError,true);}
 const valid=await auth(f);f.mcp.revoke();assert.equal((await call(f,valid,SET,args)).isError,true);
 const latest=await auth(f);f.mcp.configure({enabled:false});assert.equal((await f.rpc(latest,'tools/call',{name:SET,arguments:args})).status,503);assert.deepEqual(f.mcp.geminiSettings().read_only_hints,{});
});
test('overlapping partial changes merge and stale full UI saves fail without erasing remote changes',async t=>{
 const {f,access,target}=await setup(t),old=f.mcp.geminiSettings();
 const results=await Promise.all([call(f,access,SET,command(target)),call(f,access,SET,command(target,{read_only_hints:{arcade_list_games:false}}))]);results.forEach(data);
 assert.deepEqual(f.mcp.geminiSettings().read_only_hints,{arcade_status:false,arcade_list_games:false});
 const ui=await f.request(f.adminOrigin+'/api/mcp/gemini',{json:{expected_target_id:target,expected_revision:old.revision,request_id:'stale-ui',geminiReadOnlyHints:{}},headers:f.adminHeaders});assert.equal(ui.status,409);assert.equal(ui.value.code,'REVISION_CONFLICT');
 error(await call(f,access,SET,command(target,{expected_revision:old.revision})),'REVISION_CONFLICT');
});
test('storage failures and live file locks leave settings and receipts unchanged; retry can commit once',async t=>{
 const {f,access,target}=await setup(t),file=path.join(f.root,'data/mcp-settings.json'),held=file+'.held',args=command(target);
 fs.renameSync(file,held);fs.mkdirSync(file);
 try{error(await call(f,access,SET,args),'SETTINGS_STORAGE_FAILED');assert.equal(f.mcp.geminiSettings().revision,0);}finally{fs.rmdirSync(file);fs.renameSync(held,file);}
 assert.equal(data(await call(f,access,GET,{expected_target_id:target,request_id:args.request_id})).request.status,'not_found');
 fs.writeFileSync(file+'.lock',String(process.pid));try{error(await call(f,access,SET,args),'SETTINGS_BUSY');assert.equal(f.mcp.geminiSettings().revision,0);}finally{fs.unlinkSync(file+'.lock');}
 assert.equal(data(await call(f,access,SET,args)).applied_revision,1);assert.equal(data(await call(f,access,SET,args)).replayed,true);
});
test('separate processes share the persistent target, merge patches under lock and retain replay receipts',async t=>{
 const {f,access,target}=await setup(t),file=path.join(f.root,'data/mcp-settings.json');
 const script=`const {createSettingsStore}=require('./lib/mcp-settings-store'),{createGeminiSettings}=require('./lib/mcp-gemini'),{createWorkspace}=require('./lib/mcp-workspace');const [file,root,target,name,owner]=process.argv.slice(1),store=createSettingsStore(file,{}),settings=createGeminiSettings({tools:createWorkspace({root,publicUrl:()=>'',status:()=>({})}).tools,store,deployment:()=>({})});for(let i=0;i<12;i++){let done=false;for(let retry=0;retry<200;retry++){try{settings.call('arcade_set_gemini_settings',{expected_target_id:target,request_id:owner+i,mode:'patch',read_only_hints:{[name]:false}},owner);done=true;break;}catch(e){if(e.code!=='SETTINGS_BUSY')throw e;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5);}}if(!done)throw Error('lock starvation');}console.log(JSON.stringify({target_id:settings.snapshot().target_id}));`;
 const run=promisify(execFile);const results=await Promise.all([['arcade_status','process-a'],['arcade_list_games','process-b']].map(([name,owner])=>run(process.execPath,['-e',script,file,f.root,target,name,owner],{cwd:path.resolve(__dirname,'../..'),windowsHide:true})));
 for(const result of results)assert.equal(JSON.parse(result.stdout).target_id,target);
 const saved=data(await call(f,access,GET,{expected_target_id:target}));assert.equal(saved.revision,24);assert.deepEqual(saved.read_only_hints,{arcade_status:false,arcade_list_games:false});
 const disk=JSON.parse(fs.readFileSync(file));assert.equal(Object.keys(disk.geminiReceipts).length,24);assert.equal(fs.existsSync(file+'.lock'),false);
});
test('legacy protected overrides are ignored and receipt capacity never silently permits replay',async t=>{
 const {f,access,target}=await setup(t),file=path.join(f.root,'data/mcp-settings.json'),state=JSON.parse(fs.readFileSync(file));
 state.geminiReadOnlyHints={[SET]:true,retired:true,arcade_status:false};state.geminiReceipts=Object.fromEntries(Array.from({length:1024},(_,i)=>['fixture'+i,{}]));fs.writeFileSync(file,JSON.stringify(state));f.restart();
 const view=data(await call(f,access,GET,{expected_target_id:target}));assert.deepEqual(view.read_only_hints,{arcade_status:false});assert.equal(view.tools.find(t=>t.name===SET).annotations.readOnlyHint,false);
 error(await call(f,access,SET,command(target)),'REQUEST_LIMIT');assert.equal(f.mcp.geminiSettings().revision,0);
});
