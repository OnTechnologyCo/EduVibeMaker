'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os'),http=require('http'),crypto=require('crypto');
const {createStudio}=require('../../lib/studio'),{createMcp}=require('../../lib/mcp'),{passwordHash}=require('../../lib/admin-common');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-mcp-test-')),repo=path.resolve(__dirname,'../..');
const port=Number(process.env.MCP_TEST_PORT)||19380,adminPort=port+1,accountPort=port+3,origin=`http://127.0.0.1:${port}`,adminOrigin=`http://127.0.0.1:${adminPort}`,accountOrigin=`http://127.0.0.1:${accountPort}`;
let count=0;const ok=(condition,label)=>{assert.ok(condition,label);count++;console.log('PASS '+label);};
async function req(url,{body,headers={},method}={}){const r=await fetch(url,{method:method||(body===undefined?'GET':'POST'),headers,body,redirect:'manual'});const text=await r.text();let value;try{value=JSON.parse(text);}catch{value=text;}return {code:r.status,value,headers:r.headers};}
const json=(body,headers={})=>({body:JSON.stringify(body),headers:{'Content-Type':'application/json',...headers}});
const form=(body,headers={})=>({body:new URLSearchParams(body).toString(),headers:{'Content-Type':'application/x-www-form-urlencoded',...headers}});
const listen=s=>new Promise(r=>s.listen(s===portal?port:accountPort,'127.0.0.1',r));
for(const d of ['data','titles','docs','import'])fs.mkdirSync(path.join(root,d),{recursive:true});
for(const d of ['admin'])fs.cpSync(path.join(repo,d),path.join(root,d),{recursive:true});
for(const n of ['GAME_DEV_GUIDE.md','LICENSING_POLICY.md'])fs.copyFileSync(path.join(repo,n),path.join(root,n));
fs.writeFileSync(path.join(root,'docs/MCP_GUIDE.md'),'MCP test guide');
fs.writeFileSync(path.join(root,'data/admin.json'),JSON.stringify({salt:'test-only-salt',password:passwordHash('test-admin-password','test-only-salt'),providers:{old:{apiKeyProtected:'PRESERVE-OLD'}}}));
const studio=createStudio({root,port:adminPort,portalPort:port});
const mcp=createMcp({root,portalPort:port,accountPort,portalUrl:()=>'',accountUrl:()=>'',studio});studio.setMcp(mcp);
const portal=http.createServer((q,s)=>mcp.handle(q,s)),account=http.createServer((q,s)=>mcp.authorize(q,s));
let bearer;
const rpc=async(method,args={},headers={})=>req(origin+'/mcp',json({jsonrpc:'2.0',id:7,method,params:args},{Authorization:'Bearer '+bearer,Accept:'application/json, text/event-stream',...headers}));
const tool=async(name,args={})=>{const r=await rpc('tools/call',{name,arguments:args});assert.equal(r.code,200);return r.value.result;};
(async()=>{try{
 await Promise.all([listen(portal),listen(account),new Promise(r=>studio.server.listen(adminPort,'127.0.0.1',r))]);
 ok((await req(origin+'/mcp')).code===401,'unauthorized MCP returns OAuth challenge');
 const discovery=await req(origin+'/.well-known/oauth-protected-resource/mcp');ok(discovery.value.resource===origin+'/mcp','protected resource discovery');
 const meta=await req(origin+'/.well-known/oauth-authorization-server');ok(meta.value.code_challenge_methods_supported[0]==='S256','PKCE discovery');
 const anonymous=async(method,params={},headers={})=>req(origin+'/mcp',json({jsonrpc:'2.0',id:9,method,params},{Accept:'application/json, text/event-stream',...headers}));
 ok((await anonymous('initialize',{protocolVersion:'2025-11-25'})).value.result.serverInfo.version==='2.4.0','plugin bootstrap works before login');
 const catalog=await anonymous('tools/list');ok(catalog.code===200&&['arcade_upload_asset','arcade_record_rights','arcade_inspect_game','arcade_publish_project','arcade_site_read','arcade_site_write'].every(n=>catalog.value.result.tools.some(t=>t.name===n)),'tool discovery works before login');
 ok(catalog.value.result.tools.every(t=>t.securitySchemes?.[0]?.type==='oauth2'&&t.securitySchemes[0].scopes[0]==='arcade:manage'&&JSON.stringify(t._meta.securitySchemes)===JSON.stringify(t.securitySchemes)),'all tool descriptors advertise OAuth and compatibility metadata');
 ok((await req(origin+'/mcp',json({jsonrpc:'2.0',method:'notifications/initialized'}))).code===202,'pre-login initialization notification accepted');
 for(const t of catalog.value.result.tools){
  const denied=await anonymous('tools/call',{name:t.name,arguments:{}});
  ok(denied.code===200&&denied.value.result.isError===true&&!denied.value.result.structuredContent&&denied.value.result._meta['mcp/www_authenticate'][0].includes('resource_metadata="'+origin+'/.well-known/oauth-protected-resource/mcp"'),'unauthenticated '+t.name+' triggers login without execution');
  const challenge=denied.value.result._meta['mcp/www_authenticate'][0];
  ok(challenge.includes('error="invalid_token"')&&/error_description="[^"]+"/.test(challenge)&&denied.headers.get('www-authenticate')===challenge,'unauthenticated '+t.name+' includes the OAuth UI error parameters');
 }
 ok(fs.readdirSync(path.join(root,'data/mcp-projects')).length===0&&fs.readdirSync(path.join(root,'import')).length===0,'anonymous calls cannot create projects or publish games');
 ok((await anonymous('tools/call',{name:'arcade_status'},{Authorization:'Bearer invalid'})).value.result.isError,'invalid token triggers login without private status');
 ok((await anonymous('tools/list',{}, {Origin:'https://attacker.invalid'})).code===403,'public discovery still enforces Origin');
 const login=await req(adminOrigin+'/api/login',json({password:'test-admin-password'},{Origin:adminOrigin,'X-Arcade-Request':'1'}));ok(login.code===200,'existing admin credentials work: '+JSON.stringify(login.value));
 const cookie=login.headers.get('set-cookie').split(';')[0],adminHeaders={Cookie:cookie,Origin:adminOrigin,'X-Arcade-Request':'1'};
 ok((await req(adminOrigin+'/api/conversations',json({},adminHeaders))).code===410,'legacy LLM routes removed');
 const settings=await req(adminOrigin+'/api/settings',{headers:{Cookie:cookie}});ok(!JSON.stringify(settings.value).includes('providers'),'provider credentials are not exposed');
 let bad=await req(origin+'/oauth/register',json({redirect_uris:['https://example.com/callback#bad'],token_endpoint_auth_method:'none'}));ok(bad.code===400,'invalid OAuth redirect rejected');
 for(const redirect of ['https://*.example.com/callback','https://example.com;form-action/callback','https://example.com,other.example/callback']){
  bad=await req(origin+'/oauth/register',json({redirect_uris:[redirect],token_endpoint_auth_method:'none'}));ok(bad.code===400,'callback origin cannot inject CSP syntax or wildcards');
 }
 const registration=await req(origin+'/oauth/register',json({client_name:'Integration fixture',redirect_uris:['https://example.com/callback'],token_endpoint_auth_method:'none'}));ok(registration.code===201,'dynamic client registration');
 const client=registration.value.client_id,verifier='a'.repeat(64),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
 const params={client_id:client,redirect_uri:'https://example.com/callback',response_type:'code',resource:origin+'/mcp',code_challenge:challenge,code_challenge_method:'S256',scope:'arcade:manage',state:'original-state'};
 bad=await req(origin+'/oauth/authorize?'+new URLSearchParams({...params,redirect_uri:'https://attacker.invalid/'}));ok(bad.code===400,'unregistered redirect rejected');
 bad=await req(origin+'/oauth/authorize?'+new URLSearchParams({...params,code_challenge_method:'plain'}));ok(bad.code===400,'PKCE plain rejected');
 const authorization=await req(origin+'/oauth/authorize?'+new URLSearchParams(params));ok(authorization.code===302&&authorization.headers.get('location').startsWith(accountOrigin),'consent isolated from game origin');
 const consent=await req(authorization.headers.get('location'));const request=new URL(authorization.headers.get('location')).searchParams.get('request');const csrf=consent.value.match(/name="csrf" value="([a-f0-9]+)"/)[1];const consentCookie=consent.headers.get('set-cookie').split(';')[0];
 ok(consent.headers.get('referrer-policy')==='strict-origin','consent policy preserves browser form Origin without query disclosure');
 ok(consent.headers.get('content-security-policy').split(';').map(v=>v.trim()).includes("form-action 'self' https://example.com"),'form policy permits only self and the registered callback origin');
 for(const originHeaders of [{Origin:'null'},{}]){
  bad=await req(accountOrigin+'/mcp-authorize',form({request,csrf,password:'test-admin-password',decision:'approve'},{...originHeaders,Cookie:consentCookie}));
  ok(bad.code===403,'null or missing consent Origin remains rejected');
 }
 bad=await req(accountOrigin+'/mcp-authorize',form({request,csrf,password:'test-admin-password',decision:'approve'},{Origin:origin,Cookie:consentCookie}));ok(bad.code===403,'game origin cannot approve OAuth');
 bad=await req(accountOrigin+'/mcp-authorize',form({request,csrf:'wrong',password:'test-admin-password',decision:'approve'},{Origin:accountOrigin,Cookie:consentCookie}));ok(bad.code===403,'consent CSRF rejected');
 const approval=await req(accountOrigin+'/mcp-authorize',form({request,csrf,password:'test-admin-password',decision:'approve'},{Origin:accountOrigin,Cookie:consentCookie}));ok(approval.code===303,'password and consent approved');
 ok(approval.headers.get('referrer-policy')==='no-referrer','OAuth callback keeps the no-referrer policy');
 const callback=new URL(approval.headers.get('location'));ok(callback.searchParams.get('state')==='original-state','OAuth state preserved');const code=callback.searchParams.get('code');
 const exchange={grant_type:'authorization_code',client_id:client,redirect_uri:params.redirect_uri,resource:origin+'/mcp',code,code_verifier:verifier};
 bad=await req(origin+'/oauth/token',form({...exchange,code_verifier:'b'.repeat(64)}));ok(bad.code===400,'wrong verifier cannot exchange code');
 const tokens=await req(origin+'/oauth/token',form(exchange));ok(tokens.code===200&&tokens.value.access_token,'OAuth token issued');bearer=tokens.value.access_token;
 ok((await req(origin+'/oauth/token',form(exchange))).code===400,'authorization code replay blocked');
 ok((await rpc('initialize',{protocolVersion:'2025-11-25'})).value.result.protocolVersion==='2025-11-25','MCP initialize');
 ok((await rpc('tools/list')).value.result.tools.length===catalog.value.result.tools.length,'authenticated and anonymous tool discovery agree');
 ok((await rpc('ping',{}, {Origin:'https://attacker.invalid'})).code===403,'MCP hostile Origin rejected');
 ok((await rpc('ping',{}, {'MCP-Protocol-Version':'1900-01-01'})).code===400,'unsupported protocol version rejected');
 ok((await req(origin+'/mcp',json({jsonrpc:'2.0',method:'notifications/initialized'},{Authorization:'Bearer '+bearer}))).code===202,'MCP notification returns 202');
 let opened=await tool('arcade_open_project',{mode:'new',game_id:'fixture-game',title:'Test game'});ok(!opened.isError,'new game project created');let project=opened.structuredContent;
 const p={project_id:project.project_id};
 ok((await tool('arcade_write_files',{...p,expected_revision:0,files:[{path:'../server.js',content:'bad'}]})).isError,'path traversal blocked');
 ok((await tool('arcade_open_project',{mode:'new',game_id:'mcp'})).isError,'reserved route cannot be game ID');
 const contents={'index.html':'<!doctype html><html><body><button id="play">Start</button><script>let points=0;document.querySelector("#play").onclick=()=>points++;</script></body></html>','game.json':JSON.stringify({title:'Fixture',category:'보드'}),'CREDITS.txt':'Independently authored integration fixture.'};contents['RIGHTS_MANIFEST.json']=JSON.stringify({files:Object.keys(contents).map(p=>({path:p,method:'independent integration fixture'}))});
 const write=await tool('arcade_write_files',{...p,expected_revision:0,files:Object.entries(contents).map(([path,content])=>({path,content}))});ok(!write.isError&&write.structuredContent.revision===1,'draft files saved');project=write.structuredContent;
 ok((await tool('arcade_write_files',{...p,expected_revision:0,files:[{path:'test.js',content:'123'}]})).isError,'stale revision rejected');
 ok((await tool('arcade_validate_project',p)).structuredContent.valid,'new game validation');
 const preview=await req(project.preview_url);ok(preview.code===200&&preview.headers.get('content-security-policy').includes('sandbox'),'isolated draft preview');
 ok((await tool('arcade_read_file',{...p,path:'index.html',offset:0,limit:20})).structuredContent.content.length===20,'bounded source read');
 ok((await tool('arcade_publish_project',{...p,expected_revision:1,reviewed:false})).isError,'publication requires explicit review');
 const publish=await tool('arcade_publish_project',{...p,expected_revision:1,reviewed:true});ok(publish.structuredContent.status==='queued','publication queues ZIP');
 await tool('arcade_publish_project',{...p,expected_revision:1,reviewed:true});ok(fs.readdirSync(path.join(root,'import')).length===1,'publication retry does not duplicate ZIP');
 // Simulate tray extraction, then validate update sources and binary preservation.
 const zip=fs.readFileSync(path.join(root,'import',publish.structuredContent.basename+'.zip'));let offset=0;const installed=path.join(root,'titles/fixture-game');fs.mkdirSync(installed);
 while(zip.readUInt32LE(offset)===0x04034b50){const size=zip.readUInt32LE(offset+18),len=zip.readUInt16LE(offset+26),extra=zip.readUInt16LE(offset+28),name=zip.toString('utf8',offset+30,offset+30+len);const start=offset+30+len+extra;const target=path.join(installed,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,zip.subarray(start,start+size));offset=start+size;}
 ok((await tool('arcade_get_project',p)).structuredContent.publication.status==='installed','installation result recognized');
 fs.writeFileSync(path.join(installed,'asset.png'),Buffer.from([1,2,3,4]));const update=await tool('arcade_open_project',{mode:'update',game_id:'fixture-game'});const u={project_id:update.structuredContent.project_id};
 ok((await tool('arcade_write_files',{...u,expected_revision:0,files:[{path:'CREDITS.txt',content:'overwrite'}]})).isError,'original credit protected');
 const changed=await tool('arcade_write_files',{...u,expected_revision:0,files:[{path:'index.html',content:contents['index.html'].replace('Start','Play')} ]});ok(!changed.isError,'existing game source edited');
 fs.writeFileSync(path.join(installed,'extra.txt'),'concurrent change');ok(!(await tool('arcade_validate_project',u)).structuredContent.valid,'concurrent installed changes detected');fs.unlinkSync(path.join(installed,'extra.txt'));
 const updated=await tool('arcade_publish_project',{...u,expected_revision:1,reviewed:true});ok(!updated.isError,'update package queued with base fingerprint');
 const updatedZip=fs.readFileSync(path.join(root,'import',updated.structuredContent.basename+'.zip'));ok(updatedZip.includes(Buffer.from([1,2,3,4]))&&updatedZip.includes(Buffer.from('studioUpdate')),'binary assets and original fingerprint retained');
 const refresh=await req(origin+'/oauth/token',form({grant_type:'refresh_token',client_id:client,resource:origin+'/mcp',refresh_token:tokens.value.refresh_token}));ok(refresh.code===200,'refresh token rotates');
 ok((await req(origin+'/oauth/token',form({grant_type:'refresh_token',client_id:client,resource:origin+'/mcp',refresh_token:tokens.value.refresh_token}))).code===400,'old refresh token replay blocked');
 const saved=fs.readFileSync(path.join(root,'data/mcp-auth.json'),'utf8');ok(!saved.includes(bearer)&&!saved.includes(refresh.value.refresh_token),'only token hashes persisted');
 await req(adminOrigin+'/api/mcp/revoke',json({},adminHeaders));ok((await rpc('ping')).code===401,'admin revoke invalidates access');
 ok((await tool('arcade_status'))._meta['mcp/www_authenticate'].length===1,'revoked tool token prompts login again');
 ok(JSON.parse(fs.readFileSync(path.join(root,'data/admin.json'))).providers.old.apiKeyProtected==='PRESERVE-OLD','legacy private settings preserved');
 console.log(JSON.stringify({passed:count,result:'PASS'}));
}finally{studio.close();portal.close();account.close();portal.closeAllConnections();account.closeAllConnections();fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
