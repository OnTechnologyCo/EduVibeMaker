'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const Module = require('module'), vm = require('vm'), { EventEmitter } = require('events'), { PassThrough } = require('stream');
const puppeteer = require('puppeteer-core'), { createStudio } = require('../../lib/studio'), { localCatalog } = require('../../lib/models');
const { permissionMode } = require('../../lib/providers');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-permission-test-'));
const port = 20893, origin = `http://127.0.0.1:${port}`, password = 'permission-fixture-password', checks = [];
let studio, browser, cookie = '', pending, currentProvider, captured;
const ok = (value, name) => { assert.ok(value, name); checks.push(name); console.log('PASS ' + name); };
function api(route, data, overrides = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, agent: false, method: data === undefined ? 'GET' : 'POST', headers: { Host: new URL(origin).host, Origin: origin, Cookie: cookie, 'Content-Type': 'application/json', 'X-Arcade-Request': '1', ...overrides } }, res => {
      let text = ''; res.setEncoding('utf8'); res.on('data', c => text += c); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, value: JSON.parse(text) }));
    }); req.on('error', reject); req.end(data === undefined ? undefined : JSON.stringify(data));
  });
}
async function start() {
  studio = createStudio({ root, port, portalPort: port - 1, modelDiscovery: async id => localCatalog(id), runner: async (id, cfg, prompt, options) => {
    options.onStatus('working'); return new Promise((resolve, reject) => { pending = { id, cfg, prompt, resolve }; options.signal.addEventListener('abort', () => reject(new Error('test cancelled')), { once: true }); });
  } }); await new Promise(r => studio.server.listen(port, '127.0.0.1', r));
}
async function stop() { if (studio) { const closing = new Promise(r => studio.server.once('close', r)); await studio.close(); studio.server.closeIdleConnections(); await closing; studio = null; } }
(async () => {
  try {
    for (const id of ['claude', 'codex', 'antigravity']) {
      assert.equal(permissionMode(id), 'restricted');
      for (const bad of ['auto', '--bypass', '', null, false, {}, ['bypass']]) assert.throws(() => permissionMode(id, { permissionMode: bad }));
    }
    assert.throws(() => permissionMode('openai', { permissionMode: 'bypass' })); ok(true, 'Only supported CLI permission values are accepted; older configurations stay restricted');
    const providerFile = path.join(repo, 'lib/providers.js'), providerModule = { exports: {} }, nativeRequire = Module.createRequire(providerFile);
    const fakeSpawn = (_command, args, options) => {
      captured = { args, options, input: '' }; const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough(); child.exitCode = null;
      child.stdin.on('data', text => captured.input += text.toString());
      child.stdin.on('finish', () => process.nextTick(() => {
        child.stdout.end(currentProvider === 'codex' ? 'answer' : currentProvider === 'antigravity' ? JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'answer' } }) : JSON.stringify({ result: 'answer' })); child.exitCode = 0; child.emit('close', 0);
      })); return child;
    };
    vm.runInThisContext(Module.wrap(fs.readFileSync(providerFile, 'utf8')), { filename: providerFile })(providerModule.exports, id => id === 'child_process' ? { spawn: fakeSpawn } : nativeRequire(id), providerModule, providerFile, path.dirname(providerFile));
    for (const id of ['claude', 'codex', 'antigravity']) for (const mode of ['restricted', 'bypass']) {
      currentProvider = id;
      await providerModule.exports.runProvider(id, { path: process.execPath, permissionMode: mode }, 'stdin & not a command', { cwd: root });
      const args = captured.args;
      if (id === 'claude') assert.equal(args[args.indexOf('--permission-mode') + 1], mode === 'bypass' ? 'bypassPermissions' : 'dontAsk');
      if (id === 'codex') { assert.equal(args.includes('--dangerously-bypass-approvals-and-sandbox'), mode === 'bypass'); assert.equal(args.includes('--sandbox'), mode === 'restricted'); if (mode === 'restricted') assert.ok(args.includes('read-only') && args[args.indexOf('-a') + 1] === 'never'); }
      if (id === 'antigravity') assert.equal(args.includes('--dangerously-skip-permissions'), mode === 'bypass');
      assert.equal(captured.options.shell, false); assert.ok(captured.input.includes('stdin & not a command'));
      ok(true, `${id}: ${mode} reaches the correct CLI flags without shell interpolation`);
    }
    for (const folder of ['admin', 'hub']) fs.cpSync(path.join(repo, folder), path.join(root, folder), { recursive: true });
    for (const file of ['GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    await start();
    ok((await api('/api/settings', { providers: { codex: { permissionMode: 'bypass' } } })).status === 401, 'Permission changes require administrator authentication');
    cookie = (await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password })).headers['set-cookie'][0].split(';')[0];
    const settings = (await api('/api/settings')).value;
    ok(['claude', 'codex', 'antigravity'].every(id => settings.providers[id].permissionMode === 'restricted' && settings.providers[id].permissionModes.length === 2) && !settings.providers.openai.permissionModes.length, 'All three CLIs expose saved modes while OpenAI API has no unrelated control');
    ok((await api('/api/settings', { providers: { claude: { permissionMode: 'bypass' } } }, { Origin: 'https://untrusted.example' })).status === 403, 'Cross-origin permission changes are blocked');
    const beforeInvalid = fs.readFileSync(path.join(root, 'data/admin.json'));
    ok((await api('/api/settings', { providers: { claude: { permissionMode: 'bypass' }, codex: { permissionMode: 'invalid' } } })).status === 400 && fs.readFileSync(path.join(root, 'data/admin.json')).equals(beforeInvalid), 'Invalid permission request cannot partially save another provider');
    await api('/api/settings', { providers: { claude: { permissionMode: 'bypass' }, codex: { permissionMode: 'bypass' }, antigravity: { permissionMode: 'restricted' } } });
    const oldClient = (await api('/api/settings', { providers: { codex: { model: '', effort: '' } } })).value;
    ok(oldClient.providers.codex.permissionMode === 'bypass', 'Older settings clients do not reset an omitted permission field');
    await api('/api/settings', { directEnabled: true, directUrl: `http://studio.example.test:${port}` });
    const remote = { Host: `studio.example.test:${port}`, Origin: `http://studio.example.test:${port}` };
    ok((await api('/api/settings', { providers: { antigravity: { permissionMode: 'bypass' } } }, remote)).status === 200, 'Authenticated external administrator can configure the requested permission setting');
    await stop(); await start(); cookie = (await api('/api/login', { password })).headers['set-cookie'][0].split(';')[0];
    ok(['claude', 'codex', 'antigravity'].every(id => fs.readFileSync(path.join(root, 'data/admin.json'), 'utf8').includes('permissionMode')) && (await api('/api/settings')).value.providers.antigravity.permissionMode === 'bypass', 'Permission selection survives server restart');
    const id = (await api('/api/conversations', { kind: 'game', gameId: 'permission-fixture', provider: 'codex' })).value.id;
    await api(`/api/conversations/${id}/messages`, { provider: 'codex', message: '현재 소스로 계속해 주세요' });
    ok(pending.cfg.permissionMode === 'bypass' && pending.prompt.includes('AskUserQuestion') && pending.prompt.includes('선택박스') && (await api(`/api/conversations/${id}`)).value.job.permissionMode === 'bypass', 'Generation receives permission snapshot plus the explicit no-selection-dialog instruction');
    await api('/api/settings', { providers: { codex: { permissionMode: 'restricted' } } });
    ok(pending.cfg.permissionMode === 'bypass' && (await api(`/api/conversations/${id}`)).value.job.permissionMode === 'bypass', 'Saving settings does not change an already running request');
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 390, height: 844 }); await page.goto(origin); await page.type('#password', password); await page.click('#authSubmit');
    await page.waitForFunction(() => document.querySelector('#jobStatus').textContent.includes('권한: Bypass'));
    ok(true, 'Current request displays its actual permission mode');
    pending.resolve(JSON.stringify({ reply: '확인했습니다.', files: [] })); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'done');
    await page.click('#settingsButton'); await page.waitForSelector('#settingsDialog[open]');
    ok(await page.$eval('#claudePermission', e => e.value === 'bypass') && await page.$eval('#codexPermission', e => e.value === 'restricted') && await page.$eval('#antigravityPermission', e => e.value === 'bypass') && !(await page.$('#openaiPermission')), 'UI renders separate persisted selections for exactly the three CLIs');
    await page.select('#claudePermission', 'restricted'); await page.select('#codexPermission', 'bypass');
    await page.click('#codexModelsRefresh'); await page.waitForFunction(() => !document.querySelector('#codexModelsRefresh').disabled);
    ok(await page.$eval('#codexPermission', e => e.value === 'bypass'), 'Refreshing model list preserves the unsaved permission selection');
    await page.$eval('#codexPermission', e => e.scrollIntoView({ block: 'center' }));
    await page.$$eval('.probe-status', elements => elements.forEach(e => { e.textContent = 'CLI 연결 확인 완료 (예시)'; }));
    fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true }); await page.screenshot({ path: path.join(__dirname, 'shots/permission-mobile.png') });
    ok(await page.$eval('#codexPermissionNote', e => e.textContent.includes('샌드박스도 해제')), 'Bypass explanation makes the Codex sandbox change visible');
    await page.click('#settingsForm > .primary'); await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    await page.click('#settingsButton'); await page.waitForSelector('#settingsDialog[open]');
    ok(await page.$eval('#claudePermission', e => e.value === 'restricted') && await page.$eval('#codexPermission', e => e.value === 'bypass'), 'Save/reopen retains each independently selected permission mode');
    ok(await page.$eval('#settingsDialog', e => e.scrollWidth <= e.clientWidth) && !errors.length, 'Permission UI fits mobile without JavaScript errors');
    await page.click('#settingsDialog [data-close]'); await page.type('#message', '계속'); await page.click('#sendButton'); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'working');
    ok(pending.cfg.permissionMode === 'bypass', 'Next request uses the newly saved permission mode');
    pending.resolve(JSON.stringify({ reply: '완료했습니다.', files: [] })); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'done');
    fs.writeFileSync(path.join(__dirname, 'permissions-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.length, checks }, null, 2)); console.log(JSON.stringify({ passed: checks.length }));
  } finally { if (browser) await browser.close(); await stop(); assert.equal(path.dirname(root), path.resolve(os.tmpdir())); assert.ok(path.basename(root).startsWith('arcade-permission-test-')); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
