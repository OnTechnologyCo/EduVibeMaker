'use strict';
// Synthetic localhost accounts only. Exercise a real HTML form submission;
// fetch() with an explicit Origin header does not reproduce browser policy.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),crypto=require('node:crypto');
const puppeteer=require('puppeteer-core');
const {createStudio}=require('../../lib/studio'),{createMcp}=require('../../lib/mcp'),{passwordHash}=require('../../lib/admin-common');
const repo=path.resolve(__dirname,'../..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-oauth-browser-'));
const port=Number(process.env.MCP_BROWSER_TEST_PORT)||19520,accountPort=port+3,callbackPort=port+4;
const origin=`http://127.0.0.1:${port}`,accountOrigin=`http://127.0.0.1:${accountPort}`,callbackOrigin=`http://127.0.0.1:${callbackPort}`;
const fixturePassword='browser-fixture-password-123';
for(const d of ['data','titles','docs','import'])fs.mkdirSync(path.join(root,d),{recursive:true});
fs.cpSync(path.join(repo,'admin'),path.join(root,'admin'),{recursive:true});
fs.writeFileSync(path.join(root,'data/admin.json'),JSON.stringify({salt:'browser-fixture',password:passwordHash(fixturePassword,'browser-fixture')}));
const studio=createStudio({root,port:port+1,portalPort:port});
const mcp=createMcp({root,portalPort:port,accountPort,portalUrl:()=>'',accountUrl:()=>'',studio});studio.setMcp(mcp);
const posts=[],callbacks=[];
const portal=http.createServer((req,res)=>mcp.handle(req,res));
const account=http.createServer((req,res)=>{
 if(req.method==='POST'){
  const post={origin:req.headers.origin||null,referer:req.headers.referer||null};posts.push(post);
  res.on('finish',()=>{post.status=res.statusCode;console.log(JSON.stringify({consentPostOrigin:post.origin,status:post.status}));});
 }
 return mcp.authorize(req,res);
});
const callback=http.createServer((req,res)=>{const url=new URL(req.url,callbackOrigin);if(url.pathname!=='/callback'){res.writeHead(404);return res.end();}callbacks.push({url,referer:req.headers.referer||null});res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>Fixture callback</title>Callback received');});
const listen=(server,port)=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
let browser,count=0;
const ok=(condition,label)=>{assert.ok(condition,label);count++;console.log('PASS '+label);};
async function register(){const res=await fetch(origin+'/oauth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_name:'Browser regression fixture',redirect_uris:[callbackOrigin+'/callback'],token_endpoint_auth_method:'none'})});assert.equal(res.status,201);return res.json();}
async function begin(page,client,verifier,state){
 const query=new URLSearchParams({client_id:client.client_id,redirect_uri:callbackOrigin+'/callback',response_type:'code',resource:origin+'/mcp',code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',scope:'arcade:manage',state});
 const res=await page.goto(origin+'/oauth/authorize?'+query,{waitUntil:'domcontentloaded'});
 assert.equal(res.status(),200);await page.waitForSelector('input[name="password"]');
}
(async()=>{try{
 await Promise.all([listen(portal,port),listen(account,accountPort),listen(callback,callbackPort)]);
 browser=await puppeteer.launch({executablePath:process.env.CHROME_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox']});
 const page=await browser.newPage(),client=await register(),verifier=crypto.randomBytes(48).toString('base64url'),state='browser-fixture-state-'+ 'x'.repeat(6000)+'한글+&%';
 page.setDefaultNavigationTimeout(10000);
 page.on('console',message=>{if(message.type()==='error'&&message.text().includes('Content Security Policy'))console.log('BROWSER_CSP_ERROR '+message.text().replace(/https?:\/\/[^\s"']+/g,value=>{try{return new URL(value).origin;}catch{return '[URL]';}}));});
 await begin(page,client,verifier,state);
 await page.type('input[name="password"]',fixturePassword);
 await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.click('button[value="approve"]')]);
 ok(posts[0]?.origin===accountOrigin,'browser form preserves the consent Origin');
 ok(posts[0]?.referer===accountOrigin+'/','browser sends only the origin, without request parameters');
 ok(posts[0]?.status===303&&callbacks.length===1,'browser approval reaches the client callback');
 ok(callbacks[0].url.searchParams.get('state')===state,'callback preserves OAuth state');
 ok(callbacks[0].referer===null,'callback does not disclose the consent referrer');
 const exchange=await fetch(origin+'/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:client.client_id,redirect_uri:callbackOrigin+'/callback',resource:origin+'/mcp',code:callbacks[0].url.searchParams.get('code'),code_verifier:verifier})});
 const tokens=await exchange.json();ok(exchange.status===200&&typeof tokens.access_token==='string','browser authorization code exchanges with PKCE');
 const call=await fetch(origin+'/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json','Authorization':'Bearer '+tokens.access_token},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'arcade_status',arguments:{}}})});
 const result=await call.json();ok(call.status===200&&result.result?.isError===false&&result.result.structuredContent?.configured===true,'authenticated read tool succeeds in the fixture');
 await begin(page,client,verifier,'browser-deny-state');
 await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.click('button[value="deny"]')]);
 ok(posts[1]?.origin===accountOrigin&&posts[1]?.status===303,'cancel form also preserves Origin');
 ok(callbacks[1]?.url.searchParams.get('error')==='access_denied'&&!callbacks[1].url.searchParams.has('code'),'cancel returns an error without an authorization code');
 console.log(JSON.stringify({passed:count,result:'PASS',environment:'synthetic localhost browser fixture'}));
}finally{
 if(browser)await browser.close();studio.close();
 for(const server of [portal,account,callback]){server.close();server.closeAllConnections();}
 await fs.promises.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}})().catch(e=>{console.error(e.message);process.exitCode=1;});
