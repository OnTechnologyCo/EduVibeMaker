'use strict';
// Owned provider processes use stdin for parent lifetime, and never persist plaintext credentials.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), net = require('node:net');
const { spawn } = require('node:child_process');
const { findTool, toolsFor, providerURL } = require('./tunnel-providers');

function localGet(port, route) {
 return new Promise((resolve, reject) => {
  const req = http.get({ hostname:'127.0.0.1',port,path:route,timeout:2500 }, res => {
   let text = ''; res.setEncoding('utf8');
   res.on('data', chunk => { text += chunk; if (text.length > 262144) req.destroy(Error('response too large')); });
   res.on('error', reject); res.on('end', () => resolve({ status:res.statusCode, text }));
  });
  req.on('timeout', () => req.destroy(Error('timeout'))); req.on('error',reject);
 });
}
async function freePort() {
 const server = net.createServer(); await new Promise((resolve,reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',resolve); });
 const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port;
}
function hasPort(config, ports) {
 if (!config || typeof config !== 'object') return false;
 return Object.keys(config.TCP || {}).some(p => ports.includes(Number(p))) || Object.values(config.Foreground || {}).some(c => hasPort(c,ports));
}
function tailnetURL(dns, port) {
 const host = String(dns || '').replace(/\.$/,'').toLowerCase();
 return /^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(host) ? 'https://' + host + (port === 443 ? '' : ':'+port) : '';
}
// Tailscale Serve terminates TLS but does not consistently supply X-Forwarded-Proto.
// This loopback-only, per-service bridge canonicalizes only its configured origin.
async function createBridge(targetPort, publicURL) {
 const parsed = new URL(publicURL), expected = parsed.host.toLowerCase(), isDefault443 = !parsed.port;
 const allowedHosts = new Set(isDefault443 ? [expected, expected + ':443'] : [expected]);
 const sockets = new Set();
 const server = http.createServer((req,res) => {
  const incomingHost = String(req.headers.host || '').toLowerCase();
  if (!allowedHosts.has(incomingHost) || !req.url.startsWith('/') || req.url.startsWith('//')) { res.writeHead(403); res.end(); return; }
  const headers = { ...req.headers,host:expected,'x-forwarded-proto':'https' };
  delete headers.forwarded; delete headers['x-forwarded-host'];
  const forwarded = String(headers['x-forwarded-for'] || '').split(',').at(-1).trim();
  if (net.isIP(forwarded)) headers['x-forwarded-for'] = forwarded; else delete headers['x-forwarded-for'];
  const upstream = http.request({hostname:'127.0.0.1',port:targetPort,path:req.url,method:req.method,headers}, response => {
   res.writeHead(response.statusCode,response.headers); response.pipe(res);
  });
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.on('aborted', () => upstream.destroy()); res.on('close', () => upstream.destroy()); req.pipe(upstream);
 });
 server.on('connection',socket => { sockets.add(socket); socket.once('close',()=>sockets.delete(socket)); });
 await new Promise((resolve,reject) => { server.once('error',reject);server.listen(0,'127.0.0.1',resolve); });
 return {port:server.address().port, close:() => new Promise(resolve => { server.close(resolve);for (const s of sockets) s.destroy(); })};
}

function createRunner(config, { emit, spawnImpl = spawn, toolPath, get = localGet, pollMs = 3000, timeoutMs = 60000, onStopped = () => {}, root = process.cwd() } = {}) {
 const children = new Set(), bridges = [], states = new Map(), timers = new Set();
 let stopping = false, stopped, runDir, tool = toolPath || findTool(toolsFor(config.provider),root);
 const state = (id, mode, url = '', code = '') => {
  if (stopping) return;
  const value = {type:'state',service:id,state:mode,url,code};
  const serialized = JSON.stringify(value); if (states.get(id) === serialized) return;
  states.set(id,serialized); emit(value);
 };
 function fatal(code) { if (stopping) return; emit({type:'fatal',code}); void stop(); }
 function transient() { if (stopping) return; for (const s of config.services) state(s.id,'retrying','','DISCONNECTED'); void stop(); }
 function trackTimer(timer) { timers.add(timer);timer.unref?.();return timer; }
 function run(args, extraEnv = {}, line = () => {}) {
  if (stopping) throw Error('stopped');
  // Remove inherited credentials so one saved provider cannot accidentally use another session's key.
  const env = {...process.env}; for (const key of Object.keys(env)) if (/^(TUNNEL_|NGROK_)/i.test(key)) delete env[key]; Object.assign(env,extraEnv);
  const proc = spawnImpl(tool,args,{cwd:runDir || root,env,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
  children.add(proc);
  for (const stream of [proc.stdout,proc.stderr]) {
   let buffer = ''; stream.setEncoding('utf8');stream.on('data',chunk => {
    if (stopping) return;buffer += chunk;
    if (buffer.length > 65536) { buffer = '';return; }
    let index;while ((index = buffer.indexOf('\n')) >= 0) { const value = buffer.slice(0,index).replace(/\x1b\[[0-9;]*m/g,'');buffer=buffer.slice(index+1);line(value); }
   });
  }
  proc.on('error',error => fatal(error.code === 'ENOENT' ? 'TOOL_MISSING' : 'PROVIDER_CONFIG'));
  proc.once('close',() => { children.delete(proc);if (!stopping) transient(); });
  return proc;
 }
 function capture(args) {
  if(stopping)return Promise.reject(Error('stopped'));
  return new Promise((resolve,reject) => {
   const proc = spawnImpl(tool,args,{cwd:root,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});children.add(proc);
   let output = '',done = false;
   const timer = setTimeout(() => { try { proc.kill(); } catch {} finish(Error('timeout')); },10000);
   function finish(error) { if(done)return;done=true;clearTimeout(timer);children.delete(proc);error?reject(error):resolve(output); }
   proc.stdout.setEncoding('utf8');proc.stdout.on('data',chunk => {output+=chunk;if(output.length>262144){try{proc.kill();}catch{}finish(Error('too large'));}});
   proc.stderr.on('data',()=>{});proc.on('error',finish);proc.on('close',code=>finish(code===0?null:Error('command failed')));
  });
 }
 function watch(check, services) {
  let busy = false, ready = false; const began = Date.now();
  const tick = async () => {
   if (busy || stopping) return;busy=true;
   try { if (await check()) ready=true; }
   catch { for (const s of services) state(s.id,ready?'retrying':'connecting','',ready?'DISCONNECTED':'CONNECTING'); }
   finally {busy=false;}
   if (!stopping && !ready && Date.now()-began>timeoutMs) fatal('PROVIDER_TIMEOUT');
  };
  trackTimer(setInterval(tick,pollMs));void tick();
 }
 function providerError(line) {
  if (/Invalid tunnel secret|Provided Tunnel token is not valid|Unauthorized|ERR_NGROK_(105|107|108|109|4018|8012|15002)|authentication failed/i.test(line)) fatal('PROVIDER_AUTH');
  else if (/flag provided but not defined|unknown flag|unknown field|failed to parse|ERR_NGROK_/i.test(line)) fatal('PROVIDER_CONFIG');
  else if (/429 Too Many Requests|failed to request quick Tunnel/i.test(line)) transient();
 }
 async function cloudflare() {
  const fixed = config.provider === 'cloudflare-fixed';
  const emptyConfig = path.join(runDir,'cloudflared.yml');fs.writeFileSync(emptyConfig,'{}\n',{mode:0o600});
  const groups = fixed ? [config.services] : config.services.map(s=>[s]);
  for (const services of groups) {
   const metrics = await freePort(); if (stopping) return;
   let quickURL = '';
   const args = ['tunnel','--config',emptyConfig,'--no-autoupdate','--metrics','127.0.0.1:'+metrics];
   if (fixed) args.push('run'); else args.push('--url','http://127.0.0.1:'+services[0].port);
   run(args,fixed?{TUNNEL_TOKEN:config.providerSecret}:{},line=>{
    providerError(line);
    if (!fixed) { const match = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=[\s"/]|$)/);if(match)quickURL=match[0]; }
   });
   watch(async()=>{
    const response = await get(metrics,'/ready');if(response.status!==200)throw Error('not ready');
    if(!fixed&&!quickURL)throw Error('no URL');
    for(const s of services){const value=fixed?config[s.id==='games'?'cloudflareGamesUrl':'cloudflareAccountUrl']:quickURL;const url=providerURL(config.provider,value,config,s.id);if(!url){fatal('INVALID_ENDPOINT');return false;}state(s.id,'connected',url);}
    return true;
   },services);
  }
 }
 async function ngrok() {
  const apiPort = await freePort(); if(stopping)return;
  const endpoints=config.services.map(s=>({name:'arcade-'+s.id,url:config[s.id==='games'?'ngrokGamesUrl':'ngrokAccountUrl']||'https://',upstream:{url:'http://127.0.0.1:'+s.port}}));
  const file=path.join(runDir,'ngrok.yml');
  // JSON is also valid YAML. The only token is supplied in the child environment.
  fs.writeFileSync(file,JSON.stringify({version:'3',agent:{web_addr:'127.0.0.1:'+apiPort,web_allow_hosts:['127.0.0.1'],console_ui:false,log:'stdout',log_format:'json',inspect_db_size:-1,remote_management:false,update_check:false},endpoints}),{mode:0o600});
  run(['start','--all','--config',file],{NGROK_AUTHTOKEN:config.providerSecret},providerError);
  watch(async()=>{
   const result=await get(apiPort,'/api/endpoints');if(result.status!==200)throw Error('not ready');
   const live=JSON.parse(result.text).endpoints;if(!Array.isArray(live))throw Error('bad endpoints');let ready=true;
   for(const s of config.services){const endpoint=live.find(e=>e.name==='arcade-'+s.id&&e.upstream?.url==='http://127.0.0.1:'+s.port);
    if(!endpoint){state(s.id,'connecting','','CONNECTING');ready=false;continue;}
    const url=providerURL(config.provider,endpoint.url,config,s.id);if(!url){fatal('INVALID_ENDPOINT');return false;}state(s.id,'connected',url);
   }return ready;
  },config.services);
 }
 async function tailscale() {
  let status,existing;
  try {status=JSON.parse(await capture(['status','--json']));}catch{fatal('TAILSCALE_LOGIN');return;}
  if(status.BackendState!=='Running'||!status.Self?.DNSName){fatal('TAILSCALE_LOGIN');return;}
  try {existing=JSON.parse(await capture(['serve','status','--json']));}catch{fatal('TAILSCALE_POLICY');return;}
  const ports=config.services.map(s=>config[s.id==='games'?'tailscaleGamesPort':'tailscaleAccountPort']);
  if(hasPort(existing,ports)){fatal('TAILSCALE_CONFLICT');return;}
  for(const s of config.services){
   if(stopping)return;const port=config[s.id==='games'?'tailscaleGamesPort':'tailscaleAccountPort'],url=tailnetURL(status.Self.DNSName,port);
   if(!url){fatal('INVALID_ENDPOINT');return;}
   const bridge=await createBridge(s.port,url);if(stopping){await bridge.close();return;}bridges.push(bridge);
   const mode=config.provider==='tailscale-private'?'serve':'funnel';
   // Foreground sessions are owned by the CLI connection. No global reset, logout, or persistent --bg rules.
   run([mode,'--yes','--https='+port,'http://127.0.0.1:'+bridge.port],{},line=>{
    if(/error|not enabled|not permitted|access denied|not allowed|needs to be enabled/i.test(line))fatal('TAILSCALE_POLICY');
   });
   watch(async()=>{
    const active=JSON.parse(await capture(['serve','status','--json']));
    const entries=Object.values(active.Foreground||{});
    const found=entries.some(c=>c.Web?.[new URL(url).host+ (port===443?':443':'')]?.Handlers?.['/']?.Proxy==='http://127.0.0.1:'+bridge.port && !!c.AllowFunnel?.[new URL(url).hostname+':'+port] === (mode==='funnel'));
    if(!found)throw Error('not ready');state(s.id,'connected',url);return true;
   },[s]);
  }
 }
 async function start() {
  if(!tool){fatal('TOOL_MISSING');return;}
  fs.mkdirSync(config.runDirectory,{recursive:true});runDir=fs.mkdtempSync(path.join(config.runDirectory,'run-'));
  trackTimer(setInterval(()=>emit({type:'heartbeat'}),10000));
  for(const s of config.services)state(s.id,'connecting','','CONNECTING');
  try {
   if(config.provider.startsWith('cloudflare-'))await cloudflare();
   else if(config.provider==='ngrok')await ngrok();
   else if(config.provider.startsWith('tailscale-'))await tailscale();
   else fatal('PROVIDER_CONFIG');
  }catch{if(!stopping)fatal('PROVIDER_CONFIG');}
  config.providerSecret='';
 }
 function stop() {
  if(stopped)return stopped;stopping=true;
  for(const timer of timers)clearInterval(timer);
  stopped=(async()=>{
   await Promise.all([...children].map(proc=>new Promise(resolve=>{
    let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);resolve();};
    const timer=setTimeout(finish,2000);proc.once('close',finish);try{proc.kill();}catch{finish();}if(proc.exitCode!==null)finish();
   })));
   await Promise.all(bridges.map(b=>b.close()));
   if(runDir)await fs.promises.rm(runDir,{recursive:true,force:true,maxRetries:3,retryDelay:100}).catch(()=>{});
  })().finally(onStopped);return stopped;
 }
 return {start,stop};
}

if(require.main===module){
 let runner,buffer='',configured=false,ending=false;
 const emit=value=>{try{process.stdout.write(JSON.stringify(value)+'\n');}catch{void finish();}};
 async function finish(){if(ending)return;ending=true;await runner?.stop();process.exit(0);}
 process.stdout.on('error',finish);process.stdin.setEncoding('utf8');
 process.stdin.on('data',chunk=>{
  buffer+=chunk;if(buffer.length>65536)return void finish();let i;
  while((i=buffer.indexOf('\n'))>=0){let value;try{value=JSON.parse(buffer.slice(0,i));}catch{return void finish();}buffer=buffer.slice(i+1);
   if(value.type==='stop')return void finish();if(configured)return void finish();configured=true;
   runner=createRunner(value,{emit,onStopped:()=>process.exit(0)});void runner.start();
  }
 });
 process.stdin.on('end',finish);process.on('SIGTERM',finish);process.on('SIGINT',finish);
}
module.exports={createRunner,createBridge,hasPort,tailnetURL,localGet};
