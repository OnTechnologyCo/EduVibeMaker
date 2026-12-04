'use strict';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), http = require('http');
const puppeteer = require('puppeteer-core');
const { createPlatform, DEFAULT } = require('../../lib/platform'), { createStudio } = require('../../lib/studio');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-platform-test-'));
const adminPort = 19993, memberPort = 19995, adminOrigin = `http://127.0.0.1:${adminPort}`, memberOrigin = `http://127.0.0.1:${memberPort}`;
let platform, studio, browser, adminCookie = '', memberCookie = '', capturedPrompt = '';
const checks = [], password = 'platform-fixture-password-123', recoveryPassword = 'recovered-fixture-password-456';
function ok(value, message) { assert.ok(value, message); checks.push(message); console.log('PASS ' + message); }
function request(port, route, data, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method: data === undefined ? 'GET' : 'POST', agent: false, headers: { Host: '127.0.0.1:' + port, Origin: 'http://127.0.0.1:' + port, 'Content-Type': 'application/json', 'X-Arcade-Request': '1', ...headers } }, res => { let raw = ''; res.setEncoding('utf8'); res.on('data', chunk => raw += chunk); res.on('end', () => { let value; try { value = JSON.parse(raw); } catch { value = raw; } resolve({ status: res.statusCode, value, headers: res.headers }); }); });
    req.on('error', reject); req.end(data === undefined ? undefined : JSON.stringify(data));
  });
}
const admin = (route, data, headers) => request(adminPort, route, data, { Cookie: adminCookie, ...headers });
const member = (route, data, headers) => request(memberPort, route, data, { Cookie: memberCookie, ...headers });
const takeCookie = response => response.headers['set-cookie'][0].split(';')[0];
async function start() {
  platform = createPlatform({ root, port: memberPort, portalPort: 19992, publicUrl: 'https://members.example.test', portalPublicUrl: 'http://games.example.test:19992' });
  studio = createStudio({ root, port: adminPort, portalPort: 19992, platform, runner: async (_provider, _cfg, prompt) => {
    capturedPrompt = prompt;
    const fixture = require('./site-fixture.cjs'); if (fixture.isAnalysis(prompt)) return fixture.analysis(prompt);
    const messages = fixture.messages(prompt);
    if (messages.at(-1).content === 'SERVER_CODE') return JSON.stringify({ reply: 'bad', files: [{ path: 'server.js', content: 'bad' }] });
    const cfg = fixture.context(prompt).memberConfig; cfg.siteName = messages.at(-1).content === 'NAME_ONLY' ? '다른 공방' : '대화로 만든 공방'; if (messages.at(-1).content !== 'NAME_ONLY') cfg.products.push({ id: 'llm-product', name: 'LLM 테스트', description: '대화로 만든 상품', price: 5000, enabled: true });
    return JSON.stringify({ reply: '설정 초안입니다. 테스트 결제만 가능합니다.', files: [{ path: 'platform.json', content: JSON.stringify(cfg) }] });
  } });
  await Promise.all([new Promise(r => platform.server.listen(memberPort, '0.0.0.0', r)), new Promise(r => studio.server.listen(adminPort, '127.0.0.1', r))]);
}
async function stop() { if (studio) { await studio.close(); studio.server.closeIdleConnections(); studio = null; } if (platform) { await new Promise(r => { platform.server.once('close', r); platform.close(); }); platform = null; } }
async function job(id) { for (let i = 0; i < 60; i++) { const c = (await admin('/api/conversations/' + id)).value; if (c.job.status !== 'running') return c; await new Promise(r => setTimeout(r, 100)); } throw new Error('Job timeout'); }
(async () => {
  try {
    for (const folder of ['admin', 'account', 'hub']) fs.cpSync(path.join(repo, folder), path.join(root, folder), { recursive: true });
    for (const file of ['PLATFORM_GUIDE.md', 'GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    await start();
    ok((await member('/api/guest', {})).status === 503, 'Member service starts unpublished');
    ok((await admin('/api/platform')).status === 401, 'Operator records require administrator login');
    adminCookie = takeCookie(await admin('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password }));
    let overview = (await admin('/api/platform')).value;
    const cfg = { ...DEFAULT, enabled: true, siteName: '테스트 공방', products: [{ id: 'support', name: '<script>alert(1)</script>', description: '후원 체험', price: 3000, enabled: true }] };
    ok((await admin('/api/platform', { config: cfg, hash: overview.hash })).status === 400, 'Operator review is required before enabling');
    ok((await admin('/api/platform', { config: { ...cfg, secretKey: 'do-not-accept' }, hash: overview.hash, reviewed: true })).status === 400, 'Unknown secret/code fields are rejected');
    const initialHash = overview.hash;
    overview = (await admin('/api/platform', { config: cfg, hash: overview.hash, reviewed: true })).value;
    ok(overview.config.enabled && overview.paymentMode === 'test', 'Reviewed site is published in test payment mode');
    ok((await admin('/api/platform', { config: cfg, hash: initialHash, reviewed: true })).status === 409, 'Stale direct configuration cannot overwrite newer settings');
    ok((await member('/api/site')).value.products[0].price === 3000, 'Public storefront returns server catalog');
    ok((await member('/api/guest', {}, { Origin: 'http://games.example.test:19992' })).status === 403, 'Generated game origin cannot create member sessions');
    ok((await member('/api/me', undefined, { Host: 'attacker.invalid' })).status === 403, 'Member server rejects DNS rebinding Host');
    ok((await member('/api/guest', {}, { 'X-Arcade-Request': '' })).status === 415, 'Simple cross-site form mutation is rejected');
    const guest = await member('/api/guest', {}); memberCookie = takeCookie(guest); const guestId = guest.value.member.id, guestCookie = memberCookie;
    ok(guest.status === 201 && guest.value.member.guest && /HttpOnly/.test(guest.headers['set-cookie'][0]), 'Guest gets random identity and HttpOnly session');
    ok((await member('/api/guest', {})).value.member.id === guestId, 'Repeated guest start preserves identity');
    ok((await member('/api/orders', { productId: 'support', requestId: crypto.randomUUID() })).status === 400, 'Guest cannot obtain test purchase entitlement');
    const site = (await member('/api/site')).value;
    ok((await member('/api/register', { username: 'member_alpha', displayName: '고유회원비공개', password })).status === 400, 'Registration requires current policy consent');
    const joined = await member('/api/register', { username: 'member_alpha', displayName: '고유회원비공개', password, consent: site.termsHash }); memberCookie = takeCookie(joined); const firstCode = joined.value.recoveryCode;
    ok(joined.status === 201 && joined.value.member.id === guestId && !joined.value.member.guest && firstCode.length === 64, 'Guest registration preserves ID and issues recovery code');
    ok(!(await member('/api/me', undefined, { Cookie: guestCookie })).value.member, 'Registration rotates and invalidates guest session');
    ok(!JSON.stringify((await member('/api/me')).value).includes('recovery') && !JSON.stringify((await admin('/api/platform')).value).includes(password), 'Visitor/operator responses do not disclose credentials');
    const requestId = crypto.randomUUID(); let order = await member('/api/orders', { productId: 'support', requestId, amount: 1, status: 'paid', mode: 'live' });
    ok(order.status === 201 && order.value.amount === 3000 && order.value.status === 'test_pending', 'Browser price/status/mode tampering cannot change server order'); const orderId = order.value.id;
    ok((await member('/api/orders', { productId: 'support', requestId })).value.id === orderId, 'Duplicate checkout request returns same order');
    ok((await member('/api/orders', { productId: 'other', requestId })).status === 409, 'Request key cannot be reused for a different product');
    overview = (await admin('/api/platform')).value; const changed = structuredClone(overview.config); changed.products[0].price = 7000;
    await admin('/api/platform', { config: changed, hash: overview.hash, reviewed: true });
    const results = await Promise.all([member('/api/orders/complete', { orderId }), member('/api/orders/complete', { orderId })]);
    ok(results.every(r => r.status === 200 && r.value.amount === 3000 && r.value.status === 'test_paid'), 'Concurrent completion uses original order amount and is idempotent');
    const paid = (await member('/api/orders')).value;
    ok(paid.entitlements.length === 1 && paid.entitlements[0].mode === 'test', 'Exactly one test-only entitlement granted');
    ok((await member('/api/orders/cancel', { orderId })).status === 409, 'Completed order cannot be silently cancelled');
    const cancelledId = (await member('/api/orders', { productId: 'support', requestId: crypto.randomUUID() })).value.id;
    await member('/api/orders/cancel', { orderId: cancelledId });
    ok((await member('/api/orders/complete', { orderId: cancelledId })).status === 409, 'Cancelled order cannot become paid');
    const outsider = takeCookie(await member('/api/guest', {}, { Cookie: '' }));
    ok((await member('/api/orders/complete', { orderId }, { Cookie: outsider })).status === 404, 'A different account cannot complete another member order');
    await stop(); await start();
    adminCookie = takeCookie(await admin('/api/login', { password }));
    ok((await member('/api/me')).value.member.id === guestId && (await member('/api/orders')).value.entitlements.length === 1, 'Member session and orders survive process restart');
    const oldMemberCookie = memberCookie;
    const recovered = await member('/api/recover', { username: 'member_alpha', password: recoveryPassword, recoveryCode: firstCode }, { Cookie: '' }); memberCookie = takeCookie(recovered);
    ok(recovered.status === 200 && recovered.value.recoveryCode !== firstCode, 'Recovery code rotates with new password');
    ok(!(await member('/api/me', undefined, { Cookie: oldMemberCookie })).value.member, 'Recovery revokes existing sessions');
    ok((await member('/api/recover', { username: 'member_alpha', password, recoveryCode: firstCode })).status === 401, 'Used recovery code is rejected');
    ok((await member('/api/login', { username: 'member_alpha', password: recoveryPassword }, { Cookie: outsider })).status === 409, 'Guest to existing member login requires explicit account switch');
    const secure = await member('/api/login', { username: 'member_alpha', password: recoveryPassword }, { Cookie: '', Host: 'members.example.test', Origin: 'https://members.example.test', 'X-Forwarded-Proto': 'https' });
    ok(secure.status === 200 && /; Secure/.test(secure.headers['set-cookie'][0]), 'Configured loopback HTTPS proxy issues Secure session cookie');
    await admin('/api/platform/member', { id: guestId, disabled: true });
    ok(!(await member('/api/me')).value.member && (await member('/api/login', { username: 'member_alpha', password: recoveryPassword })).status === 401, 'Operator suspension revokes sessions and blocks login');
    await admin('/api/platform/member', { id: guestId, disabled: false });
    memberCookie = takeCookie(await member('/api/login', { username: 'member_alpha', password: recoveryPassword }));
    let c = (await admin('/api/conversations', { kind: 'platform', provider: 'claude' })).value;
    ok(c.kind === 'platform' && c.files.some(f => f.path === 'platform.json'), 'LLM site project loads editable configuration');
    await admin(`/api/conversations/${c.id}/messages`, { message: '상품을 추가해줘', provider: 'claude' }); c = await job(c.id);
    assert.equal(c.job.status, 'done', c.job.error);
    ok(c.job.status === 'done' && c.revision === 1, 'LLM configuration result validates and produces preview');
    ok(!capturedPrompt.includes('고유회원비공개') && !capturedPrompt.includes(firstCode) && !capturedPrompt.includes(recoveryPassword) && !capturedPrompt.includes(guestId), 'LLM prompt excludes actual member identities, credentials and orders');
    const preview = await admin(`/preview/${c.id}/${c.previewToken}/index.html`, undefined, { Cookie: '' });
    ok(preview.status === 200 && preview.value.includes('&lt;script&gt;') && !preview.value.includes('<script>alert'), 'Trusted preview escapes product HTML');
    ok((await admin(`/api/conversations/${c.id}/publish`, { reviewed: true })).status === 200 && platform.configuration().siteName === '대화로 만든 공방', 'Reviewed LLM project applies to running member site');
    c = (await admin('/api/conversations', { kind: 'platform', provider: 'claude' })).value;
    await admin(`/api/conversations/${c.id}/messages`, { message: 'SERVER_CODE', provider: 'claude' }); c = await job(c.id);
    ok(c.job.status === 'error' && c.revision === 0, 'LLM cannot replace member/server authentication code');
    c = (await admin('/api/conversations', { kind: 'platform', provider: 'claude' })).value;
    await admin(`/api/conversations/${c.id}/messages`, { message: '추가', provider: 'claude' }); c = await job(c.id);
    // Duplicate product returned by the fixture must fail validation, leaving live configuration intact.
    ok(c.job.status === 'error' && platform.configuration().products.length === 2, 'Invalid duplicate products do not modify live site');
    c = (await admin('/api/conversations', { kind: 'platform', provider: 'claude' })).value;
    await admin(`/api/conversations/${c.id}/messages`, { message: 'NAME_ONLY', provider: 'claude' }); c = await job(c.id);
    overview = (await admin('/api/platform')).value; await admin('/api/platform', { config: { ...overview.config, support: '새 문의처' }, hash: overview.hash, reviewed: true });
    ok(c.job.status === 'done' && (await admin(`/api/conversations/${c.id}/publish`, { reviewed: true })).status === 409, 'Stale LLM draft cannot overwrite a concurrently edited site');
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(), pageErrors = []; page.on('pageerror', e => pageErrors.push(e.message));
    await page.setViewport({ width: 390, height: 844 }); await page.goto(memberOrigin); await page.waitForSelector('#guestButton:not([hidden])'); await page.click('#guestButton'); await page.waitForFunction(() => document.querySelector('#memberDetail').textContent.includes('회원 ID:'));
    const uiGuest = await page.$eval('#memberDetail', e => e.textContent.split('\n')[0]);
    await page.type('#username', 'mobile_member'); await page.type('#displayName', '모바일 방문자'); await page.type('#password', password); await page.click('#eye');
    ok(await page.$eval('#password', (e, p) => e.type === 'text' && e.value === p, password), 'Mobile password eye preserves typed value');
    await page.click('#consent'); await page.click('#authSubmit'); await page.waitForSelector('#recoveryBox:not([hidden])');
    ok(await page.$eval('#memberDetail', (e, expected) => e.textContent.startsWith(expected), uiGuest), 'Browser guest registration keeps original identity');
    await page.click('#saveRecovery'); await page.click('#products button'); await page.waitForSelector('#checkout[open]'); await page.click('#completeOrder'); await page.waitForFunction(() => document.querySelector('#orders').textContent.includes('테스트 완료'));
    ok(await page.$eval('body', e => e.scrollWidth <= innerWidth) && pageErrors.length === 0, 'Mobile storefront checkout completes without overflow or script errors');
    const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, 'platform-account-mobile.png'), fullPage: true });
    const adminPage = await browser.newPage(); await adminPage.goto(adminOrigin); await adminPage.waitForSelector('#password'); await adminPage.type('#password', password); await adminPage.click('#authSubmit'); await adminPage.waitForSelector('#workspace:not([hidden])'); await adminPage.click('#platformButton'); await adminPage.waitForSelector('#platformDialog[open]');
    ok(await adminPage.$eval('#siteName', e => e.value === '대화로 만든 공방') && await adminPage.$eval('#platformMembers', e => e.textContent.includes('모바일 방문자')), 'Operator browser displays published site and member management');
    await adminPage.setViewport({ width: 390, height: 844 }); await adminPage.screenshot({ path: path.join(shots, 'platform-admin-mobile.png') });
    await adminPage.click('#platformAI'); await adminPage.waitForSelector('#newDialog[open]');
    ok(await adminPage.$eval('#kind', e => e.value === 'platform') && await adminPage.$eval('#gameIdLabel', e => e.hidden), 'Operator can start platform LLM project without game ID');
    await adminPage.click('#newSubmit'); await adminPage.waitForFunction(() => document.querySelector('#projectKind').textContent === 'SITE & MEMBERS');
    ok(await adminPage.$eval('#publishButton', e => e.disabled && e.textContent.includes('회원·상점')), 'Browser opens platform preview and review controls without game errors');
    const store = new (require('node:sqlite').DatabaseSync)(path.join(root, 'data/platform.sqlite'));
    const record = store.prepare('SELECT password,recovery FROM members WHERE id=?').get(guestId); const credentials = store.prepare('SELECT token FROM sessions').all(); store.close();
    ok(record.password !== recoveryPassword && record.password.length === 128 && record.recovery !== recovered.value.recoveryCode && credentials.every(s => s.token !== memberCookie.split('=')[1]), 'Database stores password, recovery and session hashes only');
    overview = (await admin('/api/platform')).value; await admin('/api/platform', { config: { ...overview.config, enabled: false }, hash: overview.hash, reviewed: true });
    ok((await member('/api/orders', { productId: 'support', requestId: crypto.randomUUID() })).status === 503 && (await admin('/api/platform')).value.counts.members === 2, 'Unpublishing blocks new activity without deleting private data');
    fs.writeFileSync(path.join(__dirname, 'platform-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.length, checks, livePayments: false, internetRouterTested: false }, null, 2)); console.log(JSON.stringify({ passed: checks.length }));
  } finally { if (browser) await browser.close(); await stop(); assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-platform-test-')); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
