'use strict';
const assert = require('assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const puppeteer = require('puppeteer-core');
const { createStudio } = require('../../lib/studio');
const repo = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-first-run-'));
const port = 19493, origin = `http://127.0.0.1:${port}`;
let studio, browser, passed = 0;
const checks = [];
function check(condition, message) { assert.ok(condition, message); passed++; checks.push(message); console.log('PASS ' + message); }
(async () => {
  try {
    fs.cpSync(path.join(repo, 'admin'), path.join(root, 'admin'), { recursive: true });
    studio = createStudio({ root, port, portalPort: 19492 });
    await new Promise(resolve => studio.server.listen(port, '127.0.0.1', resolve));
    const code = fs.readFileSync(path.join(root, 'data', 'admin-setup.txt'), 'utf8').trim();
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(), errors = [];
    const client = await page.createCDPSession();
    let setupRequests = 0, loginRequests = 0;
    page.on('request', request => { if (request.url().endsWith('/api/setup')) setupRequests++; if (request.url().endsWith('/api/login')) loginRequests++; });
    const replace = async (selector, text) => { await page.click(selector); await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control'); await page.keyboard.press('Backspace'); await client.send('Input.insertText', { text }); };
    page.on('pageerror', error => errors.push(error.message));
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844, isMobile: true, hasTouch: true }, { width: 360, height: 640, isMobile: true, hasTouch: true }]) {
      await page.setViewport(viewport); await page.goto(origin);
      await page.waitForSelector('#setupCode', { visible: true });
      const before = setupRequests;
      await replace('#setupCode', code);
      await page.keyboard.press('Tab');
      check(await page.evaluate(() => document.activeElement.id === 'password'), `Tab focuses password at ${viewport.width}px`);
      await page.click('#setupCode'); await page.keyboard.press('Enter');
      check(await page.evaluate(() => document.activeElement.id === 'password'), `Enter after code focuses password at ${viewport.width}px`);
      await page.keyboard.type('short-key', { delay: 15 });
      const input = await page.$eval('#password', el => ({ length: el.value.length, focused: document.activeElement === el, disabled: el.disabled, readonly: el.readOnly, type: el.type, autocomplete: el.autocomplete }));
      check(input.length === 9 && input.focused && !input.disabled && !input.readonly && input.autocomplete === 'new-password', `Typing stays in editable new-password field at ${viewport.width}px`);
      await page.click('#authSubmit');
      await page.waitForSelector('#authError:not([hidden])');
      check(setupRequests === before && await page.$eval('#password', el => el.value === 'short-key'), `Short password gives inline error without clearing at ${viewport.width}px`);
      const eye = '.password-toggle[aria-controls="password"]';
      if (viewport.hasTouch) await page.tap(eye); else await page.click(eye);
      check(await page.$eval('#password', el => el.type === 'text' && el.value === 'short-key') && await page.$eval(eye, el => el.getAttribute('aria-pressed') === 'true'), `Eye reveals the same password at ${viewport.width}px`);
      await page.keyboard.press('End'); await page.keyboard.type('-12345');
      await client.send('Input.imeSetComposition', { text: '한', selectionStart: 1, selectionEnd: 1 });
      await page.$eval('#authForm', form => form.requestSubmit());
      check(setupRequests === before, `IME composition cannot submit at ${viewport.width}px`);
      await client.send('Input.insertText', { text: '한글' });
      check(await page.$eval('#password', el => el.value === 'short-key-12345한글'), `Korean composition retains entered text at ${viewport.width}px`);
      await page.keyboard.press('Home'); await page.keyboard.down('Shift'); await page.keyboard.press('ArrowRight'); await page.keyboard.up('Shift');
      await page.click(eye);
      check(await page.$eval('#password', el => el.type === 'password' && el.value === 'short-key-12345한글' && el.selectionStart === 0 && el.selectionEnd === 1), `Hide preserves password and selection at ${viewport.width}px`);
      await replace('#setupCode', 'wrong-setup-code');
      const rejected = page.waitForResponse(response => response.url().endsWith('/api/setup'));
      await page.click('#authSubmit'); check((await rejected).status() === 400, `Invalid setup code rejected at ${viewport.width}px`);
      await page.waitForSelector('#authError:not([hidden])');
      check(await page.$eval('#password', el => el.value === 'short-key-12345한글'), `Server validation failure retains password at ${viewport.width}px`);
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `First-run screen fits ${viewport.width}px`);
      check(await page.$eval(eye, el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), `Eye button is not covered at ${viewport.width}px`);
      const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
      await page.screenshot({ path: path.join(shots, `first-run-${viewport.width}.png`), fullPage: true });
    }
    const password = 'first-run-password-한글-12345';
    await replace('#setupCode', code); await replace('#password', password);
    const setupDone = page.waitForResponse(response => response.url().endsWith('/api/setup'));
    await page.click('#authSubmit'); check((await setupDone).status() === 200, 'First-run form creates administrator with typed password');
    await page.waitForSelector('#workspace:not([hidden])');
    check(!fs.existsSync(path.join(root, 'data', 'admin-setup.txt')), 'Successful first-run removes temporary setup code');
    await page.click('#logoutButton'); await page.waitForSelector('#authView:not([hidden])');
    check(await page.$eval('#password', el => el.value === '' && el.type === 'password' && el.autocomplete === 'current-password'), 'Login returns to masked current-password field');
    await replace('#password', password);
    let abortNext = true;
    await page.setRequestInterception(true);
    page.on('request', request => {
      if (!request.url().endsWith('/api/login')) return request.continue();
      if (abortNext) { abortNext = false; return request.abort('failed'); }
      setTimeout(() => request.continue(), 400);
    });
    await page.click('#authSubmit'); await page.waitForSelector('#authError:not([hidden])');
    check(await page.$eval('#password', el => el.value === 'first-run-password-한글-12345'), 'Network failure retains password');
    const beforeLogin = loginRequests;
    const loginPending = page.waitForRequest(request => request.url().endsWith('/api/login'));
    await page.click('#authSubmit'); await loginPending;
    await page.$eval('#authForm', form => { form.requestSubmit(); form.requestSubmit(); });
    await page.waitForSelector('#workspace:not([hidden])');
    check(loginRequests === beforeLogin + 1, 'Slow response does not allow duplicate authentication requests');
    await page.click('#settingsButton'); await page.waitForSelector('#settingsDialog[open]');
    check(await page.$$eval('#settingsDialog .password-toggle', buttons => buttons.length === 3), 'Current/new password and API key also have eye buttons');
    assert.deepEqual(errors, []);
    check(errors.length === 0, 'No uncaught browser errors');
    const report = { passed, checks, date: new Date().toISOString(), notes: 'Chrome CDP composition and bulk text insertion; native hardware IME/browser extensions not emulated.' };
    fs.writeFileSync(path.join(__dirname, 'first-run-report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed }));
  } finally {
    if (browser) await browser.close();
    if (studio) await studio.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
