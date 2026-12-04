// EduVibeMaker 교실 수업 포털 서버
//   /                      → hub/index.html (초·중·고 AI 바이브코딩 수업 목록)
//   /teacher               → teacher/index.html (교사 성취도 대시보드 & CSV 리포트)
//   /api/lessons, /api/games → titles/*/game.json 목록 (폴더 추가 즉시 자동 반영)
//   /api/classroom/results → 학생 활동 결과 저장·조회·CSV 내보내기
//   /<id>/...              → titles/<id>/ 정적 파일
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createStudio, protect } = require('./lib/studio');
const { createTunnelManager } = require('./lib/tunnel-manager');
const { publicSite } = require('./lib/site-workspace');
const { createPlatform } = require('./lib/platform');
const { createMcp } = require('./lib/mcp');
const { createHttpsManager } = require('./lib/https-manager');
const { createAnalytics } = require('./lib/analytics');
const { createClassroom } = require('./lib/classroom');
const { createCommunity } = require('./lib/community');

// 설정: config.json { "port": 18188, "publicUrl": "http://example.com:18188" } — 환경변수 PORT가 우선
function readConfig() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8').replace(/^﻿/, '')); }
  catch { return {}; }
}
const CONFIG = readConfig();
const PORT = Number(process.env.PORT) || Number(CONFIG.port) || 18188;
const ADMIN_PORT = Number(process.env.ADMIN_PORT) || Number(CONFIG.adminPort) || (PORT === 65535 ? 18189 : PORT + 1);
if (ADMIN_PORT === PORT || ADMIN_PORT < 1 || ADMIN_PORT > 65535) throw new Error('관리자 포트는 게임 포트와 다른 1~65535 값이어야 합니다.');
const ACCOUNT_PORT = Number(process.env.ACCOUNT_PORT) || Number(CONFIG.accountPort) || (PORT <= 65532 ? PORT + 3 : 18191);
if (![PORT, ADMIN_PORT, ACCOUNT_PORT].every(p => Number.isInteger(p) && p > 0 && p <= 65535) || [PORT, ADMIN_PORT].includes(ACCOUNT_PORT)) throw new Error('회원 포트는 게임·관리자와 다른 1~65535 값이어야 합니다.');
const HUB = path.join(__dirname, 'hub');
const TITLES = path.join(__dirname, 'titles');
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};
const COVER_FILES = ['cover.svg', 'cover.png', 'cover.jpg', 'cover.webp', 'assets/cover.png', 'assets/cover.jpg', 'assets/cover.jpeg', 'assets/cover.webp'];

function listGames() {
  let dirs = [];
  try { dirs = fs.readdirSync(TITLES, { withFileTypes: true }); } catch { return []; }
  const games = [];
  for (const d of dirs) {
    if (!d.isDirectory() || !ID_RE.test(d.name)) continue;
    const dir = path.join(TITLES, d.name);
    if (!fs.existsSync(path.join(dir, 'index.html'))) continue;
    // game.json이 없거나 깨졌으면 제작 중인 폴더로 보고 목록에서 뺀다
    let meta;
    try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'game.json'), 'utf8').replace(/^﻿/, '')); }
    catch { continue; }
    if (meta.hidden) continue;
    const cover = COVER_FILES.find(f => fs.existsSync(path.join(dir, f)));
    games.push({
      id: d.name,
      title: meta.title || d.name,
      description: meta.description || '',
      i18n: meta.i18n && typeof meta.i18n === 'object' ? meta.i18n : null,
      category: typeof meta.category === 'string' && meta.category.trim() ? meta.category.trim() : '공통',
      gradeLevel: ['elementary', 'middle', 'high', 'all'].includes(meta.gradeLevel) ? meta.gradeLevel : 'all',
      gradeLabel: typeof meta.gradeLabel === 'string' && meta.gradeLabel.trim() ? meta.gradeLabel.trim() : '전 학년 공통',
      subject: typeof meta.subject === 'string' && meta.subject.trim() ? meta.subject.trim() : (typeof meta.category === 'string' && meta.category.trim() ? meta.category.trim() : '공통'),
      learningObjective: typeof meta.learningObjective === 'string' ? meta.learningObjective.trim() : '',
      estimatedMinutes: Number.isFinite(Number(meta.estimatedMinutes)) ? Number(meta.estimatedMinutes) : 10,
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      color: meta.color || '#6e63c9',
      added: meta.added || null,
      order: Number.isFinite(meta.order) ? meta.order : 1000,
      progress: meta.progress || null,
      cover: cover ? `/${d.name}/${cover}` : null,
      url: `/${d.name}/`,
    });
  }
  return games.sort((a, b) => a.order - b.order || String(b.added).localeCompare(String(a.added)) || a.title.localeCompare(b.title));
}

function send(res, status, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(body);
}

function serveFile(req, res, root, rel) {
  const file = path.normalize(path.join(root, rel));
  if (file !== root && !file.startsWith(root + path.sep)) return send(res, 403, 'Forbidden');
  try { const real = fs.realpathSync(file); const realRoot = fs.realpathSync(root); if (!real.startsWith(realRoot + path.sep)) return send(res, 403, 'Forbidden'); } catch { return send(res, 404, 'Not found'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    // Upgrade a saved custom portal at response time, preserving its source and state.
    if (file === path.join(__dirname, 'data', 'hub', 'index.html')) {
      let html = fs.readFileSync(file, 'utf8');
      if (!/<script[^>]+src=["']\/ui\/i18n\.js["']/i.test(html)) {
        const bundle = '<link rel="stylesheet" href="/ui/i18n.css"><script src="/ui/strings.js"></script><script src="/ui/i18n.js"></script>';
        html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, bundle + '</head>') : bundle + html;
      }
      return send(res, 200, html, TYPES['.html'], { 'Cache-Control': 'no-store' });
    }
    const ext = path.extname(file).toLowerCase();
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    // HTML은 매번 새로 받게 해서(뒤로가기 메모리 캐시 포함) 게임을 교체하면 바로 반영되게 한다.
    // 나머지 파일은 ETag로 바뀐 경우에만 다시 받는다.
    const cache = ext === '.html' ? 'no-store' : 'no-cache';
    if (ext !== '.html' && req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cache });
      return res.end();
    }
    res.writeHead(200, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': cache,
      ...(ext === '.html' ? {} : { ETag: etag }),
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(file); stream.on('error', () => res.destroy()); stream.pipe(res);
  });
}

const tunnel = createTunnelManager({ root: __dirname, gamePort: PORT, accountPort: ACCOUNT_PORT, protect });
const httpsManager = createHttpsManager({root:__dirname,gamePort:PORT,accountPort:ACCOUNT_PORT,adminPort:ADMIN_PORT});
const platform = createPlatform({ root: __dirname, port: ACCOUNT_PORT, portalPort: PORT, portalPublicUrl: CONFIG.publicUrl || '', publicUrl: CONFIG.accountPublicUrl || '', tunnel, httpsManager });
platform.server.on('error', e => { console.error('회원 서버 시작 실패:', e.message); process.exit(14); });
platform.server.listen(ACCOUNT_PORT, '0.0.0.0', () => console.log(`회원·상점: http://127.0.0.1:${ACCOUNT_PORT}`));
const studio = createStudio({ root: __dirname, port: ADMIN_PORT, portalPort: PORT, portalPublicUrl: CONFIG.publicUrl || '', listGames, platform, tunnel, httpsManager });
studio.server.on('error', e => { console.error('관리자 서버 시작 실패:', e.message); process.exit(13); });
studio.server.listen(ADMIN_PORT, studio.listenHost(), () => console.log(`관리자: http://127.0.0.1:${ADMIN_PORT} · 수신 IP ${studio.listenHost()}`));
const trustedClient = (req, id) => httpsManager.trustedClientAddress(req, id) || tunnel.trustedClientAddress(req, id);
const analytics = createAnalytics({ root: __dirname, trustedClientAddress: trustedClient });
const classroom = createClassroom({ root: __dirname });
const community = createCommunity({ root: __dirname, classroom });
const TEACHER_DIR = path.join(__dirname, 'teacher');
const COMMUNITY_DIR = path.join(__dirname, 'community');
const sharedAuth={},mcpOptions={root:__dirname,portalPort:PORT,accountPort:ACCOUNT_PORT,studio,analytics,shared:sharedAuth,tunnel:{publicReachable:()=>tunnel.publicReachable(),trustedClientAddress:trustedClient}};
const mcp = createMcp({...mcpOptions,portalUrl:()=>tunnel.enabled()?tunnel.url('games'):CONFIG.publicUrl||'',accountUrl:()=>platform.remoteUrl()});
const directMcps=new Map();
function mcpFor(req,service){
 const pair=httpsManager.match(req,service);if(!pair)return mcp;
 const key=pair.game+'|'+pair.account;
 for(const k of directMcps.keys())if(!httpsManager.pairs().some(p=>p.game+'|'+p.account===k))directMcps.delete(k);
 if(!directMcps.has(key))directMcps.set(key,createMcp({...mcpOptions,tunnel:{...mcpOptions.tunnel,publicReachable:()=>true},portalUrl:()=>pair.game,accountUrl:()=>pair.account}));
 return directMcps.get(key);
}
studio.setMcp({...mcp,status:()=>({...mcp.status(),directUrls:httpsManager.snapshot().addresses.map(p=>({url:p.game+'/mcp',publicCertificate:p.mode==='letsencrypt'}))})});
platform.setMcpHandler((req,res)=>mcpFor(req,'account').authorize(req,res));
// OAuth state can occupy 24 KiB after URL encoding (8 KiB decoded).
const portal = http.createServer({ maxHeaderSize: 32 * 1024 }, (req, res) => {
  let route; try { route = new URL(req.url, 'http://localhost').pathname; } catch { return send(res, 400, 'Bad request'); }
  if (mcp.handles(route)) return mcpFor(req,'game').handle(req, res);
  if (route.startsWith('/api/classroom/') || route.startsWith('/api/student/') || route.startsWith('/api/teacher/') || route === '/api/classes') {
    classroom.handle(req, res, route).catch(e => send(res, 500, JSON.stringify({ ok: false, error: e.message }), 'application/json; charset=utf-8'));
    return;
  }
  if (route.startsWith('/api/community/')) {
    community.handle(req, res, route).catch(e => send(res, 500, JSON.stringify({ ok: false, error: e.message }), 'application/json; charset=utf-8'));
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { return send(res, 400, 'Bad request'); }

  if (['/ui/i18n.js', '/ui/strings.js', '/ui/i18n.css', '/ui/eduvibe-sdk.js'].includes(p)) return serveFile(req, res, path.join(__dirname, 'ui'), p.slice(4));
  if (p === '/healthz') return send(res, 200, 'ok');
  if (p === '/api/games' || p === '/api/lessons') return send(res, 200, JSON.stringify(listGames()), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
  if (p === '/teacher' || p === '/teacher/') return serveFile(req, res, TEACHER_DIR, 'index.html');
  if (p === '/community' || p === '/community/') return serveFile(req, res, COMMUNITY_DIR, 'index.html');
  if (p === '/api/stats') return send(res, 200, JSON.stringify(analytics.snapshot()), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
  if (p === '/api/platform') return send(res, 200, JSON.stringify(publicSite(platform.configuration())), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
  if (p === '/account' || p === '/account/') {
    const host = req.headers.host || '', local = !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-proto'] && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host);
    const lan = Object.values(require('os').networkInterfaces()).flat().find(a => a?.family === 'IPv4' && host === `${a.address}:${PORT}`);
    const target = local ? `http://127.0.0.1:${ACCOUNT_PORT}/` : httpsManager.match(req,'game')?.account || platform.remoteUrl() || (lan ? `http://${lan.address}:${ACCOUNT_PORT}/` : '');
    return target ? send(res, 302, '', 'text/plain', { Location: target }) : send(res, 503, '회원 외부 주소가 없습니다. config.json의 publicUrl 또는 accountPublicUrl을 설정하세요.');
  }
  if (p === '/admin' || p === '/admin/') {
    const local = !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-proto'] && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host || '');
    const target = local ? `http://127.0.0.1:${ADMIN_PORT}/` : studio.remoteUrl();
    return target ? send(res, 302, '', 'text/plain', { Location: target }) : send(res, 403, '외부 관리자 주소가 설정되지 않았습니다. 서버 PC의 트레이 → 관리자 설정에서 설정하세요.');
  }
  if (p === '/' || p === '/index.html') {
    analytics.record({ kind: 'home', id: 'home', req });
    const custom = path.join(__dirname, 'data', 'hub');
    return serveFile(req, res, fs.existsSync(path.join(custom, 'index.html')) ? custom : HUB, 'index.html');
  }
  if (p.startsWith('/pages/')) {
    const [, , slug, ...rest] = p.split('/');
    if (!ID_RE.test(slug || '')) return send(res, 404, 'Not found');
    const pageRoot = path.join(__dirname, 'data', 'site', 'pages', slug);
    if (!fs.existsSync(pageRoot)) return send(res, 404, 'Not found');
    if (!rest.length) return send(res, 301, '', 'text/plain', { Location: `/pages/${slug}/` });
    const rel = rest.join('/') || 'index.html';
    const target = rel.endsWith('/') ? rel + 'index.html' : rel;
    if (target === 'index.html') analytics.record({ kind: 'page', id: slug, req });
    return serveFile(req, res, pageRoot, target);
  }
  if (p === '/manual') return serveFile(req, res, __dirname, 'MANUAL.html');
  if (p.startsWith('/manual/')) return serveFile(req, res, path.join(__dirname, 'manual'), p.slice(8));

  const [, id, ...rest] = p.split('/');
  if (!ID_RE.test(id || '')) return send(res, 404, 'Not found');
  const root = path.join(TITLES, id);
  if (!fs.existsSync(root)) return send(res, 404, 'Not found');
  // /magic-sort → /magic-sort/ (게임 내부 상대경로가 깨지지 않도록)
  if (!rest.length) return send(res, 301, '', 'text/plain', { Location: `/${id}/` });
  const rel = rest.join('/') || 'index.html';
  const target = rel.endsWith('/') ? rel + 'index.html' : rel;
  if (target === 'index.html') analytics.record({ kind: 'game', id, req });
  serveFile(req, res, root, target);
}).listen(PORT, '0.0.0.0', () => console.log(`[${new Date().toISOString()}] EduVibeMaker classroom portal listening on :${PORT}`));
// 세 로컬 수신기가 모두 준비된 뒤에만 터널을 시작한다. 인증 오류가 게임 서버를 중지시키지 않는다.
Promise.all([portal, platform.server, studio.server].map(s => s.listening ? Promise.resolve() : new Promise(resolve => s.once('listening', resolve))))
  .then(() => Promise.allSettled([tunnel.start(),httpsManager.start()])).catch(() => console.error('외부 연결 시작 실패. 관리자 연결 설정을 확인하세요.'));
function shutdown() { analytics.flush(); tunnel.close().catch(() => {}); httpsManager.close().catch(()=>{}); studio.close(); platform.close(); portal.close(); setTimeout(() => process.exit(0), 6000).unref(); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
