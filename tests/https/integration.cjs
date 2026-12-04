'use strict';
// 실제 Caddy + 인증서 검증 + 두 HTTPS 주소의 OAuth 격리. 임시 CA를 OS에 설치하지 않습니다.
const assert=require('assert/strict'),fs=require('fs'),path=require('path'),os=require('os'),http=require('http'),https=require('https'),crypto=require('crypto');
const {createHttpsManager,validate,caddyConfig}=require('../../lib/https-manager');
const {createMcp}=require('../../lib/mcp'),{createStudio}=require('../../lib/studio'),{passwordHash}=require('../../lib/admin-common');
const repo=path.resolve(__dirname,'../..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-https-'));
const port=19480,accountPort=19483,adminPort=19481,httpsPort=19443,loginPort=19444,challengePort=19484;
const helperPath=process.env.ARCADE_HTTPS_BINARY||path.join(repo,'dist/runtime/ArcadeHttps.exe');
let count=0,ca;const ok=(v,label)=>{assert.ok(v,label);count++;console.log('PASS '+label);};
for(const d of ['data/https','titles','docs','import'])fs.mkdirSync(path.join(root,d),{recursive:true});
for(const d of ['admin','ui'])fs.cpSync(path.join(repo,d),path.join(root,d),{recursive:true});
fs.writeFileSync(path.join(root,'data/admin.json'),JSON.stringify({salt:'https-fixture',password:passwordHash('fixture-password-123','https-fixture')}));
const settings={enabled:true,mode:'local',hosts:['127.0.0.1','localhost'],httpsPort,loginPort,challengePort,email:''};
fs.writeFileSync(path.join(root,'data/https/settings.json'),JSON.stringify(settings));
const manager=createHttpsManager({root,gamePort:port,accountPort,adminPort,helperPath});
const studio=createStudio({root,port:adminPort,portalPort:port,httpsManager:manager});
const shared={},mcps=manager.pairs().map(pair=>({pair,mcp:createMcp({root,portalPort:port,accountPort,studio,shared,portalUrl:()=>pair.game,accountUrl:()=>pair.account})}));
studio.setMcp(mcps[0].mcp);
const router=service=>(q,s)=>{const pair=manager.match(q,service),m=mcps.find(x=>x.pair.game===pair?.game);if(!m){s.writeHead(403);return s.end();}if(q.url==='/headers'){s.setHeader('Content-Type','application/json');return s.end(JSON.stringify({host:q.headers.host,proto:q.headers['x-forwarded-proto'],ip:q.headers['x-forwarded-for']}));}if(service==='game')m.mcp.handle(q,s);else m.mcp.authorize(q,s);};
const game=http.createServer(router('game')),account=http.createServer(router('account'));
function req(url,{body,headers={}}={}){return new Promise((resolve,reject)=>{const r=(url.startsWith('https:')?https:http).request(url,{ca,method:body===undefined?'GET':'POST',headers,agent:false},s=>{let text='';s.on('data',b=>text+=b);s.on('end',()=>{let value;try{value=JSON.parse(text);}catch{value=text;}resolve({code:s.statusCode,headers:s.headers,value});});});r.on('error',reject);r.setTimeout(4000,()=>r.destroy(Error('timeout')));r.end(body);});}
const json=(b,headers={})=>({body:JSON.stringify(b),headers:{'Content-Type':'application/json',Accept:'application/json',...headers}});
const form=(b,headers={})=>({body:new URLSearchParams(b).toString(),headers:{'Content-Type':'application/x-www-form-urlencoded',...headers}});
const rpc=(base,token)=>req(base+'/mcp',json({jsonrpc:'2.0',id:1,method:'ping'},token?{Authorization:'Bearer '+token}:{}));
async function ready(){for(let i=0;i<80;i++){const s=manager.snapshot();if(s.ready){ca=manager.ca();try{if((await req(mcps[0].pair.game+'/headers')).code===200)return;}catch{}}await new Promise(r=>setTimeout(r,250));}throw Error('HTTPS startup failed: '+JSON.stringify(manager.snapshot()));}
async function authorize(pair,other){
 const reg=await req(pair.game+'/oauth/register',json({redirect_uris:['https://example.com/callback'],token_endpoint_auth_method:'none'}));ok(reg.code===201,'DCR via '+pair.game);
 const client=reg.value.client_id,verifier=crypto.randomBytes(48).toString('base64url'),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
 const params={client_id:client,redirect_uri:'https://example.com/callback',response_type:'code',resource:pair.game+'/mcp',code_challenge:challenge,code_challenge_method:'S256',scope:'arcade:manage',state:'https-state'};
 const auth=await req(pair.game+'/oauth/authorize?'+new URLSearchParams(params));ok(auth.code===302&&auth.headers.location.startsWith(pair.account+'/'),'separate HTTPS login origin');
 const page=await req(auth.headers.location);ok(page.code===200&&page.value.includes('관리자 비밀번호')&&page.headers['set-cookie'][0].includes('Secure'),'login page and Secure cookie');
 ok(page.headers['referrer-policy']==='strict-origin','HTTPS consent preserves form Origin without request query disclosure');
 const request=new URL(auth.headers.location).searchParams.get('request'),csrf=page.value.match(/name="csrf" value="([a-f0-9]+)"/)[1],cookie=page.headers['set-cookie'][0].split(';')[0];
 ok((await req(other.account+'/mcp-authorize?request='+request)).code===400,'consent cannot move to another HTTPS address');
 const approval=await req(pair.account+'/mcp-authorize',form({request,csrf,password:'fixture-password-123',decision:'approve'},{Origin:pair.account,Cookie:cookie}));ok(approval.code===303,'existing administrator password approves HTTPS login');
 const callback=new URL(approval.headers.location);assert.equal(callback.searchParams.get('state'),'https-state');
 const tokens=await req(pair.game+'/oauth/token',form({grant_type:'authorization_code',client_id:client,redirect_uri:params.redirect_uri,resource:pair.game+'/mcp',code:callback.searchParams.get('code'),code_verifier:verifier}));ok(tokens.code===200&&tokens.value.access_token,'HTTPS PKCE token exchange');return tokens.value.access_token;
}
(async()=>{try{
 for(const bad of [{...settings,httpsPort:port},{...settings,hosts:['https://example.com/']},{...settings,mode:'letsencrypt',hosts:['192.168.0.2']},{...settings,loginPort:httpsPort}])assert.throws(()=>validate(bad,[port,accountPort,adminPort]));ok(true,'invalid/private ACME settings and port collisions rejected');
 const pub=caddyConfig({...settings,mode:'letsencrypt',hosts:['8.8.8.8']},{root,gamePort:port,accountPort});assert.equal(pub.apps.tls.automation.policies[0].issuers[0].profile,'shortlived');ok(true,'public IP requests short-lived ACME profile');
 ok(!manager.match({socket:{remoteAddress:'192.0.2.1'},headers:{host:'localhost:'+httpsPort,'x-forwarded-proto':'https'}},'game'),'forwarded headers from remote peers rejected');
 await Promise.all([[game,port],[account,accountPort],[studio.server,adminPort]].map(([s,p])=>new Promise(r=>s.listen(p,'127.0.0.1',r))));
 await manager.start();await ready();ok(true,'automatic local certificates and verified TLS handshake');
 const fingerprint=new crypto.X509Certificate(ca).fingerprint256;
 const [a,b]=mcps.map(x=>x.pair);
 for(const p of [a,b]){
  const meta=await req(p.game+'/.well-known/oauth-protected-resource/mcp');ok(meta.value.resource===p.game+'/mcp','OAuth discovery uses current HTTPS origin');
  const catalog=await req(p.game+'/mcp',json({jsonrpc:'2.0',id:1,method:'tools/list'}));ok(catalog.value.result.tools.length===10,'MCP tools discoverable over verified HTTPS');
  const head=await req(p.game+'/headers',{headers:{'X-Forwarded-For':'1.2.3.4','X-Forwarded-Proto':'http'}});ok(head.value.proto==='https'&&['127.0.0.1','::1'].includes(head.value.ip)&&head.value.host===new URL(p.game).host,'proxy overwrites untrusted forwarded headers');
 }
 const t1=await authorize(a,b),t2=await authorize(b,a);
 ok((await rpc(a.game,t1)).code===200&&(await rpc(b.game,t2)).code===200,'both HTTPS grants remain active in shared storage');
 ok((await rpc(b.game,t1)).code===401&&(await rpc(a.game,t2)).code===401,'access tokens cannot cross resource origins');
 const auth=JSON.parse(fs.readFileSync(path.join(root,'data/mcp-auth.json')));ok(Object.keys(auth.clients).length===2&&Object.keys(auth.tokens).length===2,'one origin cannot overwrite another origin OAuth records');
 const admin='http://127.0.0.1:'+adminPort;ok((await req(admin+'/api/https')).code===401,'HTTPS settings require admin login');
 const login=await req(admin+'/api/login',json({password:'fixture-password-123'},{Origin:admin,'X-Arcade-Request':'1'}));const headers={Cookie:login.headers['set-cookie'][0].split(';')[0],Origin:admin,'X-Arcade-Request':'1'};
 const cert=await req(admin+'/api/https/ca',{headers});ok(cert.code===200&&String(cert.value).includes('BEGIN CERTIFICATE')&&!String(cert.value).includes('PRIVATE KEY'),'admin download exposes public CA only');
 ok((await req(admin+'/api/https/settings',json({...settings,revision:'stale'},headers))).code===409,'concurrent settings edit rejected');
 await manager.restart();await ready();ok(new crypto.X509Certificate(manager.ca()).fingerprint256===fingerprint,'restart preserves CA and existing certificates');
 mcps[0].mcp.revoke();ok((await rpc(a.game,t1)).code===401&&(await rpc(b.game,t2)).code===401,'admin revoke applies to all HTTPS origins');
 mcps[0].mcp.configure({enabled:false});ok((await rpc(b.game,t2)).code===503,'admin disable applies to all HTTPS origins');
 console.log(JSON.stringify({passed:count,result:'PASS'}));
}finally{await manager.close();for(const s of [game,account]){s.close();s.closeAllConnections();}studio.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:200});}})().catch(e=>{console.error(e);process.exitCode=1;});
