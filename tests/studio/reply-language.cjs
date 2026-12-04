'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict');
const puppeteer = require('puppeteer-core'), { pathToFileURL } = require('url');
const language = require('../../lib/reply-language'), { createStudio } = require('../../lib/studio'), fixture = require('./site-fixture.cjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-language-')), repo = path.resolve(__dirname, '../..'), port = 20593, origin = `http://127.0.0.1:${port}`;
const checks = [], ok = (condition, label) => { assert.ok(condition, label); checks.push(label); console.log('PASS ' + label); };
let cookie = '', mode = 'chinese', calls = [], studio, browser, release;
async function api(url, data) { const response = await fetch(origin + url, { method: data ? 'POST' : 'GET', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, ...(data ? { body: JSON.stringify(data) } : {}) }); const value = await response.json(); assert.ok(response.ok, value.error); return { response, value }; }
const route = c => '/api/conversations/' + c.id;
async function wait(c) { for (let i = 0; i < 150; i++) { const result = (await api(route(c))).value; if (result.job.status !== 'running') return result; await new Promise(r => setTimeout(r, 25)); } throw new Error('Job timeout'); }
async function create(kind = 'game', provider = 'claude') { return (await api('/api/conversations', { kind, provider, gameId: 'language-' + Math.random().toString(36).slice(2) })).value; }
async function request(c, nextMode = 'chinese', jobMode = 'edit') { mode = nextMode; calls = []; await api(route(c) + '/messages', { provider: c.provider, message: '기존 동작은 유지하고 설명해 주세요.', mode: jobMode }); return nextMode === 'hold' ? c : wait(c); }
const gameHTML = '<!doctype html><html lang="zh"><body><h1>中文原始代码</h1><script>const label="保留";</script></body></html>';
async function runner(provider, config, prompt, options) {
  assert.ok(prompt.startsWith(language.instruction)); calls.push({ provider, prompt });
  options.onProgress(100, { channel: 'stdout' });
  if (prompt.includes(language.marker)) {
    if (mode === 'hold') await new Promise((resolve, reject) => { release = resolve; options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }); });
    const input = JSON.parse(prompt.split('\n').at(-1));
    if (mode === 'bad-shape') return JSON.stringify({ texts: [] });
    if (mode === 'bad-language') return JSON.stringify({ texts: input.texts });
    return JSON.stringify({ texts: input.texts.map(() => '기존 동작을 유지했습니다. 브라우저 확인은 별도로 필요합니다.') });
  }
  if (prompt.includes('\n현재 사이트 전체 자료:\n')) {
    if (fixture.isAnalysis(prompt)) { const analysis = JSON.parse(fixture.analysis(prompt)); analysis.reply = '我已经分析了当前页面。'; analysis.findings[0].feature = '保留现有页面结构'; return JSON.stringify(analysis); }
    return JSON.stringify({ reply: '已经修改了标题。', edits: [{ path: 'index.html', find: '<title>기존 화면</title>', replace: '<title>변경 화면</title>' }], files: [] });
  }
  if (mode === 'plain') return '已经分析了游戏结构。请检查现有功能。';
  return JSON.stringify({ reply: mode === 'korean' ? '기존 동작을 설명합니다.' : '已经完成代码修改。', files: [{ path: 'index.html', content: gameHTML }, { path: 'game.json', content: JSON.stringify({ title: '언어 검사', hidden: true }) }] });
}
(async () => {
  try {
    for (const text of ['已经完成代码修改。', 'The existing functions are preserved.', '기존 기능은 유지했습니다.\n已经修改页面。请检查登录功能。', 'Проверка выполнена.']) ok(language.needsKorean(text), 'Detect foreign explanation: ' + checks.length);
    for (const text of ['Claude / Codex / Antigravity 모델을 선택하세요.', 'OpenAI API의 `reasoning.effort`를 설정했습니다.', '설명입니다.\n```js\nconst title="中文";\n```', '상품 이름 “中文”을 보존합니다.']) ok(!language.needsKorean(text), 'Preserve Korean prose with technical or quoted terms: ' + checks.length);
    const original = { reply: '已经修改页面。', files: { 'index.html': gameHTML }, findings: [{ feature: '保留现有功能', evidence: gameHTML }], sourceHash: 'unaltered' };
    const fixed = await language.koreanFields(original, async () => JSON.stringify({ texts: ['기존 화면을 수정했습니다.', '기존 기능을 보존합니다.'] }));
    ok(fixed.files === original.files && fixed.findings[0].evidence === original.findings[0].evidence && fixed.sourceHash === original.sourceHash && original.reply !== fixed.reply, 'Correction changes only explanatory fields without mutating input');
    for (const dir of ['admin', 'hub']) fs.cpSync(path.join(repo, dir), path.join(root, dir), { recursive: true });
    for (const file of ['GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    fs.writeFileSync(path.join(root, 'hub/index.html'), '<!doctype html><html><head><title>기존 화면</title></head><body><a href="/manual">도움말</a></body></html>');
    studio = createStudio({ root, port, portalPort: 20592, runner }); await new Promise(r => studio.server.listen(port, '127.0.0.1', r));
    ok((await api('/api/status')).value.setupFile === 'data/admin-setup.txt', 'First-run helper exposes only a relative path');
    cookie = (await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'language-fixture-password' })).response.headers.get('set-cookie').split(';')[0];
    for (const provider of ['claude', 'codex', 'antigravity', 'openai']) {
      const c = await request(await create('game', provider));
      ok(c.job.status === 'done' && !language.needsKorean(c.messages.at(-1).content) && calls.length === 2 && calls.every(call => call.provider === provider), provider + ': same configured provider corrects foreign reply once');
      ok((await api(route(c) + '/file?path=index.html')).value.content === gameHTML, provider + ': generated code bytes remain intact');
    }
    const korean = await request(await create(), 'korean'); ok(korean.job.status === 'done' && calls.length === 1, 'Korean replies do not incur another model call');
    const plain = await request(await create(), 'plain', 'analyze'); ok(plain.job.status === 'done' && plain.revision === 0 && !language.needsKorean(plain.messages.at(-1).content), 'Unstructured analysis replies are also corrected');
    const portal = await request(await create('portal')); ok(portal.job.status === 'done' && calls.length === 4 && !language.needsKorean(portal.siteAnalysis.reply) && !language.needsKorean(portal.siteAnalysis.findings[0].feature) && portal.siteAnalysis.findings[0].evidence.includes('<title>기존 화면</title>'), 'Site analysis and edit explanations corrected; exact source evidence survives');
    for (const failure of ['bad-shape', 'bad-language']) {
      const c = await request(korean, failure); ok(c.job.status === 'error' && c.revision === korean.revision && c.messages.filter(m => m.role === 'assistant').length === 1 && c.job.error.includes('한국어 답변'), failure + ': one failed correction retains prior draft and assistant reply');
    }
    const held = await request(await create(), 'hold');
    for (let i = 0; i < 60 && !release; i++) await new Promise(r => setTimeout(r, 25));
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(); await page.setCookie({ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: origin }); await page.goto(origin); await page.waitForSelector(`[data-id="${held.id}"]`); await page.click(`[data-id="${held.id}"] .conversation`);
    await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'localizing');
    ok((await page.$eval('#jobStatus', el => el.textContent)).includes('한국어 답변 보정 중'), 'Browser displays active Korean correction phase');
    await api(route(held) + '/cancel', {}); const cancelled = await wait(held); ok(cancelled.job.status === 'cancelled' && cancelled.revision === 0, 'Cancellation during correction never applies partial files');
    await page.goto(pathToFileURL(path.join(repo, 'MANUAL.html')).href); await page.waitForFunction(() => [...document.images].every(img => img.complete && img.naturalWidth));
    const body = await page.$eval('body', el => el.innerText); ok(!body.includes(repo) && !body.includes(process.env.USERNAME) && await page.$eval('#installPath', el => el.textContent) === '%LOCALAPPDATA%\\BillionArcade', 'File-opened manual never inserts real local directory');
    for (const width of [1280, 390]) { await page.setViewport({ width, height: 844 }); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Manual fits viewport ' + width); }
    const report = { at: new Date().toISOString(), checks: checks.length, passed: checks }; fs.writeFileSync(path.join(__dirname, 'reply-language-report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify({ checks: checks.length }));
  } finally { if (browser) await browser.close(); if (studio) await studio.close(); assert.ok(root.startsWith(path.join(os.tmpdir(), 'arcade-language-'))); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
