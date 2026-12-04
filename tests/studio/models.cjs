// Isolated model/effort protocol and browser regression checks. No paid API requests.
const assert = require('assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
const { EventEmitter } = require('events'), { PassThrough } = require('stream');
const Module = require('module'), puppeteer = require('puppeteer-core');
const { createStudio } = require('../../lib/studio');
const models = require('../../lib/models');
const { runProvider, locate, runProcess } = require('../../lib/providers');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-model-test-'));
const oldHome = process.env.CODEX_HOME, originalFetch = global.fetch;
const origin = 'http://127.0.0.1:19593', checks = [], delay = ms => new Promise(r => setTimeout(r, ms));
let studio, browser, cookie = '', latestConfig, receivedJob;
function check(value, name) { assert.ok(value, name); checks.push(name); console.log('PASS ' + name); }
async function request(route, data, headers = {}) {
  const res = await fetch(origin + route, { method: data === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1', ...headers }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  return { status: res.status, value: await res.json(), headers: res.headers };
}
(async () => {
  try {
    process.env.CODEX_HOME = root;
    const cache = path.join(root, 'models_cache.json');
    fs.writeFileSync(cache, JSON.stringify({ models: [
      { slug: 'test-alpha', display_name: 'Alpha', visibility: 'list', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }] },
      { slug: 'test-beta', visibility: 'list', supported_reasoning_levels: [{ effort: 'medium' }, { effort: 'ultra' }] },
      { slug: 'hidden-model', visibility: 'hide' }, { slug: 'test-alpha' }, { slug: '<script>' },
    ] }));
    const catalog = models.localCatalog('codex');
    check(catalog.source === 'cache' && catalog.models.map(m => m.id).join() === 'test-alpha,test-beta', 'Codex cache filters hidden/invalid/duplicate IDs');
    check(catalog.models[0].efforts.join() === 'low,high', 'Codex levels come from selected model metadata');
    fs.writeFileSync(path.join(root, 'broken.json'), '{');
    check(models.codexModels(path.join(root, 'broken.json')).length === 0, 'Corrupt cache safely falls back');
    check(models.parseAntigravityModels('\x1b[32mID\tNAME\x1b[0m\nmodel-a\tModel A\nmodel-a\tDuplicate\nmodel-b  Model B\nSign in first').length === 2, 'Antigravity tabular list strips ANSI/header/duplicates');
    check(models.MODEL_ID.test('opus[1m]') && !models.MODEL_ID.test('abc;whoami') && !models.MODEL_ID.test('a b'), 'Manual model IDs accept aliases and reject command/control text');
    let cliArgs;
    const agy = await models.discoverModels('antigravity', {}, { locate: () => ({ executable: 'agy.exe', prefix: [] }), runProcess: async (_exe, args) => { cliArgs = args; return 'ID\tNAME\nmodel-a\tModel A'; } });
    check(cliArgs.join() === 'models' && agy.source === 'cli' && agy.models[0].id === 'model-a', 'Antigravity discovers account models without generating text');
    const fallback = await models.discoverModels('antigravity', {}, { locate: () => null });
    check(fallback.source === 'examples' && fallback.models.length && fallback.note.includes('찾지 못'), 'Discovery failure retains usable examples and explanation');
    let apiAuthorization;
    const apiModels = await models.discoverModels('openai', { apiKey: 'fixture-key' }, { fetcher: async (url, init) => {
      assert.equal(url, 'https://api.openai.com/v1/models'); apiAuthorization = init.headers.Authorization;
      return { ok: true, json: async () => ({ data: [{ id: 'gpt-6.1-sol' }, { id: 'text-embedding-3-small' }, { id: 'future-text-model' }, { id: 'gpt-6.1-sol' }] }) };
    } });
    check(apiAuthorization === 'Bearer fixture-key' && apiModels.models.length === 2 && !JSON.stringify(apiModels).includes('fixture-key'), 'OpenAI authenticated list excludes non-text models and never returns key');
    const denied = await models.discoverModels('openai', { apiKey: 'fixture-key' }, { fetcher: async () => ({ ok: false, status: 401 }) });
    check(denied.source === 'examples' && denied.note.includes('401'), 'Invalid OpenAI key returns actionable fallback');
    assert.throws(() => models.validateEffort('codex', { model: 'test-alpha', effort: 'ultra' }));
    assert.throws(() => models.validateEffort('claude', { effort: 42 }));
    assert.throws(() => models.validateEffort('openai', { model: 'gpt-6.1-sol', effort: 'ultra' }));
    check(models.validateEffort('codex', { model: 'future-model', effort: 'ultra' }) === 'ultra', 'Known model effort restrictions and custom model support');

    // Capture the real process adapter's argv, stdin and shell option at its OS boundary.
    let currentProvider, captured;
    const providerFile = path.join(repo, 'lib/providers.js'), providerModule = { exports: {} }, nativeRequire = Module.createRequire(providerFile);
    const fakeSpawn = (command, args, options) => {
      captured = { command, args, options, input: '' };
      const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough(); child.exitCode = null;
      child.stdin.on('data', text => { captured.input += text.toString(); });
      child.stdin.on('finish', () => process.nextTick(() => {
        const output = currentProvider === 'codex' ? 'adapter ok' : currentProvider === 'antigravity' ? JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'adapter ok' } }) : JSON.stringify({ result: 'adapter ok' });
        child.stdout.end(output); child.exitCode = 0; child.emit('close', 0);
      })); return child;
    };
    vm.runInThisContext(Module.wrap(fs.readFileSync(providerFile, 'utf8')), { filename: providerFile })(providerModule.exports, name => name === 'child_process' ? { spawn: fakeSpawn } : nativeRequire(name), providerModule, providerFile, path.dirname(providerFile));
    for (const id of ['claude', 'codex', 'antigravity']) {
      currentProvider = id;
      await providerModule.exports.runProvider(id, { path: process.execPath, model: 'future-model', effort: 'high' }, 'text & $(whoami)', { cwd: root, signal: new AbortController().signal });
      check(captured.options.shell === false && captured.input.includes('text & $(whoami)') && captured.args.includes('future-model') && (id === 'codex' ? captured.args.includes('model_reasoning_effort="high"') : captured.args[captured.args.indexOf('--effort') + 1] === 'high'), `${id} receives model and reasoning separately from stdin without shell interpolation`);
      await providerModule.exports.runProvider(id, { path: process.execPath }, 'hello', { cwd: root, signal: new AbortController().signal });
      check(!captured.args.includes('--effort') && !captured.args.some(a => a.startsWith('model_reasoning_effort=')), `${id} automatic effort leaves CLI default unchanged`);
    }
    let sent;
    global.fetch = async (_url, init) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ status: 'completed', output: [{ content: [{ type: 'output_text', text: 'ok' }] }] }) }; };
    await runProvider('openai', { apiKey: 'fixture-key', model: 'gpt-6.1-sol', effort: 'high' }, 'hello', { signal: new AbortController().signal });
    check(sent.reasoning.effort === 'high' && sent.store === false, 'Responses API receives reasoning.effort');
    await runProvider('openai', { apiKey: 'fixture-key', model: 'gpt-6.1-sol' }, 'hello', { signal: new AbortController().signal });
    check(!Object.hasOwn(sent, 'reasoning'), 'Automatic API effort omits reasoning override'); global.fetch = originalFetch;
    check(!Object.hasOwn(require('../../lib/providers').PROVIDERS, 'gemini') && models.localCatalog('gemini').models.length === 0, 'Standalone Gemini CLI and model catalog are removed');
    await assert.rejects(runProvider('gemini', {}, 'removed', { signal: new AbortController().signal })); check(true, 'Removed Gemini CLI cannot execute');

    fs.cpSync(path.join(repo, 'admin'), path.join(root, 'admin'), { recursive: true });
    for (const file of ['GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    studio = createStudio({ root, port: 19593, portalPort: 19592, modelDiscovery: async (id, cfg) => {
      latestConfig = { id, ...cfg }; await delay(250);
      return id === 'openai' ? apiModels : id === 'antigravity' ? agy : models.localCatalog(id);
    }, runner: async (id, cfg, _prompt, options) => {
      receivedJob = { id, ...cfg };
      return JSON.stringify({ reply: '설정 확인 완료', files: [] });
    } });
    await new Promise(resolve => studio.server.listen(19593, '127.0.0.1', resolve));
    check((await request('/api/models', { provider: 'codex' })).status === 401, 'Model discovery requires administrator session');
    const setup = await request('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'model-test-password-123' }); cookie = setup.headers.get('set-cookie').split(';')[0];
    check((await request('/api/models', { provider: 'codex' }, { Origin: 'https://evil.example' })).status === 403, 'Model discovery rejects other origins');
    check((await request('/api/settings', { providers: { codex: { model: 'test-alpha', effort: 'ultra' } } })).status === 400, 'Settings endpoint rejects unsupported model effort');
    check((await request('/api/settings', { providers: { claude: { model: 'opus[1m]', effort: 'medium' } } })).status === 200, 'Extended alias saves successfully');
    await request('/api/settings', { providers: { claude: { model: 'sonnet' } } });
    check((await request('/api/settings')).value.providers.claude.effort === 'medium', 'Older settings requests preserve stored effort');
    await request('/api/models', { provider: 'openai', apiKey: 'unsaved-test-key' });
    check(latestConfig.apiKey === 'unsaved-test-key' && !fs.readFileSync(path.join(root, 'data/admin.json'), 'utf8').includes('unsaved-test-key'), 'List refresh can use an unsaved key without storing it');
    check((await request('/api/models', { provider: 'gemini' })).status === 400, 'Removed provider is rejected by model API');
    await request('/api/settings', { providers: { antigravity: { model: 'gemini-3.1-pro-high', effort: 'high' } } });
    const c = (await request('/api/conversations', { kind: 'game', gameId: 'settings-check', provider: 'antigravity' })).value;
    await request(`/api/conversations/${c.id}/messages`, { provider: 'antigravity', message: '설정 확인' });
    for (let i = 0; i < 30 && !receivedJob; i++) await delay(30);
    check(receivedJob.effort === 'high' && receivedJob.id === 'antigravity' && receivedJob.model === 'gemini-3.1-pro-high', 'Antigravity Gemini model and reasoning reach generation context');

    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 1280, height: 1000 }); await page.goto(origin); await page.waitForSelector('#password');
    await page.type('#password', 'model-test-password-123'); await page.click('#authSubmit'); await page.waitForSelector('#workspace:not([hidden])');
    await page.click('#settingsButton'); await page.waitForSelector('#settingsDialog[open]');
    check(await page.$$eval('.model-control', nodes => nodes.length === 4 && nodes.every(n => n.querySelector('input[list]') && n.querySelector('details[open] button') && n.querySelector('select'))) && !(await page.$('#geminiModel')), 'Four supported providers have editable models and reasoning; Gemini CLI is absent');
    await page.click('#codexModelList button[data-model="test-alpha"]');
    check(await page.$eval('#codexModel', el => el.value === 'test-alpha') && await page.$eval('#codexEffort', el => [...el.options].map(o => o.value).join() === ',low,high'), 'Selecting model fills ID and restricts reasoning to advertised levels');
    await page.select('#codexEffort', 'high'); await page.click('#codexModelList button[data-model="test-beta"]');
    check(await page.$eval('#codexEffort', el => !el.validity.valid && el.value === 'high'), 'Model switch preserves unsupported choice and asks user to resolve it');
    await page.select('#codexEffort', 'ultra');
    await page.click('#codexModelsRefresh');
    await page.$eval('#codexModel', el => { el.value = 'future/custom-model'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForFunction(() => !document.querySelector('#codexModelsRefresh').disabled);
    check(await page.$eval('#codexModel', el => el.value === 'future/custom-model') && await page.$eval('#codexEffort', el => el.value === 'ultra'), 'Delayed model refresh never clears manual input or reasoning');
    await page.$eval('#openaiModel', el => { el.value = 'gpt-6.1-sol'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.select('#openaiEffort', 'high'); await page.type('#apiKey', 'ui-test-key'); await page.click('#openaiModelsRefresh');
    await page.waitForFunction(() => !document.querySelector('#openaiModelsRefresh').disabled);
    check(await page.$eval('#apiKey', el => el.value === 'ui-test-key') && await page.$eval('#openaiModelList', el => el.children.length === 2), 'OpenAI refresh uses entered key and preserves password field');
    await page.click('#settingsForm > .primary'); await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    await page.click('#settingsButton'); await page.waitForSelector('#settingsDialog[open]');
    check(await page.$eval('#codexModel', el => el.value === 'future/custom-model') && await page.$eval('#codexEffort', el => el.value === 'ultra') && await page.$eval('#openaiEffort', el => el.value === 'high'), 'Manual model and provider-specific efforts survive save/reopen');
    check(await page.$eval('#apiKey', el => el.value === '') && !(await request('/api/settings')).value.providers.openai.apiKey, 'Stored API key is not returned to browser');
    const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
    for (const width of [1280, 390, 360]) {
      await page.setViewport({ width, height: 900 });
      await page.$eval('#codexModel', el => el.scrollIntoView({ block: 'center' }));
      check(await page.$eval('#settingsDialog', el => el.scrollWidth <= el.clientWidth + 1), `Model settings fit ${width}px without horizontal overflow`);
      await page.screenshot({ path: path.join(shots, `model-settings-${width}.png`) });
    }
    check(errors.length === 0, 'Model settings have no uncaught browser errors');
    // Installed Antigravity list is read-only; no LLM generation is requested here.
    const actual = await models.discoverModels('antigravity', {}, { locate, runProcess });
    check(actual.source === 'cli' && actual.models.length > 0, 'Installed Antigravity model protocol verified');
    fs.writeFileSync(path.join(__dirname, 'models-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.length, checks, antigravityModels: actual.models.length, liveApi: false }, null, 2));
    console.log(JSON.stringify({ passed: checks.length }));
  } finally {
    global.fetch = originalFetch;
    if (browser) await browser.close(); if (studio) await studio.close();
    if (oldHome === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = oldHome;
    assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-model-test-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
