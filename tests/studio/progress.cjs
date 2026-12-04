'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const puppeteer = require('puppeteer-core'), { createStudio } = require('../../lib/studio'), { runProcess } = require('../../lib/providers');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-progress-test-'));
const port = 20193, origin = `http://127.0.0.1:${port}`, checks = []; let studio, browser, cookie = '', pending, receivedProvider;
function ok(value, name) { assert.ok(value, name); checks.push(name); console.log('PASS ' + name); }
async function api(route, data) { const response = await fetch(origin + route, { method: data === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) }); return { response, value: await response.json() }; }
const delay = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  try {
    for (const folder of ['admin', 'hub']) fs.cpSync(path.join(repo, folder), path.join(root, folder), { recursive: true });
    for (const file of ['GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    studio = createStudio({ root, port, portalPort: 20192, runner: async (provider, _cfg, _prompt, options) => {
      receivedProvider = provider; options.onStatus('working');
      return new Promise((resolve, reject) => { pending = { resolve, reject, options }; options.signal.addEventListener('abort', () => setTimeout(() => reject(new Error('사용자 중지')), 100), { once: true }); });
    } }); await new Promise(r => studio.server.listen(port, '127.0.0.1', r));
    cookie = (await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'progress-fixture-password' })).response.headers.get('set-cookie').split(';')[0];
    const providers = (await api('/api/settings')).value.providers;
    ok(Object.keys(providers).join(',') === 'claude,codex,antigravity,openai', 'Only requested three CLIs and OpenAI API are exposed');
    ok((await api('/api/conversations', { kind: 'portal', provider: 'gemini' })).response.status === 400, 'New Gemini CLI conversations are rejected');
    const created = (await api('/api/conversations', { kind: 'game', gameId: 'progress-fixture', provider: 'claude' })).value, id = created.id;
    const sent = (await api(`/api/conversations/${id}/messages`, { provider: 'claude', message: '진행 확인' })).value;
    ok(sent.job.phase === 'preparing' && sent.job.checkedAt, 'Submission immediately reports preparing with server check time');
    let current = (await api('/api/conversations/' + id)).value;
    ok(current.job.phase === 'working' && current.job.bytes === 0 && !current.job.lastActivityAt, 'Quiet CLI remains working without invented response activity');
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 390, height: 844 }); await page.goto(origin); await page.waitForSelector('#password'); await page.type('#password', 'progress-fixture-password'); await page.click('#authSubmit');
    await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'working');
    ok(await page.$eval('#conversations', e => e.textContent.includes('작업 중')), 'Login/reload resumes active project and shows sidebar working status');
    const textBefore = await page.$eval('#jobStatus span', e => e.textContent);
    await page.waitForFunction(before => document.querySelector('#jobStatus span').textContent !== before, { timeout: 5000 }, textBefore);
    ok(await page.$eval('#jobStatus span', (e, before) => e.textContent !== before && e.textContent.includes('첫 출력 대기'), textBefore), 'Elapsed display ticks even when LLM emits nothing');
    const file = path.join(root, 'data/studio', id + '.json'), stored = JSON.parse(fs.readFileSync(file)); stored.job.startedAt = new Date(Date.now() - 45000).toISOString(); fs.writeFileSync(file, JSON.stringify(stored));
    await page.waitForFunction(() => document.querySelector('#jobStatus').textContent.includes('내부 진행률은 알 수 없습니다'));
    ok(await page.$eval('#jobStatus', e => !e.textContent.includes('%') && e.classList.contains('active')), 'Long silence is visible and never presented as invented percentage');
    let offline = true; await page.setRequestInterception(true); page.on('request', req => offline && req.url().includes('/api/conversations/' + id) && req.method() === 'GET' ? req.abort() : req.continue());
    await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'unknown');
    ok(await page.$eval('#jobStatus', e => e.textContent.includes('작업 중단 여부는 아직 알 수 없습니다') && !e.classList.contains('active')), 'Network failure is distinguished from confirmed stopped or running state');
    offline = false; await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'working');
    ok(true, 'Status polling automatically reconnects after temporary network failure');
    pending.options.onProgress(0, { channel: 'stderr' }); current = (await api('/api/conversations/' + id)).value;
    ok(current.job.phase === 'working' && current.job.lastActivityAt && current.job.bytes === 0, 'CLI diagnostics count as activity without claiming response text');
    pending.options.onProgress(4096, { channel: 'stdout' }); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'receiving');
    ok(await page.$eval('#jobStatus', e => e.textContent.includes('4KB') && e.textContent.includes('마지막 출력')), 'Response bytes and last output time update visibly');
    const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, 'llm-progress-mobile.png'), fullPage: true });
    pending.resolve(JSON.stringify({ reply: '완료했습니다.', files: [] })); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'done');
    current = (await api('/api/conversations/' + id)).value;
    ok(current.job.finishedAt && current.job.startedAt && current.job.bytes === 4096 && await page.$eval('#jobStatus', e => !e.classList.contains('active')), 'Completion persists timing and removes working animation');
    await page.type('#message', '다시 시작'); await page.click('#sendButton'); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'working');
    await page.click('#cancelButton'); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'cancelled');
    ok(await page.$eval('#jobStatus strong', e => e.textContent === '중단됨'), 'User cancellation is explicitly displayed');
    await page.type('#message', '오류 확인'); await page.click('#sendButton'); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'working');
    pending.reject(new Error('공급자 연결 테스트 오류')); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'error');
    ok(await page.$eval('#jobStatus', e => e.textContent.includes('공급자 연결 테스트 오류')), 'Provider failure is explicitly displayed with reason');
    const interrupted = JSON.parse(fs.readFileSync(file)); interrupted.job = { status: 'running', startedAt: new Date().toISOString() }; interrupted.provider = 'gemini'; fs.writeFileSync(file, JSON.stringify(interrupted));
    await page.reload(); await page.waitForSelector('.conversation'); await page.click('.conversation'); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'interrupted');
    ok(await page.$eval('#provider', e => e.value === 'antigravity' && ![...e.options].some(o => o.value === 'gemini')), 'Old Gemini conversation is preserved and selects Antigravity for continuation');
    await page.type('#message', 'Antigravity로 계속'); await page.click('#sendButton'); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'working');
    ok(receivedProvider === 'antigravity', 'Legacy conversation continues through Antigravity rather than removed CLI');
    pending.resolve(JSON.stringify({ reply: '이어가기 완료', files: [] })); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'done');
    ok(errors.length === 0 && await page.$eval('body', e => e.scrollWidth <= innerWidth), 'Progress display has no browser errors or mobile overflow');
    const events = [], phases = []; const processOutput = await runProcess(process.execPath, ['-e', 'process.stderr.write("diagnostic");setTimeout(()=>process.stdout.write("answer"),30)'], { cwd: root, onStatus: p => phases.push(p), onProgress: (bytes, info) => events.push({ bytes, ...info }) });
    ok(processOutput === 'answer' && phases.includes('working') && events.some(e => e.channel === 'stderr' && e.bytes === 0) && events.some(e => e.channel === 'stdout' && e.bytes === 6), 'Real child process reports spawn/stdout/stderr activity separately');
    fs.writeFileSync(path.join(__dirname, 'progress-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.length, checks }, null, 2)); console.log(JSON.stringify({ passed: checks.length }));
  } finally { if (browser) await browser.close(); if (studio) await studio.close(); assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-progress-test-')); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
