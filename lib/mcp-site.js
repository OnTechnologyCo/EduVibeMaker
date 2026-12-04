'use strict';
// Safe portal site (data/hub/index.html) and custom pages (data/site/pages/<slug>/) manager for MCP.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { atomic, hash, validatePath } = require('./admin-common');
const siteWorkspace = require('./site-workspace');

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const RESERVED_SLUGS = new Set(['admin', 'api', 'account', 'mcp', 'oauth', 'healthz', 'manual', 'ui', 'hub', 'pages']);
const ALLOWED_EXT_RE = /\.(html|css|m?js|json|svg|txt|md)$/i;

function checkScripts(name, content) {
  if (name.endsWith('.json')) { JSON.parse(content); return; }
  if (name.endsWith('.js') && !/^\s*(?:import |export )/m.test(content)) {
    new vm.Script(content, { filename: name });
    return;
  }
  if (name.endsWith('.html')) {
    if (/type\s*=\s*["']password["']/i.test(content)) {
      throw Error('비밀번호 입력은 포털/커스텀 페이지가 아닌 회원 전용 /account에서 처리하세요.');
    }
    for (const m of content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
      if (/\bsrc\s*=|\btype\s*=\s*["'](?:module|application\/[^"']+)["']/i.test(m[1])) continue;
      new vm.Script(m[2], { filename: name });
    }
  }
}

function listFiles(dir, prefix = '') {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, rel));
    else if (entry.isFile()) {
      const st = fs.statSync(full);
      out.push({ path: rel, bytes: st.size, updatedAt: st.mtime.toISOString() });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function createSiteTools({ root, publicUrl, analytics }) {
  const defaultHubFile = path.join(root, 'hub', 'index.html');
  const customHubFile = path.join(root, 'data', 'hub', 'index.html');
  const pagesRoot = path.join(root, 'data', 'site', 'pages');

  const activeHubPath = () => (fs.existsSync(customHubFile) ? customHubFile : defaultHubFile);
  const readActiveHub = () => fs.readFileSync(activeHubPath(), 'utf8');

  function checkSlug(slug) {
    if (typeof slug !== 'string' || !SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug)) {
      throw Error('페이지 slug는 영문 소문자·숫자·하이픈 1~60자(예: stats, about)여야 합니다.');
    }
    return slug;
  }

  function listPages() {
    if (!fs.existsSync(pagesRoot)) return [];
    const out = [];
    for (const entry of fs.readdirSync(pagesRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || !SLUG_RE.test(entry.name)) continue;
      const dir = path.join(pagesRoot, entry.name);
      if (!fs.existsSync(path.join(dir, 'index.html'))) continue;
      const files = listFiles(dir);
      out.push({
        slug: entry.name,
        url: `${publicUrl()}/pages/${entry.name}/`,
        files: files.map(f => f.path),
        updatedAt: files.reduce((max, f) => (f.updatedAt > max ? f.updatedAt : max), ''),
      });
    }
    return out.sort((a, b) => a.slug.localeCompare(b.slug));
  }

  function read(a) {
    if (a.action === 'status') {
      const html = readActiveHub();
      return {
        customHub: fs.existsSync(customHubFile),
        hubBytes: Buffer.byteLength(html),
        hubSha256: hash(html),
        portalUrl: `${publicUrl()}/`,
        pages: listPages(),
        apis: {
          '/api/games': 'GET: 설치된 게임 목록 JSON',
          '/api/platform': 'GET: 공개 사이트 이름·소개·상품 정보',
          '/api/stats': 'GET: 실시간 접속자 수(onlineNow), 오늘/누적 방문자(todayVisits, todayUnique, totalVisits), 일별 추이(daily[]), 인기 게임(topGames[]), 페이지별 조회수(pages[])',
        },
        analytics: analytics ? analytics.snapshot() : null,
      };
    }
    if (a.action === 'stats') {
      return analytics ? analytics.snapshot() : { onlineNow: 0, todayVisits: 0, todayUnique: 0, totalVisits: 0, daily: [], topGames: [], pages: [] };
    }
    if (a.action === 'read_hub') {
      const html = readActiveHub();
      const offset = a.offset || 0, limit = a.limit || 40000;
      const end = Math.min(html.length, offset + limit);
      return {
        path: 'hub/index.html',
        customHub: fs.existsSync(customHubFile),
        sha256: hash(html),
        content: html.slice(offset, end),
        offset,
        next_offset: end,
        total_characters: html.length,
        inventory: siteWorkspace.inventory(html),
      };
    }
    if (a.action === 'read_page') {
      const slug = checkSlug(a.slug);
      const dir = path.join(pagesRoot, slug);
      if (!fs.existsSync(dir)) throw Error(`페이지가 없습니다: /pages/${slug}/`);
      if (!a.path) return { slug, url: `${publicUrl()}/pages/${slug}/`, files: listFiles(dir) };
      validatePath(a.path);
      const target = path.join(dir, ...a.path.split('/'));
      if (!fs.existsSync(target)) throw Error(`파일이 없습니다: ${a.path}`);
      const text = fs.readFileSync(target, 'utf8');
      const offset = a.offset || 0, limit = a.limit || 40000;
      const end = Math.min(text.length, offset + limit);
      return { slug, path: a.path, sha256: hash(text), content: text.slice(offset, end), offset, next_offset: end, total_characters: text.length };
    }
    throw Error('알 수 없는 사이트 조회 action입니다.');
  }

  function write(a) {
    if (a.action === 'update_hub') {
      if (typeof a.content !== 'string' || !a.content.trim()) throw Error('content(HTML)가 필요합니다.');
      if (Buffer.byteLength(a.content) > 800000) throw Error('포털 HTML은 최대 800KB입니다.');
      if (!/<\/body\s*>/i.test(a.content)) throw Error('유효한 HTML 문서(</body> 포함)가 필요합니다.');
      const before = readActiveHub();
      const beforeHash = hash(before);
      if (a.expected_sha256 && a.expected_sha256 !== beforeHash) {
        throw Object.assign(Error('포털 HTML이 변경되었습니다. arcade_site_read(action="read_hub")로 최신 sha256을 다시 확인하세요.'), { code: 'REVISION_CONFLICT' });
      }
      let review;
      if (a.allow_layout_rewrite) {
        checkScripts('hub/index.html', a.content);
        const inv = siteWorkspace.inventory(a.content);
        for (const api of inv.apis) {
          if (!['/api/games', '/api/platform', '/api/stats'].includes(api)) {
            throw Error(`포털에서 지원하지 않는 API 경로입니다: ${api}`);
          }
        }
        review = { mode: 'layout_rewrite', beforeHash, afterHash: hash(a.content) };
      } else {
        review = siteWorkspace.verifyHTML(before, a.content);
      }
      if (fs.existsSync(customHubFile)) {
        const bakDir = path.join(root, '_backup');
        fs.mkdirSync(bakDir, { recursive: true });
        fs.copyFileSync(customHubFile, path.join(bakDir, `hub-${Date.now()}.html`));
      }
      atomic(customHubFile, a.content);
      return {
        updated: true,
        customHub: true,
        url: `${publicUrl()}/`,
        sha256: hash(a.content),
        bytes: Buffer.byteLength(a.content),
        review,
      };
    }

    if (a.action === 'reset_hub') {
      if (fs.existsSync(customHubFile)) {
        const bakDir = path.join(root, '_backup');
        fs.mkdirSync(bakDir, { recursive: true });
        fs.copyFileSync(customHubFile, path.join(bakDir, `hub-reset-${Date.now()}.html`));
        fs.unlinkSync(customHubFile);
      }
      return { reset: true, customHub: false, url: `${publicUrl()}/`, sha256: hash(readActiveHub()) };
    }

    if (a.action === 'write_page') {
      const slug = checkSlug(a.slug);
      if (!Array.isArray(a.files) || !a.files.length || a.files.length > 40) {
        throw Error('files 배열은 1~40개 파일이어야 합니다.');
      }
      const dir = path.join(pagesRoot, slug);
      let totalBytes = 0;
      const seen = new Set();
      for (const f of a.files) {
        validatePath(f.path);
        if (!ALLOWED_EXT_RE.test(f.path)) throw Error(`허용되지 않는 파일 확장자입니다: ${f.path}`);
        const low = f.path.toLowerCase();
        if (seen.has(low)) throw Error(`중복 파일 경로입니다: ${f.path}`);
        seen.add(low);
        const bytes = Buffer.byteLength(f.content);
        if (bytes > 800000) throw Error(`파일당 최대 800KB입니다: ${f.path}`);
        totalBytes += bytes;
        checkScripts(f.path, f.content);
      }
      if (totalBytes > 2 * 1024 * 1024) throw Error('페이지 총 크기는 최대 2MB입니다.');
      const hasIndex = fs.existsSync(path.join(dir, 'index.html')) || a.files.some(f => f.path === 'index.html');
      if (!hasIndex) throw Error('새 페이지에는 index.html 파일이 포함되어야 합니다.');
      fs.mkdirSync(dir, { recursive: true });
      for (const f of a.files) {
        const dest = path.join(dir, ...f.path.split('/'));
        atomic(dest, f.content);
      }
      return {
        saved: true,
        slug,
        url: `${publicUrl()}/pages/${slug}/`,
        files: listFiles(dir),
      };
    }

    if (a.action === 'delete_page') {
      const slug = checkSlug(a.slug);
      const dir = path.join(pagesRoot, slug);
      if (!fs.existsSync(dir)) throw Error(`페이지가 없습니다: /pages/${slug}/`);
      const trash = path.join(root, '_trash');
      fs.mkdirSync(trash, { recursive: true });
      fs.renameSync(dir, path.join(trash, `site-page-${slug}-${Date.now()}`));
      return { deleted: true, slug };
    }

    throw Error('알 수 없는 사이트 수정 action입니다.');
  }

  return { read, write };
}

module.exports = { createSiteTools };
