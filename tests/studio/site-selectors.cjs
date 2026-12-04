'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict');
const puppeteer = require('puppeteer-core'), site = require('../../lib/site-workspace'), { createStudio } = require('../../lib/studio'), fixture = require('./site-fixture.cjs');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-selector-')), origin = 'http://127.0.0.1:20693';
const live = process.argv.includes('--live'), installed = path.join(process.env.LOCALAPPDATA, 'BillionArcade');
const failedFile = path.join(installed, 'data/studio/0ebeaa7f-49f2-4c5e-8a80-683bf6b8be0e.json');
const originalConversation = fs.readFileSync(failedFile), failed = JSON.parse(originalConversation), original = failed.files['index.html'];
const remove = "      if (platform.siteName) {\n        document.getElementById('site-name').textContent = platform.siteName;\n        document.title = platform.siteName;\n      }";
assert.ok(original.includes(remove));
const replacement = "      // 요청한 화면 이름을 공개 설정으로 덮어쓰지 않습니다.";
const patched = original.replace(remove, replacement), checks = [];
let studio, browser, cookie = '', mode = 'valid';
function ok(condition, message) { assert.ok(condition, message); checks.push(message); console.log('PASS ' + message); }
async function api(url, data) { const response = await fetch(origin + url, { method: data === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) }); const value = await response.json(); return { status: response.status, response, value }; }
async function settled(c) { for (let i = 0; i < (live ? 610 : 100); i++) { const value = (await api('/api/conversations/' + c.id)).value; if (value.job.status !== 'running') return value; if (live && i % 15 === 0) console.log(JSON.stringify({ phase: value.job.phase, elapsed: i })); await new Promise(r => setTimeout(r, live ? 1000 : 30)); } throw new Error('Job timeout'); }
async function runner(provider, cfg, prompt) {
  if (fixture.isAnalysis(prompt)) return fixture.analysis(prompt);
  return JSON.stringify({ reply: '회원 설정이 메인 이름을 덮어쓰는 코드를 제거했습니다. 기존 화면과 기능은 유지했습니다. 미리보기에서 확인하세요.', edits: [{ path: 'index.html', find: mode === 'remove-id' ? "id='site-name'" : remove, replace: mode === 'remove-id' ? "class='site-name'" : replacement }], files: [] });
}
(async () => {
  try {
    const old = site.inventory(original), next = site.inventory(patched);
    ok(old.selectors.includes('site-name') && !next.selectors.includes('site-name') && next.ids.includes('site-name'), 'Reproduce original false positive: lookup removed while title element remains');
    const review = site.verifyHTML(original, patched);
    ok(review.selectorChanges.removed.includes('site-name') && review.preserved.selectors === old.selectors.length - 1, 'Changed lookup is reviewed and is not falsely counted as preserved');
    for (const [label, value] of [
      ['DOM ID deletion', patched.replace("id='site-name'", "class='site-name'")],
      ['function deletion', patched.replace('function loadGames(', 'function renamedLoadGames(')],
      ['event deletion', patched.replace("addEventListener('storage'", "addEventListener('renamed-storage'")],
      ['invalid syntax', patched.replace("'use strict';", "'use strict'; const = ;")],
    ]) { assert.throws(() => site.verifyHTML(original, value)); ok(true, label + ' still blocked'); }
    const literalAPI = '<html><body><script>fetch("/api/games");localStorage.getItem("saved-game");</script></body></html>';
    for (const token of ['/api/games', 'saved-game']) { assert.throws(() => site.verifyHTML(literalAPI, literalAPI.replace(token, 'removed'))); ok(true, token + ' deletion still blocked'); }
    for (const dir of ['admin', 'hub']) fs.cpSync(path.join(repo, dir), path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, 'hub/index.html'), original);
    studio = createStudio({ root, port: 20693, portalPort: 20692, ...(live ? {} : { runner }) }); await new Promise(r => studio.server.listen(20693, '127.0.0.1', r));
    cookie = (await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'selector-regression-password' })).response.headers.get('set-cookie').split(';')[0];
    const provider = live ? 'codex' : 'claude';
    if (live) { const saved = JSON.parse(fs.readFileSync(path.join(installed, 'data/admin.json'))).providers.codex; await api('/api/settings', { providers: { codex: { model: saved.model, effort: 'low' } } }); }
    let c = (await api('/api/conversations', { kind: 'portal', provider })).value;
    // Continue an errored project, with a source-identical private fixture only.
    const cfile = path.join(root, 'data/studio', c.id + '.json'), seed = JSON.parse(fs.readFileSync(cfile));
    seed.messages = failed.messages.filter(m => m.role === 'user').slice(-2); seed.job = failed.job; fs.writeFileSync(cfile, JSON.stringify(seed));
    await api('/api/conversations/' + c.id + '/messages', { provider, message: '화면 이름을 억만 아케이드로 고정해 주세요. 이미 있는 h1#site-name의 억만 <b>아케이드</b>와 탭 제목을 유지하고, loadPlatform()에서 platform.siteName으로 화면 이름과 document.title을 덮어쓰는 부분만 제거하세요. 다른 기능과 코드는 그대로 두세요.' });
    c = await settled(c); assert.equal(c.job.status, 'done', c.job.error);
    ok(c.revision === 1 && c.messages.at(-1).role === 'assistant', 'Previously errored conversation can complete a new request');
    const draft = (await api('/api/conversations/' + c.id + '/file?path=index.html')).value.content;
    ok(!draft.includes("document.getElementById('site-name').textContent = platform.siteName") && draft.includes("id='site-name'"), 'Generated draft fixes name overwrite and retains its DOM element');
    ok(c.siteReview.selectorChanges.removed.includes('site-name'), 'API response includes lookup changes for review');
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(); await page.setCookie({ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: origin }); await page.goto(origin); await page.waitForSelector(`[data-id="${c.id}"] .conversation`); await page.click(`[data-id="${c.id}"] .conversation`);
    await page.waitForFunction(() => document.querySelector('#siteChanges').textContent.includes('site-name'));
    ok(await page.$eval('#siteBox', el => el.open), 'Changed lookup review opens automatically in administrator UI');
    ok(await page.$eval('#publishButton', el => el.disabled), 'Publication still waits for user review');
    ok((await api('/api/conversations/' + c.id + '/publish', { reviewed: false })).status === 400, 'Unreviewed publication remains blocked');
    ok((await api('/api/conversations/' + c.id + '/publish', { reviewed: true })).status === 200, 'Reviewed fixed title passes publication validation in isolated fixture');
    const main = await browser.newPage(), errors = []; main.on('pageerror', e => errors.push(e.message));
    await main.setRequestInterception(true);
    main.on('request', req => {
      const u = new URL(req.url());
      if (u.origin !== 'http://arcade.test') return req.abort();
      if (u.pathname === '/') return req.respond({ status: 200, contentType: 'text/html', body: draft });
      if (u.pathname === '/api/platform') return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ siteName: '나의 아케이드', enabled: true, membershipPublic: true }) });
      if (u.pathname === '/api/games') return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'fixture-board', title: '검증 보드', category: '보드', url: '/fixture-board/', progress: { key: 'fixture-progress', label: '기록 {v}' } }, { id: 'fixture-puzzle', title: '검증 퍼즐', category: '퍼즐', url: '/fixture-puzzle/' }]) });
      return req.respond({ status: 200, contentType: 'text/plain', body: '' });
    });
    await main.evaluateOnNewDocument(() => localStorage.setItem('fixture-progress', '7'));
    await main.goto('http://arcade.test'); await main.waitForFunction(() => document.querySelector('#member-state').textContent === '회원 서비스 공개 중' && document.querySelector('#count').textContent.includes('2'));
    ok(await main.$eval('#site-name', el => el.textContent) === '억만 아케이드' && await main.$eval('#site-name b', el => el.textContent) === '아케이드', 'Actual browser keeps requested name and emphasis after old API name arrives');
    ok((await main.title()).includes('억만'), 'Browser tab title is not overwritten by old public site name');
    ok(await main.$eval('#list', el => el.textContent.includes('기록 7')), 'Existing stored game progress still appears');
    await main.type('#search', '퍼즐'); await main.waitForFunction(() => document.querySelector('#count').textContent.includes('1 / 2'));
    ok(await main.$eval('#list', el => !!el.querySelector('a[href*="fixture-puzzle"]') && !el.querySelector('a[href*="fixture-board"]')), 'Existing game search still filters the correct link');
    await main.click('#clear-search'); await main.waitForFunction(() => document.querySelector('#count').textContent === '게임 2개');
    await main.evaluate(() => [...document.querySelectorAll('#cats button')].find(el => el.textContent.includes('보드')).click()); await main.waitForFunction(() => document.querySelector('#count').textContent.includes('1 / 2'));
    ok(await main.$eval('#list', el => !!el.querySelector('a[href*="fixture-board"]')), 'Existing category buttons still filter games');
    await main.click('#member-open'); await main.waitForSelector('#member-dialog[open]'); ok(await main.$eval('#member-dialog', el => !!el.querySelector('a[href^="/account"]')), 'Member menu still opens with actual account destinations');
    await main.keyboard.press('Escape'); await main.click('#help-open'); await main.waitForSelector('#help-dialog[open]'); ok(await main.$eval('#help-dialog', el => !!el.querySelector('a[href="/manual"]')), 'Help dialog and manual link remain functional');
    ok(!errors.length, 'Fixed actual main page has no browser script errors');
    ok(fs.readFileSync(failedFile).equals(originalConversation), 'Real failed conversation, history and draft are unchanged by testing');
    const report = { at: new Date().toISOString(), liveProvider: live ? provider : null, effort: live ? 'low' : null, checks: checks.length, passed: checks, sourceBytes: Buffer.byteLength(original), source: 'isolated copy of failed project; no conversation content in report', selectorChanges: c.siteReview.selectorChanges, realSiteModified: false };
    fs.writeFileSync(path.join(__dirname, live ? 'live-site-selectors-report.json' : 'site-selectors-report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify({ checks: checks.length }));
  } finally { if (browser) await browser.close(); if (studio) await studio.close(); assert.ok(root.startsWith(path.join(os.tmpdir(), 'arcade-selector-'))); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
