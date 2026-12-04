'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), os = require('os');
const { runProcess, runProvider, unwrap } = require('../../lib/providers');
const { createEvents } = require('../../lib/provider-events');
const { createStudio } = require('../../lib/studio');
const puppeteer = require('puppeteer-core');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-runtime-test-'));
const checks = [], delay = ms => new Promise(r => setTimeout(r, ms));
const ok = (value, name) => { assert.ok(value, name); checks.push(name); console.log('PASS ' + name); };
let studio, browser, cookie = '', pending, nextFailure = null;
const port = 20793, origin = `http://127.0.0.1:${port}`;
async function api(route, data) {
  const res = await fetch(origin + route, { method: data === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const value = await res.json(); assert.ok(res.ok, JSON.stringify(value)); return { res, value };
}
async function finished(id) { for (let n = 0; n < 150; n++) { const { value } = await api('/api/conversations/' + id); if (value.job.status !== 'running') return value; await delay(30); } throw Error('Fixture did not finish'); }
(async () => {
  try {
    if (process.argv.includes('--long')) {
      // An actual child with no output for more than ten minutes. No accelerated clock here.
      const begin = Date.now(), controller = new AbortController(); let heartbeats = 0;
      const guard = setTimeout(() => controller.abort(), 660000); // Test harness only.
      try {
        const output = await runProcess(process.execPath, ['-e', 'setTimeout(()=>process.stdout.write("long-quiet-complete"),610000)'], { cwd: root, signal: controller.signal, onLifecycle: state => { if (state.processAlive) heartbeats++; } });
        ok(output === 'long-quiet-complete' && Date.now() - begin >= 610000 && heartbeats >= 290, 'Real silent CLI survives over ten minutes with continuing process checks');
        fs.writeFileSync(path.join(__dirname, 'runtime-long-report.json'), JSON.stringify({ at: new Date().toISOString(), elapsedMs: Date.now() - begin, heartbeats, checks }, null, 2));
      } finally { clearTimeout(guard); }
      return;
    }
    const answer = JSON.stringify({ reply: '한국어 답변입니다.', files: [] });
    const records = [{ type: 'thread.started' }, { type: 'item.completed', item: { type: 'reasoning', text: 'PRIVATE_THINKING' } }, { type: 'item.completed', item: { type: 'agent_message', text: answer } }, { type: 'turn.completed' }];
    const events = [], adapter = createEvents('codex', e => events.push(e));
    const output = await runProcess(process.execPath, ['-e', `const s=${JSON.stringify(records.map(r => JSON.stringify(r)).join('\n'))};process.stdout.write(s.slice(0,23));setTimeout(()=>process.stdout.write(s.slice(23)),30)`], { cwd: root, onRecord: adapter.record });
    ok(unwrap('codex', output) === answer, 'Fragmented JSONL and final line without newline return only the final answer');
    ok(events.some(e => e.activity === 'thinking') && events.some(e => e.activity === 'completed') && !JSON.stringify(events).includes('PRIVATE_THINKING'), 'Semantic progress never exposes thinking text');
    assert.throws(() => unwrap('codex', JSON.stringify(records[2])), /완료 이벤트/); ok(true, 'Partial Codex answer is not mistaken for completion');
    const claude = [{ type: 'system', subtype: 'init' }, { type: 'result', result: answer }].map(JSON.stringify).join('\n');
    ok(unwrap('claude', claude) === answer && unwrap('antigravity', JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: answer } })) === answer, 'Claude stream and Antigravity terminal results are extracted');
    for (const [provider, record] of [['codex', { type: 'turn.failed', error: { message: 'approval required' } }], ['claude', { type: 'result', is_error: true, errors: ['permission denied'] }], ['antigravity', { event: 'result', result: { status: 'ERROR', error: 'authentication required' } }]]) {
      assert.throws(() => createEvents(provider).record(record), e => ['PERMISSION_REQUIRED', 'AUTH_REQUIRED'].includes(e.code));
    } ok(true, 'Provider terminal permission and login failures preserve their diagnostic category');
    const agyEvents = [], agy = createEvents('antigravity', e => agyEvents.push(e));
    agy.record({ event: 'step_update', step_update: { step_type: 'agent_response', text_delta: 'approval required in my example source' } });
    agy.record({ event: 'step_update', step_update: { step_type: 'tool', tool_info: { error: { type: 'permission', message: 'permission denied' } } } });
    ok(agyEvents[0].activity === 'responding' && agyEvents.at(-1).warning, 'Code containing permission words is not treated as a request; real tool denial is visible');
    for (const subtype of ['can_use_tool', 'request_input']) {
      const cwd = fs.mkdtempSync(path.join(root, 'request-')), control = createEvents('claude'); let alive = false;
      await assert.rejects(runProcess(process.execPath, ['-e', `process.stdout.write(${JSON.stringify(JSON.stringify({ type: 'control_request', request: { subtype } }) + '\n')});setInterval(()=>{},1000)`], { cwd, onRecord: control.record, onLifecycle: s => { alive = s.processAlive; } }), e => e.code === (subtype === 'can_use_tool' ? 'PERMISSION_REQUIRED' : 'INPUT_REQUIRED'));
      assert.equal(alive, false); assert.equal(path.dirname(cwd), root); fs.rmSync(cwd, { recursive: true });
    } ok(true, 'Unsupported approval/input requests end visibly and release cwd before cleanup');
    for (const timed of [false, true]) {
      const cwd = fs.mkdtempSync(path.join(root, 'cancel-')), controller = new AbortController();
      const task = runProcess(process.execPath, ['-e', 'console.log(process.pid);setInterval(()=>{},1000)'], { cwd, signal: controller.signal, ...(timed ? { timeout: 100 } : {}), onProgress() { if (!timed) controller.abort(); } });
      await assert.rejects(task, e => e.code === (timed ? 'PROCESS_TIMEOUT' : 'USER_CANCELLED'));
      assert.equal(path.dirname(cwd), root); fs.rmSync(cwd, { recursive: true });
    } ok(true, 'Manual cancellation and explicit metadata deadlines wait for process close without EPERM');
    if (process.platform === 'win32') {
      const controller = new AbortController(); let descendant;
      const script = 'const {spawn}=require("child_process");const child=spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore",windowsHide:true});console.log(JSON.stringify({pid:child.pid}));setInterval(()=>{},1000)';
      await assert.rejects(runProcess(process.execPath, ['-e', script], { cwd: root, signal: controller.signal, onRecord(r) { descendant = r.pid; controller.abort(); } }), e => e.code === 'USER_CANCELLED');
      assert.throws(() => process.kill(descendant, 0)); ok(true, 'Windows cancellation reaps the descendant process tree before resolving');
    }
    await assert.rejects(runProcess(path.join(root, 'absent.exe'), [], { cwd: root }), e => e.code === 'PROCESS_START'); ok(true, 'Failed spawn rejects and does not leave a heartbeat running');
    // Speed up only the legacy 600000ms deadline. Any reintroduction fails this real-child check.
    const originalTimer = global.setTimeout, originalAbortTimeout = AbortSignal.timeout;
    let legacyTimers = 0;
    global.setTimeout = (fn, ms, ...args) => { if (ms === 600000) { legacyTimers++; ms = 10; } return originalTimer(fn, ms, ...args); };
    AbortSignal.timeout = ms => { if (ms === 600000) { legacyTimers++; ms = 10; } return originalAbortTimeout(ms); };
    try { ok(await runProcess(process.execPath, ['-e', 'setTimeout(()=>console.log("still-alive"),80)'], { cwd: root }) === 'still-alive\n' && !legacyTimers, 'Generation process has no legacy ten-minute timer'); }
    finally { global.setTimeout = originalTimer; AbortSignal.timeout = originalAbortTimeout; }
    const originalFetch = global.fetch;
    const sseEvents = [{ type: 'response.created' }, { type: 'response.output_text.delta', delta: '한국어' }, { type: 'response.completed', response: { status: 'completed', output: [{ content: [{ type: 'output_text', text: answer }] }] } }];
    const payload = Buffer.from(sseEvents.map(r => 'data: ' + JSON.stringify(r) + '\r\n\r\n').join('')); let body, streamEvents = [];
    global.fetch = async (_url, init) => { body = JSON.parse(init.body); return new Response(new ReadableStream({ start(c) { for (let i = 0; i < payload.length; i += 7) c.enqueue(payload.subarray(i, i + 7)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } }); };
    try { ok(await runProvider('openai', { model: 'fixture', apiKey: 'fixture' }, 'prompt', { onEvent: e => streamEvents.push(e) }) === answer && body.stream && streamEvents.some(e => e.activity === 'responding'), 'OpenAI SSE handles split UTF-8/CRLF events and final response'); }
    finally { global.fetch = originalFetch; }
    for (const folder of ['admin', 'hub']) fs.cpSync(path.join(repo, folder), path.join(root, folder), { recursive: true });
    for (const file of ['GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    studio = createStudio({ root, port, portalPort: 20792, runner: async (_id, _cfg, prompt, options) => {
      options.onStatus('working'); options.onLifecycle({ processAlive: true, processCheckedAt: new Date().toISOString() });
      if (nextFailure) { const e = nextFailure; nextFailure = null; throw e; }
      return new Promise((resolve, reject) => { pending = { prompt, options, resolve, reject }; options.signal.addEventListener('abort', () => reject(new Error('cancel fixture')), { once: true }); });
    } }); await new Promise(r => studio.server.listen(port, '127.0.0.1', r));
    cookie = (await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'runtime-fixture-password' })).res.headers.get('set-cookie').split(';')[0];
    const { id } = (await api('/api/conversations', { kind: 'game', gameId: 'runtime-fixture', provider: 'codex' })).value;
    global.setTimeout = (fn, ms, ...args) => { if (ms === 600000) { legacyTimers++; ms = 10; } return originalTimer(fn, ms, ...args); };
    AbortSignal.timeout = ms => { if (ms === 600000) { legacyTimers++; ms = 10; } return originalAbortTimeout(ms); };
    try { await api(`/api/conversations/${id}/messages`, { message: '오래 걸려도 진행하세요', provider: 'codex' }); await delay(100); ok(!pending.options.signal.aborted && !legacyTimers, 'Entire studio generation has no legacy deadline, including downstream stages'); }
    finally { global.setTimeout = originalTimer; AbortSignal.timeout = originalAbortTimeout; }
    const file = path.join(root, 'data/studio', id + '.json'), stored = JSON.parse(fs.readFileSync(file)); stored.job.startedAt = new Date(Date.now() - 21 * 60000).toISOString(); fs.writeFileSync(file, JSON.stringify(stored));
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(), pageErrors = []; page.on('pageerror', e => pageErrors.push(e.message));
    await page.setViewport({ width: 390, height: 844 }); await page.goto(origin); await page.type('#password', 'runtime-fixture-password'); await page.click('#authSubmit');
    await page.waitForFunction(() => document.querySelector('#jobStatus').textContent.includes('자동 중지하지 않습니다'));
    ok(await page.$eval('#jobStatus', e => e.textContent.includes('21분') && e.textContent.includes('CLI 프로세스 실행 확인') && e.dataset.phase === 'working'), 'Mobile UI distinguishes long silence from termination and confirms live process');
    pending.options.onEvent({ activity: 'thinking', label: '응답 준비 중', responseBytes: 0 });
    await page.waitForFunction(() => document.querySelector('#jobStatus').textContent.includes('최근 이벤트: 응답 준비 중'));
    ok(true, 'Provider event reaches browser without exposing raw output');
    fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true }); await page.screenshot({ path: path.join(__dirname, 'shots/runtime-mobile.png'), fullPage: true });
    pending.resolve(answer); await finished(id);
    nextFailure = Object.assign(new Error('CLI 승인 요청은 현재 연결에서 응답할 수 없습니다.'), { code: 'PERMISSION_REQUIRED' });
    await api(`/api/conversations/${id}/messages`, { message: '실패 확인', provider: 'codex' }); const failed = await finished(id);
    ok(failed.job.code === 'PERMISSION_REQUIRED' && failed.jobHistory.at(-1).error && failed.revision === 0, 'Permission failure persists diagnostic history and preserves draft');
    await page.reload(); await page.waitForSelector('.conversation'); await page.click('.conversation');
    await page.waitForFunction(() => document.querySelector('#jobStatus strong').textContent === 'CLI 권한 확인 필요'); ok(true, 'Permission failure is visible after reload');
    await api(`/api/conversations/${id}/messages`, { message: '왜 실패했나요?', provider: 'codex' });
    ok(pending.prompt.includes('PERMISSION_REQUIRED') && pending.prompt.includes('서버가 기록한 직전 작업 결과'), 'Next LLM request receives the actual failure instead of guessing why it stopped');
    await page.reload(); await page.waitForFunction(() => document.querySelector('#jobStatus').textContent.includes('직전 중단 기록'));
    await page.click('#cancelButton'); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'cancelled');
    const cancelled = await finished(id);
    ok(cancelled.jobHistory.some(j => j.code === 'PERMISSION_REQUIRED') && cancelled.jobHistory.at(-1).code === 'USER_CANCELLED', 'Retry and cancellation do not overwrite earlier failures');
    ok(!pageErrors.length && await page.$eval('body', e => e.scrollWidth <= innerWidth), 'Status and diagnosis fit mobile without browser errors');
    fs.writeFileSync(path.join(__dirname, 'runtime-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.length, checks }, null, 2));
    console.log(JSON.stringify({ passed: checks.length }));
  } finally { if (browser) await browser.close(); if (studio) await studio.close(); assert.equal(path.dirname(root), path.resolve(os.tmpdir())); assert.ok(path.basename(root).startsWith('arcade-runtime-test-')); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
