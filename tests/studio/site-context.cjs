'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict'), crypto = require('crypto'), { spawn } = require('child_process');
const puppeteer = require('puppeteer-core'), { createStudio } = require('../../lib/studio'), { createPlatform } = require('../../lib/platform'), site = require('../../lib/site-workspace'), fixture = require('./site-fixture.cjs');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-site-context-'));
const port = 20393, origin = `http://127.0.0.1:${port}`, memberOrigin = 'http://127.0.0.1:20395', portalOrigin = 'http://127.0.0.1:20392';
let studio, platform, browser, child, cookie = '', mode = 'valid', prompts = [], calls = [], held, output = '';
const checks = [], password = 'site-context-fixture-password';
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Original arcade</title><style>body{font:16px system-ui;background:#182039;color:white;padding:20px}a{color:#dcd2ff}button{padding:12px}nav{display:flex;gap:10px;flex-wrap:wrap}</style></head><body><h1 id="brand">Original arcade</h1><button id="filter">Board only</button><output id="filterState"></output><button id="save">Save score</button><output id="score"></output><div id="games"></div><a href="/admin">Admin</a><a href="/manual">Manual</a><script>
let boardOnly=false; function renderGames(games){document.getElementById('games').replaceChildren(...games.map(g=>{const a=document.createElement('a');a.href=g.url;a.textContent=g.title;return a;}));}
function filterGames(){boardOnly=!boardOnly;document.getElementById('filterState').textContent=boardOnly?'Board':'All';}
function saveScore(){localStorage.setItem('fixture-progress','7');document.getElementById('score').textContent=localStorage.getItem('fixture-progress');}
document.getElementById('filter').addEventListener('click',filterGames);document.getElementById('save').addEventListener('click',saveScore);
fetch('/api/games').then(r=>r.json()).then(renderGames);window.addEventListener('pageshow',()=>{});
${'// preserved source context\n'.repeat(300)}function tailFeature(){return 'SOURCE_TAIL_MUST_BE_READ';}
</script></body></html>`;
function ok(value, name) { assert.ok(value, name); checks.push(name); console.log('PASS ' + name); }
function put(file, value) { const target = path.join(root, file); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, value); }
async function api(url, data) { const res = await fetch(origin + url, { method: data === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) }); const raw = await res.text(); let value; try { value = JSON.parse(raw); } catch { value = raw; } return { status: res.status, value, res }; }
const route = c => '/api/conversations/' + c.id, get = async c => (await api(route(c))).value;
const create = async (kind = 'portal') => { const r = await api('/api/conversations', { kind, provider: 'claude' }); assert.equal(r.status, 201, r.value.error); return r.value; };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function settled(c) { for (let i = 0; i < 100; i++) { const result = await get(c); if (result.job.status !== 'running') return result; await delay(30); } throw new Error('Generation timeout'); }
async function request(c, command = 'valid', type = 'edit') { mode = command; const r = await api(route(c) + '/messages', { provider: 'claude', message: command, mode: type }); assert.equal(r.status, 202, r.value.error); return settled(c); }
async function runner(_provider, _cfg, prompt, options) {
  prompts.push(prompt); const context = fixture.context(prompt), stage = fixture.isAnalysis(prompt) ? 'analyze' : 'edit'; calls.push(stage);
  options.onStatus('working');
  if (mode === 'hold') await new Promise((resolve, reject) => { held = resolve; options.signal.addEventListener('abort', () => reject(new Error('cancel fixture')), { once: true }); });
  if (stage === 'analyze') return mode === 'fake-evidence' ? JSON.stringify({ reply: 'Invented', findings: [{ feature: 'Fake source', evidence: 'THIS_DOES_NOT_EXIST_IN_THE_SOURCE' }] }) : fixture.analysis(prompt);
  const file = context.sourceFile, source = context.files[file];
  if (mode === 'rewrite') return JSON.stringify({ reply: 'Replace all', files: [{ path: file, content: '<html><body>New page</body></html>' }] });
  let edits = [{ path: file, find: '<h1 id="brand">Original arcade</h1>', replace: '<h1 id="brand">Updated arcade</h1>' }];
  if (mode === 'missing-id') edits = [{ path: file, find: 'id="filter"', replace: 'id="lost-filter"' }];
  if (mode === 'syntax') edits = [{ path: file, find: "return 'SOURCE_TAIL_MUST_BE_READ';", replace: 'return (;' }];
  if (mode === 'fake-api') edits = [{ path: file, find: '</body>', replace: '<script>fetch("/api/register");</script></body>' }];
  if (mode === 'wrong-anchor') edits = [{ path: file, find: '<h1>not actually there</h1>', replace: '<h1>new</h1>' }];
  const files = [];
  if (file === 'portal.html') { const cfg = context.memberConfig; cfg.enabled = true; cfg.siteName = 'Linked arcade'; cfg.products = [...cfg.products, { id: 'support', name: 'Support test', description: 'No real payment', price: 3000, enabled: true }]; files.push({ path: 'platform.json', content: JSON.stringify(cfg) }); edits = [{ path: file, find: '</style>', replace: '#brand{color:#ffe17d}</style>' }]; }
  return JSON.stringify({ reply: '요청한 소스 일부를 수정했습니다. 브라우저 확인은 별도로 필요합니다.', edits, files });
}
(async () => {
  try {
    const crlf = html.replace(/\r?\n/g, '\r\n'), find = "let boardOnly=false; function renderGames(games){document.getElementById('games').replaceChildren(...games.map(g=>{const a=document.createElement('a');a.href=g.url;a.textContent=g.title;return a;}));}\nfunction filterGames()";
    const crlfEdit = site.edit(JSON.stringify({ reply: 'newline fixture', edits: [{ path: 'index.html', find, replace: find.replace('let boardOnly=false;', 'let boardOnly=false; /* preserved */') }] }), 'portal', { 'index.html': crlf });
    ok(crlfEdit.files['index.html'] === crlf.replace('let boardOnly=false;', 'let boardOnly=false; /* preserved */'), 'LF model snippets match CRLF source while preserving all other original bytes');
    assert.throws(() => site.edit(JSON.stringify({ reply: 'bulk rewrite', edits: [{ path: 'index.html', find: html, replace: html }] }), 'portal', { 'index.html': html })); ok(true, 'Whole-document replacement is rejected even when presented as a patch');
    for (const dir of ['admin', 'account', 'lib']) fs.cpSync(path.join(repo, dir), path.join(root, dir), { recursive: true });
    for (const file of ['server.js', 'DEVELOPMENT.md', 'PLATFORM_GUIDE.md', 'MANUAL.html']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    fs.mkdirSync(path.join(root, '.git')); put('hub/index.html', '<html><body>WRONG BUILTIN PAGE</body></html>'); put('data/hub/index.html', html);
    put('titles/context-game/game.json', JSON.stringify({ id: 'context-game', title: 'Context fixture', category: 'board', hidden: false })); put('titles/context-game/index.html', '<h1>Test game destination</h1>');
    platform = createPlatform({ root, port: 20395, portalPort: 20392 });
    studio = createStudio({ root, port, portalPort: 20392, platform, runner, listGames: () => [{ id: 'context-game', title: 'Context fixture', url: '/context-game/' }] });
    await Promise.all([new Promise(r => studio.server.listen(port, '127.0.0.1', r)), new Promise(r => platform.server.listen(20395, '127.0.0.1', r))]);
    cookie = (await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password })).res.headers.get('set-cookie').split(';')[0];
    let c = await create();
    ok(c.site.inventory.functions.includes('tailFeature') && c.site.inventory.storageKeys.includes('fixture-progress'), 'Context inventories the actual override including tail code and storage keys');
    calls = []; c = await request(c, 'valid', 'analyze');
    ok(c.job.status === 'done' && c.revision === 0 && calls.join(',') === 'analyze', 'Analyze-only reads the existing page without changing the draft');
    ok(prompts[0].includes('SOURCE_TAIL_MUST_BE_READ') && !prompts[0].includes('WRONG BUILTIN PAGE') && prompts[0].includes('Context fixture') && prompts[0].includes('/account#login'), 'Prompt contains complete custom page, game catalog and real integration contracts');
    calls = []; c = await request(c);
    ok(c.job.status === 'done' && calls.join(',') === 'analyze,edit' && c.revision === 1, 'Every site edit performs grounded analysis before generating replacements');
    const draft = (await api(route(c) + '/file?path=index.html')).value.content;
    ok(draft === html.replace('<h1 id="brand">Original arcade</h1>', '<h1 id="brand">Updated arcade</h1>') && c.siteReview.preserved.functions === 4, 'Only the requested region changes; existing functions and all other bytes remain');
    ok(fs.readFileSync(path.join(root, 'data/hub/index.html'), 'utf8') === html, 'Generation never changes the live page before review');
    for (const command of ['rewrite', 'missing-id', 'syntax', 'fake-api', 'wrong-anchor', 'fake-evidence']) {
      const project = await create(); calls = []; const result = await request(project, command);
      ok(result.job.status === 'error' && result.revision === 0 && (await api(route(project) + '/file?path=index.html')).value.content === html, 'Reject ' + command + ' and retain complete original draft');
      if (command === 'fake-evidence') ok(calls.join(',') === 'analyze', 'Invalid analysis evidence prevents the edit call entirely');
    }
    ok((await api(route(c) + '/publish', { reviewed: false })).status === 400, 'Source-preserving edits still require publication review');
    ok((await api(route(c) + '/publish', { reviewed: true })).status === 200 && fs.readFileSync(path.join(root, 'data/hub/index.html'), 'utf8') === draft, 'Reviewed patch publishes precisely the generated draft');
    const stale = await create(); put('data/hub/index.html', draft.replace('</body>', '<p>Concurrent change</p></body>'));
    ok((await api(route(stale) + '/messages', { provider: 'claude', message: 'valid' })).status === 409 && (await get(stale)).site.stale, 'Outdated conversations cannot edit against a changed live page');
    let latest = await get(stale); ok((await api(route(stale) + '/site-refresh', { reviewed: true, version: 'stale' })).status === 409, 'Refreshing requires the current project confirmation version');
    latest = (await api(route(stale) + '/site-refresh', { reviewed: true, version: latest.deleteVersion })).value;
    ok(latest.revision === 0 && !latest.site.stale && (await api(route(latest) + '/file?path=index.html')).value.content.includes('Concurrent change'), 'Refresh captures the actual latest page and resets only the draft');
    const linked = await create('platform');
    ok(linked.files.some(f => f.path === 'portal.html') && linked.files.some(f => f.path === 'platform.json') && linked.files.some(f => f.path === 'index.html'), 'Member project includes real main source, editable settings and trusted settings preview');
    let result = await request(linked); assert.equal(result.job.status, 'done', result.job.error);
    ok(result.siteReview.memberLinksAdded && result.siteReview.configChanged, 'Missing member navigation is added while configuring a real test product');
    const linkedHTML = (await api(route(linked) + '/file?path=portal.html')).value.content;
    ok(linkedHTML.includes('tailFeature') && linkedHTML.includes('/account#shop') && linkedHTML.includes('fixture-progress'), 'Linked draft keeps existing game behavior and uses real account destinations');
    const linkedPreview = await api(`/preview/${linked.id}/${linked.previewToken}/portal.html`);
    ok(linkedPreview.value.includes('Linked arcade') && linkedPreview.value.includes('Support test'), 'Main preview uses draft member settings and products rather than live settings');
    const originalApply = platform.apply; platform.apply = () => { throw new Error('disk failure fixture'); };
    const beforeHTML = fs.readFileSync(path.join(root, 'data/hub/index.html'), 'utf8'), beforeConfig = platform.configHash();
    ok((await api(route(linked) + '/publish', { reviewed: true })).status === 400 && fs.readFileSync(path.join(root, 'data/hub/index.html'), 'utf8') === beforeHTML && platform.configHash() === beforeConfig, 'Failed settings write rolls the companion main page back'); platform.apply = originalApply;
    ok((await api(route(linked) + '/publish', { reviewed: true })).status === 200 && platform.configuration().enabled && platform.configuration().products[0].price === 3000, 'Reviewed main and member settings publish together');
    const orderSecret = 'PRIVATE_MEMBER_ID_NOT_IN_PROMPT'; put('data/private-record.txt', orderSecret); ok(prompts.every(p => !p.includes(orderSecret) && !p.includes(password)), 'Site context excludes administrator credentials and private member records');
    const legacy = await create('platform'), legacyFile = path.join(root, 'data/studio', legacy.id + '.json'), legacyStored = JSON.parse(fs.readFileSync(legacyFile)); delete legacyStored.site; delete legacyStored.files['portal.html']; fs.writeFileSync(legacyFile, JSON.stringify(legacyStored));
    const migrated = await request(legacy, 'valid', 'analyze');
    ok(migrated.site?.version === 1 && migrated.files.some(f => f.path === 'portal.html') && migrated.revision === 0 && migrated.messages.length === 2, 'Existing member conversations acquire main-page context on the next request without losing history');
    const oldPortal = await create(), oldFile = path.join(root, 'data/studio', oldPortal.id + '.json'), oldStored = JSON.parse(fs.readFileSync(oldFile)); delete oldStored.site; oldStored.revision = 1; oldStored.files['index.html'] = '<html><body>Legacy replacement lost all features</body></html>'; fs.writeFileSync(oldFile, JSON.stringify(oldStored));
    ok((await get(oldPortal)).site.legacyDraft && (await api(route(oldPortal) + '/messages', { message: 'Continue broken legacy page', provider: 'claude' })).status === 409, 'Legacy whole-page draft with missing functions must reload the actual original before editing');
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message)); await page.setViewport({ width: 390, height: 844 }); await page.goto(origin); await page.waitForSelector('#password'); await page.type('#password', password); await page.click('#authSubmit'); await page.waitForSelector('.conversation-row'); await page.click(`.conversation-row[data-id="${linked.id}"] .conversation`); await page.waitForFunction(() => document.querySelector('#siteContext').textContent.includes('전체 메인 소스'));
    ok(await page.$eval('#analyzeButton', e => e.textContent.includes('화면')) && await page.$eval('#siteAnalysis', e => e.textContent.includes('근거:')), 'Studio shows existing-source analysis and analysis-only action');
    await page.waitForFunction(() => document.querySelector('#preview').src.includes('portal.html'));
    let frame = await (await page.$('#preview')).contentFrame(); await frame.waitForSelector('#arcade-member-links'); await frame.click('a[href="/account#shop"]'); await frame.waitForSelector('small');
    await page.waitForFunction(() => true); frame = await (await page.$('#preview')).contentFrame(); await frame.waitForFunction(() => document.body.textContent.includes('설정 미리보기'));
    ok((await frame.content()).includes('Support test') && (await frame.content()).includes('가입은 실행되지 않습니다'), 'Main preview member link opens a clearly marked settings preview without fake signup');
    await page.select('#previewTarget', 'members'); await page.waitForFunction(() => document.querySelector('#preview').src.includes('/index.html'));
    ok(await page.$eval('body', e => e.scrollWidth <= innerWidth), 'Main/member preview switch and source review fit mobile');
    fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true }); await page.screenshot({ path: path.join(__dirname, 'shots/site-context-mobile.png'), fullPage: true });
    const stop = await create(); mode = 'hold'; await api(route(stop) + '/messages', { message: 'hold', provider: 'claude' }); await page.reload(); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'analyzing');
    ok((await api(route(stop) + '/site-refresh', { reviewed: true, version: (await get(stop)).deleteVersion })).status === 400, 'Cannot reset a site source while analysis is running');
    await page.click('#cancelButton'); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'cancelled'); ok((await get(stop)).revision === 0, 'Cancelling analysis preserves the original source');
    await studio.close(); studio = null; platform.close(); platform = null; await delay(100);
    child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, env: { ...process.env, PORT: '20392', ADMIN_PORT: '20393', ACCOUNT_PORT: '20395' }, stdio: ['ignore', 'pipe', 'pipe'] }); child.stdout.on('data', b => output += b); child.stderr.on('data', b => output += b);
    let up = false; for (let i = 0; i < 100; i++) { try { up = (await fetch(portalOrigin + '/healthz')).ok; if (up) break; } catch {} await delay(100); } assert.ok(up, output);
    const publicConfig = await (await fetch(portalOrigin + '/api/platform')).json();
    ok(publicConfig.shopUrl === '/account#shop' && publicConfig.products[0].price === 3000 && !('members' in publicConfig), 'Actual portal serves documented public catalog contract without member identities');
    await page.goto(portalOrigin); await page.waitForSelector('#games a'); await page.click('#filter'); await page.click('#save');
    ok(await page.$eval('#filterState', e => e.textContent === 'Board') && await page.$eval('#score', e => e.textContent === '7') && await page.$eval('#games a', e => e.getAttribute('href') === '/context-game/'), 'Real published page retains filtering, saving and game links');
    await page.click('a[href="/account#login"]'); await page.waitForFunction(() => document.querySelector('#formTitle')?.textContent === '기존 회원 로그인');
    ok(page.url().startsWith(memberOrigin) && page.url().endsWith('#login'), 'Actual main login link redirects to member origin with login mode selected');
    await page.goto(portalOrigin); await page.click('a[href="/account#register"]'); await page.waitForSelector('#guestButton'); await page.click('#guestButton'); await page.waitForFunction(() => document.querySelector('#memberDetail').textContent.includes('회원 ID:'));
    const guest = await page.$eval('#memberDetail', e => e.textContent.split('\n')[0]); await page.type('#username', 'context_member'); await page.type('#displayName', 'Context member'); await page.type('#password', password); await page.click('#consent'); await page.click('#authSubmit'); await page.waitForSelector('#recoveryBox:not([hidden])');
    ok(await page.$eval('#memberDetail', (e, id) => e.textContent.startsWith(id), guest), 'Main registration navigation upgrades the same guest through real member service');
    await page.click('#saveRecovery'); await page.goto(portalOrigin); await page.click('a[href="/account#shop"]'); await page.waitForSelector('#products button'); await page.click('#products button'); await page.waitForSelector('#checkout[open]'); await page.click('#completeOrder'); await page.waitForFunction(() => document.querySelector('#orders').textContent.includes('테스트 완료'));
    ok(await page.$eval('#orders', e => e.textContent.includes('3,000원')), 'Main shop navigation places and completes the configured test order with server price');
    ok(errors.length === 0, 'Analysis UI, previews and actual main-to-member flow have no script errors');
    fs.writeFileSync(path.join(__dirname, 'site-context-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.length, checks, realPayments: false, productionDataChanged: false }, null, 2)); console.log(JSON.stringify({ passed: checks.length }));
  } finally { if (browser) await browser.close(); if (studio) await studio.close(); if (platform) platform.close(); if (child && child.exitCode === null) { const exit = new Promise(r => child.once('exit', r)); child.kill(); await exit; } assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-site-context-')); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
