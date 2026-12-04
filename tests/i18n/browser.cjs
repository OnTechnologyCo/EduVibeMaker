'use strict';
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const puppeteer = require(process.env.ARCADE_PUPPETEER || 'puppeteer-core');
const port = Number(process.env.ARCADE_TEST_PORT || 18570), base = 'http://127.0.0.1:';
const output = process.env.ARCADE_TEST_OUTPUT || path.join(__dirname, 'artifacts');
(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const report = [], page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    for (const width of [360,390,1280]) {
      await page.setViewport({ width, height: width < 600 ? 844 : 900, isMobile: width < 600, hasTouch: width < 600 });
      await page.goto(base + port + '/?lang=ko', { waitUntil: 'networkidle0' });
      await page.waitForSelector('.card');
      assert.equal(await page.$eval('.arcade-language select', node => node.value), 'ko');
      await page.select('.arcade-language select', 'en');
      await page.waitForFunction(() => document.documentElement.lang === 'en');
      assert((await page.$eval('#siteBrand', node => node.textContent)).includes('Billionman'));
      assert((await page.$eval('.card .title', node => node.textContent)).match(/[A-Za-z]/));
      const layout = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth + 1, picker: (() => { const e = document.querySelector('.arcade-language select'), r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })() }));
      assert.equal(layout.overflow, false, 'Portal overflow ' + width); assert.equal(layout.picker, true, 'Picker coverage ' + width);
      await page.screenshot({ path: path.join(output, 'portal-en-' + width + '.png'), fullPage: true });
      await page.reload({ waitUntil: 'networkidle0' }); assert.equal(await page.evaluate(() => I18n.language()), 'en');
      await page.select('.arcade-language select', 'ko'); await page.reload({ waitUntil: 'networkidle0' }); assert.equal(await page.evaluate(() => I18n.language()), 'ko');
      report.push({ page: 'portal', width, savedPreference: true, reversible: true, layout });
    }
    await page.goto(base + (port + 1) + '/?lang=ko', { waitUntil: 'networkidle0' });
    await page.$eval('#password', node => { node.value = 'test-password-kept-in-memory'; });
    await page.select('.arcade-language select', 'en');
    assert.equal(await page.$eval('#password', node => node.value), 'test-password-kept-in-memory');
    assert.equal(await page.$eval('#authSubmit', node => node.textContent), 'Administrator setup complete');
    assert(await page.$eval('.arcade-language select', e => { const r=e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.right <= innerWidth && e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)); }), 'Studio language picker must be accessible before sign-in');
    await page.evaluate(() => { const item = document.createElement('p'); item.id = 'private-text-fixture'; item.dataset.i18nSkip = ''; item.textContent = '사용자 대화: 게임 시작'; document.body.append(item); });
    await page.select('.arcade-language select', 'ko');
    assert.equal(await page.$eval('#private-text-fixture', node => node.textContent), '사용자 대화: 게임 시작');
    assert.equal(await page.$eval('#authSubmit', node => node.textContent), '관리자 설정 완료');
    report.push({ page: 'studio', inputPreserved: true, userTextPreserved: true });
    const account = await browser.newPage();
    await account.setRequestInterception(true);
    account.on('request', req => req.url().endsWith('/api/site') ? req.respond({ contentType: 'application/json', body: JSON.stringify({ enabled: true, guestEnabled: true, registrationEnabled: true, testPaymentsEnabled: true, products: [{ id:'fixture', name:'사용자 상품명', description:'게임 시작 사용자 설명', price:3000 }], siteName:'사용자 사이트명', introduction:'사용자 소개', terms:'사용자 약관', privacy:'사용자 개인정보 문구', support:'사용자 지원', portalUrl:base+port, termsHash:'fixture' }) }) : req.continue());
    await account.goto(base + (port + 3) + '/?lang=en', { waitUntil: 'networkidle0' });
    await account.waitForSelector('#products .product');
    await account.$eval('#displayName', node => node.value = '한글 닉네임');
    await account.select('.arcade-language select', 'ko'); await account.select('.arcade-language select', 'en');
    assert.equal(await account.$eval('#displayName', node => node.value), '한글 닉네임');
    assert.equal(await account.$eval('#terms', node => node.textContent), '사용자 약관');
    assert.equal(await account.$eval('#products h3', node => node.textContent), '사용자 상품명');
    report.push({ page:'account', inputPreserved:true, policiesAndProductsPreserved:true }); await account.close();
    for (const id of ['block-puzzle','ludo','mahjong','mini-factory','mini-kart','point-wing']) {
      for (const width of [390,1280]) {
        await page.setViewport({ width, height: width < 600 ? 844 : 900, isMobile: width < 600, hasTouch: width < 600 });
        await page.goto(base+port+'/'+id+'/?lang=en', { waitUntil:'networkidle0' });
        await page.waitForFunction(() => window.I18n && document.documentElement.lang === 'en');
        assert.match(await page.title(), /[A-Za-z]/);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),false,id+' horizontal overflow');
        await page.screenshot({ path: path.join(output,id+'-en-'+width+'.png') });
        report.push({ game:id, width, locale:'en' });
      }
    }
    assert.deepEqual(errors, [], 'Browser errors');
    fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2)); console.log(JSON.stringify(report));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
