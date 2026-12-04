'use strict';
// 관리자 화면은 인증·운영 설정만 담당합니다. 게임 제작은 외부 MCP 클라이언트가 수행합니다.
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const {atomic,passwordHash,equal,protect,send,body,token,readJSON,MIME}=require('./admin-common');
const gameWorkspace=require('./game-workspace');
function createStudio({root,port,portalPort,portalPublicUrl='',platform=null,tunnel=null,httpsManager=null}) {
 const currentPortalUrl=()=>tunnel?.enabled()?tunnel.url('games'):portalPublicUrl;
 const data=path.join(root,'data'),settingsFile=path.join(data,'admin.json'); fs.mkdirSync(data,{recursive:true});
 let settings=fs.existsSync(settingsFile)?readJSON(settingsFile):{remoteEnabled:false,publicUrl:''};
 const setupFile=path.join(data,'admin-setup.txt'); if(!settings.password&&!fs.existsSync(setupFile))atomic(setupFile,token());
 const sessions=new Map(),attempts=new Map(); let mcp=null;
 const saveSettings=()=>atomic(settingsFile,JSON.stringify(settings,null,2));
  function audit(action, details) { fs.appendFileSync(path.join(data, 'admin-audit.jsonl'), JSON.stringify({ at: new Date().toISOString(), action, ...details }) + '\n'); }
  function directUrl() {
    if (settings.directUrl) return settings.directUrl;
    try { const u = new URL(portalPublicUrl); u.protocol = 'http:'; u.port = String(port); u.pathname = '/'; u.search = ''; u.hash = ''; return u.origin; } catch { return ''; }
  }
  function safeSettings(){return {remoteEnabled:!!settings.remoteEnabled,publicUrl:settings.publicUrl||'',directEnabled:!!settings.directEnabled,directUrl:directUrl(),port,portalPort};}
  function inspectRequest(req) {
    const host = String(req.headers.host || '');
    const localHost = ['127.0.0.1:' + port, 'localhost:' + port, '[::1]:' + port].includes(host);
    const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    const local = loopback && localHost && !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-proto'];
    let remote = false;
    if (settings.remoteEnabled && settings.publicUrl && loopback) {
      const url = new URL(settings.publicUrl);
      remote = host === url.host && req.headers['x-forwarded-proto'] === 'https';
    }
    let lanHosts = []; if (settings.directEnabled) try { lanHosts = Object.values(os.networkInterfaces()).flat().filter(a => a?.family === 'IPv4').map(a => `${a.address}:${port}`); } catch {}
    const configuredHost = directUrl() ? new URL(directUrl()).host : '';
    const direct = !!settings.directEnabled && !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-proto'] && (host === configuredHost || lanHosts.includes(host));
    if (!local && !remote && !direct) throw Object.assign(new Error('관리자 외부 접속이 비활성화되어 있거나 허용한 주소가 아닙니다. 서버 PC의 연결 설정에서 외부 접속과 관리자 주소를 확인하세요.'), { status: 403 });
    const origin = remote ? settings.publicUrl : 'http://' + host;
    if (req.headers.origin && req.headers.origin !== origin) throw Object.assign(new Error('다른 출처의 요청은 허용하지 않습니다.'), { status: 403 });
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== origin) throw Object.assign(new Error('Origin 확인에 실패했습니다.'), { status: 403 });
    return { local, origin, remote: remote || direct, secure: !!remote };
  }
  function session(req) {
    const id = /(?:^|;\s*)arcade_admin=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
    const s = sessions.get(id);
    if (!s || s.expires < Date.now()) { if (id) sessions.delete(id); return null; }
    return { id, ...s };
  }
  function auth(req) { const s = session(req); if (!s) throw Object.assign(new Error('관리자 로그인이 필요합니다.'), { status: 401 }); return s; }
  function grant(res, remote) {
    for (const [id, s] of sessions) if (s.expires < Date.now()) sessions.delete(id);
    if (sessions.size >= 30) sessions.delete(sessions.keys().next().value);
    const id = token(); sessions.set(id, { expires: Date.now() + 12 * 3600000 });
    send(res, 200, { ok: true }, { 'Set-Cookie': `arcade_admin=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${remote ? '; Secure' : ''}` });
  }
  function checkPassword(p) { if (typeof p !== 'string' || p.length < 12 || p.length > 200) throw new Error('관리자 비밀번호는 12~200자로 입력하세요.'); }
  const server=http.createServer(async(req,res)=>{try {
    const context=inspectRequest(req),p=new URL(req.url,context.origin).pathname;
      if (req.method === 'OPTIONS') return send(res, 405, { error: '허용하지 않는 요청입니다.' });
      if (p === '/api/status' && req.method === 'GET') return send(res, 200, { setupRequired: !settings.password, authenticated: !!session(req), local: context.local, setupFile: context.local && !settings.password ? 'data/admin-setup.txt' : undefined, portalUrl: context.local ? `http://127.0.0.1:${portalPort}` : (/^https?:\/\//.test(currentPortalUrl()) ? currentPortalUrl().replace(/\/$/, '') : undefined) });
      if (['/api/setup', '/api/login'].includes(p) && req.method === 'POST') {
        const b = await body(req), key = context.local ? 'local' : 'remote';
        const a = attempts.get(key) || { count: 0, since: Date.now() };
        if (Date.now() - a.since > 900000) { a.count = 0; a.since = Date.now(); }
        if (++a.count > 10) throw Object.assign(new Error('로그인 시도가 많습니다. 15분 후 다시 시도하세요.'), { status: 429 });
        attempts.set(key, a);
        if (p === '/api/setup') {
          if (!context.local || settings.password) throw new Error('최초 설정은 이 PC에서 한 번만 가능합니다.');
          if (!equal(String(b.code || '').trim(), fs.readFileSync(setupFile, 'utf8').trim())) throw new Error('최초 설정 코드가 맞지 않습니다. 트레이 메뉴에서 확인하세요.');
          checkPassword(b.password); settings.salt = token(); settings.password = passwordHash(b.password, settings.salt); saveSettings(); fs.unlinkSync(setupFile);
        } else if (!settings.password || typeof b.password !== 'string' || b.password.length > 200 || !equal(passwordHash(b.password, settings.salt), settings.password)) throw Object.assign(new Error('비밀번호가 맞지 않습니다.'), { status: 401 });
        attempts.delete(key); audit('login', { local: context.local }); return grant(res, context.secure);
      }
      if (p === '/' && req.method === 'GET') return send(res, 200, fs.readFileSync(path.join(root, 'admin', 'index.html')), { 'Content-Type': MIME['.html'], 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" });
      if (['/ui/i18n.js', '/ui/strings.js', '/ui/i18n.css'].includes(p) && req.method === 'GET') return send(res, 200, fs.readFileSync(path.join(root, 'ui', p.slice(4))), { 'Content-Type': MIME[path.extname(p)] });
      if (['/tunnel.html','/https.html'].includes(p) && req.method === 'GET') return send(res, 200, fs.readFileSync(path.join(root, 'admin', p.slice(1))), { 'Content-Type': MIME['.html'], 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" });
      if (['/app.js', '/style.css', '/tunnel.js', '/tunnel.css','/https.js','/gemini.js'].includes(p) && req.method === 'GET') return send(res, 200, fs.readFileSync(path.join(root, 'admin', p.slice(1))), { 'Content-Type': MIME[path.extname(p)] });
    auth(req);
      if(p.startsWith('/api/https')){
        if(!httpsManager)throw Object.assign(Error('HTTPS 모듈이 연결되지 않았습니다.'),{status:503});
        if(p==='/api/https'&&req.method==='GET')return send(res,200,httpsManager.snapshot());
        if(!context.local)throw Object.assign(Error('인증서 설정은 서버 PC에서 변경하세요.'),{status:403});
        if(p==='/api/https/ca'&&req.method==='GET')return send(res,200,httpsManager.ca(),{'Content-Type':'application/x-x509-ca-cert','Content-Disposition':'attachment; filename="BillionArcade-Local-CA.crt"'});
        if(['/api/https/settings','/api/https/restart'].includes(p)&&req.method==='POST'){const b=await body(req);const result=p.endsWith('/settings')?await httpsManager.update(b):await httpsManager.restart();audit('https-config',{enabled:result.enabled,mode:result.mode});return send(res,200,result);}
      }
      if (p === '/api/tunnel' && req.method === 'GET') {
        if (!tunnel) throw Object.assign(new Error('터널 모듈이 연결되지 않았습니다.'), { status: 503 });
        return send(res, 200, tunnel.snapshot());
      }
      if (['/api/tunnel/settings', '/api/tunnel/reconnect', '/api/tunnel/verify'].includes(p) && req.method === 'POST') {
        if (!context.local) throw Object.assign(new Error('터널 설정은 서버 PC에서만 변경할 수 있습니다.'), { status: 403 });
        if (!tunnel) throw Object.assign(new Error('터널 모듈이 연결되지 않았습니다.'), { status: 503 });
        const value = await body(req);
        if (p.endsWith('/verify')) return send(res, 200, await tunnel.verify());
        const result = p.endsWith('/settings') ? await tunnel.update(value) : await tunnel.reconnect();
        audit('tunnel-config', { enabled: result.enabled, publishAccount: result.publishAccount });
        return send(res, 200, result);
      }
      if (p === '/api/platform' && req.method === 'GET') { if (!platform) throw new Error('회원 서비스가 연결되지 않았습니다.'); return send(res, 200, platform.overview()); }
      if (p === '/api/platform' && req.method === 'POST') { const b = await body(req); if (!platform) throw new Error('회원 서비스가 연결되지 않았습니다.'); if (b.reviewed !== true) throw new Error('회원 정책과 상품 내용을 확인해 주세요.'); platform.apply(b.config, b.hash); audit('platform-config', {}); return send(res, 200, platform.overview()); }
      if (p === '/api/platform/member' && req.method === 'POST') { const b = await body(req); if (!platform) throw new Error('회원 서비스가 연결되지 않았습니다.'); platform.setMemberDisabled(b.id, b.disabled); audit('member-status', { id: b.id, disabled: b.disabled }); return send(res, 200, { ok: true }); }
      if (p === '/api/games' && req.method === 'GET') return send(res, 200, gameWorkspace.installedGames(root));
      if (p === '/manual' && req.method === 'GET') return send(res, 200, fs.readFileSync(path.join(root, 'MANUAL.html')), { 'Content-Type': MIME['.html'] });
      if (/^\/manual\/[a-z0-9-]+\.png$/.test(p) && req.method === 'GET') return send(res, 200, fs.readFileSync(path.join(root, p)), { 'Content-Type': 'image/png' });
      if (p === '/api/logout' && req.method === 'POST') { await body(req); sessions.delete(session(req).id); return send(res, 200, { ok: true }, { 'Set-Cookie': 'arcade_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); }
      if (p === '/api/settings' && req.method === 'GET') return send(res, 200, safeSettings());
      if (p === '/api/settings' && req.method === 'POST') {
        const b = await body(req), next = structuredClone(settings);
        if (b.directEnabled !== undefined || b.directUrl !== undefined) {
          if (!context.local) throw new Error('외부 접속 설정은 서버 PC에서 변경하세요.');
          next.directEnabled = !!b.directEnabled; next.directUrl = String(b.directUrl || '').trim().replace(/\/$/, '');
          if (next.directUrl) {
            const u = new URL(next.directUrl);
            if (u.protocol !== 'http:' || u.pathname !== '/' || u.search || u.hash || u.username || u.password || ['0.0.0.0', '[::]'].includes(u.hostname)) throw new Error('직접 접속할 http://주소:포트 형식의 관리자 주소를 입력하세요.');
            if (u.origin === portalPublicUrl.replace(/\/$/, '')) throw new Error('게임 사이트와 다른 관리자 포트 주소를 입력하세요.');
            next.directUrl = u.origin;
          }
        }
        if (b.remoteEnabled !== undefined || b.publicUrl !== undefined) {
          if (!context.local) throw new Error('외부 접속 설정은 서버 PC에서 변경하세요.');
          next.remoteEnabled = !!b.remoteEnabled; next.publicUrl = String(b.publicUrl || '').trim().replace(/\/$/, '');
          if (next.publicUrl) { const u = new URL(next.publicUrl); if (u.protocol !== 'https:' || u.pathname !== '/' || u.search || u.hash || u.username || u.password) throw new Error('별도 HTTPS 도메인의 루트 주소를 입력하세요.'); next.publicUrl = u.origin; }
          if (next.remoteEnabled && !next.publicUrl) throw new Error('HTTPS 관리자 주소가 필요합니다.');
        }
        if (b.providers) throw new Error('내장 LLM 연결 기능은 제거되었습니다. MCP 연결을 사용하세요.');
        settings = next; saveSettings(); audit('settings', {}); return send(res, 200, safeSettings());
      }

    if(p==='/api/mcp'&&req.method==='GET')return send(res,200,{...mcp.status(),oauthDiagnostics:mcp.diagnostics()});
    if(p==='/api/mcp/gemini'&&req.method==='GET')return send(res,200,mcp.geminiSettings());
    if(p==='/api/mcp/gemini'&&req.method==='POST'){
      if(!context.local)throw Object.assign(Error('Gemini 커넥터 설정은 서버 PC에서 변경하세요.'),{status:403});
      const value=await body(req,16*1024),result=mcp.configureGemini(value);
      // An audit failure must not report a persisted setting as unsaved.
      let auditWarning=false;try{audit('mcp-gemini-hints',{overrides:Object.keys(result.geminiReadOnlyHints).length});}catch{auditWarning=true;}
      return send(res,200,{...result,...(auditWarning?{auditWarning:true}:{})});
    }
    if(p==='/api/mcp/settings'&&req.method==='POST') {
      if(!context.local)throw new Error('MCP 연결 설정은 서버 PC에서 변경하세요.');
      const b=await body(req); mcp.configure(b); audit('mcp-settings',{enabled:mcp.status().enabled}); return send(res,200,mcp.status());
    }
    if(p==='/api/mcp/revoke'&&req.method==='POST'){await body(req);mcp.revoke();audit('mcp-revoke',{});return send(res,200,mcp.status());}
    if(p==='/api/password'&&req.method==='POST'){
      const b=await body(req); if(!verifyPassword(b.oldPassword))throw new Error('현재 비밀번호가 맞지 않습니다.');
      checkPassword(b.password);settings.salt=token();settings.password=passwordHash(b.password,settings.salt);saveSettings();sessions.clear();mcp?.revoke();return grant(res,context.secure);
    }
    if(/^\/api\/(conversations|models|probe|portal-reset)(?:\/|$)/.test(p))return send(res,410,{error:'내장 LLM 제작 기능은 제거되었습니다. 외부 웹채팅에서 /mcp로 연결하세요.'});
    send(res,404,{error:'Not found'});
  }catch(e){send(res,e.status||400,{error:e.message,code:e.code||'INVALID_REQUEST'});}});
  function verifyPassword(value){return !!settings.password&&typeof value==='string'&&value.length<=200&&equal(passwordHash(value,settings.salt),settings.password);}
  return {server,verifyPassword,configured:()=>!!settings.password,setMcp:value=>{mcp=value;},close(){server.close();server.closeIdleConnections();},listenHost:()=>settings.directEnabled?'0.0.0.0':'127.0.0.1',remoteUrl:()=>settings.remoteEnabled?settings.publicUrl:settings.directEnabled?directUrl():''};
}
module.exports={createStudio,protect};
