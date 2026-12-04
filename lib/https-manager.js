'use strict';
// HTTPS·인증서 갱신은 고정된 Caddy 런타임이 담당합니다. 관리자/임의 포트는 프록시하지 않습니다.
const fs=require('fs'),path=require('path'),os=require('os'),net=require('net'),crypto=require('crypto');
const {fork,execFileSync}=require('child_process');
const {atomic,readJSON}=require('./admin-common');
const DEFAULTS={enabled:false,mode:'local',hosts:[],httpsPort:18443,loginPort:18444,challengePort:18080,email:''};
const localIPs=()=>[...new Set(Object.values(os.networkInterfaces()).flat().filter(a=>a?.family==='IPv4'&&!a.internal).map(a=>a.address))];
const loopback=req=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
function publicHost(h){
 if(net.isIP(h)===4){const [a,b,c]=h.split('.').map(Number);return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0&&[0,2].includes(c))||a===198&&([18,19].includes(b)||b===51&&c===100)||a===203&&b===0&&c===113||a===100&&b>=64&&b<=127);}
 if(net.isIP(h)===6)return /^[23][0-9a-f]{3}:/i.test(h)&&!/^2001:db8:/i.test(h);
 return h.includes('.')&&!/\.(localhost|local|internal|test|invalid|example)$/.test(h)&&!/(^|\.)example\.(com|net|org)$/.test(h);
}
function validate(input,backendPorts=[]){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!Object.hasOwn(DEFAULTS,k)&&k!=='revision'))throw Error('HTTPS 설정 항목을 확인하세요.');
 const s={...DEFAULTS,...input};delete s.revision;
 if(typeof s.enabled!=='boolean'||!['local','letsencrypt'].includes(s.mode))throw Error('인증서 발급 방식을 확인하세요.');
 if(!Array.isArray(s.hosts)||s.hosts.length>8)throw Error('주소는 최대 8개입니다.');
 s.hosts=[...new Set(s.hosts.map(h=>{
  if(typeof h!=='string')throw Error('IP 또는 도메인을 입력하세요.');h=h.trim().toLowerCase().replace(/^\[|\]$/g,'');
  if(h.length>253||!h||(!net.isIP(h)&&!h.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))))throw Error('주소에는 IP 또는 도메인만 입력하세요. https://, 포트, 경로는 넣지 마세요.');return h;
 }))];
 for(const k of ['httpsPort','loginPort','challengePort'])if(!Number.isInteger(s[k])||s[k]<1||s[k]>65535||backendPorts.includes(s[k]))throw Error('HTTPS·로그인·인증 포트는 서버 내부 포트와 다른 1~65535 정수여야 합니다.');
 if(new Set([s.httpsPort,s.loginPort,s.challengePort]).size!==3)throw Error('HTTPS·로그인·인증 포트는 서로 달라야 합니다.');
 if(typeof s.email!=='string'||s.email.length>254||s.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email))throw Error('알림 이메일 형식을 확인하세요.');
 if(s.mode==='letsencrypt'&&(!s.hosts.length||s.hosts.some(h=>!publicHost(h))))throw Error('공인 인증서는 공인 IP 또는 실제 등록 도메인이 필요합니다. 내부 IP는 내부용 인증서를 선택하세요.');
 return s;
}
const hostURL=(host,port)=>'https://'+(net.isIP(host)===6?'['+host+']':host)+(port===443?'':':'+port);
function activeHosts(s){return s.hosts.length?s.hosts:['localhost','127.0.0.1',...localIPs()].slice(0,8);}
function caddyConfig(s,{root,gamePort,accountPort}){
 const hosts=activeHosts(s),dir=path.join(root,'data','https');
 const issuer=s.mode==='local'?{module:'internal'}:{module:'acme',ca:'https://acme-v02.api.letsencrypt.org/directory',...(s.email?{email:s.email}:{}),...(hosts.some(net.isIP)?{profile:'shortlived'}:{}),challenges:{http:{alternate_port:s.challengePort},tls_alpn:{disabled:true}}};
 const server=(port,upstream)=>({
  listen:[':'+port],protocols:['h1','h2'],automatic_https:{disable_redirects:true},tls_connection_policies:[{}],
  routes:[{match:[{host:hosts}],handle:[{
   handler:'reverse_proxy',upstreams:[{dial:'127.0.0.1:'+upstream}],
   headers:{request:{set:{'X-Forwarded-Proto':['https'],'X-Forwarded-For':['{http.request.remote.host}'],Host:['{http.request.hostport}']}}}
  }]}]
 });
 return {
  admin:{disabled:true},storage:{module:'file_system',root:path.join(dir,'storage')},
  logging:{logs:{default:{level:'WARN',writer:{output:'file',filename:path.join(root,'logs','https.log'),roll_size_mb:1,roll_keep:2}}}},
  apps:{
   pki:{certificate_authorities:{local:{name:'BillionArcade Local CA',install_trust:false}}},
   tls:{certificates:{automate:hosts},automation:{policies:[{subjects:hosts,issuers:[issuer]}]}},
   http:{http_port:s.challengePort,https_port:s.httpsPort,servers:{games:server(s.httpsPort,gamePort),login:server(s.loginPort,accountPort)}}
  }
 };
}
function createHttpsManager({root,gamePort,accountPort,adminPort,helperPath}){
 const dir=path.join(root,'data','https'),file=path.join(dir,'settings.json'),config=path.join(dir,'caddy.json');
 const installed=path.join(root,'runtime','ArcadeHttps.exe'),binary=helperPath||(fs.existsSync(installed)?installed:path.join(root,'dist','runtime','ArcadeHttps.exe'));
 let settings={...DEFAULTS},loadError='',error='',worker=null,closing=false,retry=null,chain=Promise.resolve(),attempt=0;
 try{if(fs.existsSync(file))settings=validate(readJSON(file),[gamePort,accountPort,adminPort]);}catch{loadError='HTTPS 설정 파일을 읽을 수 없습니다. 원본을 보존했습니다.';}
 const revision=()=>crypto.createHash('sha256').update(JSON.stringify(settings)).digest('hex');
 function pairs(){return settings.enabled&&!loadError?activeHosts(settings).map(h=>({game:hostURL(h,settings.httpsPort),account:hostURL(h,settings.loginPort),mode:settings.mode})):[];}
 function match(req,service){if(!loopback(req)||req.headers['x-forwarded-proto']!=='https')return null;return pairs().find(p=>new URL(p[service]).host===req.headers.host)||null;}
 function certificates(){
  const found=[];const scan=d=>{if(!fs.existsSync(d))return;for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())scan(p);else if(e.isFile()&&e.name.endsWith('.crt'))try{const c=new crypto.X509Certificate(fs.readFileSync(p));found.push(c);}catch{}}};scan(path.join(dir,'storage','certificates'));
  return activeHosts(settings).map(host=>{const c=found.filter(c=>{try{return net.isIP(host)?c.checkIP(host):c.checkHost(host);}catch{return false;}}).sort((a,b)=>Date.parse(b.validTo)-Date.parse(a.validTo))[0];return {host,issued:!!c,valid:!!c&&Date.parse(c.validFrom)<=Date.now()&&Date.parse(c.validTo)>Date.now(),expires:c?.validTo||null,issuer:c?.issuer||null};});
 }
 function snapshot(){const certs=certificates();return {...settings,revision:revision(),running:!!worker,ready:!!worker&&certs.every(c=>c.valid),error:loadError||error,helperAvailable:fs.existsSync(binary),addresses:pairs(),localIPs:localIPs(),certificates:certs,caAvailable:fs.existsSync(path.join(dir,'storage','pki','authorities','local','root.crt')),trustedPublic:settings.mode==='letsencrypt',message:settings.mode==='local'?'내부용 인증서입니다. 다른 기기는 CA 신뢰 설정이 필요하며 외부 AI 웹채팅에는 사용할 수 없습니다.':'도메인 DNS와 공유기 TCP 80 → 인증 포트, HTTPS·로그인 포트 연결이 필요합니다. 인증서는 실행 중 자동 갱신됩니다.'};}
 const serial=fn=>{const job=chain.then(fn);chain=job.catch(()=>{});return job;};
 function privateDir(){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});fs.mkdirSync(path.join(root,'logs'),{recursive:true});
  if(process.platform==='win32'){
   // 사용자명과 PC 이름이 같아도 정확한 계정 SID에 권한을 부여합니다.
   const opts={windowsHide:true,encoding:'utf8',timeout:15000};
   const sid=execFileSync('whoami.exe',['/user','/fo','csv','/nh'],opts).match(/\bS-1-(?:\d+-)*\d+\b/)?.[0];
   if(!sid)throw Error('현재 Windows 사용자 SID를 확인할 수 없습니다.');
   execFileSync('icacls.exe',[dir,'/inheritance:r','/grant:r','*'+sid+':(OI)(CI)F','*S-1-5-18:(OI)(CI)F','*S-1-5-32-544:(OI)(CI)F','/Q'],{...opts,stdio:'pipe'});
  }
 }
 async function stop(){clearTimeout(retry);retry=null;const old=worker;worker=null;if(!old)return;await new Promise(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(t);resolve();};const t=setTimeout(()=>{try{old.kill();}catch{}finish();},5000);old.once('exit',finish);try{old.send({stop:true});}catch{old.kill();}});}
 async function launch(){
  if(closing||worker||!settings.enabled||loadError)return;
  if(!fs.existsSync(binary)){error='HTTPS 모듈이 없습니다. 최신 설치 파일로 업데이트하세요.';return;}
  try{privateDir();atomic(config,JSON.stringify(caddyConfig(settings,{root,gamePort,accountPort})));}catch(e){error='인증서 저장 경로 준비 실패: '+e.message;return;}
  error='';const child=fork(path.join(__dirname,'https-worker.js'),[binary,config],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe','ipc']});worker=child;
  let stderr='';child.stderr.on('data',b=>{stderr=(stderr+b.toString()).slice(-16000);let i;while((i=stderr.indexOf('\n'))>=0){const line=stderr.slice(0,i);stderr=stderr.slice(i+1);try{const entry=JSON.parse(line);if(entry.level==='error')error=String(entry.msg||'HTTPS 오류').slice(0,500);}catch{if(/^Error:/.test(line))error=line.slice(0,500);}}});
  child.on('error',()=>{error='HTTPS 실행 실패. 포트와 파일 권한을 확인하세요.';});
  child.on('exit',()=>{if(worker!==child)return;worker=null;if(!error)error='HTTPS 모듈이 종료되었습니다. logs/https.log와 포트 사용 상태를 확인하세요.';if(!closing&&settings.enabled){retry=setTimeout(()=>serial(launch),Math.min(60000,3000*2**Math.min(attempt++,4)));retry.unref();}});
 }
 async function update(input){return serial(async()=>{if(input.revision!==revision())throw Object.assign(Error('다른 화면에서 설정이 변경되었습니다. 새로고침하세요.'),{status:409});const next=validate(input,[gamePort,accountPort,adminPort]);privateDir();await stop();atomic(file,JSON.stringify(next));settings=next;loadError='';attempt=0;await launch();return snapshot();});}
 const ca=()=>fs.readFileSync(path.join(dir,'storage','pki','authorities','local','root.crt'));
 return {snapshot,pairs,match,update,ca,start:()=>serial(launch),restart:()=>serial(async()=>{await stop();attempt=0;await launch();return snapshot();}),close:()=>serial(async()=>{closing=true;await stop();}),trustedClientAddress(req,service){return match(req,service==='games'?'game':'account')&&net.isIP(req.headers['x-forwarded-for']||'')?req.headers['x-forwarded-for']:null;}};
}
module.exports={createHttpsManager,validate,caddyConfig,activeHosts,publicHost,DEFAULTS};
