'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {fixture,callbacks,digest}=require('./oauth-fixture.cjs');
test('Google six-callback DCR preserves every URI and binds codes to the selected callback',async t=>{
 const f=await fixture(t),registered=await f.register();assert.equal(registered.status,201);const c=registered.value;
 assert.deepEqual(c.redirect_uris,callbacks);
 for(const uri of callbacks){const code=await f.approve(c,uri);assert.equal((await f.exchange(c,code,callbacks.find(x=>x!==uri))).status,400);assert.equal((await f.exchange(c,code,uri)).status,200);assert.equal((await f.exchange(c,code,uri)).status,400);}
 assert.equal((await f.begin(c,'https://oauth-redirect.googleusercontent.com/r/unregistered')).status,400);
});
test('long opaque state survives approval, with an 8 KiB UTF-8 bound',async t=>{
 const f=await fixture(t),c=(await f.register()).value;
 for(const state of ['s'.repeat(1400),'s'.repeat(8192),'한글+&%='.repeat(400),'한'.repeat(2730)+'ab'])assert.ok(await f.approve(c,callbacks[0],state));
 for(const state of ['', 's'.repeat(8193), '한'.repeat(2731)])assert.equal((await f.begin(c,callbacks[0],state)).status,400);
});
test('confidential Google clients keep refresh tokens through repeated refresh and restart',async t=>{
 const f=await fixture(t);
 for(const method of ['client_secret_post','client_secret_basic']){
  const c=(await f.register(method)).value,tokens=(await f.exchange(c,await f.approve(c))).value;
  for(let n=0;n<2;n++){const r=await f.refresh(c,tokens.refresh_token);assert.equal(r.status,200);assert.equal(r.value.refresh_token,tokens.refresh_token);assert.notEqual(r.value.access_token,tokens.access_token);}
  f.restart();assert.equal((await f.refresh(c,tokens.refresh_token)).value.refresh_token,tokens.refresh_token);
  const saved=fs.readFileSync(path.join(f.root,'data/mcp-auth.json'),'utf8');for(const secret of [c.client_secret,tokens.access_token,tokens.refresh_token])assert.ok(!saved.includes(secret));
 }
});
test('public Google and existing non-Google clients retain refresh rotation and replay rejection',async t=>{
 const f=await fixture(t);
 for(const [method,uris] of [['none',callbacks],['client_secret_post',['https://chatgpt.com/connector_platform/oauth/callback']],['client_secret_basic',['https://claude.ai/api/mcp/auth_callback']],['none',['http://127.0.0.1:12345/callback']]]){
  const c=(await f.register(method,uris)).value,first=await f.exchange(c,await f.approve(c,uris[0]),uris[0]);assert.equal(first.status,200);
  const next=await f.refresh(c,first.value.refresh_token);assert.equal(next.status,200);assert.notEqual(next.value.refresh_token,first.value.refresh_token);assert.equal((await f.refresh(c,first.value.refresh_token)).status,400);
 }
});
test('Google callback lists reject duplicates, mixed services, excess and noncanonical official URLs',async t=>{
 const f=await fixture(t);
 const bad=[[],[callbacks[0],callbacks[0]],[...callbacks,'https://oauth-redirect.googleusercontent.com/r/extra'],[callbacks[0],'https://example.com/cb'],...[':443/r/id','/r/id?x=1','/r/id#fragment','/r/%69d','/r/id/extra','/r/*','/r/id\n','/r/id\t','\\r\\id'].map(s=>['https://oauth-redirect.googleusercontent.com'+s]),['https://user@oauth-redirect.googleusercontent.com/r/id']];
 for(const uris of bad)assert.equal((await f.register('client_secret_post',uris)).status,400,JSON.stringify(uris));
 assert.equal(f.mcp.status().clients.length,0);
});
test('Google lookalike callback domains never receive persistent refresh treatment',async t=>{
 const f=await fixture(t),uri='https://oauth-redirect.googleusercontent.com.attacker.invalid/r/id',c=(await f.register('client_secret_post',[uri])).value;
 const first=await f.exchange(c,await f.approve(c,uri),uri),next=await f.refresh(c,first.value.refresh_token);assert.equal(next.status,200);assert.notEqual(next.value.refresh_token,first.value.refresh_token);
});
test('Google flow preserves PKCE, secret, resource, scope, consent and client isolation',async t=>{
 const f=await fixture(t),c=(await f.register()).value,other=(await f.register()).value;
 assert.equal((await f.begin(c,undefined,undefined,{scope:'other'})).status,400);
 assert.equal((await f.begin(c,undefined,undefined,{resource:'https://other.invalid/mcp'})).status,400);
 assert.equal((await f.begin(c,undefined,undefined,{code_challenge_method:'plain'})).status,400);
 const step=await f.consent(c);
 for(const override of [{headers:{...step.headers,Origin:'https://gemini.google.com'}},{form:{...step.form,csrf:'bad'}},{form:{...step.form,password:'bad'}}])assert.ok((await f.request(f.accountOrigin+'/mcp-authorize',{...step,...override})).status>=400);
 const code=await f.approve(c);
 for(const override of [{code_verifier:'b'.repeat(64)},{client_secret:'bad'},{resource:'https://other.invalid/mcp'}])assert.ok((await f.exchange(c,code,callbacks[0],override)).status>=400);
 assert.ok((await f.exchange(other,code)).status>=400);
 const first=await f.exchange(c,code);assert.equal(first.status,200);assert.ok((await f.refresh(other,first.value.refresh_token)).status>=400);
 assert.ok((await f.refresh(c,first.value.refresh_token,{client_secret:'bad'})).status>=400);
 assert.ok((await f.refresh(c,first.value.refresh_token,{scope:'other'})).status>=400);
 const status=await f.rpc(first.value.access_token);assert.equal(status.value.result.isError,false);assert.equal(status.value.result.structuredContent.name,'BillionArcade');
 assert.equal((await f.rpc(undefined)).value.result.isError,true);
});
test('refresh rollback preserves valid grants after a storage failure',async t=>{
 const f=await fixture(t),c=(await f.register()).value,first=(await f.exchange(c,await f.approve(c))).value;
 const file=path.join(f.root,'data/mcp-auth.json'),held=file+'.held';fs.renameSync(file,held);fs.mkdirSync(file);
 try{assert.ok((await f.refresh(c,first.refresh_token)).status>=400);}finally{fs.rmdirSync(file);fs.renameSync(held,file);}
 const retry=await f.refresh(c,first.refresh_token);assert.equal(retry.status,200);assert.equal(retry.value.refresh_token,first.refresh_token);
});
test('revocation and owner revocation invalidate persistent Google refresh',async t=>{
 const f=await fixture(t),c=(await f.register()).value,first=(await f.exchange(c,await f.approve(c))).value,a=f.auth(c);
 assert.equal((await f.request(f.origin+'/oauth/revoke',{form:{...a.fields,token:first.refresh_token},headers:a.headers})).status,200);
 assert.equal((await f.refresh(c,first.refresh_token)).status,400);
 const second=(await f.exchange(c,await f.approve(c))).value;f.mcp.revoke();assert.equal((await f.refresh(c,second.refresh_token)).status,400);assert.equal((await f.rpc(second.access_token)).value.result.isError,true);
});
test('client authentication rejects mixed credentials on token and revocation endpoints',async t=>{
 const f=await fixture(t),c=(await f.register('client_secret_basic')).value;
 for(const endpoint of ['/oauth/token','/oauth/revoke']){
  const a=f.auth(c),bad=await f.request(f.origin+endpoint,{form:{client_id:c.client_id,client_secret:c.client_secret,resource:f.origin+'/mcp',grant_type:'refresh_token',refresh_token:'fixture-invalid'},headers:a.headers});assert.equal(bad.status,401);
 }
 const pub=(await f.register('none')).value;
 assert.equal((await f.token(pub,{grant_type:'refresh_token',refresh_token:'fixture-invalid',client_secret:'unexpected'})).status,401);
});
test('failed registration and code exchange do not leave phantom clients or consume codes',async t=>{
 const f=await fixture(t),c=(await f.register()).value,code=await f.approve(c),file=path.join(f.root,'data/mcp-auth.json'),held=file+'.held';
 fs.renameSync(file,held);fs.mkdirSync(file);
 try{assert.equal((await f.register()).status,503);assert.equal(f.mcp.status().clients.length,1);assert.equal((await f.exchange(c,code)).status,503);}finally{fs.rmdirSync(file);fs.renameSync(held,file);}
 assert.equal((await f.exchange(c,code)).status,200);assert.equal((await f.exchange(c,code)).status,400);
});
test('Google refresh extends its finite lifetime, without reviving expired tokens',async t=>{
 const f=await fixture(t),c=(await f.register()).value,first=(await f.exchange(c,await f.approve(c))).value,file=path.join(f.root,'data/mcp-auth.json');
 let db=JSON.parse(fs.readFileSync(file));db.refresh[digest(first.refresh_token)].expires=Date.now()+60000;fs.writeFileSync(file,JSON.stringify(db));f.restart();
 assert.equal((await f.refresh(c,first.refresh_token)).status,200);db=JSON.parse(fs.readFileSync(file));assert.ok(db.refresh[digest(first.refresh_token)].expires>Date.now()+89*86400000);
 db.refresh[digest(first.refresh_token)].expires=Date.now()-1;fs.writeFileSync(file,JSON.stringify(db));f.restart();assert.equal((await f.refresh(c,first.refresh_token)).status,400);
});
test('OAuth diagnostics contain only bounded fixed reasons, never credentials or request content',async t=>{
 const f=await fixture(t),c=(await f.register()).value,secretState='SECRET_STATE_MARKER',code=await f.approve(c,callbacks[0],secretState),first=(await f.exchange(c,code)).value;
 await f.register('unsupported-secret-marker');await f.register('none',[callbacks[0],callbacks[0]]);
 const entries=f.mcp.diagnostics();assert.ok(entries.some(e=>e.stage==='client_registration'&&e.reason==='accepted'));assert.ok(entries.some(e=>e.reason==='callback_invalid'));assert.ok(entries.some(e=>e.reason==='auth_method_unsupported'));
 const encoded=JSON.stringify(entries);for(const value of [c.client_id,c.client_secret,code,secretState,first.access_token,first.refresh_token,callbacks[0],'unsupported-secret-marker','fixture-password'])assert.ok(!encoded.includes(value));
 for(let n=0;n<45;n++)await f.begin(c,'https://example.com/not-registered');
 assert.equal(f.mcp.diagnostics().length,40);for(const e of f.mcp.diagnostics())assert.deepEqual(Object.keys(e).sort(),['reason','stage','status','time']);
 assert.equal(f.mcp.status().oauthDiagnostics,undefined);f.restart();assert.equal(f.mcp.diagnostics().length,0);
});

test('Gemini OIDC discovery, omitted/trailing-slash resource, padded PKCE, and empty Accept header work',async t=>{
 const f=await fixture(t);
 // 1) OpenID Configuration & trailing-slash protected resource discovery
 const oidc=await f.request(f.origin+'/.well-known/openid-configuration');
 assert.equal(oidc.status,200);
 assert.equal(oidc.value.registration_endpoint,f.origin+'/oauth/register');
 const prm=await f.request(f.origin+'/.well-known/oauth-protected-resource/mcp/');
 assert.equal(prm.status,200);
 assert.equal(prm.value.resource,f.origin+'/mcp');
 // 2) OAuth flow when client omits resource or passes trailing slash /mcp/ + padded S256 challenge
 const c=(await f.register()).value;
 const verifier='a'.repeat(64);
 const challenge=require('node:crypto').createHash('sha256').update(verifier).digest('base64url')+'=';
 const start=await f.begin(c,callbacks[0],'state-no-res',{resource:'',code_challenge:challenge});
 assert.equal(start.status,302);
 const loc=start.headers.get('location');
 const page=await f.request(loc);assert.equal(page.status,200);
 const csp=page.headers.get('content-security-policy');
 assert.ok(csp.includes('https://gemini.google.com')&&csp.includes('https://accounts.google.com'),'Google OAuth consent CSP must allow multi-hop Gemini redirects');
 assert.ok(!page.value.includes('minlength='),'Consent password input must not silently block submit on mobile');
 const csrf=page.value.match(/name="csrf" value="([a-f0-9]+)"/)[1];
 const res=await f.request(f.accountOrigin+'/mcp-authorize',{
  form:{request:new URL(loc).searchParams.get('request'),csrf,password:'fixture-password',decision:'approve'},
  headers:{Origin:f.accountOrigin,Cookie:page.headers.get('set-cookie').split(';')[0]},
 });
 assert.equal(res.status,303);
 const code=new URL(res.headers.get('location')).searchParams.get('code');
 assert.ok(code);
 // Exchange with trailing slash resource
 const ex=await f.exchange(c,code,callbacks[0],{resource:f.origin+'/mcp/',code_verifier:verifier});
 assert.equal(ex.status,200);
 // Refresh with omitted resource
 const rf=await f.refresh(c,ex.value.refresh_token,{resource:''});
 assert.equal(rf.status,200);
 assert.equal(rf.value.refresh_token,ex.value.refresh_token);
 // 3) Streamable HTTP with empty Accept, 2024-11-05 protocol version, and aistudio.google.com Origin
 const init=await f.request(f.origin+'/mcp',{
  json:{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'gemini-test',version:'1.0'}}},
  headers:{'MCP-Protocol-Version':'2024-11-05','Origin':'https://aistudio.google.com'},
 });
 assert.equal(init.status,200);
 assert.equal(init.value.result.serverInfo.name,'billion-arcade');
});
