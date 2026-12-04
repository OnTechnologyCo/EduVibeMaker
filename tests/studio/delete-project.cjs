'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), crypto = require('crypto');
const puppeteer = require('puppeteer-core'), { createStudio } = require('../../lib/studio');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-delete-test-'));
const port = 20293, origin = `http://127.0.0.1:${port}`, checks = [], password = 'delete-fixture-password';
let studio, browser, cookie = '', pending;
function ok(value, name) { assert.ok(value, name); checks.push(name); console.log('PASS ' + name); }
function put(relative, content) { const file = path.join(root, relative); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); }
function stored(c) { return JSON.parse(fs.readFileSync(path.join(root, 'data/studio', c.id + '.json'))); }
function seed(c, fields) { put('data/studio/' + c.id + '.json', JSON.stringify({ ...stored(c), ...fields })); }
async function api(route, data, headers = {}) {
  const response = await fetch(origin + route, { method: data === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1', ...headers }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const raw = await response.text(); let value; try { value = JSON.parse(raw); } catch { value = raw; } return { status: response.status, value, response };
}
const route = c => '/api/conversations/' + c.id;
const fresh = async c => (await api(route(c))).value;
const create = async (kind = 'portal', gameId) => (await api('/api/conversations', { kind, gameId, provider: 'claude' })).value;
const remove = async c => api(route(c) + '/delete', { version: c.deleteVersion });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function settled(c) { for (let i = 0; i < 100; i++) { const next = await fresh(c); if (next.job.status !== 'running') return next; await delay(20); } throw new Error('Job timeout'); }
function checksum(file) { return crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex'); }
function delayedPost(c, action, data) {
  let finish;
  const result = new Promise((resolve, reject) => {
    const bytes = Buffer.from(JSON.stringify(data));
    const req = http.request(origin + route(c) + '/' + action, { method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1', 'Content-Length': bytes.length } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject); req.write(bytes.subarray(0, 1)); finish = () => req.end(bytes.subarray(1));
  });
  return { finish: () => finish(), result };
}
(async () => {
  try {
    for (const folder of ['admin', 'hub']) fs.cpSync(path.join(repo, folder), path.join(root, folder), { recursive: true });
    for (const file of ['GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    put('titles/fixture/game.json', JSON.stringify({ id: 'fixture', title: '분석 테스트', hidden: true })); put('titles/fixture/index.html', '<h1>Existing game fixture</h1>'); put('titles/fixture/CREDITS.txt', 'Independently authored test fixture');
    put('data/hub/index.html', '<h1>Published custom portal</h1>'); put('data/platform.json', '{"siteName":"Preserved site"}'); put('data/platform.sqlite', 'private database fixture'); put('license.key', 'private license fixture'); put('_backup/keep.html', 'backup fixture'); put('import/done/keep.zip', 'published archive fixture');
    studio = createStudio({ root, port, portalPort: 20292, platform: { configuration: () => require('../../lib/platform').DEFAULT, configHash: () => 'fixture' }, runner: async (_provider, _cfg, _prompt, options) => {
      options.onStatus('working'); return new Promise((resolve, reject) => { pending = { resolve, reject }; options.signal.addEventListener('abort', () => setTimeout(() => reject(new Error('사용자 중지')), 200), { once: true }); });
    } }); await new Promise(resolve => studio.server.listen(port, '127.0.0.1', resolve));
    cookie = (await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password })).response.headers.get('set-cookie').split(';')[0];
    const preserved = ['titles/fixture/game.json', 'titles/fixture/index.html', 'titles/fixture/CREDITS.txt', 'data/hub/index.html', 'data/platform.json', 'data/platform.sqlite', 'data/admin.json', 'license.key', '_backup/keep.html', 'import/done/keep.zip'];
    const before = Object.fromEntries(preserved.map(file => [file, checksum(file)]));
    const c = await create();
    ok(typeof c.deleteVersion === 'string' && c.deleteVersion.length === 64, 'Project exposes a content version for explicit confirmation');
    ok((await api(route(c) + '/delete', { version: c.deleteVersion }, { Cookie: '' })).status === 401, 'Anonymous project deletion is rejected');
    ok((await api(route(c) + '/delete', { version: c.deleteVersion }, { Origin: 'https://attacker.invalid' })).status === 403, 'Cross-origin project deletion is rejected');
    ok((await api(route(c) + '/delete', { version: c.deleteVersion }, { 'X-Arcade-Request': '' })).status === 415, 'Deletion requires the explicit JSON request header');
    ok((await api(route(c) + '/delete')).status === 404 && (await fresh(c)).id === c.id, 'GET cannot delete a conversation');
    ok((await api(route(c) + '/delete', {})).status === 409, 'Deletion without a reviewed version is rejected');
    seed(c, { messages: [{ role: 'user', content: 'private draft message' }], revision: 1 });
    ok((await remove(c)).status === 409, 'New content after opening confirmation prevents stale deletion');
    ok((await remove(await fresh(c))).status === 200, 'Confirmed project with messages and draft is deleted');
    ok(!fs.existsSync(path.join(root, 'data/studio', c.id + '.json')) && !(await api('/api/conversations')).value.some(item => item.id === c.id), 'Conversation content is physically removed and absent from list');
    for (const suffix of ['', '/file?path=index.html', '/zip']) ok((await api(route(c) + suffix)).status === 404, 'Deleted project endpoint returns 404: ' + (suffix || 'detail'));
    ok((await api(`/preview/${c.id}/${c.previewToken}/index.html`)).status === 404, 'Previous preview capability no longer serves deleted content');
    ok((await remove(c)).status === 404, 'Repeated deletion cannot recreate the project');
    const update = await create('update', 'fixture'), other = await create('update', 'fixture');
    const snapshot = path.join(root, 'data/studio-sources', update.id);
    ok(fs.existsSync(path.join(snapshot, 'index.html')), 'Existing-game project creates an isolated source snapshot');
    fs.symlinkSync(path.join(root, 'titles/fixture'), path.join(snapshot, 'linked'), 'junction');
    ok((await remove(update)).status === 400 && fs.existsSync(path.join(snapshot, 'index.html')), 'Linked snapshot is rejected before any files are deleted');
    fs.unlinkSync(path.join(snapshot, 'linked'));
    ok((await remove(update)).status === 200 && !fs.existsSync(snapshot), 'Deleting update project removes its complete source snapshot');
    ok(fs.existsSync(path.join(root, 'data/studio-sources', other.id, 'index.html')) && (await fresh(other)).id === other.id, 'Other projects and their snapshots remain intact');
    const active = await create(); await api(route(active) + '/messages', { provider: 'claude', message: 'Test active deletion' });
    ok((await remove(await fresh(active))).status === 409, 'Running generation cannot be deleted');
    await api(route(active) + '/cancel', {});
    ok((await remove(await fresh(active))).status === 409, 'Cancellation request must finish before deletion is allowed');
    ok((await remove(await settled(active))).status === 200, 'Cancelled conversation can be deleted without job resurrection');
    const queued = await create('game', 'queued-fixture'); seed(queued, { publication: { status: 'queued', basename: 'queued-fixture', revision: 1 } }); put('import/queued-fixture.zip', 'queued fixture');
    ok((await remove(await fresh(queued))).status === 409, 'Pending game import cannot be orphaned by project deletion');
    put('import/failed/queued-fixture.txt', 'fixture import failure');
    ok((await remove(await fresh(queued))).status === 200 && fs.existsSync(path.join(root, 'import/queued-fixture.zip')), 'Failed import permits conversation deletion while keeping archive records');
    const published = await create('game', 'published-fixture'); seed(published, { publication: { status: 'queued', basename: 'published-fixture', revision: 1 } });
    put('titles/published-fixture/game.json', JSON.stringify({ studioId: published.id, studioRevision: 1 })); put('titles/published-fixture/index.html', '<h1>Registered</h1>');
    ok((await remove(await fresh(published))).status === 200 && fs.existsSync(path.join(root, 'titles/published-fixture/index.html')), 'Published game remains installed after deleting its project');
    const platform = await create('platform'); ok((await remove(platform)).status === 200, 'Member/shop project drafts can be deleted independently of site data');
    const interrupted = await create(); seed(interrupted, { job: { status: 'running', startedAt: new Date().toISOString() } });
    ok((await remove(await fresh(interrupted))).status === 200, 'Project interrupted by server restart can be deleted');
    for (const action of ['messages', 'context', 'publish']) {
      const racing = await create('update', 'fixture'), seen = new Promise(resolve => studio.server.once('request', resolve));
      const slow = delayedPost(racing, action, { provider: 'claude', message: 'Do not recreate', paths: ['index.html'], reviewed: true }); await seen; await delay(10);
      assert.equal((await remove(racing)).status, 200); slow.finish();
      ok(await slow.result === 404 && !fs.existsSync(path.join(root, 'data/studio', racing.id + '.json')), 'Slow concurrent ' + action + ' request cannot recreate a deleted project');
    }
    const shown = await create(), another = await create(); seed(shown, { messages: [{ role: 'user', content: 'visible private text' }], revision: 1 });
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 1280, height: 900 }); await page.goto(origin); await page.waitForSelector('#password'); await page.type('#password', password); await page.click('#authSubmit'); await page.waitForSelector('.conversation-row');
    const row = c => `.conversation-row[data-id="${c.id}"]`;
    await page.click(row(shown) + ' .conversation'); await page.waitForFunction(() => document.querySelector('#messages').textContent.includes('visible private text')); await page.type('#message', 'unsent draft');
    await page.click(row(shown) + ' .conversation-delete'); await page.waitForSelector('#deleteDialog[open]');
    ok(await page.$eval('#deleteDialog', e => e.textContent.includes('영구 삭제') && e.textContent.includes('이미 등록한 게임')) && await page.$eval('[autofocus]', e => e === document.activeElement), 'Confirmation explains irreversible scope and focuses Cancel');
    await page.click('#deleteDialog [autofocus]');
    ok((await fresh(shown)).id === shown.id && await page.$eval('#message', e => e.value === 'unsent draft'), 'Cancelling deletion preserves stored content and typed message');
    await page.click(row(another) + ' .conversation-delete'); await page.click('#deleteConfirm'); await page.waitForFunction(id => !document.querySelector(`.conversation-row[data-id="${id}"]`), {}, another.id);
    ok(await page.$eval('#message', e => e.value === 'unsent draft') && await page.$eval('#messages', e => e.textContent.includes('visible private text')), 'Deleting another project preserves current conversation and composer');
    const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
    await page.click(row(shown) + ' .conversation-delete'); await page.screenshot({ path: path.join(shots, 'delete-project-desktop.png'), fullPage: true }); await page.click('#deleteConfirm');
    await page.waitForFunction(() => document.querySelector('#message').disabled);
    ok(await page.evaluate(() => !document.querySelector('#messages').textContent.includes('visible private text') && !document.querySelector('#preview').hasAttribute('src') && !document.querySelector('#source').textContent && !document.querySelector('#files').children.length && document.querySelector('#download').hidden && document.querySelector('#publishButton').disabled && document.querySelector('#message').value === ''), 'Deleting active project clears messages, preview, files, download and composer');
    for (const width of [360, 390]) {
      await page.setViewport({ width, height: 844 }); await page.click(row(other) + ' .conversation-delete'); await page.waitForSelector('#deleteDialog[open]');
      ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth && document.querySelector('#deleteConfirm').getBoundingClientRect().right <= innerWidth), 'Delete controls fit mobile width ' + width);
      if (width === 390) await page.screenshot({ path: path.join(shots, 'delete-project-mobile.png'), fullPage: true });
      await page.keyboard.press('Escape');
    }
    await page.click(row(other) + ' .conversation'); await page.waitForFunction(() => !document.querySelector('#contextBox').hidden);
    await remove(await fresh(other)); await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForFunction(() => document.querySelector('#message').disabled);
    ok(!await page.$(row(other)), 'Returning to a tab clears a project deleted in another session');
    const busy = await create('game', 'busy-fixture'); await api(route(busy) + '/messages', { provider: 'claude', message: 'Browser running fixture' }); await page.reload(); await page.waitForSelector(row(busy)); await page.waitForFunction(() => document.querySelector('#jobStatus').dataset.phase === 'working');
    await page.click(row(busy) + ' .conversation-delete'); await page.waitForSelector('#deleteDialog[open]');
    ok(await page.$eval('#deleteConfirm', e => e.disabled) && await page.$eval('#deleteError', e => e.textContent.includes('중지')), 'Browser explains why active generation deletion is disabled'); await page.keyboard.press('Escape');
    pending.resolve(JSON.stringify({ reply: '작업을 완료했습니다.', files: [] })); await remove(await settled(busy)); await page.waitForFunction(id => !document.querySelector(`.conversation-row[data-id="${id}"]`), {}, busy.id);
    ok(!await page.$(row(busy)), 'Polling handles project removed after generation finishes');
    ok(errors.length === 0, 'Desktop/mobile deletion flows have no JavaScript errors');
    ok(preserved.every(file => before[file] === checksum(file)), 'Published game, portal, site/member data, settings, license and archives are byte-identical');
    const audit = fs.readFileSync(path.join(root, 'data/admin-audit.jsonl'), 'utf8');
    ok(audit.includes('conversation-deleted') && !audit.includes('private draft message') && !audit.includes('visible private text'), 'Audit keeps deletion metadata without retaining deleted message content');
    fs.writeFileSync(path.join(__dirname, 'delete-project-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.length, checks }, null, 2)); console.log(JSON.stringify({ passed: checks.length }));
  } finally { if (browser) await browser.close(); if (studio) await studio.close(); assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-delete-test-')); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
