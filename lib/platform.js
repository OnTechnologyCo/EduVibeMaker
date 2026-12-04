'use strict';
// Visitor accounts are served on their own origin. Generated games never receive
// account credentials, payment state mutation APIs, or administrator sessions.
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), crypto = require('crypto');
const { promisify } = require('util');
const { DatabaseSync } = require('node:sqlite');
const scrypt = promisify(crypto.scrypt), digest = value => crypto.createHash('sha256').update(value).digest('hex');
const random = () => crypto.randomBytes(32).toString('hex');
const DEFAULT = { version: 1, enabled: false, siteName: '나의 아케이드', introduction: '게임을 만들고 함께 즐기는 공간입니다.', guestEnabled: true, registrationEnabled: true, terms: '사이트 이용 규칙을 운영자가 작성해 주세요.', privacy: '수집 항목: 계정 ID, 로그인 이름, 암호 해시, 가입·주문 기록. 운영자가 보관 기간과 문의 방법을 작성해 주세요.', support: '운영자에게 문의하세요.', testPaymentsEnabled: true, products: [] };
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function text(value, name, min, max) { if (typeof value !== 'string' || value.trim().length < min || value.length > max) fail(`${name}: ${min}~${max}자로 입력하세요.`); return value.trim(); }
function validateConfig(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('사이트 설정은 JSON 객체여야 합니다.');
  for (const k of Object.keys(input)) if (!Object.hasOwn(DEFAULT, k)) fail('지원하지 않는 사이트 설정: ' + k);
  if (input.version !== 1) fail('사이트 설정 version은 1이어야 합니다.');
  const result = { version: 1 };
  for (const k of ['enabled', 'guestEnabled', 'registrationEnabled', 'testPaymentsEnabled']) { if (typeof input[k] !== 'boolean') fail(k + ' 값은 true/false여야 합니다.'); result[k] = input[k]; }
  for (const [k, max] of Object.entries({ siteName: 80, introduction: 1000, terms: 10000, privacy: 10000, support: 1000 })) result[k] = text(input[k], k, 1, max);
  if (!Array.isArray(input.products) || input.products.length > 50) fail('상품은 최대 50개까지 지원합니다.');
  const ids = new Set();
  result.products = input.products.map(p => {
    if (!p || typeof p !== 'object' || Object.keys(p).some(k => !['id', 'name', 'description', 'price', 'enabled'].includes(k))) fail('상품 필드를 확인하세요.');
    if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(p.id) || ids.has(p.id)) fail('상품 ID는 중복 없는 영문 소문자·숫자·하이픈이어야 합니다.'); ids.add(p.id);
    if (!Number.isSafeInteger(p.price) || p.price < 100 || p.price > 10000000 || typeof p.enabled !== 'boolean') fail('가격은 100~10,000,000원 정수, enabled는 true/false로 입력하세요.');
    return { id: p.id, name: text(p.name, '상품명', 1, 100), description: text(p.description, '상품 설명', 1, 1000), price: p.price, enabled: p.enabled };
  });
  return result;
}
const serialize = cfg => JSON.stringify(validateConfig(cfg), null, 2) + '\n';
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function preview(cfg) {
  cfg = validateConfig(cfg);
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>사이트 설정 미리보기</title><style>body{font:16px system-ui;background:#101426;color:#f4f3ff;padding:24px;line-height:1.8}article{border:1px solid #414665;border-radius:16px;padding:20px;margin:16px 0}p{white-space:pre-wrap}small{color:#c5b6ff}</style></head><body><small>설정 미리보기 · 결제·가입은 실행되지 않습니다</small><h1>${esc(cfg.siteName)}</h1><p>${esc(cfg.introduction)}</p><p>회원 서비스 ${cfg.enabled ? '공개' : '준비 중'} · 게스트 ${cfg.guestEnabled ? '허용' : '중지'} · 신규 가입 ${cfg.registrationEnabled ? '허용' : '중지'} · 테스트 결제 ${cfg.testPaymentsEnabled ? '사용' : '중지'}</p>${cfg.products.map(p => `<article><h2>${esc(p.name)} ${p.enabled ? '' : '(숨김)'}</h2><p>${esc(p.description)}</p><b>${p.price.toLocaleString('ko-KR')}원 · 테스트 상품</b></article>`).join('')}<h2>이용 규칙</h2><p>${esc(cfg.terms)}</p><h2>개인정보 안내</h2><p>${esc(cfg.privacy)}</p><h2>문의</h2><p>${esc(cfg.support)}</p></body></html>`;
}
function createPlatform({ root, port, portalPort, portalPublicUrl = '', publicUrl = '', tunnel = null, httpsManager = null }) {
  const data = path.join(root, 'data'); fs.mkdirSync(data, { recursive: true });
  const configFile = path.join(data, 'platform.json');
  let config = fs.existsSync(configFile) ? validateConfig(JSON.parse(fs.readFileSync(configFile, 'utf8'))) : structuredClone(DEFAULT);
  const configuration = () => structuredClone(config), configHash = () => digest(serialize(config));
  function apply(input, expectedHash) {
    if (expectedHash !== configHash()) fail('다른 작업에서 사이트 설정이 변경되었습니다. 다시 불러오세요.', 409);
    const next = validateConfig(input), backup = 'platform-' + Date.now() + '-' + crypto.randomUUID() + '.json';
    fs.mkdirSync(path.join(root, '_backup'), { recursive: true });
    fs.writeFileSync(path.join(root, '_backup', backup), serialize(config), { mode: 0o600 });
    const temp = configFile + '.' + crypto.randomUUID() + '.tmp'; fs.writeFileSync(temp, serialize(next), { mode: 0o600 }); fs.renameSync(temp, configFile); config = next;
    return { hash: configHash(), backup };
  }
  let external = '';
  if (publicUrl) {
    const u = new URL(publicUrl);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.pathname !== '/' || u.search || u.hash || u.hostname === '0.0.0.0') fail('accountPublicUrl은 회원 전용 루트 주소여야 합니다.');
    if (portalPublicUrl && u.origin === new URL(portalPublicUrl).origin) fail('회원 주소는 게임과 다른 출처를 사용해야 합니다.'); external = u.origin;
  } else if (portalPublicUrl) { const u = new URL(portalPublicUrl); u.protocol = 'http:'; u.port = String(port); external = u.origin; }
  const externalUrl = () => tunnel?.enabled() ? tunnel.url('account') : external;
  const currentPortalUrl = () => tunnel?.enabled() ? tunnel.url('games') : (portalPublicUrl || `http://127.0.0.1:${portalPort}`);
  const db = new DatabaseSync(path.join(data, 'platform.sqlite'), { timeout: 5000 });
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, username TEXT UNIQUE, displayName TEXT NOT NULL, password TEXT, salt TEXT, recovery TEXT, createdAt INTEGER NOT NULL, joinedAt INTEGER, consentHash TEXT, disabled INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, memberId TEXT NOT NULL REFERENCES members(id), expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_member ON sessions(memberId);
    CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, memberId TEXT NOT NULL REFERENCES members(id), requestId TEXT NOT NULL, productId TEXT NOT NULL, name TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL, createdAt INTEGER NOT NULL, paidAt INTEGER, UNIQUE(memberId,requestId));
    CREATE TABLE IF NOT EXISTS entitlements (orderId TEXT PRIMARY KEY REFERENCES orders(id), memberId TEXT NOT NULL REFERENCES members(id), productId TEXT NOT NULL, mode TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (at INTEGER NOT NULL, action TEXT NOT NULL, memberId TEXT, reference TEXT);
  `);
  const get = (sql, ...args) => db.prepare(sql).get(...args), all = (sql, ...args) => db.prepare(sql).all(...args), run = (sql, ...args) => db.prepare(sql).run(...args);
  const audit = (action, id = null, reference = null) => run('INSERT INTO audit VALUES(?,?,?,?)', Date.now(), action, id, reference);
  function transaction(fn) { db.exec('BEGIN IMMEDIATE'); try { const value = fn(); db.exec('COMMIT'); return value; } catch (e) { db.exec('ROLLBACK'); throw e; } }
  const rates = new Map();
  function rate(req, kind, max) {
    const now = Date.now(); for (const [key, value] of rates) if (value.until < now) rates.delete(key);
    const key = kind + ':' + (httpsManager?.trustedClientAddress(req, 'account') || tunnel?.trustedClientAddress(req, 'account') || req.socket.remoteAddress), item = rates.get(key) || { n: 0, until: now + 900000 };
    if (rates.size >= 5000 && !rates.has(key)) fail('잠시 후 다시 시도하세요.', 429);
    rates.set(key, item); if (++item.n > max) fail('시도가 많습니다. 15분 후 다시 시도하세요.', 429);
  }
  const cookieName = 'arcade_member_' + port;
  function session(req, required = true) {
    const value = new RegExp('(?:^|;\\s*)' + cookieName + '=([a-f0-9]{64})(?:;|$)').exec(req.headers.cookie || '')?.[1];
    const member = value && get('SELECT m.* FROM members m JOIN sessions s ON s.memberId=m.id WHERE s.token=? AND s.expires>? AND m.disabled=0', digest(value), Date.now());
    if (!member && required) fail('회원 또는 게스트로 시작해 주세요.', 401);
    return member || null;
  }
  function grant(res, memberId, secure) {
    const value = random(); run('DELETE FROM sessions WHERE expires<?', Date.now());
    run('INSERT INTO sessions VALUES(?,?,?)', digest(value), memberId, Date.now() + 30 * 86400000);
    // Bound active sessions per account without evicting unrelated accounts.
    run('DELETE FROM sessions WHERE memberId=? AND token NOT IN (SELECT token FROM sessions WHERE memberId=? ORDER BY expires DESC LIMIT 10)', memberId, memberId);
    res.setHeader('Set-Cookie', `${cookieName}=${value}; HttpOnly; SameSite=Strict; Path=/api/; Max-Age=2592000${secure ? '; Secure' : ''}`);
  }
  const memberView = m => m ? { id: m.id, username: m.username, displayName: m.displayName, guest: !m.username, createdAt: m.createdAt, joinedAt: m.joinedAt } : null;
  const termsHash = () => digest(config.terms + '\0' + config.privacy);
  const publicConfig = () => ({ ...configuration(), products: config.products.filter(p => p.enabled), termsHash: termsHash(), paymentMode: 'test', accountUrl: externalUrl() || `http://127.0.0.1:${port}` });
  function requestContext(req) {
    const host = req.headers.host || '', loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    const forwarded = req.headers['x-forwarded-proto'] || req.headers['x-forwarded-for'];
    const hosts = ['127.0.0.1:' + port, 'localhost:' + port, '[::1]:' + port, ...Object.values(os.networkInterfaces()).flat().filter(a => a?.family === 'IPv4').map(a => a.address + ':' + port)];
    const direct=httpsManager?.match(req,'account');
    const actualUrl=direct?.account||externalUrl();
    const url = actualUrl ? new URL(actualUrl) : null;
    const secure = !!(url?.protocol === 'https:' && loopback && host === url.host && req.headers['x-forwarded-proto'] === 'https');
    if (!secure && (forwarded || !(hosts.includes(host) || (url?.protocol === 'http:' && url.host === host)))) fail('허용하지 않은 회원 사이트 주소입니다.', 403);
    const origin = secure ? actualUrl : 'http://' + host;
    if (req.headers.origin && req.headers.origin !== origin) fail('다른 출처의 요청은 허용하지 않습니다.', 403);
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== origin) fail('Origin 확인에 실패했습니다.', 403);
    return { secure };
  }
  async function body(req) {
    if (req.headers['x-arcade-request'] !== '1' || !(req.headers['content-type'] || '').startsWith('application/json')) fail('JSON 요청이 필요합니다.', 415);
    let size = 0, chunks = []; for await (const chunk of req) { size += chunk.length; if (size > 20000) fail('요청이 너무 큽니다.', 413); chunks.push(chunk); }
    try { const result = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!result || typeof result !== 'object' || Array.isArray(result)) fail('JSON 객체가 필요합니다.'); return result; } catch { fail('잘못된 JSON입니다.'); }
  }
  function send(res, status, value, type = 'application/json; charset=utf-8') { res.writeHead(status, { 'Content-Type': type }); res.end(type.startsWith('application/json') ? JSON.stringify(value) : value); }
  const checkPassword = value => { if (typeof value !== 'string' || value.length < 12 || value.length > 200) fail('비밀번호는 12~200자로 입력하세요.'); };
  const userName = value => { if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,39}$/.test(value)) fail('로그인 이름은 영문·숫자·밑줄·점·하이픈 3~40자입니다.'); return value.toLowerCase(); };
  const derive = async (password, salt) => (await scrypt(password, salt, 64)).toString('hex');
  const same = (a, b) => { const x = Buffer.from(a || ''), y = Buffer.from(b || ''); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  let mcpHandler = null;
  const server = http.createServer(async (req, res) => {
    if (mcpHandler && new URL(req.url, "http://localhost").pathname === "/mcp-authorize") return mcpHandler(req, res);
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const context = requestContext(req), p = new URL(req.url, 'http://localhost').pathname;
      if (req.method === 'GET' && ['/ui/i18n.js', '/ui/strings.js', '/ui/i18n.css'].includes(p)) return send(res, 200, fs.readFileSync(path.join(root, 'ui', p.slice(4))), p.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8');
      if (req.method === 'GET' && ['/', '/app.js', '/style.css'].includes(p)) return send(res, 200, fs.readFileSync(path.join(root, 'account', p === '/' ? 'index.html' : p.slice(1))), p === '/' ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8');
      if (p === '/api/site' && req.method === 'GET') {const direct=httpsManager?.match(req,'account');return send(res, 200, { ...publicConfig(), ...(direct?{accountUrl:direct.account}:{}), portalUrl: direct?.game||currentPortalUrl() });}
      if (p === '/api/me' && req.method === 'GET') return send(res, 200, { member: memberView(session(req, false)) });
      if (p === '/api/logout' && req.method === 'POST') {
        await body(req); const value = new RegExp('(?:^|;\\s*)' + cookieName + '=([a-f0-9]{64})(?:;|$)').exec(req.headers.cookie || '')?.[1];
        if (value) run('DELETE FROM sessions WHERE token=?', digest(value)); res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Strict; Path=/api/; Max-Age=0${context.secure ? '; Secure' : ''}`); return send(res, 200, { ok: true });
      }
      if (!config.enabled) fail('회원 사이트를 준비 중입니다.', 503);
      if (p === '/api/guest' && req.method === 'POST') {
        await body(req); const existing = session(req, false); if (existing) return send(res, 200, { member: memberView(existing) });
        if (!config.enabled || !config.guestEnabled) fail('게스트 이용이 중지되어 있습니다.'); rate(req, 'guest', 30);
        const id = crypto.randomUUID(); transaction(() => { run('INSERT INTO members(id,displayName,createdAt) VALUES(?,?,?)', id, '게스트', Date.now()); audit('guest-created', id); }); grant(res, id, context.secure);
        return send(res, 201, { member: memberView(get('SELECT * FROM members WHERE id=?', id)) });
      }
      if (['/api/register', '/api/login', '/api/recover'].includes(p) && req.method === 'POST') {
        rate(req, 'auth', 20); const b = await body(req), username = userName(b.username); checkPassword(b.password);
        if (p === '/api/register') {
          if (!config.registrationEnabled) fail('신규 가입이 중지되어 있습니다.');
          if (b.consent !== termsHash()) fail('이용 규칙과 개인정보 안내를 확인하고 동의해 주세요.');
          const existing = session(req, false); if (existing?.username) fail('이미 정식 회원입니다.');
          const displayName = text(b.displayName, '표시 이름', 1, 40), id = existing?.id || crypto.randomUUID(), salt = random(), password = await derive(b.password, salt), recoveryCode = random();
          transaction(() => {
            if (!config.enabled || !config.registrationEnabled || b.consent !== termsHash()) fail('가입 정책이 변경되었습니다. 화면을 새로고침하세요.', 409);
            if (get('SELECT id FROM members WHERE username=?', username)) fail('사용할 수 없는 로그인 이름입니다.', 409);
            if (existing) { const current = get('SELECT * FROM members WHERE id=?', id); if (current.username || current.disabled) fail('계정 상태가 바뀌었습니다. 다시 로그인하세요.', 409); }
            else run('INSERT INTO members(id,displayName,createdAt) VALUES(?,?,?)', id, displayName, Date.now());
            run('UPDATE members SET username=?,displayName=?,password=?,salt=?,recovery=?,joinedAt=?,consentHash=? WHERE id=?', username, displayName, password, salt, digest(recoveryCode), Date.now(), b.consent, id);
            run('DELETE FROM sessions WHERE memberId=?', id); audit('registered', id);
          }); grant(res, id, context.secure); return send(res, 201, { member: memberView(get('SELECT * FROM members WHERE id=?', id)), recoveryCode });
        }
        const member = get('SELECT * FROM members WHERE username=?', username);
        if (p === '/api/recover') {
          if (typeof b.recoveryCode !== 'string' || b.recoveryCode.length > 100 || !member || member.disabled || !same(digest(b.recoveryCode.trim()), member.recovery)) fail('계정 또는 복구 코드가 맞지 않습니다.', 401);
          const oldRecovery = member.recovery, salt = random(), password = await derive(b.password, salt), recoveryCode = random();
          transaction(() => { if (!config.enabled) fail('회원 사이트를 준비 중입니다.', 503); const changed = run('UPDATE members SET password=?,salt=?,recovery=? WHERE id=? AND recovery=? AND disabled=0', password, salt, digest(recoveryCode), member.id, oldRecovery); if (!changed.changes) fail('이미 사용했거나 무효인 복구 코드입니다.', 409); run('DELETE FROM sessions WHERE memberId=?', member.id); audit('recovered', member.id); });
          grant(res, member.id, context.secure); return send(res, 200, { member: memberView(member), recoveryCode });
        }
        const derived = await derive(b.password, member?.salt || 'unregistered-account-placeholder');
        if (!member || member.disabled || !same(derived, member.password)) fail('로그인 이름 또는 비밀번호가 맞지 않습니다.', 401);
        // Recheck after async password derivation to reject concurrent revocation/recovery.
        const current = get('SELECT * FROM members WHERE id=?', member.id); if (!config.enabled || current.disabled || current.password !== member.password) fail('다시 로그인하세요.', 401);
        const guest = session(req, false); if (guest && !guest.username && b.switchAccount !== true) fail('기존 회원으로 로그인하면 현재 게스트와 별도 계정으로 전환됩니다. 확인 후 로그인하세요.', 409);
        if (guest && !guest.username) run('DELETE FROM sessions WHERE memberId=?', guest.id);
        grant(res, member.id, context.secure); audit('login', member.id); return send(res, 200, { member: memberView(member) });
      }
      if (p === '/api/orders' && req.method === 'GET') { const m = session(req); return send(res, 200, { orders: all('SELECT id,productId,name,amount,status,createdAt,paidAt FROM orders WHERE memberId=? ORDER BY createdAt DESC LIMIT 100', m.id), entitlements: all('SELECT orderId,productId,mode FROM entitlements WHERE memberId=? ORDER BY rowid DESC LIMIT 100', m.id) }); }
      if (p === '/api/orders' && req.method === 'POST') {
        rate(req, 'orders', 60); const b = await body(req), m = session(req); if (!m.username) fail('상품 테스트는 정식 회원 전환 후 이용하세요.'); if (!config.enabled || !config.testPaymentsEnabled) fail('테스트 결제가 중지되어 있습니다.');
        if (typeof b.requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(b.requestId)) fail('주문 요청 ID를 확인하세요.');
        const prior = get('SELECT * FROM orders WHERE memberId=? AND requestId=?', m.id, b.requestId);
        if (prior) { if (prior.productId !== b.productId) fail('같은 요청 ID로 다른 상품을 주문할 수 없습니다.', 409); return send(res, 200, prior); }
        const product = config.products.find(p => p.id === b.productId && p.enabled); if (!product) fail('판매 중인 상품이 없습니다.');
        const id = crypto.randomUUID(); transaction(() => { run('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?)', id, m.id, b.requestId, product.id, product.name, product.price, 'test_pending', Date.now(), null); });
        return send(res, 201, get('SELECT * FROM orders WHERE id=?', id));
      }
      if (['/api/orders/complete', '/api/orders/cancel'].includes(p) && req.method === 'POST') {
        const b = await body(req), m = session(req); if (!config.enabled) fail('회원 사이트를 준비 중입니다.', 503); if (typeof b.orderId !== 'string') fail('주문 ID가 필요합니다.');
        const order = transaction(() => {
          const o = get('SELECT * FROM orders WHERE id=? AND memberId=?', b.orderId, m.id); if (!o) fail('주문이 없습니다.', 404);
          if (p.endsWith('/cancel')) { if (o.status !== 'test_pending' && o.status !== 'test_cancelled') fail('완료된 주문은 취소할 수 없습니다.', 409); run("UPDATE orders SET status='test_cancelled' WHERE id=?", o.id); }
          else { if (!config.testPaymentsEnabled) fail('테스트 결제가 중지되어 있습니다.'); if (o.status === 'test_cancelled') fail('취소한 주문입니다.', 409); if (o.status === 'test_pending') { run("UPDATE orders SET status='test_paid',paidAt=? WHERE id=?", Date.now(), o.id); run("INSERT INTO entitlements VALUES(?,?,?,'test')", o.id, m.id, o.productId); audit('test-payment', m.id, o.id); } }
          return get('SELECT id,productId,name,amount,status,createdAt,paidAt FROM orders WHERE id=?', o.id);
        }); return send(res, 200, order);
      }
      return send(res, 404, { error: 'Not found' });
    } catch (e) { if (!res.headersSent) send(res, e.status || 400, { error: e.code?.startsWith('ERR_SQLITE') ? '데이터 저장에 실패했습니다. 다시 시도하세요.' : e.message }); else res.end(); }
  });
  server.requestTimeout = 30000;
  function overview() { return { config: configuration(), hash: configHash(), accountUrl: externalUrl() || `http://127.0.0.1:${port}`, port, paymentMode: 'test', counts: { guests: get('SELECT count(*) AS n FROM members WHERE username IS NULL').n, members: get('SELECT count(*) AS n FROM members WHERE username IS NOT NULL').n, testOrders: get("SELECT count(*) AS n FROM orders WHERE status='test_paid'").n }, members: all('SELECT id,username,displayName,createdAt,joinedAt,disabled FROM members ORDER BY createdAt DESC LIMIT 100'), orders: all('SELECT id,memberId,name,amount,status,createdAt FROM orders ORDER BY createdAt DESC LIMIT 100') }; }
  function setMemberDisabled(id, disabled) { if (typeof id !== 'string' || typeof disabled !== 'boolean') fail('계정 상태를 확인하세요.'); transaction(() => { if (!run('UPDATE members SET disabled=? WHERE id=?', Number(disabled), id).changes) fail('회원이 없습니다.', 404); if (disabled) run('DELETE FROM sessions WHERE memberId=?', id); audit(disabled ? 'member-disabled' : 'member-enabled', id); }); }
  return { server, setMcpHandler(handler) { mcpHandler = handler; }, configuration, configHash, apply, overview, publicConfig, setMemberDisabled, remoteUrl: externalUrl, close() { server.close(); server.closeIdleConnections(); db.close(); } };
}
module.exports = { createPlatform, validateConfig, serialize, preview, DEFAULT };
