'use strict';
// 실제 사용자 데이터/암호/터널 키를 읽지 않는 격리 통합 검사.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),net=require('node:net');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),{execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'../..');
const {createTunnelManager}=require(path.join(ROOT,'lib/tunnel-manager'));
const {createStudio,protect}=require(path.join(ROOT,'lib/studio'));
const {createPlatform}=require(path.join(ROOT,'lib/platform'));
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-tunnel-qa-'));
const output=path.join(__dirname,'artifacts');fs.mkdirSync(output,{recursive:true});
const report={at:new Date().toISOString(),checks:[],errors:[],layouts:[],productionDataUsed:false};
const secret='0123456789abcdef'.repeat(4),fingerprint='SHA256:'+'A'.repeat(43);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=6000){const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await pause(25);}throw Error('condition timeout');}
function pass(label){report.checks.push(label);console.log('PASS '+label);}
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
function fakeSpawner(){const children=[],calls=[];const spawn=(file,args,options)=>{
 const p=new EventEmitter();p.stdin=new PassThrough();p.stdout=new PassThrough();p.stderr=new PassThrough();p.exitCode=null;p.pid=30000+children.length;p.buffer='';
 const exit=()=>{if(p.exitCode!==null)return;p.exitCode=0;p.stdout.end();p.stderr.end();p.emit('close',0);};p.kill=()=>{queueMicrotask(exit);return true};
 p.send=e=>p.stdout.write(JSON.stringify(e)+'\n');
 p.stdin.on('data',chunk=>{p.buffer+=chunk.toString();let i;while((i=p.buffer.indexOf('\n'))>=0){const v=JSON.parse(p.buffer.slice(0,i));p.buffer=p.buffer.slice(i+1);if(v.type==='stop'){queueMicrotask(exit);continue;}p.config=v;queueMicrotask(()=>{for(const s of v.services)p.send({type:'state',service:s.id,state:'connected',url:'https://'+s.id+'.arcade.example.test'});});}});
 p.stdin.on('end',()=>queueMicrotask(exit));children.push(p);calls.push({file,args,options});return p;
 };return {spawn,children,calls};}
function request(port,route,body,headers={}){return new Promise((resolve,reject)=>{
 const bytes=body===undefined?null:Buffer.from(JSON.stringify(body));
 const req=http.request({hostname:'127.0.0.1',port,path:route,method:bytes?'POST':'GET',headers:{...(bytes?{'Content-Type':'application/json','Content-Length':bytes.length,'X-Arcade-Request':'1',Origin:'http://127.0.0.1:'+port}:{}),...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const text=Buffer.concat(chunks).toString();let json=null;try{json=JSON.parse(text)}catch{}resolve({status:res.statusCode,headers:res.headers,text,json});});});req.on('error',reject);if(bytes)req.write(bytes);req.end();
 });}
let manager,studio,platform,browser,configFixture;
(async()=>{
 const gamePort=await port(),accountPort=await port(),adminPort=await port();
 for(const dir of ['admin','ui','hub','account'])fs.cpSync(path.join(ROOT,dir),path.join(temporary,dir),{recursive:true});
 for(const f of ['MANUAL.html','PLATFORM_GUIDE.md','GAME_DEV_GUIDE.md','PORTAL_DEV_GUIDE.md'])fs.copyFileSync(path.join(ROOT,f),path.join(temporary,f));
 const fake=fakeSpawner(),binary=path.join(ROOT,'dist/runtime/ArcadeTunnel.exe');
 assert.match(execFileSync(binary,['--version'],{encoding:'utf8',windowsHide:true,timeout:4000}),/SSHTunnel SDK 1.5.0/);
 pass('빌드된 Windows EXE 실행 및 stdout 통신');
 manager=createTunnelManager({root:temporary,gamePort,accountPort,protect,helperPath:binary,spawnImpl:fake.spawn,restartBaseMs:20});
 await manager.start();assert.equal(manager.snapshot().enabled,false);assert.equal(fake.children.length,0);
 pass('기본 비활성: 인증정보 없이 외부 연결하지 않음');
 const fields={enabled:true,server:'relay.example.test:2222',user:'arcade-test',fingerprint,accessKey:secret,publishAccount:true};
 await manager.update({...fields,revision:manager.snapshot().revision});await until(()=>manager.url('account'));
 assert.equal(fake.children[0].config.accessKey,secret);assert.deepEqual(fake.calls[0].args,[]);assert.equal(fake.calls[0].options.shell,false);
 assert.deepEqual(fake.children[0].config.services,[{id:'games',port:gamePort},{id:'account',port:accountPort}]);
 configFixture=path.join(temporary,'data/tunnel/settings.json');let stored=JSON.parse(fs.readFileSync(configFixture,'utf8'));
 assert(!fs.readFileSync(configFixture,'utf8').includes(secret));assert.equal(protect(stored.accessKeyProtected,true),secret);
 assert(!JSON.stringify(manager.snapshot()).includes(secret));assert(!fs.readFileSync(path.join(temporary,'data/tunnel-status.json'),'utf8').includes(secret));
 pass('DPAPI 실제 암·복호화, 키 비노출, 명령행 키 없음, 게임·회원만 전달');
 const rev=manager.snapshot().revision;
 await assert.rejects(()=>manager.update({revision:rev,server:'https://bad:443'}));
 await assert.rejects(()=>manager.update({revision:rev,enabled:'true'}));
 await assert.rejects(()=>manager.update({revision:rev,user:'other'}));
 await assert.rejects(()=>manager.update({revision:'old',enabled:false}),e=>e.status===409);
 assert.equal(manager.snapshot().revision,rev);
 await manager.update({revision:rev,accessKey:'',enabled:true});await until(()=>manager.url('account'));assert.equal(protect(JSON.parse(fs.readFileSync(configFixture)).accessKeyProtected,true),secret);
 pass('유효성·설정 충돌 방어, 다른 계정으로 기존 키 유출 방지, 빈 키 입력 시 보존');
 const active=fake.children.at(-1);active.kill();await until(()=>fake.children.length>=3 && manager.url('games'));
 pass('연결 모듈 비정상 종료 후 제한된 자동 재실행');
 fake.children.at(-1).send({type:'state',service:'games',state:'connected',url:'javascript:alert(1)'});await until(()=>manager.snapshot().services.games.state==='error');assert.equal(manager.url('games'),'');
 await manager.reconnect();await until(()=>manager.url('games'));
 pass('비정상 발급 URL 차단 및 수동 재연결');
 platform=createPlatform({root:temporary,port:accountPort,portalPort:gamePort,tunnel:manager});
 studio=createStudio({root:temporary,port:adminPort,portalPort:gamePort,platform,tunnel:manager});
 await Promise.all([new Promise(r=>platform.server.listen(accountPort,'127.0.0.1',r)),new Promise(r=>studio.server.listen(adminPort,'127.0.0.1',r))]);
 assert.equal((await request(adminPort,'/api/tunnel')).status,401);
 const password='Arcade-Test-Only-Password-2026';
 const setup=await request(adminPort,'/api/setup',{code:fs.readFileSync(path.join(temporary,'data/admin-setup.txt'),'utf8').trim(),password});assert.equal(setup.status,200,setup.text);
 const cookie=setup.headers['set-cookie'][0].split(';')[0];
 const state=await request(adminPort,'/api/tunnel',undefined,{Cookie:cookie});assert.equal(state.status,200);assert(!state.text.includes(secret));
 assert.equal((await request(adminPort,'/api/tunnel/settings',{revision:state.json.revision,enabled:false},{Cookie:cookie,Origin:'https://evil.example.test'})).status,403);
 assert.equal((await request(adminPort,'/api/tunnel/settings',{revision:state.json.revision,enabled:false},{Cookie:cookie,Host:'games.arcade.example.test','X-Forwarded-Proto':'https'})).status,403);
 assert.equal((await request(adminPort,'/api/tunnel/reconnect',{}, {Cookie:cookie,'X-Arcade-Request':'0'})).status,415);
 pass('관리자 인증·동일 출처·서버 PC 제한 및 CSRF 필수 헤더 유지');
 const view=await request(adminPort,'/tunnel.html');assert.equal(view.status,200);assert.match(view.headers['content-security-policy'],/script-src 'self'/);
 const normal={Host:'account.arcade.example.test','X-Forwarded-Proto':'https','X-Forwarded-For':'192.0.2.50'};
 const site=await request(accountPort,'/api/site',undefined,normal);assert.equal(site.status,200,site.text);assert.equal(site.json.portalUrl,manager.url('games'));assert.equal(site.json.accountUrl,manager.url('account'));
 assert.equal((await request(accountPort,'/api/site',undefined,{...normal,Host:'games.arcade.example.test'})).status,403);
 const cfg=platform.configuration();cfg.enabled=true;platform.apply(cfg,platform.configHash());
 const guest=await request(accountPort,'/api/guest',{}, {...normal,Origin:manager.url('account')});assert.equal(guest.status,201,guest.text);assert.match(guest.headers['set-cookie'][0],/; Secure/);assert.match(guest.headers['set-cookie'][0],/HttpOnly/);assert(!guest.headers['set-cookie'][0].includes('Domain='));
 assert.equal((await request(accountPort,'/api/guest',{}, {...normal,Origin:manager.url('games')})).status,403);
 assert.equal(manager.trustedClientAddress({socket:{remoteAddress:'127.0.0.1'},headers:{host:'account.arcade.example.test','x-forwarded-proto':'https','x-forwarded-for':'192.0.2.50'}},'account'),'192.0.2.50');
 assert.equal(manager.trustedClientAddress({socket:{remoteAddress:'192.0.2.51'},headers:{host:'account.arcade.example.test','x-forwarded-proto':'https','x-forwarded-for':'192.0.2.50'}},'account'),'192.0.2.51');
 pass('동적 회원 URL·게임 복귀 URL, HTTPS Secure 쿠키·회원 출처 분리·신뢰 범위 제한');
 await manager.update({revision:manager.snapshot().revision,enabled:false});assert.equal(manager.url('account'),'');
 const puppeteer=require(path.join(ROOT,'tests/node_modules/puppeteer-core'));
 browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-gpu','--no-first-run']});
 const page=await browser.newPage();page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())});
 await page.setCookie({name:'arcade_admin',value:cookie.split('=')[1],domain:'127.0.0.1',path:'/',httpOnly:true,sameSite:'Strict'});
 for(const [w,h] of [[1280,900],[390,844]]){
  await page.setViewport({width:w,height:h});await page.goto(`http://127.0.0.1:${adminPort}/tunnel.html`,{waitUntil:'networkidle0'});await page.waitForFunction(()=>!document.getElementById('content').hidden);
  const layout=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,form:!!document.getElementById('tunnelForm'),keyField:document.getElementById('accessKey').type}));assert(layout.scrollWidth<=w);assert.equal(layout.keyField,'password');report.layouts.push(layout);
  await page.screenshot({path:path.join(output,`settings-${w}.png`),fullPage:true});
 }
 await page.click('#enabled');await page.click('#save');await page.waitForFunction(()=>document.getElementById('gamesState').textContent==='연결됨');
 assert.equal(await page.$eval('#accessKey',e=>e.value),'');
 await page.click('#enabled');await page.click('#save');await page.waitForFunction(()=>document.getElementById('gamesState').textContent==='사용 안 함');
 assert.equal(manager.snapshot().enabled,false);assert.equal(fake.children.at(-1).exitCode,0);
 assert.deepEqual(report.errors,[]);await browser.close();browser=null;
 pass('PC·모바일 설정 화면, 실제 저장/연결/중지 조작, 가로 넘침 및 JS 오류 없음');
 await manager.update({revision:manager.snapshot().revision,enabled:false,clearKey:true});assert.equal(manager.snapshot().hasAccessKey,false);await manager.close();manager=null;
 const badRoot=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-tunnel-corrupt-'));fs.mkdirSync(path.join(badRoot,'data/tunnel'),{recursive:true});const badFile=path.join(badRoot,'data/tunnel/settings.json');fs.writeFileSync(badFile,'{corrupt');
 const bad=createTunnelManager({root:badRoot,gamePort,accountPort,protect,helperPath:binary,spawnImpl:fake.spawn});await bad.start();assert(bad.snapshot().error);await assert.rejects(()=>bad.update({revision:bad.snapshot().revision,enabled:false}));assert.equal(fs.readFileSync(badFile,'utf8'),'{corrupt');await bad.close();fs.rmSync(badRoot,{recursive:true,force:true});
 pass('인증키 명시 삭제와 손상 설정 원본 보존');
 report.passed=true;
})().catch(e=>{report.passed=false;report.failure=String(e.stack||e);console.error(e);process.exitCode=1;}).finally(async()=>{
 if(browser)await browser.close().catch(()=>{});if(manager)await manager.close().catch(()=>{});if(studio)await studio.close();if(platform)platform.close();
 report.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(__dirname,'integration-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 try{fs.rmSync(temporary,{recursive:true,force:true})}catch{}
});
