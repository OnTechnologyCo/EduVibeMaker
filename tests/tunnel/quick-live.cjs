'use strict';
// Opt-in: exposes only two newly-created fixture HTTP servers, never the installed application.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict');
const {createTunnelManager}=require('../../lib/tunnel-manager');
const repo=path.resolve(__dirname,'../..');
async function main(){
 if(process.env.ARCADE_QUICK_LIVE!=='1'){console.log('SKIP: set ARCADE_QUICK_LIVE=1 to contact Cloudflare with isolated fixtures');return;}
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-quick-live-')),servers=[];
 let manager;
 try{
  const name=process.platform==='win32'?'cloudflared.exe':'cloudflared';fs.mkdirSync(path.join(root,'runtime/tunnels'),{recursive:true});fs.copyFileSync(process.env.ARCADE_CLOUDFLARED||path.join(repo,'dist/runtime/tunnels',name),path.join(root,'runtime/tunnels',name));
  for(const id of ['games','account']){const server=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({fixture:'arcade-provider-smoke',id,host:req.headers.host,proto:req.headers['x-forwarded-proto']}));});await new Promise(r=>server.listen(0,'127.0.0.1',r));servers.push(server);}
  manager=createTunnelManager({root,gamePort:servers[0].address().port,accountPort:servers[1].address().port,protect:()=>{throw Error('No credentials used in Quick test');}});await manager.start();
  await manager.update({revision:manager.snapshot().revision,provider:'cloudflare-quick',enabled:true,publishAccount:true});
  const deadline=Date.now()+90000;
  while(!manager.url('account')||!manager.url('games')){if(Date.now()>deadline||Object.values(manager.snapshot().services).some(s=>s.state==='error'))throw Error(JSON.stringify(manager.snapshot().services));await new Promise(r=>setTimeout(r,500));}
  for(const id of ['games','account']){
   const url=manager.url(id);console.log('Fixture URL '+id+': '+url);let response,lastError;
   for(let attempt=0;attempt<10;attempt++){try{const r=await fetch(url+'/fixture',{signal:AbortSignal.timeout(10000)});response=await r.json();if(r.ok&&response.fixture==='arcade-provider-smoke')break;}catch(e){lastError=e.message+' '+(e.cause?.code||'')+' '+(e.cause?.message||'');}await new Promise(r=>setTimeout(r,1000));}
   assert.equal(response?.id,id,lastError);assert.equal(response.host,new URL(url).host);assert.equal(response.proto,'https');
  }
  assert.notEqual(manager.url('games'),manager.url('account'));console.log(JSON.stringify({result:'PASS',provider:'cloudflare-quick',publicHttpsRequests:2,separateOrigins:true,forwardedProto:true,productionDataUsed:false}));
 }finally{if(manager)await manager.close();await Promise.all(servers.map(s=>new Promise(r=>s.close(r))));await fs.promises.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:300});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
