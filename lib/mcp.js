'use strict';
// 의존성 없는 MCP Streamable HTTP(JSON 응답), OAuth authorization-code + PKCE.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {atomic,readJSON,hash,token,equal,send,MIME}=require('./admin-common');
const {createWorkspace}=require('./mcp-workspace');
const {createGeminiSettings}=require('./mcp-gemini');
const {createSettingsStore}=require('./mcp-settings-store');
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
const maxOAuthStateBytes=8*1024;
const googleHosts=new Set(['oauth-redirect.googleusercontent.com','oauth-redirect-sandbox.googleusercontent.com','oauth-redirect-test.googleusercontent.com']);
// Concrete callbacks only; a shared Google domain does not establish app identity.
const googleCallback=value=>typeof value==='string'&&value.length<2048&&!/[\\\s?#%]/.test(value)&&!/\.\./.test(value)&&/^https:\/\/oauth-redirect(?:-sandbox|-test)?\.googleusercontent\.com\/(?:r|a)\/[A-Za-z0-9_.-]+$/.test(value);
const googleCallbacks=uris=>Array.isArray(uris)&&uris.length>0&&uris.length<=6&&new Set(uris).size===uris.length&&uris.every(googleCallback);
const googleHost=value=>{try{return googleHosts.has(new URL(value).hostname);}catch{return false;}};
const persistentGoogle=c=>['client_secret_post','client_secret_basic'].includes(c.token_endpoint_auth_method)&&!!c.secretHash&&googleCallbacks(c.redirect_uris);
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fail=(message,status=400,code='invalid_request')=>{throw Object.assign(Error(message),{status,code});};
const loopback=req=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
async function read(req,max=3*1024*1024){let size=0,chunks=[];for await(const chunk of req){if((size+=chunk.length)>max)fail('요청 크기 초과',413);chunks.push(chunk);}return Buffer.concat(chunks).toString('utf8');}
function createMcp({root,portalPort,accountPort,portalUrl,accountUrl,studio,tunnel,analytics,shared={}}){
 const configFile=path.join(root,'data','mcp-settings.json'),authFile=path.join(root,'data','mcp-auth.json');
 const config=shared.config||=(fs.existsSync(configFile)?readJSON(configFile):{enabled:true});
 const settingsStore=createSettingsStore(configFile,config);
 const deployment=()=>{try{const d=readJSON(path.join(root,'DEPLOY_INFO.json'));return {version:d.version||'unknown',git_commit:d.gitCommit||'unknown',type:d.deployType||'unknown'};}catch{return {version:'development',git_commit:'unknown',type:'source'};}};
 const db=shared.db||=(fs.existsSync(authFile)?readJSON(authFile):{clients:{},tokens:{},refresh:{}});
 const requests=shared.requests||=new Map(),codes=shared.codes||=new Map(),rates=shared.rates||=new Map();
 const oauthDiagnostics=shared.oauthDiagnostics||=[];
 const diagnosticReasons={invalid_request:'request_invalid',invalid_redirect_uri:'callback_invalid',invalid_client:'client_invalid',invalid_client_metadata:'auth_method_unsupported',invalid_grant:'grant_invalid',invalid_scope:'scope_invalid',invalid_target:'resource_invalid',temporarily_unavailable:'storage_unavailable'};
 function observe(res,stage){res.once('finish',()=>{oauthDiagnostics.push({time:new Date().toISOString(),stage,status:res.statusCode,reason:res.statusCode<400?'accepted':res.statusCode===429?'rate_or_capacity_limit':res.oauthReason||'request_rejected'});if(oauthDiagnostics.length>40)oauthDiagnostics.splice(0,oauthDiagnostics.length-40);});}
 const save=()=>atomic(authFile,JSON.stringify(db));
 const game=()=>portalUrl()||`http://127.0.0.1:${portalPort}`;
 const account=()=>accountUrl()||`http://127.0.0.1:${accountPort}`;
 const resource=()=>game()+'/mcp';
 const publicReady=()=>/^https:\/\//.test(game())&&/^https:\/\//.test(account())&&new URL(game()).origin!==new URL(account()).origin;
 function cleanup(){const now=Date.now();for(const map of [requests,codes,rates])for(const[k,v]of map)if(v.expires<now)map.delete(k);for(const table of [db.tokens,db.refresh])for(const[k,v]of Object.entries(table))if(v.expires<now)delete table[k];for(const[k,v]of Object.entries(db.clients))if(v.expires<now)delete db.clients[k];}
 function rate(req,kind,max){cleanup();const key=kind+':'+(tunnel?.trustedClientAddress(req,kind==='login'?'account':'games')||req.socket.remoteAddress);if(rates.size>5000&&!rates.has(key))fail('잠시 후 다시 시도하세요.',429);const r=rates.get(key)||{count:0,expires:Date.now()+900000};rates.set(key,r);if(++r.count>max)fail('요청이 많습니다. 15분 후 다시 시도하세요.',429);}
 function context(req,origin,port){
  let u=new URL(origin);const local=loopback(req)&&!req.headers['x-forwarded-for']&&!req.headers['x-forwarded-proto']&&['127.0.0.1:'+port,'localhost:'+port,'[::1]:'+port].includes(req.headers.host);
  const remote=loopback(req)&&u.protocol==='https:'&&req.headers.host===u.host&&req.headers['x-forwarded-proto']==='https';
  if(!local&&!remote)fail('허용되지 않은 MCP 호스트입니다.',403);
  return {local,secure:remote,origin:local?'http://'+req.headers.host:u.origin};
 }
 function enabled(){if(!config.enabled)fail('MCP 연결이 꺼져 있습니다.',503);if(!studio.configured())fail('서버 PC에서 최초 관리자 설정을 완료하세요.',503);}
 function status(){return {name:'EduVibeMaker',target_id:gemini.identity(),deployment:deployment(),transport:'Streamable HTTP',enabled:!!config.enabled,configured:studio.configured(),url:resource(),authorizationUrl:account()+'/mcp-authorize',publicReady:publicReady()&&tunnel?.publicReachable?.()!==false,visibility:tunnel?.publicReachable?.()===false?'tailnet':'internet',message:!studio.configured()?'최초 관리자(교사) 설정 필요':tunnel?.publicReachable?.()===false?'Tailscale 네트워크 전용입니다. 인터넷의 웹채팅 MCP에는 공개 터널이 필요합니다.':!publicReady()?'외부 웹채팅 연결에는 포털·로그인용 공인 HTTPS 주소가 모두 필요합니다.':'AI 채팅에 MCP 주소를 추가하고 관리자 비밀번호로 연결을 승인하세요.',clients:Object.values(db.clients).map(c=>({name:c.client_name,client_id:c.client_id})),tools:gemini.count};}
 function saveConfig(update){
  settingsStore.transaction(current=>({...current,...update}));
 }
 function configure(value){if(typeof value.enabled!=='boolean'||Object.keys(value).some(k=>k!=='enabled'))fail('enabled만 지정하세요.');saveConfig({enabled:value.enabled});if(!config.enabled)revoke();}
 function revoke(){db.tokens={};db.refresh={};requests.clear();codes.clear();save();}
 function cspOrigin(value){const origin=new URL(value).origin;if(!/^https?:\/\/(?:[a-z0-9._-]+|\[[a-f0-9:]+\])(?::\d+)?$/i.test(origin))fail('지원하지 않는 callback origin입니다.');return origin;}
 function validRedirect(value){try{const u=new URL(value);return typeof value==='string'&&value.length<2048&&!u.username&&!u.password&&!u.hash&&(u.protocol==='https:'||u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname))&&!!cspOrigin(value);}catch{return false;}}
 function client(id){if(!Object.hasOwn(db.clients,id||''))fail('등록되지 않은 OAuth client_id입니다. 자동 등록(Dynamic Client Registration)을 선택하세요.',400,'invalid_client');return db.clients[id];}
 function bindResource(value){if(value===undefined||value==='')return resource();const norm=String(value).replace(/\/+$/,'');if(norm!==resource())fail('이 MCP 주소와 일치하는 resource가 필요합니다.',400,'invalid_target');return resource();}
 function tokenResponse(c,grant,previousRefresh){
  const persistent=persistentGoogle(c),access=token(),refresh=persistent&&previousRefresh?previousRefresh:token(),entry={client_id:c.client_id,resource:grant.resource,scope:grant.scope,expires:Date.now()+3600000};
  const previous={tokens:db.tokens,refresh:db.refresh,expires:c.expires};
  db.tokens={...db.tokens,[hash(access)]:entry};db.refresh={...db.refresh};
  if(previousRefresh)delete db.refresh[hash(previousRefresh)];
  db.refresh[hash(refresh)]={...entry,expires:Date.now()+(persistent?90:30)*86400000};c.expires=Date.now()+90*86400000;
  try{save();}catch{db.tokens=previous.tokens;db.refresh=previous.refresh;c.expires=previous.expires;fail('OAuth 저장소를 사용할 수 없습니다. 잠시 후 다시 시도하세요.',503,'temporarily_unavailable');}
  return {access_token:access,token_type:'Bearer',expires_in:3600,refresh_token:refresh,scope:entry.scope};
 }
 const authChallenge=(toolLogin=false)=>`Bearer resource_metadata="${game()}/.well-known/oauth-protected-resource/mcp", scope="arcade:manage"${toolLogin?', error="invalid_token", error_description="Sign in to EduVibeMaker to continue."':''}`;
 function authenticate(req,res,rpc){
  const value=/^Bearer ([A-Za-z0-9_-]+)$/i.exec(req.headers.authorization||'')?.[1],t=value&&db.tokens[hash(value)];
  if(!t||t.expires<Date.now()||t.resource!==resource()||t.scope!=='arcade:manage'){
   const challenge=authChallenge(rpc?.method==='tools/call');
   // ChatGPT 도구 로그인에는 resource_metadata와 error/error_description이 모두 필요합니다.
   if(rpc?.method==='tools/call')send(res,200,{jsonrpc:'2.0',id:rpc.id,result:{isError:true,content:[{type:'text',text:'관리자 인증이 필요합니다. 연결 로그인 화면에서 EduVibeMaker 관리자 비밀번호로 승인하세요.'}],_meta:{'mcp/www_authenticate':[challenge]}}},{'WWW-Authenticate':challenge});
   else send(res,401,{error:'unauthorized'},{'WWW-Authenticate':challenge});
   return false;
  }req.mcpPrincipal=t.client_id;return true;
 }
 const workspace=createWorkspace({root,publicUrl:game,status,analytics});
 const gemini=createGeminiSettings({tools:workspace.tools,store:settingsStore,deployment});
 // Prepare the stable installation identity. A storage problem is reported by settings
 // operations without stopping unrelated game serving; a later read can retry preparation.
 try{gemini.identity();}catch{}
 const handles=p=>p==='/mcp'||p==='/mcp/'||p.startsWith('/mcp-preview/')||p.startsWith('/mcp-view/')||p.startsWith('/oauth/')||p.startsWith('/.well-known/oauth-')||p.startsWith('/.well-known/openid-configuration');
 async function handle(req,res){
  try{
   const p=new URL(req.url,'http://localhost').pathname;if(!handles(p))return false;
   const stage={'/oauth/register':'client_registration','/oauth/authorize':'authorization','/oauth/token':'token','/oauth/revoke':'revocation'}[p];if(stage)observe(res,stage);
   const ctx=context(req,game(),portalPort);enabled();cleanup();
   if(p.startsWith('/mcp-view/')){
    if(req.method!=='GET')return send(res,405,{error:'Method not allowed'});
    const m=/^\/mcp-view\/([a-f0-9-]{36})\/([a-f0-9]{64})\/$/.exec(p);if(!m)return send(res,404,'Not found');
    try{if(!workspace.preview(m[1],m[2],'index.html'))return send(res,404,'Not found');}catch{return send(res,404,'Not found');}
    const src='/mcp-preview/'+m[1]+'/'+m[2]+'/index.html';
    // Trusted, script-free chrome. No child messages or user-supplied destinations.
    return send(res,200,`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EduVibeMaker · 수업 활동 미리보기</title><style>*{box-sizing:border-box}body{margin:0;font:14px system-ui;background:#0f172a;color:#fff;height:100dvh;display:flex;flex-direction:column}header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 12px}a{display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;border-radius:8px;background:#38bdf8;color:#0f172a;text-decoration:none;font-weight:700}iframe{width:100%;flex:1;border:0;min-height:0}</style><header><span>수업 미리보기 · 학생 기록 저장 안 됨</span><a id="arcade-home" href="${esc(game()+'/')}" target="_blank" rel="noopener noreferrer">교실 홈 열기 ↗</a></header><iframe title="수업 미리보기" src="${src}" sandbox="allow-scripts allow-forms allow-pointer-lock allow-modals" referrerpolicy="no-referrer"></iframe></html>`,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",'Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
   }
   if(p.startsWith('/mcp-preview/')){
    if(req.method!=='GET')return send(res,405,{error:'Method not allowed'});
    const m=/^\/mcp-preview\/([a-f0-9-]{36})\/([a-f0-9]{64})\/(.*)$/.exec(p);if(!m)return send(res,404,'Not found');
    const name=decodeURIComponent(m[3]||'index.html');let bytes;try{bytes=workspace.preview(m[1],m[2],name);}catch{return send(res,404,'Not found');}if(!bytes)return send(res,404,'Not found');
    return send(res,200,bytes,{'Content-Type':MIME[path.extname(name)]||require('./game-workspace').ASSET_MIME[path.extname(name)]||'application/octet-stream','Access-Control-Allow-Origin':'*','X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':"sandbox allow-scripts allow-forms allow-pointer-lock allow-modals; default-src 'none'; script-src 'unsafe-inline' 'self' 'wasm-unsafe-eval'; style-src 'unsafe-inline' 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' blob:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"});
   }
   // 게임 페이지 스크립트는 OAuth/API 인증 헤더를 얻거나 관리자 쿠키를 재사용할 수 없습니다.
   if(req.headers.origin&&![ctx.origin,'https://chatgpt.com','https://claude.ai','https://gemini.google.com','https://aistudio.google.com','https://gemini-enterprise.google.com'].includes(req.headers.origin))fail('허용되지 않은 Origin',403);
   if(req.method==='OPTIONS')return send(res,204,'',{'Access-Control-Allow-Origin':req.headers.origin||ctx.origin,'Access-Control-Allow-Methods':'GET,POST,DELETE,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization,MCP-Protocol-Version,Mcp-Session-Id','Access-Control-Expose-Headers':'WWW-Authenticate,Mcp-Session-Id'});
   if(req.headers.origin)res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
   if(req.method==='GET'&&['/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-protected-resource/mcp/'].includes(p))return send(res,200,{resource:resource(),authorization_servers:[game()],scopes_supported:['arcade:manage'],bearer_methods_supported:['header'],resource_name:'EduVibeMaker Classroom Lessons'});
   if(req.method==='GET'&&['/.well-known/oauth-authorization-server','/.well-known/oauth-authorization-server/mcp','/.well-known/oauth-authorization-server/mcp/','/.well-known/openid-configuration','/.well-known/openid-configuration/mcp'].includes(p))return send(res,200,{issuer:game(),authorization_endpoint:game()+'/oauth/authorize',token_endpoint:game()+'/oauth/token',registration_endpoint:game()+'/oauth/register',revocation_endpoint:game()+'/oauth/revoke',response_types_supported:['code'],response_modes_supported:['query'],grant_types_supported:['authorization_code','refresh_token'],token_endpoint_auth_methods_supported:['none','client_secret_post','client_secret_basic'],code_challenge_methods_supported:['S256'],scopes_supported:['arcade:manage']});
   if(p==='/oauth/register'&&req.method==='POST'){
    rate(req,'register',30);if(!/application\/json/i.test(req.headers['content-type']||''))fail('JSON 필요',415);
    let b;try{b=JSON.parse(await read(req,20000));}catch(e){if(e.status)throw e;fail('유효한 등록 JSON이 필요합니다.');}
    if(!b||!Array.isArray(b.redirect_uris)||!b.redirect_uris.length||b.redirect_uris.length>10||new Set(b.redirect_uris).size!==b.redirect_uris.length||!b.redirect_uris.every(validRedirect)||(b.redirect_uris.some(googleHost)&&!googleCallbacks(b.redirect_uris)))fail('정확한 HTTPS 또는 loopback redirect_uris가 필요합니다. Google 콜백은 중복 없이 1~6개만 함께 등록하세요.',400,'invalid_redirect_uri');
    if(b.grant_types&&(!Array.isArray(b.grant_types)||b.grant_types.some(t=>!['authorization_code','refresh_token'].includes(t))))fail('지원하지 않는 grant_types');
    if(b.response_types&&(!Array.isArray(b.response_types)||b.response_types.some(t=>t!=='code')))fail('지원하지 않는 response_types');
    const method=b.token_endpoint_auth_method||'client_secret_basic';if(!['none','client_secret_post','client_secret_basic'].includes(method))fail('지원하지 않는 인증 방식',400,'invalid_client_metadata');
    if(Object.keys(db.clients).length>=200)fail('OAuth 클라이언트 등록 한도 초과',429);
    const id=crypto.randomUUID(),secret=method==='none'?null:token();
    const c={client_id:id,client_name:typeof b.client_name==='string'?b.client_name.slice(0,100):'External AI chat',redirect_uris:b.redirect_uris,token_endpoint_auth_method:method,grant_types:['authorization_code','refresh_token'],response_types:['code'],expires:Date.now()+90*86400000};db.clients[id]={...c,...(secret?{secretHash:hash(secret)}:{})};
    try{save();}catch{delete db.clients[id];fail('OAuth 저장소를 사용할 수 없습니다. 잠시 후 다시 시도하세요.',503,'temporarily_unavailable');}
    return send(res,201,{...c,client_id_issued_at:Math.floor(Date.now()/1000),...(secret?{client_secret:secret,client_secret_expires_at:0}:{})});
   }
   if(p==='/oauth/authorize'&&req.method==='GET'){
    rate(req,'authorize',100);const q=Object.fromEntries(new URL(req.url,game()).searchParams);const c=client(q.client_id);
    if(!c.redirect_uris.includes(q.redirect_uri))fail('등록된 redirect_uri와 일치하지 않습니다.');
    if(q.response_type!=='code'||q.code_challenge_method!=='S256'||!/^[A-Za-z0-9_-]{43}=?$/.test(q.code_challenge||''))fail('S256 PKCE authorization code가 필요합니다.');
    const boundResource=bindResource(q.resource);const reqScope=typeof q.scope==='string'?q.scope.trim():'';if(reqScope&&reqScope!=='arcade:manage')fail('지원하지 않는 scope',400,'invalid_scope');if(!q.state||Buffer.byteLength(q.state,'utf8')>maxOAuthStateBytes)fail('state는 비어 있지 않은 8KiB 이하 값이어야 합니다.');
    if(!ctx.local&&!publicReady())fail('게임·MCP 로그인용 HTTPS 주소가 모두 연결되어야 합니다. 터널 설정에서 "MCP OAuth 로그인 · 회원용 분리 HTTPS 주소 연결"을 켜고 저장하세요.',503);
    if(requests.size>=200)fail('연결 요청 한도 초과',429);
    const id=token();requests.set(id,{...q,code_challenge:q.code_challenge.replace(/=+$/,''),resource:boundResource,scope:'arcade:manage',expires:Date.now()+600000});
    return send(res,302,'',{Location:account()+'/mcp-authorize?request='+id});
   }
   if(['/oauth/token','/oauth/revoke'].includes(p)&&req.method==='POST'){
    rate(req,'token',300);if(!/^application\/x-www-form-urlencoded/i.test(req.headers['content-type']||''))fail('form-urlencoded 필요',415);
    const b=Object.fromEntries(new URLSearchParams(await read(req,20000)));let basic=false;
    if(req.headers.authorization){
     if(!req.headers.authorization.startsWith('Basic ')||Object.hasOwn(b,'client_id')||Object.hasOwn(b,'client_secret'))fail('중복되거나 잘못된 client 인증',401,'invalid_client');
     const value=Buffer.from(req.headers.authorization.slice(6),'base64').toString();const i=value.indexOf(':');if(i<0)fail('잘못된 client 인증',401,'invalid_client');
     try{b.client_id=decodeURIComponent(value.slice(0,i));b.client_secret=decodeURIComponent(value.slice(i+1));}catch{fail('잘못된 client 인증',401,'invalid_client');}basic=true;
    }
    const c=client(b.client_id);
    if(c.token_endpoint_auth_method==='none'&&(basic||Object.hasOwn(b,'client_secret')))fail('공개 client는 secret 인증을 사용하지 않습니다.',401,'invalid_client');
    if(c.token_endpoint_auth_method!=='none'&&(!equal(hash(b.client_secret||''),c.secretHash)||(c.token_endpoint_auth_method==='client_secret_basic')!==basic))fail('잘못된 client 인증',401,'invalid_client');
    if(p==='/oauth/revoke'){for(const table of [db.tokens,db.refresh]){const item=table[hash(b.token||'')];if(item?.client_id===c.client_id)delete table[hash(b.token)];}save();return send(res,200,{});}
    const boundResource=bindResource(b.resource);const tokScope=typeof b.scope==='string'?b.scope.trim():undefined;if(tokScope!==undefined&&tokScope!==''&&tokScope!=='arcade:manage')fail('지원하지 않는 scope',400,'invalid_scope');
    let grant;
    if(b.grant_type==='authorization_code'){
     grant=codes.get(b.code);if(!grant||grant.expires<Date.now()||grant.client_id!==c.client_id||grant.redirect_uri!==b.redirect_uri||grant.resource!==boundResource||!/^[A-Za-z0-9._~-]{43,128}$/.test(b.code_verifier||'')||!equal(crypto.createHash('sha256').update(b.code_verifier).digest('base64url'),grant.code_challenge))fail('유효하지 않은 코드/PKCE',400,'invalid_grant');
    }else if(b.grant_type==='refresh_token'){
     grant=db.refresh[hash(b.refresh_token||'')];if(!grant||grant.expires<Date.now()||grant.client_id!==c.client_id||grant.resource!==boundResource)fail('유효하지 않은 refresh token',400,'invalid_grant');
    }else fail('지원하지 않는 grant_type',400,'unsupported_grant_type');
    const response=tokenResponse(c,grant,b.grant_type==='refresh_token'?b.refresh_token:undefined);
    if(b.grant_type==='authorization_code')codes.delete(b.code);
    return send(res,200,response);
   }
   if(p==='/mcp'||p==='/mcp/'){
    if(req.method!=='POST'){
     if(!authenticate(req,res))return;
     return send(res,405,{error:'POST JSON-RPC를 사용하세요. 서버 푸시 SSE/세션은 사용하지 않습니다.'},{Allow:'POST'});
    }
    if(req.headers['mcp-protocol-version']&&!versions.includes(req.headers['mcp-protocol-version']))fail('지원하지 않는 MCP protocol version');
    if(!/application\/json/i.test(req.headers['content-type']||''))fail('JSON 필요',415);
    const accept=req.headers.accept||'*/*';if(!accept.includes('application/json')&&!accept.includes('*/*'))fail('Accept: application/json, text/event-stream 필요',406);
    let rpc;try{rpc=JSON.parse(await read(req));}catch(e){if(e.status)throw e;return send(res,400,{jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});}
    if(!rpc||Array.isArray(rpc)||rpc.jsonrpc!=='2.0'||typeof rpc.method!=='string'||(Object.hasOwn(rpc,'id')&&typeof rpc.id!=='string'&&typeof rpc.id!=='number'))return send(res,400,{jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}});
    if(!Object.hasOwn(rpc,'id'))return send(res,202,'');
    const result=value=>send(res,200,{jsonrpc:'2.0',id:rpc.id,result:value});
    // 연결 등록에 필요한 정적 도구 설명만 공개합니다. 모든 도구 실행은 아래에서 인증합니다.
    if(rpc.method==='initialize')return result({protocolVersion:versions.includes(rpc.params?.protocolVersion)?rpc.params.protocolVersion:versions[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:'eduvibemaker',version:'1.0.0'},instructions:'당신은 EduVibeMaker(초·중·고 AI 바이브코딩 교실 스튜디오)의 교육 활동 제작 에이전트입니다. 모든 도구는 관리자 OAuth 인증이 필요하며, 비밀번호를 채팅에 요청하지 말고 연결 로그인 화면에서 입력하도록 안내하세요. 새 수업 활동(교육 게임·시뮬레이션·퀴즈)을 만들거나 수정하기 전 반드시 arcade_read_guide(document="lesson")와 arcade_read_guide(document="rights")를 먼저 읽으세요. 모든 수업 활동은 (1) game.json에 gradeLevel(elementary/middle/high/all)·gradeLabel·subject·learningObjective·estimatedMinutes를 포함하고, (2) 외부 CDN 없이 독립 동작하며, (3) /ui/eduvibe-sdk.js를 로드해 EduVibe.mountTopBar(), EduVibe.reportResult()(wrongItems 포함), EduVibe.renderShareWidget()을 연동하고, (4) CREDITS.txt와 RIGHTS_MANIFEST.json을 작성한 뒤 arcade_validate_project 검증 후 등록해야 합니다. 교실 메인(hub/index.html) 수정 및 커스텀 페이지(/pages/<slug>) 관리는 arcade_site_read / arcade_site_write를 사용하세요. 서버 명령·학생/관리자 비밀번호 DB에는 접근할 수 없습니다.'});
    if(rpc.method==='tools/list'){
     // Anonymous bootstrap retains the default schema. Overrides require an authenticated
     // grant and its stored Google callback set; request headers/names cannot opt in.
     if(req.headers.authorization&&!authenticate(req,res,rpc))return;
     const c=req.mcpPrincipal&&db.clients[req.mcpPrincipal];
     return result({tools:gemini.catalog(!!c&&googleCallbacks(c.redirect_uris)).map(tool=>({...tool,securitySchemes:[{type:'oauth2',scopes:['arcade:manage']}],_meta:{...tool._meta,securitySchemes:[{type:'oauth2',scopes:['arcade:manage']}]}}))});
    }
    if(!authenticate(req,res,rpc))return;
    if(rpc.method==='ping')return result({});
    if(rpc.method==='tools/call'){
     rate(req,'tools',600);
     try{const name=rpc.params?.name,args=rpc.params?.arguments??{},value=gemini.handles(name)?gemini.call(name,args,req.mcpPrincipal):workspace.call(name,args,req.mcpPrincipal);return result({content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value,isError:false});}catch(e){return result({content:[{type:'text',text:e.message}],structuredContent:{error:{code:e.code||'INVALID_REQUEST',message:e.message}},isError:true});}
    }
    return send(res,200,{jsonrpc:'2.0',id:rpc.id,error:{code:-32601,message:'Method not found'}});
   }
   return send(res,404,{error:'Not found'});
  }catch(e){res.oauthReason=diagnosticReasons[e.code||'invalid_request'];if(!res.headersSent)send(res,e.status||400,{error:e.code||'invalid_request',error_description:e.message});else res.destroy();}
 }
 async function authorize(req,res){
  try{
   observe(res,'consent');enabled();cleanup();const ctx=context(req,account(),accountPort);const u=new URL(req.url,account());
   if(u.pathname!=='/mcp-authorize')return false;
   const cookieName='arcade_mcp_consent_'+accountPort;
   if(req.method==='GET'){
    const id=u.searchParams.get('request'),q=requests.get(id);if(!q||q.expires<Date.now()||q.resource!==resource())fail('연결 요청이 만료되었거나 다른 주소의 요청입니다. 채팅에서 다시 연결하세요.');
    const csrf=token();q.csrfHash=hash(csrf);const c=client(q.client_id);
    // HTML POST의 Origin을 유지하고, Referer에는 승인 요청의 경로·query를 보내지 않습니다.
    // Chrome의 POST→303 이동에는 등록·검증된 callback 출처도 form-action에 필요합니다.
    res.setHeader('Set-Cookie',`${cookieName}=${csrf}; HttpOnly; SameSite=Lax; Path=/mcp-authorize; Max-Age=600${ctx.secure?'; Secure':''}`);
    const formAction=googleCallback(q.redirect_uri)?`'self' ${cspOrigin(q.redirect_uri)} https://gemini.google.com https://accounts.google.com https://aistudio.google.com https://www.google.com https://*.google.com https://*.googleusercontent.com`:`'self' ${cspOrigin(q.redirect_uri)}`;
    return send(res,200,`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EduVibeMaker 연결 승인</title><style>body{font:17px system-ui;background:#0f172a;color:#f8fafc;margin:0;padding:6vh 20px}main{max-width:480px;margin:auto;background:#1e293b;padding:28px;border-radius:20px;border:1px solid #334155}p{line-height:1.7;overflow-wrap:anywhere}input,button{box-sizing:border-box;width:100%;padding:14px;margin:12px 0;border-radius:8px}button{background:#38bdf8;color:#0f172a;border:0;font-weight:bold;cursor:pointer}small{color:#94a3b8}</style><main><small>EDUVIBEMAKER · MCP</small><h1>AI 교실 스튜디오 연결 승인</h1><p><b>${esc(c.client_name)}</b>에 초·중·고 수업 활동 소스 조회·초안 작성·등록·수정 및 Gemini 도구 메타데이터 설정 권한을 부여합니다.</p><p>돌아갈 주소: ${esc(q.redirect_uri)}</p><form method="post" action="/mcp-authorize"><input type="hidden" name="request" value="${id}"><input type="hidden" name="csrf" value="${csrf}"><label>EduVibeMaker 관리자 비밀번호<input type="password" name="password" autocomplete="current-password" maxlength="200" required></label><button name="decision" value="approve">로그인하고 연결 허용</button><button name="decision" value="deny" formnovalidate style="background:#334155;color:#f8fafc">취소</button></form><p><small>비밀번호는 AI 채팅에 전달되지 않습니다. 서버 명령 실행이나 학생·회원 비밀번호 정보 접근은 허용하지 않습니다.</small></p></main></html>`,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'strict-origin','Content-Security-Policy':`default-src 'none'; style-src 'unsafe-inline'; form-action ${formAction}; base-uri 'none'; frame-ancestors 'none'`});
   }
   if(req.method!=='POST')return send(res,405,{});
   if(req.headers.origin!==ctx.origin)fail('승인 Origin 불일치',403);
   rate(req,'login',10);if(!/^application\/x-www-form-urlencoded/i.test(req.headers['content-type']||''))fail('form 요청 필요',415);
   const b=Object.fromEntries(new URLSearchParams(await read(req,10000))),q=requests.get(b.request);
   const cookie=new RegExp('(?:^|;\\s*)'+cookieName+'=([a-f0-9]{64})(?:;|$)').exec(req.headers.cookie||'')?.[1];
   if(!q||q.expires<Date.now()||q.resource!==resource()||!cookie||!equal(hash(cookie),q.csrfHash||'')||!equal(b.csrf||'',cookie))fail('연결 승인 세션이 만료되었습니다.',403);
   const target=new URL(q.redirect_uri);if(q.state!==undefined)target.searchParams.set('state',q.state);
   if(b.decision==='deny')target.searchParams.set('error','access_denied');else{
    if(b.decision!=='approve'||!studio.verifyPassword(b.password))fail('관리자 비밀번호가 맞지 않습니다.',401);
    const code=token();codes.set(code,{...q,expires:Date.now()+120000});target.searchParams.set('code',code);
   }
   requests.delete(b.request);res.setHeader('Set-Cookie',`${cookieName}=; HttpOnly; SameSite=Lax; Path=/mcp-authorize; Max-Age=0${ctx.secure?'; Secure':''}`);
   return send(res,303,'',{Location:target.href});
  }catch(e){res.oauthReason=diagnosticReasons[e.code||'invalid_request'];if(!res.headersSent)send(res,e.status||400,{error:e.code||'invalid_request',error_description:e.message});else res.destroy();}
 }
 return {handles,handle,authorize,status,configure,revoke,geminiSettings:gemini.snapshot,configureGemini:gemini.update,diagnostics:()=>oauthDiagnostics.map(entry=>({...entry}))};
}
module.exports={createMcp};
