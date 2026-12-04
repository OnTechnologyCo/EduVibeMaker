'use strict';
const assert = require('assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const { createStudio, validatePath, parseArtifact, protect } = require('../../lib/studio');
const { runProcess, unwrap, runProvider } = require('../../lib/providers');
const { execFileSync } = require('child_process');
const puppeteer = require('puppeteer-core');
const repo = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-studio-test-'));
const port = 19293, origin = `http://127.0.0.1:${port}`;
let cookie = '', count = 0, browser, studio;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (condition, message) => { assert.ok(condition, message); count++; console.log('PASS ' + message); };
async function request(url, data, overrides = {}) {
  const headers = { ...(data === undefined ? {} : { Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }), ...(cookie ? { Cookie: cookie } : {}), ...overrides };
  if (overrides.Host) return new Promise((resolve, reject) => {
    const req = require('http').request(origin + url, { method: data === undefined ? 'GET' : 'POST', headers }, res => { let text = ''; res.on('data', x => text += x); res.on('end', () => resolve({ code: res.statusCode, value: JSON.parse(text), headers: res.headers })); });
    req.on('error', reject); req.end(data === undefined ? undefined : JSON.stringify(data));
  });
  const res = await fetch(origin + url, { method: data === undefined ? 'GET' : 'POST', headers, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const ct = res.headers.get('content-type') || ''; const value = ct.includes('json') ? await res.json() : await res.text();
  return { code: res.status, value, headers: res.headers };
}
async function waitJob(id) {
  for (let i = 0; i < 60; i++) { const r = await request('/api/conversations/' + id); if (r.value.job.status !== 'running') return r.value; await sleep(100); }
  throw new Error('job timeout');
}
function fakeRunner(provider, cfg, prompt, { signal }) {
  if (prompt.includes('\n현재 사이트 전체 자료:\n')) {
    const site = require('./site-fixture.cjs');
    if (site.isAnalysis(prompt)) return Promise.resolve(site.analysis(prompt));
    return Promise.resolve(JSON.stringify({ reply: '메인 제목만 수정', edits: [{ path: 'index.html', find: '<title>억만 아케이드</title>', replace: '<title>테스트 메인</title>' }] }));
  }
  const messages = JSON.parse(prompt.split('\n대화:\n')[1]); const last = messages.at(-1).content;
  if (last === 'FAIL') return Promise.reject(new Error('테스트 공급자 오류'));
  if (last === 'SLOW') return new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('중지됨')), { once: true }); });
  if (last === 'PORTAL') return Promise.resolve(JSON.stringify({ reply: '메인 수정 완료', files: [{ path: 'index.html', content: '<!doctype html><html><head><meta charset="utf-8"></head><body><h1>테스트 메인</h1><a href="/admin">관리자</a></body></html>' }] }));
  return Promise.resolve(JSON.stringify({ reply: '<img src=x onerror=alert(1)> 테스트 초안 생성', files: [
    { path: 'index.html', content: '<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="icon" href="data:,"></head><body><h1>테스트 보드</h1><button id="play">시작</button><p id="score">0</p><script type="module" src="./game.js"></script></body></html>' },
    { path: 'game.js', content: 'document.querySelector("#play").onclick=()=>document.querySelector("#score").textContent="1";' },
    { path: 'game.json', content: JSON.stringify({ title: '테스트 보드', hidden: false, category: '보드' }) },
  ] }));
}
(async () => {
  try {
    for (const d of ['hub', 'admin']) fs.cpSync(path.join(repo, d), path.join(root, d), { recursive: true });
    for (const f of ['GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md', 'MANUAL.html']) fs.copyFileSync(path.join(repo, f), path.join(root, f));
    fs.mkdirSync(path.join(root, 'titles'));
    fs.mkdirSync(path.join(root, 'titles', 'fixture-board'));
    fs.writeFileSync(path.join(root, 'titles', 'fixture-board', 'cover.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="purple"/></svg>');
    studio = createStudio({ root, port, portalPort: 18192, runner: fakeRunner, listGames: () => [{ id: 'fixture-board', title: '미리보기 보드', cover: '/fixture-board/cover.svg', url: '/fixture-board/', tags: [] }] }); await new Promise(r => studio.server.listen(port, '127.0.0.1', r));
    ok((await request('/api/settings')).code === 401, 'unauthenticated access blocked');
    ok((await request('/api/status', undefined, { Host: 'attacker.invalid' })).code === 403, 'DNS rebinding host blocked');
    ok((await request('/api/login', { password: 'hello' }, { Origin: 'http://attacker.invalid' })).code === 403, 'cross-origin mutation blocked');
    const status = (await request('/api/status')).value; ok(status.setupRequired, 'first-run setup available');
    const setup = await request('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'test-password-12345' });
    ok(setup.code === 200, 'first-run code and password accepted'); cookie = setup.headers.get('set-cookie').split(';')[0];
    ok(!fs.existsSync(path.join(root, 'data/admin-setup.txt')), 'setup code removed');
    ok((await request('/api/setup', { code: 'x', password: 'test-password-12345' })).code === 400, 'setup cannot overwrite account');
    const settingResponse = await request('/api/settings', { providers: { codex: { model: 'test-model', path: '' } } });
    ok(settingResponse.code === 200 && !JSON.stringify(settingResponse.value).includes('salt'), 'settings persist without password disclosure');
    ok((await request('/api/settings', { remoteEnabled: true, publicUrl: 'http://studio.example.com' })).code === 400, 'external administrator requires HTTPS');
    ok((await request('/api/settings', { remoteEnabled: true, publicUrl: 'https://studio.example.com' })).code === 200, 'local administrator can enable dedicated external URL');
    const proxy = { Host: 'studio.example.com', Origin: 'https://studio.example.com', 'X-Forwarded-Proto': 'https' };
    ok((await request('/api/settings', undefined, proxy)).code === 200, 'configured HTTPS reverse proxy accepted');
    ok((await request('/api/settings', undefined, { ...proxy, 'X-Forwarded-Proto': 'http' })).code === 403, 'insecure forwarded request rejected');
    ok((await request('/api/settings', { remoteEnabled: false }, proxy)).code === 400, 'remote client cannot change external access policy');
    ok((await request('/api/settings', { providers: { codex: { model: '', path: 'C:\\untrusted.exe' } } }, proxy)).code === 400, 'remote client cannot change CLI executable');
    const remoteLogin = await request('/api/login', { password: 'test-password-12345' }, proxy);
    ok(remoteLogin.code === 200 && remoteLogin.headers['set-cookie'][0].includes('; Secure'), 'external login uses Secure session cookie');
    await request('/api/settings', { remoteEnabled: false, publicUrl: '' });
    const secret = 'sk-test-private-value'; const encrypted = protect(secret);
    ok(encrypted !== secret && protect(encrypted, true) === secret, 'API key DPAPI round trip');
    for (const bad of ['../server.js', '/server.js', 'x\\y.js', 'x:evil.js', 'a/../../x.js', '.env', 'con.txt', 'NUL.html', 'x.exe', 'x./file.js']) assert.throws(() => validatePath(bad));
    ok(true, 'unsafe file paths and executable extensions rejected');
    assert.throws(() => parseArtifact(JSON.stringify({ reply: '', files: [{ path: 'server.js', content: 'x' }] }), 'portal'));
    ok(true, 'portal generation cannot modify server code');
    let c = (await request('/api/conversations', { kind: 'game', gameId: 'test-board', provider: 'codex' })).value;
    ok(!!c.id, 'game conversation created');
    const started = await request(`/api/conversations/${c.id}/messages`, { message: 'GENERATE', provider: 'codex' }); ok(started.code === 202, 'asynchronous generation accepted');
    c = await waitJob(c.id); ok(c.revision === 1 && c.job.status === 'done', 'generation persisted');
    const meta = JSON.parse((await request(`/api/conversations/${c.id}/file?path=game.json`)).value.content);
    ok(meta.id === 'test-board' && meta.hidden === true, 'draft ID and hidden state enforced');
    ok(c.files.some(f => f.path === 'CREDITS.txt') && c.files.some(f => f.path === 'RIGHTS_MANIFEST.json'), 'credits and hash manifest created');
    ok((await request(`/api/conversations/${c.id}/publish`, {})).code === 400, 'publication requires review');
    const published = await request(`/api/conversations/${c.id}/publish`, { reviewed: true }); ok(published.value.status === 'queued', 'reviewed game queued as ZIP');
    const zip = path.join(root, 'import', published.value.basename + '.zip'), extracted = path.join(root, 'extracted');
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:ARCADE_TEST_ZIP, $env:ARCADE_TEST_DEST)'], { env: { ...process.env, ARCADE_TEST_ZIP: zip, ARCADE_TEST_DEST: extracted }, windowsHide: true });
    const delivered = JSON.parse(fs.readFileSync(path.join(extracted, 'game.json'), 'utf8'));
    ok(delivered.hidden === false && delivered.studioRevision === 1, 'ZIP accepted by Windows extractor with publish metadata');
    const importResult = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; $GamesDir=$env:ARCADE_TEST_ROOT; $LogDir=Join-Path $GamesDir logs; . $env:ARCADE_IMPORT_MODULE; $result=Import-GameZip $env:ARCADE_TEST_ZIP fail; $result.Id'], { env: { ...process.env, ARCADE_TEST_ROOT: root, ARCADE_TEST_ZIP: zip, ARCADE_IMPORT_MODULE: path.join(repo, 'tray/GameManager.ps1') }, encoding: 'utf8', windowsHide: true });
    ok(importResult.trim() === 'test-board', 'existing tray importer installs the generated ZIP');
    ok((await request('/api/conversations/' + c.id)).value.publication.status === 'installed', 'import completion detected');
    let portal = (await request('/api/conversations', { kind: 'portal', provider: 'claude' })).value;
    const portalPreview = await request(`/preview/${portal.id}/${portal.previewToken}/index.html`);
    ok(portalPreview.code === 200 && portalPreview.value.includes('data:image/svg+xml;base64,') && portalPreview.value.includes('http://127.0.0.1:18192/fixture-board/'), 'portal preview embeds local covers and points games to portal');
    await request(`/api/conversations/${portal.id}/messages`, { message: 'PORTAL', provider: 'claude' }); portal = await waitJob(portal.id);
    assert.equal(portal.job.status, 'done', portal.job.error);
    ok((await request(`/api/conversations/${portal.id}/publish`, { reviewed: true })).value.status === 'installed', 'portal modification applied');
    ok(fs.existsSync(path.join(root, 'data/hub/index.html')) && fs.readdirSync(path.join(root, '_backup')).length === 1, 'portal override and backup preserved');
    await request(`/api/conversations/${c.id}/messages`, { message: 'SLOW', provider: 'antigravity' }); await sleep(50);
    ok((await request(`/api/conversations/${portal.id}/messages`, { message: 'PORTAL', provider: 'codex' })).code === 409, 'concurrent generation blocked');
    await request(`/api/conversations/${c.id}/cancel`, {}); c = await waitJob(c.id); ok(c.job.status === 'cancelled', 'generation cancellation persisted');
    await request(`/api/conversations/${c.id}/messages`, { message: 'FAIL', provider: 'openai' }); c = await waitJob(c.id); ok(c.job.status === 'error' && c.revision === 1, 'provider error retains previous draft');
    const echo = await runProcess(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], { input: '한글 & echo BAD $(test) `whoami` " quote\nnext' });
    ok(echo.startsWith('한글 & echo BAD'), 'CLI stdin preserves text without shell evaluation');
    assert.equal(unwrap('antigravity', JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'hello' } })), 'hello');
    assert.equal(unwrap('claude', JSON.stringify({ result: 'hello' })), 'hello');
    assert.throws(() => unwrap('claude', JSON.stringify({ error: { message: 'no auth' } })));
    ok(true, 'provider output/error adapters checked');
    const originalFetch = global.fetch; let sent;
    global.fetch = async (url, init) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'API result' }] }] }) }; };
    try { assert.equal(await runProvider('openai', { apiKey: 'test', model: 'example' }, 'prompt', { signal: new AbortController().signal }), 'API result'); ok(sent.store === false, 'OpenAI Responses request and output extraction'); } finally { global.fetch = originalFetch; }
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 1440, height: 1000 }); await page.goto(origin);
    await page.waitForSelector('#password'); await page.type('#password', 'test-password-12345'); await page.click('#authSubmit'); await page.waitForSelector('#workspace:not([hidden])');
    await page.waitForSelector('.conversation'); const buttons = await page.$$('.conversation');
    for (const button of buttons) if ((await button.evaluate(e => e.textContent)).includes('test-board')) { await button.click(); break; }
    await page.waitForFunction(() => document.querySelector('#projectTitle').textContent === 'test-board');
    await page.waitForFunction(() => document.querySelector('#preview').src.includes('/preview/'));
    let frame; for (let i = 0; i < 40; i++) { frame = page.frames().find(f => f.url().includes('/preview/')); if (frame && await frame.$('#play')) break; await sleep(100); }
    assert.ok(frame); await frame.click('#play'); await frame.waitForFunction(() => document.querySelector('#score').textContent === '1');
    ok(true, 'sandbox preview loads module and supports actual play');
    ok(await frame.evaluate(() => { try { return !!parent.document; } catch { return false; } }) === false, 'preview cannot access administrator DOM');
    ok(await page.$('.bubble img') === null, 'model HTML displayed as text, not executable markup');
    const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: path.join(shots, 'studio-desktop.png'), fullPage: true });
    for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 1280, height: 800 }]) {
      await page.setViewport(size); await sleep(60); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `studio no horizontal overflow ${size.width}`);
    }
    await page.setViewport({ width: 390, height: 844 }); await page.screenshot({ path: path.join(shots, 'studio-mobile.png'), fullPage: true });
    await page.click('#settingsButton'); await page.waitForSelector('#settingsDialog[open]');
    ok(await page.$('#codexModel') !== null && await page.$('#antigravityModel') !== null, 'all provider settings rendered');
    await page.screenshot({ path: path.join(shots, 'settings-mobile.png'), fullPage: true });
    ok(errors.length === 0, 'administrator browser has no uncaught JS errors');
    await browser.close(); browser = null;
    const password = await request('/api/password', { current: 'test-password-12345', password: 'new-test-password-123' }); ok(password.code === 200, 'password change succeeds');
    ok((await request('/api/settings')).code === 401, 'password change invalidates old sessions');
    const report = { passed: count, at: new Date().toISOString(), providerTests: 'mock responses; real CLI smoke tested separately' };
    fs.writeFileSync(path.join(__dirname, 'integration-report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally { if (browser) await browser.close(); if (studio) await studio.close(); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
