'use strict';
// Isolated HTTP fixtures: no real Google account, credentials or installed data.
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {createMcp}=require('../../lib/mcp');
const {createStudio}=require('../../lib/studio'),{passwordHash}=require('../../lib/admin-common');
const callbacks=['oauth-redirect.googleusercontent.com','oauth-redirect-sandbox.googleusercontent.com','oauth-redirect-test.googleusercontent.com'].flatMap(host=>['r','a'].map(route=>`https://${host}/${route}/arcade-fixture`));
const verifier='a'.repeat(64),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
async function fixture(t,{admin=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-gemini-'));
 for(const d of ['data','titles','docs','import'])fs.mkdirSync(path.join(root,d));
 let mcp,studio;
 const portal=http.createServer({maxHeaderSize:32*1024},(q,s)=>mcp.handle(q,s)),account=http.createServer((q,s)=>mcp.authorize(q,s));
 t.after(async()=>{for(const s of [portal,account,studio?.server].filter(Boolean)){s.closeAllConnections();await new Promise(resolve=>s.close(resolve));}const resolved=path.resolve(root);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));assert.ok(path.basename(resolved).startsWith('arcade-gemini-'));fs.rmSync(resolved,{recursive:true,force:true});});
 for(const s of [portal,account])await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 const origin=`http://127.0.0.1:${portal.address().port}`,accountOrigin=`http://127.0.0.1:${account.address().port}`;
 let adminOrigin;
 if(admin){
  const probe=http.createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  fs.cpSync(path.resolve(__dirname,'../../admin'),path.join(root,'admin'),{recursive:true});fs.cpSync(path.resolve(__dirname,'../../ui'),path.join(root,'ui'),{recursive:true});
  fs.writeFileSync(path.join(root,'data/admin.json'),JSON.stringify({salt:'gemini-settings-fixture',password:passwordHash('fixture-password','gemini-settings-fixture'),remoteEnabled:true,publicUrl:'https://admin.example.com'}));
  studio=createStudio({root,port,portalPort:portal.address().port});await new Promise(resolve=>studio.server.listen(port,'127.0.0.1',resolve));adminOrigin=`http://127.0.0.1:${port}`;
 }
 const options={root,portalPort:portal.address().port,accountPort:account.address().port,portalUrl:()=>'',accountUrl:()=>'',studio:studio||{configured:()=>true,verifyPassword:p=>p==='fixture-password'}};
 const restart=()=>{mcp=createMcp(options);studio?.setMcp(mcp);};restart();
 async function request(url,{json,form,headers={},method}={}){
  const body=json?JSON.stringify(json):form?new URLSearchParams(form).toString():undefined;
  return new Promise((resolve,reject)=>{const req=http.request(url,{maxHeaderSize:32*1024,method:method||(json||form?'POST':'GET'),headers:{...(json?{'Content-Type':'application/json'}:{}),...(form?{'Content-Type':'application/x-www-form-urlencoded'}:{}),...headers}},res=>{let text='';res.setEncoding('utf8');res.on('data',chunk=>text+=chunk);res.on('end',()=>{let value;try{value=JSON.parse(text);}catch{value=text;}resolve({status:res.statusCode,value,headers:{get:name=>Array.isArray(res.headers[name])?res.headers[name].join(';'):res.headers[name]}});});});req.on('error',reject);req.end(body);});
 }
 const register=(method='client_secret_post',uris=callbacks)=>request(origin+'/oauth/register',{json:{client_name:'Gemini fixture',redirect_uris:uris,token_endpoint_auth_method:method}});
 const params=(c,redirect_uri=callbacks[0],state='gemini-fixture-state')=>({client_id:c.client_id,redirect_uri,response_type:'code',resource:origin+'/mcp',scope:'arcade:manage',state,code_challenge:challenge,code_challenge_method:'S256'});
 const begin=(c,redirect,state,override={})=>request(origin+'/oauth/authorize?'+new URLSearchParams({...params(c,redirect,state),...override}));
 async function consent(c,redirect=callbacks[0],state='gemini-fixture-state'){
  const start=await begin(c,redirect,state);assert.equal(start.status,302,JSON.stringify(start.value));
  const page=await request(start.headers.get('location'));assert.equal(page.status,200);
  const csrf=page.value.match(/name="csrf" value="([a-f0-9]+)"/)[1];
  return {page,form:{request:new URL(start.headers.get('location')).searchParams.get('request'),csrf,password:'fixture-password',decision:'approve'},headers:{Origin:accountOrigin,Cookie:page.headers.get('set-cookie').split(';')[0]}};
 }
 async function approve(c,redirect=callbacks[0],state='gemini-fixture-state'){
  const step=await consent(c,redirect,state),done=await request(accountOrigin+'/mcp-authorize',step);assert.equal(done.status,303);
  const callback=new URL(done.headers.get('location'));assert.equal(callback.searchParams.get('state'),state);assert.equal(callback.origin+callback.pathname,redirect);return callback.searchParams.get('code');
 }
 function auth(c){return c.token_endpoint_auth_method==='client_secret_basic'?{headers:{Authorization:'Basic '+Buffer.from(c.client_id+':'+c.client_secret).toString('base64')},fields:{}}:{headers:{},fields:{client_id:c.client_id,...(c.client_secret?{client_secret:c.client_secret}:{})}};}
 const token=(c,fields,extra={})=>{const a=auth(c);return request(origin+'/oauth/token',{form:{...a.fields,resource:origin+'/mcp',...fields},headers:a.headers,...extra});};
 const exchange=(c,code,redirect_uri=callbacks[0],extra={})=>token(c,{grant_type:'authorization_code',code,redirect_uri,code_verifier:verifier,...extra});
 const refresh=(c,refresh_token,extra={})=>token(c,{grant_type:'refresh_token',refresh_token,...extra});
 const rpc=(access,method='tools/call',params={name:'arcade_status',arguments:{}})=>request(origin+'/mcp',{json:{jsonrpc:'2.0',id:1,method,params},headers:{Accept:'application/json',Origin:'https://gemini.google.com',...(access?{Authorization:'Bearer '+access}:{})}});
 let adminHeaders;
 if(admin){const login=await request(adminOrigin+'/api/login',{json:{password:'fixture-password'},headers:{Origin:adminOrigin,'X-Arcade-Request':'1'}});assert.equal(login.status,200);adminHeaders={Origin:adminOrigin,'X-Arcade-Request':'1',Cookie:login.headers.get('set-cookie').split(';')[0]};}
 return {root,origin,accountOrigin,adminOrigin,adminHeaders,request,register,begin,consent,approve,auth,token,exchange,refresh,rpc,restart,get mcp(){return mcp;}};
}

module.exports={fixture,callbacks,digest};
