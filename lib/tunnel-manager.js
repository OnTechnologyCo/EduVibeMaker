'use strict';
// 터널은 게임/회원만 공개한다. 관리자 포트와 임의 실행 경로는 설정으로 받지 않는다.
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto'), https = require('https');
const { spawn } = require('child_process');
const providers = require('./tunnel-providers');
const DEFAULTS = Object.freeze({ ...providers.EXTRA_DEFAULTS, version: 2, enabled: false, server: '', user: '', fingerprint: '', publishAccount: true, accessKeyProtected: '' });
const MESSAGES = Object.freeze({
 DISABLED: '터널 사용 안 함', CONNECTING: '중계 서버에 연결 중', CONNECTED: '연결됨',
 AUTH_FAILED: '터널 계정 또는 인증키가 맞지 않습니다.', HOST_KEY_MISMATCH: '서버 호스트 지문이 다릅니다. 연결을 차단했습니다.',
 IDENTITY_ERROR: '터널 식별키를 읽거나 저장할 수 없습니다. 파일을 삭제하지 말고 권한 또는 백업을 확인하세요.',
 IDENTITY_IN_USE: '같은 식별키가 연결 중입니다. 다른 인스턴스 종료 후 재연결합니다.',
 HTTPS_REQUIRED: '중계 서버의 웹 터널을 HTTPS로 설정해야 합니다.', INVALID_ENDPOINT: '유효하지 않은 공개 주소를 거부했습니다.',
 CONNECT_TIMEOUT: '중계 서버 연결 시간 초과. 자동 재연결합니다.', RELAY_UNAVAILABLE: '중계 서버 연결 실패. 주소·방화벽·계정 정책을 확인하세요.',
 DISCONNECTED: '연결이 끊어져 다시 연결합니다.', HELPER_MISSING: '터널 연결 모듈이 없습니다. 설치/배포 파일을 확인하세요.',
 HELPER_EXIT: '연결 모듈이 종료되어 다시 실행합니다.', HELPER_PROTOCOL: '연결 모듈 응답 형식을 확인할 수 없습니다.',
 KEY_DECRYPT_FAILED: '이 Windows 계정에서 인증키를 복호화할 수 없습니다. 인증키를 다시 입력하세요.',
 CONFIG_ERROR: '터널 설정 파일이 손상되었습니다. 원본을 보존했으며 연결하지 않습니다.', WRITE_ERROR: '터널 상태를 저장하지 못했습니다.',
 TOOL_MISSING: '선택한 서비스의 연결 프로그램이 없습니다. 아래 공식 설치 안내를 확인하세요.',
 PROVIDER_AUTH: '서비스 인증에 실패했습니다. 토큰·계정·사용 가능한 도메인을 확인하세요.',
 TAILSCALE_LOGIN: 'Tailscale 앱에서 로그인하고 연결을 켜세요.', TAILSCALE_CONFLICT: '선택한 Tailscale 포트를 다른 서비스가 사용 중입니다. 다른 포트를 선택하세요.',
 TAILSCALE_POLICY: 'Tailscale 관리 화면에서 HTTPS 인증서·Funnel 권한을 확인하세요.',
 PROVIDER_CONFIG: '연결 프로그램 버전·설정·서비스 한도를 확인하세요.', PROVIDER_TIMEOUT: '연결 확인 시간이 초과됐습니다. 네트워크를 확인한 뒤 다시 연결하세요.',
 STOPPED: '연결 중지됨', LOCAL_START: '게임 서버 시작을 기다립니다.'
});
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function readJSON(file) { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
function atomic(file, value) {
 fs.mkdirSync(path.dirname(file), { recursive: true });
 const tmp = file + '.' + crypto.randomUUID() + '.tmp';
 try { fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 }); fs.renameSync(tmp, file); }
 finally { try { fs.unlinkSync(tmp); } catch {} }
}
function validServer(value) {
 if (typeof value !== 'string' || value.length > 260 || /[\s/@?#\\]/.test(value)) fail('중계 주소는 도메인:SSH포트 형식으로 입력하세요.');
 const m = /^(\[[0-9A-Fa-f:]+\]|[A-Za-z0-9.-]+):(\d{1,5})$/.exec(value);
 if (!m || +m[2] < 1 || +m[2] > 65535) fail('SSH 포트는 1~65535이어야 합니다.');
 return m[1].toLowerCase() + ':' + Number(m[2]);
}
function validURL(value) {
 try { const u = new URL(value); if (u.protocol !== 'https:' || u.username || u.password || u.port || u.pathname !== '/' || u.search || u.hash || !u.hostname.includes('.')) return ''; return u.origin; } catch { return ''; }
}
function probeHttps(targetUrl, timeoutMs = 6000) {
 const started = Date.now();
 return new Promise(resolve => {
  let done = false;
  const finish = value => { if (done) return; done = true; resolve({ ...value, latencyMs: Date.now() - started }); };
  let req;
  try {
   req = https.get(targetUrl, { timeout: timeoutMs, headers: { Accept: 'application/json', 'User-Agent': 'BillionArcade-TunnelCheck/1.0' } }, res => {
    let text = ''; res.setEncoding('utf8');
    res.on('data', chunk => { if (text.length < 32768) text += chunk; });
    res.on('end', () => finish({ status: res.statusCode || 0, text, location: res.headers.location || '' }));
    res.on('error', err => finish({ status: 0, error: err.code || err.message }));
   });
  } catch (err) { return finish({ status: 0, error: err.code || err.message }); }
  req.on('timeout', () => { req.destroy(); finish({ status: 0, error: 'TIMEOUT' }); });
  req.on('error', err => finish({ status: 0, error: err.code || err.message }));
 });
}
function createTunnelManager({ root, gamePort, accountPort, protect, spawnImpl = spawn, helperPath, restartBaseMs = 1000, probeImpl = probeHttps }) {
 for (const p of [gamePort, accountPort]) if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error('잘못된 터널 대상 포트');
 if (gamePort === accountPort) throw new Error('게임과 회원 포트는 분리해야 합니다.');
 const dir = path.join(root, 'data', 'tunnel'), file = path.join(dir, 'settings.json');
 const stateFile = path.join(root, 'data', 'tunnel-status.json');
 const installedHelper = path.join(root, 'runtime', 'ArcadeTunnel.exe');
 const binary = helperPath || (fs.existsSync(installedHelper) ? installedHelper : path.join(root, 'dist', 'runtime', 'ArcadeTunnel.exe'));
 let settings = { ...DEFAULTS }, loadError = false, closing = false, started = false, child = null, retryTimer = null, heartbeatTimer = null;
 let restartAttempts = 0, chain = Promise.resolve(), lastHeartbeat = 0, ioError = '', stopping = null;
 const services = { games: { port: gamePort, state: 'disabled', url: '', code: 'DISABLED' }, account: { port: accountPort, state: 'disabled', url: '', code: 'DISABLED' } };
 try {
  if (fs.existsSync(file)) {
   const v = readJSON(file);
   if (!v || ![1,2].includes(v.version) || typeof v.enabled !== 'boolean' || typeof v.publishAccount !== 'boolean' || typeof v.accessKeyProtected !== 'string' || v.accessKeyProtected.length > 8192) throw new Error('invalid');
   settings = { ...DEFAULTS, ...Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, v[k] ?? DEFAULTS[k]])) };
   settings.version = 2; providers.validate(settings);
   if (settings.server) settings.server = validServer(settings.server);
   if (settings.user && !/^[A-Za-z0-9_.@-]{1,64}$/.test(settings.user)) throw new Error('invalid');
   if (settings.fingerprint && !/^SHA256:[A-Za-z0-9+/]{43}$/.test(settings.fingerprint)) throw new Error('invalid');
   if (settings.enabled && settings.provider === 'ssh' && (!settings.server || !settings.user || !settings.fingerprint || !settings.accessKeyProtected)) throw new Error('incomplete');
  }
 } catch { loadError = true; settings = { ...DEFAULTS }; }
 const revision = () => crypto.createHash('sha256').update(JSON.stringify(settings)).digest('hex');
 function snapshot() {
  const gamesUrl = settings.enabled && services.games.state === 'connected' ? services.games.url : '';
  const accountUrl = settings.enabled && settings.publishAccount && services.account.state === 'connected' ? services.account.url : '';
  const isPublic = settings.provider !== 'tailscale-private';
  return { version: 2, ...Object.fromEntries(providers.PUBLIC_FIELDS.map(k => [k, settings[k]])),
   hasCloudflareToken: !!settings.cloudflareTokenProtected, hasNgrokToken: !!settings.ngrokTokenProtected,
   tools: {ssh:{available:fs.existsSync(binary)},...Object.fromEntries(['cloudflared','tailscale','ngrok'].map(name => [name, { available: !!providers.findTool(name,root), winget: providers.WINGET_IDS[name] }]))},
   visibility: isPublic ? 'internet' : 'tailnet',
   mcpUrl: gamesUrl ? gamesUrl + '/mcp' : '',
   mcpReady: !!(gamesUrl && accountUrl && isPublic && gamesUrl !== accountUrl),
   enabled: settings.enabled, server: settings.server, user: settings.user, fingerprint: settings.fingerprint,
   publishAccount: settings.publishAccount, hasAccessKey: !!settings.accessKeyProtected, helperAvailable: settings.provider === 'ssh' ? fs.existsSync(binary) : !!providers.findTool(providers.toolsFor(settings.provider), root), revision: revision(),
   error: loadError ? MESSAGES.CONFIG_ERROR : ioError, processId: process.pid, updatedAt: new Date().toISOString(),
   services: Object.fromEntries(Object.entries(services).map(([id, s]) => [id, { ...s, message: MESSAGES[s.code] || s.code || '' }])) };
 }
 function persistState() { try { atomic(stateFile, snapshot()); ioError = ''; } catch { ioError = MESSAGES.WRITE_ERROR; } }
 function setService(id, changes) { services[id] = { ...services[id], ...changes }; persistState(); }
 function allState(state, code, retrySeconds = 0) {
  for (const id of ['games', 'account']) setService(id, { state: id === 'account' && !settings.publishAccount ? 'disabled' : state, code: id === 'account' && !settings.publishAccount ? 'DISABLED' : code, url: '', retrySeconds });
 }
 function serialize(fn) { const job = chain.then(fn); chain = job.catch(() => {}); return job; }
 async function stopChild() {
  clearTimeout(retryTimer); retryTimer = null;
  if (stopping) return stopping;
  const old = child; child = null;
  if (!old) return;
  stopping = new Promise(resolve => {
   let done = false;
   const finish = () => { if (done) return; done = true; clearTimeout(killTimer); clearTimeout(deadline); resolve(); };
   old.once('close', finish);
   const killTimer = setTimeout(() => { try { old.kill(); } catch {} }, 7000);
   const deadline = setTimeout(finish, 9000);
   try { old.stdin.end(JSON.stringify({ type: 'stop' }) + '\n'); } catch { try { old.kill(); } catch {} }
   if (old.exitCode !== null) finish();
  });
  await stopping; stopping = null;
 }
 function scheduleRestart() {
  if (closing || !started || !settings.enabled || retryTimer || loadError) return;
  const ms = Math.min(30000, restartBaseMs * Math.pow(2, Math.min(restartAttempts++, 5)));
  allState('retrying', 'HELPER_EXIT', Math.max(1, Math.ceil(ms / 1000)));
  retryTimer = setTimeout(() => { retryTimer = null; serialize(launch).catch(() => allState('error', 'HELPER_EXIT')); }, ms);
  retryTimer.unref?.();
 }
 async function launch() {
  if (closing || !started || !settings.enabled || loadError || child) return;
  const ssh = settings.provider === 'ssh', worker = path.join(__dirname,'tunnel-provider-worker.js');
  if (ssh && !fs.existsSync(binary)) { allState('error', 'HELPER_MISSING'); return; }
  if (!ssh && !providers.findTool(providers.toolsFor(settings.provider), root)) { allState('error', 'TOOL_MISSING'); return; }
  let accessKey = '', providerSecret = '';
  try {
   if (ssh) { accessKey = protect(settings.accessKeyProtected, true); if (!/^[a-f0-9]{64}$/.test(accessKey)) throw new Error('invalid'); }
   const key = settings.provider === 'cloudflare-fixed' ? 'cloudflareTokenProtected' : settings.provider === 'ngrok' ? 'ngrokTokenProtected' : '';
   if (key) { providerSecret = protect(settings[key], true); if (!/^[A-Za-z0-9_+/=.-]{10,8192}$/.test(providerSecret)) throw new Error('invalid'); }
  }
  catch { allState('error', 'KEY_DECRYPT_FAILED'); return; }
  allState('connecting', 'CONNECTING');
  const config = { version: 1, server: settings.server, user: settings.user, fingerprint: settings.fingerprint, accessKey,
   keyDirectory: path.join(dir, 'identities'), services: [{ id: 'games', port: gamePort }, ...(settings.publishAccount ? [{ id: 'account', port: accountPort }] : [])] };
  if (!ssh) Object.assign(config, Object.fromEntries(providers.PUBLIC_FIELDS.map(k => [k, settings[k]])), { providerSecret, runDirectory: path.join(dir,'sessions') });
  let proc;
  try { proc = spawnImpl(ssh ? binary : process.execPath, ssh ? [] : [worker], { cwd: root, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch { accessKey = ''; allState('error', 'HELPER_EXIT'); scheduleRestart(); return; }
  child = proc; lastHeartbeat = Date.now(); let buffer = '', fatal = false;
  const protocolError = () => { fatal = true; if (child === proc) { allState('error', 'HELPER_PROTOCOL'); try { proc.kill(); } catch {} } };
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', chunk => {
   if (child !== proc) return; buffer += chunk; if (buffer.length > 65536) return protocolError();
   let i; while ((i = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, i).trim(); buffer = buffer.slice(i + 1); if (!line) continue;
    let e; try { e = JSON.parse(line); } catch { return protocolError(); }
    lastHeartbeat = Date.now();
    if (e.type === 'heartbeat') continue;
    if (e.type === 'fatal') { fatal = true; allState('error', Object.hasOwn(MESSAGES, e.code) ? e.code : 'HELPER_PROTOCOL'); continue; }
    if (e.type !== 'state' || !Object.hasOwn(services, e.service) || (e.service === 'account' && !settings.publishAccount) || !['connecting','connected','retrying','error','stopped'].includes(e.state)) return protocolError();
    const url = e.state === 'connected' ? (ssh ? validURL(e.url) : providers.providerURL(settings.provider,e.url,settings,e.service)) : '';
    if (e.state === 'connected' && (!url || url === services[e.service === 'games' ? 'account' : 'games'].url)) return protocolError();
    if (e.state === 'connected') restartAttempts = 0;
    setService(e.service, { state: e.state, url, code: e.state === 'connected' ? 'CONNECTED' : e.state === 'connecting' ? 'CONNECTING' : Object.hasOwn(MESSAGES, e.code) ? e.code : 'STOPPED', retrySeconds: Math.max(0, Math.min(30, Number(e.retrySeconds) || 0)) });
   }
  });
  // stderr는 배출하되 인증정보를 포함할 수 있는 원문을 로그에 저장하지 않는다.
  proc.stderr.on('data', () => {}); proc.stdin.on('error', () => {});
  proc.on('error', () => { if (child === proc) allState('error', 'HELPER_EXIT'); });
  proc.on('close', () => {
   if (child !== proc) return; child = null;
   if (fatal || ['games', ...(settings.publishAccount ? ['account'] : [])].every(id => services[id].state === 'error')) return;
   if (settings.enabled && !closing) scheduleRestart();
  });
  try { proc.stdin.write(JSON.stringify(config) + '\n'); } catch { protocolError(); }
  config.accessKey = ''; config.providerSecret = ''; accessKey = ''; providerSecret = '';
 }
 async function update(input) {
  return serialize(async () => {
   if (loadError) fail(MESSAGES.CONFIG_ERROR, 409);
   if (!input || typeof input !== 'object' || Array.isArray(input)) fail('설정 객체가 필요합니다.');
   const allowed = ['revision','enabled','server','user','fingerprint','publishAccount','accessKey','clearKey',...providers.PUBLIC_FIELDS,...Object.keys(providers.SECRET_FIELDS),'clearCloudflareToken','clearNgrokToken'];
   if (Object.keys(input).some(k => !allowed.includes(k))) fail('지원하지 않는 터널 설정입니다.');
   if (input.revision !== revision()) fail('설정이 변경되었습니다. 새로고침 후 다시 저장하세요.', 409);
   const next = { ...settings };
   for (const k of ['enabled','publishAccount']) if (input[k] !== undefined) { if (typeof input[k] !== 'boolean') fail('사용 여부 형식이 잘못되었습니다.'); next[k] = input[k]; }
   if (input.server !== undefined) { const s = String(input.server).trim(); next.server = s ? validServer(s) : ''; }
   for (const k of ['user','fingerprint']) if (input[k] !== undefined) { if (typeof input[k] !== 'string') fail('계정·지문 형식을 확인하세요.'); next[k] = input[k].trim(); }
   if (next.user && !/^[A-Za-z0-9_.@-]{1,64}$/.test(next.user)) fail('계정은 영문·숫자·점·밑줄·하이픈·@ 1~64자입니다.');
   if (next.fingerprint && !/^SHA256:[A-Za-z0-9+/]{43}$/.test(next.fingerprint)) fail('SHA256:으로 시작하는 SSH 호스트 지문을 입력하세요.');
   if (input.accessKey !== undefined && typeof input.accessKey !== 'string') fail('인증키 형식을 확인하세요.');
   const secret = (input.accessKey || '').trim();
   if (secret && !/^[a-f0-9]{64}$/.test(secret)) fail('인증키는 발급된 소문자 16진수 64자리입니다.');
   if (input.clearKey === true) next.accessKeyProtected = '';
   if (settings.accessKeyProtected && !secret && input.clearKey !== true && (next.user !== settings.user || next.fingerprint !== settings.fingerprint)) fail('다른 계정/서버 지문으로 변경하려면 새 인증키를 함께 입력하세요.');
   if (secret) { try { next.accessKeyProtected = protect(secret, false); } catch { fail('인증키 암호화 저장에 실패했습니다. 기존 설정은 유지했습니다.'); } }
   providers.updateProviderSettings(next, input, protect);
   if (next.enabled && next.provider === 'ssh' && (!next.server || !next.user || !next.fingerprint || !next.accessKeyProtected)) fail('연결하려면 중계 주소, 계정, 인증키, 서버 지문이 모두 필요합니다.');
   atomic(file, next); settings = next; await stopChild(); restartAttempts = 0;
   allState(next.enabled ? 'connecting' : 'disabled', next.enabled ? 'CONNECTING' : 'DISABLED');
   await launch(); return snapshot();
  });
 }
 function start() {
  if (started || closing) return; started = true; allState(loadError ? 'error' : settings.enabled ? 'connecting' : 'disabled', loadError ? 'CONFIG_ERROR' : settings.enabled ? 'CONNECTING' : 'DISABLED');
  heartbeatTimer = setInterval(() => {
   if (child && Date.now() - lastHeartbeat > 45000) { try { child.kill(); } catch {} }
   persistState();
  }, 10000); heartbeatTimer.unref();
  return serialize(launch);
 }
 const url = id => settings.enabled && services[id]?.state === 'connected' ? services[id].url : '';
 function trustedClientAddress(req, id) {
  const address = req.socket.remoteAddress, current = url(id);
  const local = ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address);
  if (current && local && req.headers.host === new URL(current).host && req.headers['x-forwarded-proto'] === 'https' && net.isIP(req.headers['x-forwarded-for'] || '')) return req.headers['x-forwarded-for'];
  return address;
 }
 async function verify() {
  const snap = snapshot(), gamesUrl = url('games'), accountUrl = settings.publishAccount ? url('account') : '';
  if (!settings.enabled || !gamesUrl) {
   return { ok: false, checkedAt: new Date().toISOString(), mcpUrl: snap.mcpUrl, mcpReady: false, checks: [{ id: 'tunnel', label: '터널 연결', ok: false, status: 0, latencyMs: 0, hint: '먼저 터널을 켜고 게임 주소가 연결됨 상태가 된 뒤 진단하세요.' }] };
  }
  const checks = [];
  const describeErr = r => r.status === 403 ? '호스트 헤더 불일치(403) — Cloudflare/프록시에서 HTTP Host Header를 localhost로 재작성하지 마세요.'
   : r.status >= 300 && r.status < 400 ? `예기치 않은 리다이렉트(${r.status}) — 리다이렉트는 OAuth 인증 헤더를 제거할 수 있습니다.`
   : r.error === 'TIMEOUT' ? '응답 시간 초과 — 방화벽·DNS·대시보드 라우트 설정을 확인하세요.'
   : r.error ? `네트워크/TLS 오류(${r.error}) — 도메인 DNS와 HTTPS 인증서 발급 상태를 확인하세요.`
   : `HTTP ${r.status} 응답`;

  const h = await probeImpl(gamesUrl + '/healthz');
  checks.push({ id: 'games_health', label: '게임 공개 HTTPS (/healthz)', ok: h.status === 200, status: h.status, latencyMs: h.latencyMs, hint: h.status === 200 ? '정상 응답' : describeErr(h) });

  const prm = await probeImpl(gamesUrl + '/.well-known/oauth-protected-resource/mcp');
  let prmOk = false;
  if (prm.status === 200) { try { prmOk = JSON.parse(prm.text).resource === gamesUrl + '/mcp'; } catch {} }
  checks.push({ id: 'mcp_prm', label: 'MCP OAuth 보호 리소스 메타데이터', ok: prmOk, status: prm.status, latencyMs: prm.latencyMs, hint: prmOk ? 'resource 주소 일치' : prm.status === 200 ? '응답 JSON의 resource 주소가 현재 터널과 다릅니다.' : describeErr(prm) });

  const oidc = await probeImpl(gamesUrl + '/.well-known/openid-configuration');
  let oidcOk = false;
  if (oidc.status === 200) { try { const j = JSON.parse(oidc.text); oidcOk = j.registration_endpoint === gamesUrl + '/oauth/register'; } catch {} }
  checks.push({ id: 'gemini_oidc', label: 'Gemini OIDC · DCR 자동 등록 메타데이터', ok: oidcOk, status: oidc.status, latencyMs: oidc.latencyMs, hint: oidcOk ? 'Gemini · Claude · ChatGPT 자동 등록 준비됨' : oidc.status === 200 ? 'registration_endpoint 불일치' : describeErr(oidc) });

  if (!settings.publishAccount) {
   checks.push({ id: 'account_https', label: '회원·MCP 로그인 HTTPS 분리 출처', ok: false, status: 0, latencyMs: 0, hint: '웹 AI 채팅 MCP 승인에는 아래 "회원·MCP 로그인용 HTTPS 주소 연결"을 켜야 합니다.' });
  } else if (!accountUrl) {
   checks.push({ id: 'account_https', label: '회원·MCP 로그인 HTTPS 분리 출처', ok: false, status: 0, latencyMs: 0, hint: '회원용 터널이 아직 연결되지 않았습니다.' });
  } else {
   const acc = await probeImpl(accountUrl + '/');
   const accOk = acc.status >= 200 && acc.status < 300;
   checks.push({ id: 'account_https', label: '회원·MCP 로그인 HTTPS 분리 출처', ok: accOk, status: acc.status, latencyMs: acc.latencyMs, hint: accOk ? '분리된 로그인 출처 정상 응답' : describeErr(acc) });
  }
  if (settings.provider === 'tailscale-private') {
   checks.push({ id: 'visibility', label: '인터넷 공개 범위', ok: false, status: 0, latencyMs: 0, hint: 'Tailscale 사설 HTTPS는 같은 tailnet 기기 전용입니다. Gemini/Claude/ChatGPT 웹 MCP는 Tailscale Funnel 또는 Cloudflare를 사용하세요.' });
  }
  return { ok: checks.every(c => c.ok), checkedAt: new Date().toISOString(), mcpUrl: snap.mcpUrl, mcpReady: snap.mcpReady && checks.every(c => c.ok), checks };
 }
 return { snapshot, update, start, url, verify, publicReachable: () => !settings.enabled || settings.provider !== 'tailscale-private', enabled: () => settings.enabled, publishAccount: () => settings.publishAccount, trustedClientAddress,
  reconnect: () => serialize(async () => { if (loadError) fail(MESSAGES.CONFIG_ERROR); if (!settings.enabled) fail('터널 사용을 켜고 저장하세요.'); await stopChild(); restartAttempts = 0; await launch(); return snapshot(); }),
  close: () => serialize(async () => { closing = true; clearInterval(heartbeatTimer); await stopChild(); allState('stopped','STOPPED'); })
 };
}
module.exports = { createTunnelManager, validServer, validURL, MESSAGES };
