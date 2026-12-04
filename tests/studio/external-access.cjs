'use strict';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const puppeteer = require('puppeteer-core');
const { createStudio } = require('../../lib/studio');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-external-test-'));
const port = 19793, origin = `http://127.0.0.1:${port}`, publicOrigin = `http://studio.example.test:${port}`;
const password = crypto.randomUUID() + crypto.randomUUID(), checks = [];
let studio, browser, cookie = '';
function ok(value, message) { assert.ok(value, message); checks.push(message); console.log('PASS ' + message); }
function request(route, data, overrides = {}, connectHost = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: connectHost, port, path: route, agent: false, method: data === undefined ? 'GET' : 'POST', headers: { Host: `127.0.0.1:${port}`, Origin: origin, Cookie: cookie, 'Content-Type': 'application/json', 'X-Arcade-Request': '1', ...overrides } }, res => {
      let text = ''; res.setEncoding('utf8'); res.on('data', data => { text += data; }); res.on('end', () => { let value; try { value = JSON.parse(text); } catch { value = text; } resolve({ status: res.statusCode, headers: res.headers, value }); });
    }); req.on('error', reject); req.end(data === undefined ? undefined : JSON.stringify(data));
  });
}
async function start() {
  studio = createStudio({ root, port, portalPort: 19792, portalPublicUrl: 'http://portal.example.test:19792', modelDiscovery: async id => require('../../lib/models').localCatalog(id) });
  await new Promise(resolve => studio.server.listen(port, studio.listenHost(), resolve));
}
async function stop() { if (studio) { await new Promise(resolve => { studio.server.once('close', resolve); studio.close(); studio.server.closeIdleConnections(); }); studio = null; } }
(async () => {
  try {
    fs.cpSync(path.join(repo, 'admin'), path.join(root, 'admin'), { recursive: true });
    await start(); ok(studio.server.address().address === '127.0.0.1', 'Default administrator listens on loopback only');
    const publicHeaders = { Host: new URL(publicOrigin).host, Origin: publicOrigin };
    ok((await request('/api/status', undefined, publicHeaders)).status === 403, 'Direct external Host is blocked before enabling');
    const setup = await request('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password }); cookie = setup.headers['set-cookie'][0].split(';')[0];
    const initial = (await request('/api/settings')).value;
    ok(initial.directUrl === 'http://portal.example.test:19793' && !initial.directEnabled, 'External address suggestion uses game hostname and administrator port');
    for (const directUrl of ['http://0.0.0.0:19793', 'http://portal.example.test:19792', 'http://user:pass@studio.example.test:19793', 'javascript:alert(1)', 'http://studio.example.test:19793/path']) {
      assert.equal((await request('/api/settings', { directEnabled: true, directUrl })).status, 400);
    }
    ok(true, 'Direct address rejects bind address, same game origin, credentials and non-root URLs');
    const changed = await request('/api/settings', { directEnabled: true, directUrl: publicOrigin });
    ok(changed.status === 200 && changed.value.listeningHost === '127.0.0.1' && studio.listenHost() === '0.0.0.0', 'Saving enables next-start wildcard binding and reports current binding');
    ok((await request('/api/settings', undefined, { ...publicHeaders, Cookie: '' })).status === 401, 'Direct access still requires login');
    const login = await request('/api/login', { password }, { ...publicHeaders, Cookie: '' });
    ok(login.status === 200 && !login.headers['set-cookie'][0].includes('; Secure') && login.headers['set-cookie'][0].includes('HttpOnly'), 'Direct HTTP login sets usable HttpOnly session cookie');
    const remoteHeaders = { ...publicHeaders, Cookie: login.headers['set-cookie'][0].split(';')[0] };
    ok((await request('/api/settings', undefined, remoteHeaders)).status === 200, 'Authenticated direct external client reads connection settings');
    ok((await request('/api/settings', { directEnabled: false }, remoteHeaders)).status === 400, 'External client cannot change listening policy');
    ok((await request('/api/models', { provider: 'codex', path: 'C:\\untrusted.exe' }, remoteHeaders)).status === 400, 'External client cannot change executable via model refresh');
    ok((await request('/api/setup', { code: 'x', password }, remoteHeaders)).status === 400, 'External client cannot repeat initial setup');
    ok((await request('/api/settings', undefined, { ...remoteHeaders, Origin: 'http://portal.example.test:19792' })).status === 403, 'Game origin cannot access direct administrator API');
    ok((await request('/api/settings', undefined, { ...remoteHeaders, Host: 'untrusted.example:19793' })).status === 403, 'Unknown DNS Host remains rejected when listening publicly');
    ok((await request('/api/settings', undefined, { ...remoteHeaders, 'X-Forwarded-Proto': 'https' })).status === 403, 'Unconfigured forwarded request cannot impersonate trusted HTTPS proxy');
    await stop(); await start();
    ok(studio.server.address().address === '0.0.0.0', 'Restart binds administrator to 0.0.0.0');
    ok((await request('/api/settings', undefined, remoteHeaders)).status === 401, 'Restart invalidates old remote sessions');
    const localLogin = await request('/api/login', { password }); cookie = localLogin.headers['set-cookie'][0].split(';')[0];
    const lan = Object.values(os.networkInterfaces()).flat().find(a => a?.family === 'IPv4' && !a.internal)?.address;
    if (lan) {
      const status = await request('/api/status', undefined, { Host: `${lan}:${port}`, Origin: `http://${lan}:${port}`, Cookie: '' }, lan);
      ok(status.status === 200 && !status.value.local && !status.value.authenticated && !status.value.setupFile, 'Real LAN interface accepts external login screen without setup secret');
      const lanLogin = await request('/api/login', { password }, { Host: `${lan}:${port}`, Origin: `http://${lan}:${port}`, Cookie: '' }, lan);
      ok(lanLogin.status === 200, 'Real LAN interface accepts administrator authentication');
    }
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(); await page.goto(origin); await page.waitForSelector('#password'); await page.type('#password', password); await page.click('#authSubmit'); await page.waitForSelector('#workspace:not([hidden])');
    await page.click('#settingsButton'); await page.waitForSelector('#settingsDialog[open]');
    ok(await page.$eval('#directEnabled', el => el.checked && !el.disabled) && await page.$eval('#directUrl', (el, expected) => el.value === expected, publicOrigin), 'Local settings show persisted direct access checkbox and address');
    await page.$eval('#directEnabled', el => el.scrollIntoView({ block: 'center' }));
    const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
    await page.setViewport({ width: 390, height: 844 }); await page.screenshot({ path: path.join(shots, 'external-settings-mobile.png') });
    await page.click('#directEnabled'); await page.click('#settingsForm > .primary'); await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    ok(await page.$eval('#notice', el => el.textContent.includes('서버를 재시작')), 'Changing bind mode shows restart instruction');
    ok((await request('/api/status', undefined, publicHeaders)).status === 403, 'Disabling direct access rejects external requests immediately');
    await stop(); await start(); ok(studio.server.address().address === '127.0.0.1', 'Restart after disabling returns to loopback');
    fs.writeFileSync(path.join(__dirname, 'external-access-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.length, checks, internetRouterTested: false }, null, 2)); console.log(JSON.stringify({ passed: checks.length }));
  } finally {
    if (browser) await browser.close(); await stop();
    assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-external-test-')); fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
