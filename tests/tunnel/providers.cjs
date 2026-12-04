'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {createTunnelManager}=require('../../lib/tunnel-manager');
const {EXTRA_DEFAULTS,providerURL,validate}=require('../../lib/tunnel-providers');
const {createRunner,createBridge,hasPort}=require('../../lib/tunnel-provider-worker');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<200;i++){if(fn())return;await pause(10);}throw Error('timeout');}
function temp(t){const p=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-providers-'));t.after(()=>fs.rmSync(p,{recursive:true,force:true,maxRetries:4,retryDelay:100}));return p;}
function child(){const p=new EventEmitter();p.stdout=new PassThrough();p.stderr=new PassThrough();p.stdin=new PassThrough();p.exitCode=null;p.kill=()=>{if(p.exitCode!==null)return;queueMicrotask(()=>{p.exitCode=0;p.emit('close',0);});return true;};return p;}
const secret='fixture-token-1234567890',protect=(s,decrypt)=>decrypt?Buffer.from(s,'base64').toString():Buffer.from(s).toString('base64');
function config(root,provider){return {...EXTRA_DEFAULTS,provider,providerSecret:secret,cloudflareGamesUrl:'https://games.example.com',cloudflareAccountUrl:'https://account.example.com',ngrokGamesUrl:'https://games.ngrok.app',ngrokAccountUrl:'https://account.ngrok.app',runDirectory:path.join(root,'sessions'),services:[{id:'games',port:18188},{id:'account',port:18191}]};}
function fakeProvider(cfg,{conflict=false,authenticated=true}={}){
 const calls=[],foreground={},api={ready:true},processes=[];
 const spawn=(file,args,options)=>{
  const p=child();calls.push({file,args,options});processes.push(p);
  if(args.includes('--json'))queueMicrotask(()=>{
   p.stdout.write(JSON.stringify(args[0]==='status'?{BackendState:authenticated?'Running':'NeedsLogin',Self:{DNSName:'arcade.tail123.ts.net.'}}:{TCP:conflict?{'443':{HTTPS:true}}:{},Foreground:foreground}));p.kill();
  });
  else if(cfg.provider.startsWith('tailscale-')){
   const port=Number(args.find(x=>x.startsWith('--https=')).split('=')[1]),host='arcade.tail123.ts.net:'+port;
   foreground[port]={TCP:{[port]:{HTTPS:true}},Web:{[host]:{Handlers:{'/':{Proxy:args.at(-1)}}}},AllowFunnel:{[host]:args[0]==='funnel'}};
   p.once('close',()=>delete foreground[port]);
  }else if(cfg.provider==='cloudflare-quick')queueMicrotask(()=>p.stderr.write('Your tunnel: https://'+(calls.length===1?'games':'account')+'-fixture.trycloudflare.com\n'));
  return p;
 };
 const get=async(port,route)=>{
  if(!api.ready)throw Error('disconnected');
  if(route==='/ready')return {status:200,text:'ready'};
  return {status:200,text:JSON.stringify({endpoints:cfg.services.map(s=>({name:'arcade-'+s.id,url:cfg[s.id==='games'?'ngrokGamesUrl':'ngrokAccountUrl'],upstream:{url:'http://127.0.0.1:'+s.port}}))})};
 };
 return {spawn,get,calls,foreground,api,processes};
}
test('legacy SSH settings migrate without losing keys; provider switches preserve secrets and reject stale/unsafe writes',async t=>{
 const root=temp(t),dir=path.join(root,'data/tunnel');fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(path.join(root,'runtime/tunnels'),{recursive:true});
 for(const name of ['cloudflared','tailscale','ngrok'])fs.writeFileSync(path.join(root,'runtime/tunnels',name+(process.platform==='win32'?'.exe':'')),'fixture');
 const ssh=path.join(root,'ssh.exe');fs.writeFileSync(ssh,'fixture');
 const old={version:1,enabled:true,server:'relay.example.com:2222',user:'test',fingerprint:'SHA256:'+'A'.repeat(43),publishAccount:true,accessKeyProtected:protect('a'.repeat(64))};
 const settingsFile=path.join(dir,'settings.json');fs.writeFileSync(settingsFile,JSON.stringify(old));
 const calls=[];
 const spawn=(file,args,options)=>{const p=child();calls.push({file,args,options,p});p.stdin.on('data',data=>{const c=JSON.parse(data);if(c.type==='stop')return p.kill();p.config=c;queueMicrotask(()=>{for(const s of c.services){const url=c.provider==='cloudflare-quick'?'https://'+s.id+'-fixture.trycloudflare.com':c.provider==='cloudflare-fixed'?c[s.id==='games'?'cloudflareGamesUrl':'cloudflareAccountUrl']:c.provider?.startsWith('tailscale-')?'https://arcade.tail123.ts.net'+(s.id==='games'?'':':8443'):'https://'+s.id+'.example.com';p.stdout.write(JSON.stringify({type:'state',service:s.id,state:'connected',url})+'\n');}});});return p;};
 let m=createTunnelManager({root,gamePort:18188,accountPort:18191,protect,spawnImpl:spawn,helperPath:ssh});t.after(()=>m.close());
 await m.start();await until(()=>m.url('account'));assert.equal(m.snapshot().provider,'ssh');assert.equal(calls[0].p.config.accessKey,'a'.repeat(64));
 const rev=m.snapshot().revision;
 for(const bad of [{provider:'powershell'},{helperPath:'evil'},{cloudflareGamesUrl:'https://user:pass@evil.example.com'},{cloudflareToken:'x\n--command'},{tailscaleGamesPort:18189}])await assert.rejects(m.update({revision:rev,...bad}));
 assert.equal(m.snapshot().revision,rev);
 await m.update({revision:rev,provider:'cloudflare-fixed',cloudflareToken:secret,cloudflareGamesUrl:'https://games.example.com',cloudflareAccountUrl:'https://account.example.com'});await until(()=>m.url('account'));
 assert.equal(calls[0].p.exitCode,0);assert.equal(calls[1].p.config.providerSecret,secret);assert(!JSON.stringify(calls[1].args).includes(secret));assert(!JSON.stringify(m.snapshot()).includes(secret));assert(!fs.readFileSync(settingsFile,'utf8').includes(secret));
 assert.equal(JSON.parse(fs.readFileSync(settingsFile)).accessKeyProtected,old.accessKeyProtected);
 await assert.rejects(m.update({revision:rev,enabled:false}),e=>e.status===409);
 await m.update({revision:m.snapshot().revision,provider:'cloudflare-quick'});await until(()=>m.url('games'));assert(m.snapshot().hasCloudflareToken);
 await m.update({revision:m.snapshot().revision,provider:'tailscale-private'});await until(()=>m.url('account'));assert.equal(m.publicReachable(),false);assert.equal(m.snapshot().visibility,'tailnet');
 assert.equal(m.url('account'),'https://arcade.tail123.ts.net:8443');
 await m.update({revision:m.snapshot().revision,enabled:false,cloudflareToken:'',ngrokToken:secret});assert.equal(m.snapshot().hasCloudflareToken,true);
 await m.close();m=createTunnelManager({root,gamePort:18188,accountPort:18191,protect,spawnImpl:spawn,helperPath:ssh});assert.equal(m.snapshot().provider,'tailscale-private');assert(m.snapshot().hasNgrokToken);
 await m.update({revision:m.snapshot().revision,clearCloudflareToken:true});assert.equal(m.snapshot().hasCloudflareToken,false);assert(m.snapshot().hasAccessKey);
});
test('provider URLs reject deceptive hosts, wrong ports and login/game collisions',()=>{
 const c={...EXTRA_DEFAULTS,enabled:true,publishAccount:true,provider:'ngrok',ngrokTokenProtected:'encrypted'};
 assert.throws(()=>validate(c));
 assert.equal(providerURL('cloudflare-quick','https://evil.trycloudflare.com.evil.test',c,'games'),'');
 assert.equal(providerURL('tailscale-private','https://arcade.tail123.ts.net:8443',c,'games'),'');
 assert.equal(providerURL('tailscale-private','https://arcade.tail123.ts.net:8443',c,'account'),'https://arcade.tail123.ts.net:8443');
 assert.throws(()=>validate({...c,ngrokGamesUrl:'https://a.example.com',ngrokAccountUrl:'https://a.example.com'}));
 assert.equal(hasPort({Foreground:{unrelated:{TCP:{8443:{}}}}},[443,8443]),true);
});
test('private HTTPS is distinguished from internet-ready MCP without disabling private clients',t=>{
 const root=temp(t),{createMcp}=require('../../lib/mcp');
 const privateMcp=createMcp({root,portalPort:18188,accountPort:18191,portalUrl:()=> 'https://arcade.tail123.ts.net',accountUrl:()=> 'https://arcade.tail123.ts.net:8443',studio:{configured:()=>true},tunnel:{publicReachable:()=>false}});
 assert.equal(privateMcp.status().publicReady,false);assert.equal(privateMcp.status().visibility,'tailnet');assert(privateMcp.status().enabled);
 const publicMcp=createMcp({root,portalPort:18188,accountPort:18191,portalUrl:()=> 'https://games.example.com',accountUrl:()=> 'https://account.example.com',studio:{configured:()=>true},tunnel:{publicReachable:()=>true}});
 assert.equal(publicMcp.status().publicReady,true);
});
for(const provider of ['cloudflare-fixed','cloudflare-quick','tailscale-funnel','tailscale-private','ngrok'])test(provider+' connects only after readiness, clears stale URLs and stops only owned children',async t=>{
 const root=temp(t),c=config(root,provider),fake=fakeProvider(c),events=[];
 const runner=createRunner(c,{emit:e=>events.push(e),spawnImpl:fake.spawn,toolPath:'/fixture/tool',get:fake.get,pollMs:15,root});t.after(()=>runner.stop());
 await runner.start();await until(()=>['games','account'].every(id=>events.some(e=>e.service===id&&e.state==='connected')));
 for(const call of fake.calls){assert.equal(call.options.shell,false);assert(!call.args.join(' ').includes(secret));assert(!call.args.includes('reset'));assert(!call.args.includes('--bg'));}
 const files=fs.readdirSync(c.runDirectory,{recursive:true}).filter(f=>/\.yml$/.test(f));for(const file of files)assert(!fs.readFileSync(path.join(c.runDirectory,file),'utf8').includes(secret));
 if(provider==='ngrok'){const file=path.join(c.runDirectory,files[0]);const data=JSON.parse(fs.readFileSync(file));assert.equal(data.agent.inspect_db_size,-1);assert(data.agent.web_addr.startsWith('127.0.0.1:'));assert.equal(fake.calls[0].options.env.NGROK_AUTHTOKEN,secret);}
 if(provider==='cloudflare-fixed')assert.equal(fake.calls[0].options.env.TUNNEL_TOKEN,secret);
 if(!provider.startsWith('tailscale-')){fake.api.ready=false;await until(()=>events.some(e=>e.state==='retrying'&&!e.url));}
 await runner.stop();assert.equal(fake.processes.filter(p=>p.exitCode===null).length,0);assert.deepEqual(fake.foreground,{});assert.equal(fs.readdirSync(c.runDirectory).length,0);
});
test('Tailscale refuses existing rules and login-required state without mutation',async t=>{
 for(const flags of [{conflict:true},{authenticated:false}]){const root=temp(t),c=config(root,'tailscale-funnel'),fake=fakeProvider(c,flags),events=[];
  const runner=createRunner(c,{emit:e=>events.push(e),spawnImpl:fake.spawn,toolPath:'/fixture/tool',root});await runner.start();await runner.stop();
  assert(events.some(e=>e.type==='fatal'&&e.code===(flags.conflict?'TAILSCALE_CONFLICT':'TAILSCALE_LOGIN')));assert(fake.calls.every(c=>c.args.includes('--json')));
 }
});
test('provider errors are redacted and a missing readiness response never reports connected',async t=>{
 const root=temp(t),c=config(root,'cloudflare-fixed'),fake=fakeProvider(c),events=[];fake.api.ready=false;
 const runner=createRunner(c,{emit:e=>events.push(e),spawnImpl:fake.spawn,toolPath:'/fixture/tool',get:fake.get,pollMs:10,timeoutMs:30,root});await runner.start();await until(()=>events.some(e=>e.type==='fatal'));await runner.stop();assert(!events.some(e=>e.state==='connected'));
 const c2=config(root,'ngrok'),f2=fakeProvider(c2),e2=[];const r2=createRunner(c2,{emit:e=>e2.push(e),spawnImpl:f2.spawn,toolPath:'/fixture/tool',get:async()=>{throw Error('offline');},root});await r2.start();f2.processes[0].stderr.write('authentication failed '+secret+'\n');await until(()=>e2.some(e=>e.type==='fatal'));await r2.stop();assert(!JSON.stringify(e2).includes(secret));
});
test('Tailscale bridge preserves origin and cookies while blocking host confusion and forged proxy chains',async t=>{
 const seen=[],upstream=http.createServer((req,res)=>{seen.push(req.headers);res.setHeader('Set-Cookie','fixture=1; Secure; HttpOnly');res.end('ok');});await new Promise(r=>upstream.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>upstream.close(r)));
 const bridge=await createBridge(upstream.address().port,'https://arcade.tail123.ts.net:8443');t.after(()=>bridge.close());
 function req(host){return new Promise((resolve,reject)=>{http.get({hostname:'127.0.0.1',port:bridge.port,headers:{host,'x-forwarded-proto':'http','x-forwarded-for':'198.51.100.1, 100.64.0.2',forwarded:'for=evil'}},res=>{res.resume();res.on('end',()=>resolve(res));}).on('error',reject);});}
 assert.equal((await req('evil.example.com')).statusCode,403);const res=await req('arcade.tail123.ts.net:8443');assert.equal(res.statusCode,200);assert.match(res.headers['set-cookie'][0],/Secure/);assert.equal(seen[0]['x-forwarded-proto'],'https');assert.equal(seen[0]['x-forwarded-for'],'100.64.0.2');assert(!seen[0].forwarded);
 const bridge443=await createBridge(upstream.address().port,'https://arcade.tail123.ts.net');t.after(()=>bridge443.close());
 function req443(host){return new Promise((resolve,reject)=>{http.get({hostname:'127.0.0.1',port:bridge443.port,headers:{host}},res=>{res.resume();res.on('end',()=>resolve(res));}).on('error',reject);});}
 assert.equal((await req443('arcade.tail123.ts.net:443')).statusCode,200);
 assert.equal((await req443('ARCADE.TAIL123.TS.NET')).statusCode,200);
 assert.equal((await req443('evil.example.com:443')).statusCode,403);
});
test('tunnel snapshot exposes MCP readiness, winget IDs, retrySeconds, and live verify diagnostics',async t=>{
 const root=temp(t),{findTool}=require('../../lib/tunnel-providers');
 if(process.platform==='win32'){
  const wingetDir=path.join(root,'localapp','Microsoft','WinGet','Links');fs.mkdirSync(wingetDir,{recursive:true});
  const cfExe=path.join(wingetDir,'cloudflared.exe');fs.writeFileSync(cfExe,'fixture');
  assert.equal(findTool('cloudflared',root,{LOCALAPPDATA:path.join(root,'localapp'),PATH:''}),cfExe);
 }
 fs.mkdirSync(path.join(root,'runtime/tunnels'),{recursive:true});
 fs.writeFileSync(path.join(root,'runtime/tunnels','cloudflared'+(process.platform==='win32'?'.exe':'')),'fixture');
 const spawn=()=>{const p=child();p.stdin.on('data',data=>{const c=JSON.parse(data);if(c.type==='stop')return p.kill();queueMicrotask(()=>{for(const s of c.services)p.stdout.write(JSON.stringify({type:'state',service:s.id,state:'connected',url:c[s.id==='games'?'cloudflareGamesUrl':'cloudflareAccountUrl']})+'\n');});});return p;};
 let hostMismatch=false;
 const probeImpl=async target=>{
  if(hostMismatch&&target.includes('oauth-protected-resource'))return {status:403,text:'Forbidden',latencyMs:12};
  if(target.endsWith('/healthz'))return {status:200,text:'ok',latencyMs:10};
  if(target.includes('oauth-protected-resource'))return {status:200,text:JSON.stringify({resource:'https://games.example.com/mcp'}),latencyMs:15};
  if(target.includes('openid-configuration'))return {status:200,text:JSON.stringify({registration_endpoint:'https://games.example.com/oauth/register'}),latencyMs:18};
  return {status:200,text:'ok',latencyMs:14};
 };
 const m=createTunnelManager({root,gamePort:18188,accountPort:18191,protect,spawnImpl:spawn,probeImpl});t.after(()=>m.close());
 await m.start();
 await m.update({revision:m.snapshot().revision,enabled:true,publishAccount:true,provider:'cloudflare-fixed',cloudflareToken:secret,cloudflareGamesUrl:'https://games.example.com',cloudflareAccountUrl:'https://account.example.com'});
 await until(()=>m.snapshot().mcpReady);
 assert.equal(m.snapshot().mcpUrl,'https://games.example.com/mcp');
 assert.equal(m.snapshot().tools.cloudflared.winget,'Cloudflare.cloudflared');
 const okRes=await m.verify();
 assert.equal(okRes.ok,true);assert.equal(okRes.mcpReady,true);assert.equal(okRes.checks.length,4);
 hostMismatch=true;
 const badRes=await m.verify();
 assert.equal(badRes.ok,false);
 assert.match(badRes.checks.find(c=>c.id==='mcp_prm').hint,/Host Header/);
});
