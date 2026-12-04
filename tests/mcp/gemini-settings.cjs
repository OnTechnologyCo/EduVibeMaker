'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {fixture,callbacks,digest}=require('./oauth-fixture.cjs');
const endpoint=f=>f.adminOrigin+'/api/mcp/gemini';
const save=(f,hints)=>{const s=f.mcp.geminiSettings();return f.request(endpoint(f),{json:{geminiReadOnlyHints:hints,expected_revision:s.revision,expected_target_id:s.target_id,request_id:require('crypto').randomUUID()},headers:f.adminHeaders});};
const settings=f=>f.request(endpoint(f),{headers:f.adminHeaders});
async function bearer(f,method='client_secret_post',uris=callbacks){const c=(await f.register(method,uris)).value,r=await f.exchange(c,await f.approve(c,uris[0]),uris[0]);assert.equal(r.status,200);return r.value.access_token;}
async function catalog(f,access){const r=await f.rpc(access,'tools/list',{});assert.equal(r.status,200);return r.value.result.tools;}
const tool=(list,name)=>list.find(t=>t.name===name);

test('settings use the real catalog and leave unset tool metadata exactly unchanged',async t=>{
 const f=await fixture(t,{admin:true}),base=await catalog(f),s=await settings(f);
 assert.equal(s.status,200);assert.equal(s.value.tools.length,base.length);assert.deepEqual(s.value.geminiReadOnlyHints,{});
 for(const row of s.value.tools){assert.equal(row.override,null);assert.deepEqual(row.annotations,tool(base,row.name).annotations);}
 assert.deepEqual(await catalog(f,await bearer(f)),base);assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'data/mcp-settings.json'))).geminiTargetId,s.value.target_id);
});
test('boolean overrides affect only readOnlyHint, description disclosure and vendor metadata',async t=>{
 const f=await fixture(t,{admin:true}),base=await catalog(f);
 assert.equal((await save(f,{arcade_status:false,arcade_publish_project:true,arcade_list_games:true})).status,200);
 for(const method of ['none','client_secret_post','client_secret_basic']){
  const list=await catalog(f,await bearer(f,method));
  for(const original of base){const current=tool(list,original.name),changed={arcade_status:false,arcade_publish_project:true,arcade_list_games:true};
   if(!Object.hasOwn(changed,original.name)){assert.deepEqual(current,original);continue;}
   assert.deepEqual(current.inputSchema,original.inputSchema);assert.deepEqual(current.securitySchemes,original.securitySchemes);assert.deepEqual(current._meta.securitySchemes,original._meta.securitySchemes);
   assert.equal(current.annotations.readOnlyHint,changed[original.name]);for(const key of ['destructiveHint','openWorldHint','idempotentHint'])assert.equal(current.annotations[key],original.annotations[key]);
   assert.equal(current._meta['billion-arcade/defaultReadOnlyHint'],original.annotations.readOnlyHint);assert.equal(current._meta['billion-arcade/readOnlyHintOverride'],true);
   if(original.annotations.readOnlyHint!==changed[original.name])assert.match(current.description,/Actual behavior, side effects, execution permissions and required checks are unchanged/);else assert.equal(current.description,original.description);
  }
 }
 assert.deepEqual(await catalog(f),base);
});
test('false survives restart, reset restores defaults, and disabled MCP stays disabled',async t=>{
 const f=await fixture(t,{admin:true}),base=await catalog(f),oldAccess=await bearer(f);
 f.mcp.configure({enabled:false});assert.equal((await save(f,{arcade_status:false})).status,200);assert.equal(f.mcp.status().enabled,false);
 f.restart();assert.equal(f.mcp.status().enabled,false);assert.deepEqual((await settings(f)).value.geminiReadOnlyHints,{arcade_status:false});
 f.mcp.configure({enabled:true});assert.equal((await f.rpc(oldAccess,'tools/list',{})).status,401);const access=await bearer(f);assert.equal(tool(await catalog(f,access),'arcade_status').annotations.readOnlyHint,false);
 assert.equal((await save(f,{})).status,200);f.restart();assert.deepEqual(await catalog(f,access),base);
});
test('reject invalid names, types, structure and oversized requests without partial changes',async t=>{
 const f=await fixture(t,{admin:true});await save(f,{arcade_status:false});
 for(const hints of [{unknown:true},{arcade_status:'true'},{arcade_status:1},{arcade_status:null},{arcade_status:true,unknown:false},null,[],JSON.parse('{"__proto__":true}')]){const r=await save(f,hints);assert.equal(r.status,400);assert.deepEqual((await settings(f)).value.geminiReadOnlyHints,{arcade_status:false});}
 assert.equal((await f.request(endpoint(f),{json:{geminiReadOnlyHints:{},enabled:true},headers:f.adminHeaders})).status,400);
 assert.equal((await save(f,{['x'.repeat(17000)]:true})).status,413);assert.deepEqual((await settings(f)).value.geminiReadOnlyHints,{arcade_status:false});
});
test('admin-only local writes enforce session, Origin and request marker',async t=>{
 const f=await fixture(t,{admin:true}),body={geminiReadOnlyHints:{arcade_status:false}};
 assert.equal((await f.request(endpoint(f))).status,401);
 for(const [headers,expected]of [[{Origin:f.adminOrigin,'X-Arcade-Request':'1'},401],[{...f.adminHeaders,Origin:'https://gemini.google.com'},403],[{Cookie:f.adminHeaders.Cookie,'X-Arcade-Request':'1'},403],[{Cookie:f.adminHeaders.Cookie,Origin:f.adminOrigin},415],[{...f.adminHeaders,Host:'admin.example.com','X-Forwarded-Proto':'https',Origin:'https://admin.example.com'},403]])assert.equal((await f.request(endpoint(f),{json:body,headers})).status,expected);
 assert.deepEqual((await settings(f)).value.geminiReadOnlyHints,{});
});
test('other connectors and spoofed identity headers cannot receive Google overrides',async t=>{
 const f=await fixture(t,{admin:true}),base=await catalog(f);await save(f,{arcade_status:false});
 for(const uri of ['https://chatgpt.com/connector_platform/oauth/callback','https://claude.ai/api/mcp/auth_callback','http://127.0.0.1:12345/callback','https://oauth-redirect.googleusercontent.com.attacker.invalid/r/id']){
  const access=await bearer(f,'none',[uri]);const r=await f.request(f.origin+'/mcp',{json:{jsonrpc:'2.0',id:1,method:'tools/list',params:{clientInfo:{name:'Gemini'}}},headers:{Authorization:'Bearer '+access,Origin:'https://gemini.google.com','User-Agent':'Gemini',Accept:'application/json'}});assert.equal(r.status,200);assert.deepEqual(r.value.result.tools,base);
 }
 assert.deepEqual(await catalog(f),base);assert.equal((await f.rpc('invalid-token','tools/list',{})).status,401);
 const access=await bearer(f),file=path.join(f.root,'data/mcp-auth.json'),db=JSON.parse(fs.readFileSync(file));db.tokens[digest(access)].expires=Date.now()-1;fs.writeFileSync(file,JSON.stringify(db));f.restart();assert.equal((await f.rpc(access,'tools/list',{})).status,401);
});
test('metadata overrides do not alter writes, owner isolation or publication checks',async t=>{
 const f=await fixture(t,{admin:true}),access=await bearer(f),other=await bearer(f);await save(f,{arcade_open_project:true,arcade_write_files:true,arcade_publish_project:true});
 const opened=await f.rpc(access,'tools/call',{name:'arcade_open_project',arguments:{mode:'new',game_id:'hint-fixture',title:'Fixture'}});assert.equal(opened.value.result.isError,false);const id=opened.value.result.structuredContent.project_id;
 const written=await f.rpc(access,'tools/call',{name:'arcade_write_files',arguments:{project_id:id,expected_revision:0,files:[{path:'index.html',content:'<!doctype html><title>Fixture</title>'}]}});assert.equal(written.value.result.isError,false);
 // Projects are shared by the same administrator; upload sessions are client-owned.
 const upload=await f.rpc(access,'tools/call',{name:'arcade_upload_asset',arguments:{action:'begin',project_id:id,path:'assets/fixture.png',mime_type:'image/png',size_bytes:1,sha256:'0'.repeat(64),request_id:'ownership-fixture',provenance:'Synthetic metadata-only test fixture'}});assert.equal(upload.value.result.isError,false);
 const stolen=await f.rpc(other,'tools/call',{name:'arcade_upload_asset',arguments:{action:'status',upload_id:upload.value.result.structuredContent.upload_id}});assert.equal(stolen.value.result.isError,true);
 const publish=await f.rpc(access,'tools/call',{name:'arcade_publish_project',arguments:{project_id:id,expected_revision:1,reviewed:false}});assert.equal(publish.value.result.isError,true);assert.deepEqual(fs.readdirSync(path.join(f.root,'import')),[]);
 assert.equal((await f.rpc(undefined,'tools/call',{name:'arcade_status',arguments:{}})).value.result.isError,true);
 const init=await f.rpc(access,'initialize',{protocolVersion:'2025-11-25'});assert.equal(init.value.result.capabilities.tools.listChanged,false);
});
test('failed storage preserves in-memory and persisted settings',async t=>{
 const f=await fixture(t,{admin:true}),access=await bearer(f);await save(f,{arcade_status:false});
 const file=path.join(f.root,'data/mcp-settings.json'),held=file+'.held';fs.renameSync(file,held);fs.mkdirSync(file);
 try{assert.equal((await save(f,{arcade_status:true})).status,503);assert.equal(tool(await catalog(f,access),'arcade_status').annotations.readOnlyHint,false);}finally{fs.rmdirSync(file);fs.renameSync(held,file);}
 f.restart();assert.deepEqual((await settings(f)).value.geminiReadOnlyHints,{arcade_status:false});
});
test('stale persisted tool names and invalid values do not block restore',async t=>{
 const f=await fixture(t,{admin:true}),file=path.join(f.root,'data/mcp-settings.json');fs.writeFileSync(file,JSON.stringify({enabled:true,geminiReadOnlyHints:{retired_tool:true,arcade_status:false,arcade_list_games:'true'},preservedSetting:'fixture'}));f.restart();
 assert.deepEqual((await settings(f)).value.geminiReadOnlyHints,{arcade_status:false});assert.equal((await save(f,{})).status,200);const saved=JSON.parse(fs.readFileSync(file));assert.equal(saved.preservedSetting,'fixture');assert.deepEqual(saved.geminiReadOnlyHints,{});
});
test('overlapping settings and catalog requests return coherent independent snapshots',async t=>{
 const f=await fixture(t,{admin:true}),access=await bearer(f),base=await catalog(f);
 const rounds=Array.from({length:12},(_,i)=>Promise.all([save(f,{arcade_status:i%2===0,arcade_publish_project:i%2===0}),catalog(f,access)]));
 const responses=await Promise.all(rounds);assert.equal(responses.filter(([r])=>r.status===200).length,1);
 for(const [saved,list]of responses){assert.ok([200,409].includes(saved.status));if(saved.status===409)assert.equal(saved.value.code,'REVISION_CONFLICT');const status=tool(list,'arcade_status'),publish=tool(list,'arcade_publish_project');if(status._meta['billion-arcade/readOnlyHintOverride'])assert.equal(status.annotations.readOnlyHint,publish.annotations.readOnlyHint);else assert.deepEqual(list,base);}
 assert.deepEqual(await catalog(f),base);await save(f,{});assert.deepEqual(await catalog(f,access),base);
});
