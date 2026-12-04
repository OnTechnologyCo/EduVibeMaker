'use strict';
// Site editing uses exact, bounded replacements. These are static regression checks,
// not a browser or a proof that arbitrary generated JavaScript behaves correctly.
const crypto = require('crypto'), vm = require('vm');
const platformKit = require('./platform');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const unique = values => [...new Set(values)].sort();
function inventory(html) {
  const matches = re => [...html.matchAll(re)].map(match => match[1]);
  return {
    bytes: Buffer.byteLength(html), sha256: hash(html),
    ids: unique(matches(/\bid\s*=\s*["']([^"']+)["']/g)),
    functions: unique(matches(/\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g)),
    storageKeys: unique(matches(/(?:localStorage|sessionStorage)\.(?:getItem|setItem|removeItem)\(\s*["']([^"']+)["']/g)),
    apis: unique(matches(/(?:fetch|api)\(\s*["'](\/api\/[^"']+)["']/g)),
    links: unique(matches(/\bhref\s*=\s*["']([^"']+)["']/g)).filter(value => !value.startsWith('data:')),
    scripts: unique(matches(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)),
    events: unique(matches(/\baddEventListener\(\s*["']([^"']+)["']/g)),
    selectors: unique(matches(/(?:getElementById|querySelector|querySelectorAll)\(\s*["']([^"']+)["']/g)),
  };
}
function publicSite(cfg) {
  return { enabled: cfg.enabled, siteName: cfg.siteName, introduction: cfg.introduction, guestEnabled: cfg.guestEnabled, registrationEnabled: cfg.registrationEnabled, testPaymentsEnabled: cfg.testPaymentsEnabled, paymentMode: 'test', accountUrl: '/account', loginUrl: '/account#login', registerUrl: '/account#register', shopUrl: '/account#shop', products: cfg.enabled ? cfg.products.filter(p => p.enabled).map(p => ({ id: p.id, name: p.name, description: p.description, price: p.price })) : [] };
}
const contract = {
  portal: { '/api/games': 'GET: [{id,title,category,url,cover,description,progress}]. Preserve game URLs, categories, filtering, progress storage and existing events.', '/api/platform': 'GET: public site name/introduction, enabled, guestEnabled, registrationEnabled, testPaymentsEnabled, paymentMode="test", accountUrl, loginUrl, registerUrl, shopUrl, products:[{id,name,description,price}]. No logged-in identity or payment status.' },
  navigation: { '/account#login': 'Real member login on a separate origin', '/account#register': 'Registration or same-ID guest upgrade', '/account#shop': 'Catalog and test checkout', '/account#orders': 'Own orders after member login', '/admin': 'Existing administrator redirect', '/manual': 'Existing manual' },
  limitations: ['Use real anchor hrefs above; never invented /login, /register, /shop APIs or local fake accounts.', 'Never place credentials, authentication fetches, orders, recovery or payment mutation in the game/portal origin. Navigate to /account.', 'Actual PG payments, social login, cross-device game saves and main-page login identity are not connected. Do not claim they work.', 'The sandbox preview simulates public catalog responses only. Registration and orders must be tested at the actual account URL after review and publication.'],
};
function parseJSON(raw) {
  try { return JSON.parse(String(raw).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }
  catch { throw new Error('화면 분석·수정 응답이 JSON 형식이 아닙니다. 기존 초안은 유지했습니다. 다시 요청하세요.'); }
}
function sourceSnippet(html, snippet) {
  if (html.includes(snippet)) return snippet;
  for (const candidate of [snippet.replace(/\r?\n/g, '\r\n'), snippet.replace(/\r\n/g, '\n')]) if (html.includes(candidate)) return candidate;
  return null;
}
function analysis(raw, html) {
  const result = parseJSON(raw);
  if (!result || typeof result.reply !== 'string' || !Array.isArray(result.findings) || !result.findings.length || result.findings.length > 30) throw new Error('현재 화면의 기능과 소스 근거를 분석하지 못했습니다. 기존 초안을 유지합니다. 다시 분석하세요.');
  for (const finding of result.findings) {
    if (!finding || typeof finding.feature !== 'string' || !finding.feature.trim() || finding.feature.length > 500 || typeof finding.evidence !== 'string' || finding.evidence.length < 12 || finding.evidence.length > 1200 || !sourceSnippet(html, finding.evidence)) throw new Error('분석 근거가 현재 화면의 실제 소스와 일치하지 않습니다. 수정하지 않았습니다.');
    finding.evidence = sourceSnippet(html, finding.evidence);
  }
  return { reply: result.reply.slice(0, 15000), findings: result.findings, sourceHash: hash(html), at: new Date().toISOString() };
}
function verifyHTML(before, after) {
  if (typeof after !== 'string' || Buffer.byteLength(after) > 800000 || !/<\/body\s*>/i.test(after)) throw new Error('메인 HTML의 크기 또는 문서 구조를 확인하세요.');
  const old = inventory(before), next = inventory(after), missing = [];
  // A selector is a lookup, not the feature itself. A requested static title can
  // legitimately remove its old API-driven text assignment while keeping the DOM.
  // Keep these changes visible for review instead of treating every removed lookup
  // as a deleted feature. Actual IDs and the other preservation checks still block.
  const required = ['ids', 'functions', 'storageKeys', 'apis', 'scripts', 'events'];
  for (const key of required) for (const name of old[key]) if (!next[key].includes(name)) missing.push(`${key}: ${name}`);
  for (const link of ['/admin', '/manual', '/account']) if (before.includes(link) && !after.includes(link)) missing.push('link: ' + link);
  if (missing.length) throw new Error('기존 기능 연결이 누락되어 초안을 유지했습니다: ' + missing.slice(0, 12).join(', '));
  for (const api of next.apis) if (!old.apis.includes(api) && !['/api/games', '/api/platform', '/api/stats'].includes(api)) throw new Error('메인에서 지원하지 않는 API를 추가했습니다: ' + api + '. 회원 기능은 /account로 연결하세요.');
  for (const link of next.links) if (!old.links.includes(link) && /^\/(?:login|register|shop|checkout|orders)(?:[/?#]|$)/.test(link)) throw new Error('실제 회원 연결 주소를 사용하세요: /account#login, /account#register, /account#shop');
  if (!/type\s*=\s*["']password["']/i.test(before) && /type\s*=\s*["']password["']/i.test(after)) throw new Error('비밀번호 입력은 메인 화면이 아닌 회원 전용 /account에서 처리하세요.');
  for (const script of after.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=|\btype\s*=\s*["'](?:module|application\/[^"']+)["']/i.test(script[1])) continue;
    try { new vm.Script(script[2]); } catch (error) { throw new Error('수정한 메인 스크립트 문법 오류: ' + error.message); }
  }
  const selectorChanges = { removed: old.selectors.filter(name => !next.selectors.includes(name)), added: next.selectors.filter(name => !old.selectors.includes(name)) };
  return { preserved: { ...Object.fromEntries(required.map(key => [key, old[key].length])), selectors: old.selectors.length - selectorChanges.removed.length }, selectorChanges, addedIds: next.ids.filter(id => !old.ids.includes(id)), beforeHash: old.sha256, afterHash: next.sha256, browserTested: false };
}
function memberLinks(html) {
  // Old custom hubs may have no member navigation. Append one small, independent
  // block; existing page code stays byte-for-byte unchanged. Never invent login state.
  if (/href\s*=\s*["']\/account(?:[?#/][^"']*)?["']/i.test(html)) return html;
  if (html.includes('id="arcade-member-links"')) return html;
  const block = `<nav id="arcade-member-links" aria-label="회원·상점" style="display:flex;flex-wrap:wrap;justify-content:center;gap:16px;padding:20px;font:inherit"><a href="/account#login" style="color:inherit">로그인</a><a href="/account#register" style="color:inherit">회원 가입</a><a href="/account#shop" style="color:inherit">회원·상점</a><small>회원 서비스 · 테스트 결제</small></nav>\n`;
  if (!/<\/body\s*>/i.test(html)) throw new Error('회원 연결을 넣을 메인 문서의 body 종료 태그가 없습니다.');
  return html.replace(/<\/body\s*>/i, block + '$&');
}
function edit(raw, kind, files) {
  const value = parseJSON(raw), htmlPath = kind === 'platform' ? 'portal.html' : 'index.html';
  if (!value || typeof value.reply !== 'string') throw new Error('수정 설명(reply)이 필요합니다.');
  const edits = value.edits || [], whole = value.files || [];
  if (!Array.isArray(edits) || !Array.isArray(whole) || edits.length > 60 || whole.length > 1) throw new Error('화면은 최대 60개 부분 수정으로 나누세요.');
  const next = { ...files }; let touched = 0, configChanged = false;
  for (const file of whole) {
    if (kind !== 'platform' || file?.path !== 'platform.json' || typeof file.content !== 'string') throw new Error('기존 화면 전체 교체는 지원하지 않습니다. 현재 소스의 find/replace 부분 수정만 반환하세요.');
    next['platform.json'] = platformKit.serialize(JSON.parse(file.content)); configChanged = next['platform.json'] !== files['platform.json'];
    const old = JSON.parse(files['platform.json']);
    const cfg = JSON.parse(next['platform.json']);
    if (old.products.some(p => !cfg.products.some(n => n.id === p.id))) throw new Error('기존 상품 ID가 누락되었습니다. 상품을 보존하고 판매 중지는 enabled:false로 설정하세요.');
  }
  for (const patch of edits) {
    if (!patch || patch.path !== htmlPath || typeof patch.find !== 'string' || !patch.find || typeof patch.replace !== 'string') throw new Error('현재 메인 파일의 정확한 find/replace를 지정하세요.');
    const before = next[htmlPath], find = sourceSnippet(before, patch.find), index = find === null ? -1 : before.indexOf(find);
    if (index < 0 || before.indexOf(find, index + 1) >= 0) throw new Error('수정 위치가 없거나 여러 곳입니다. 유일한 기존 소스 구간을 지정하세요.');
    touched += find.length;
    if (find === before || touched > Math.max(800, files[htmlPath].length * 0.45)) throw new Error('화면 전체에 가까운 교체를 차단했습니다. 기능별로 작은 변경을 요청하세요.');
    const replacement = find.includes('\r\n') ? patch.replace.replace(/\r?\n/g, '\r\n') : patch.replace;
    next[htmlPath] = before.slice(0, index) + replacement + before.slice(index + find.length);
  }
  const requestedChange = edits.length || configChanged;
  if (!requestedChange) return { reply: value.reply.slice(0, 40000), files: null };
  if (kind === 'platform') { next[htmlPath] = memberLinks(next[htmlPath]); next['index.html'] = platformKit.preview(JSON.parse(next['platform.json'])); }
  const validation = verifyHTML(files[htmlPath], next[htmlPath]);
  return { reply: value.reply.slice(0, 40000), files: next, review: { ...validation, edits: edits.length, memberLinksAdded: kind === 'platform' && !files[htmlPath].includes('id="arcade-member-links"') && next[htmlPath].includes('id="arcade-member-links"'), configChanged, changedFiles: Object.keys(next).filter(key => next[key] !== files[key]) } };
}
module.exports = { inventory, publicSite, contract, parseJSON, analysis, edit, verifyHTML, memberLinks };
