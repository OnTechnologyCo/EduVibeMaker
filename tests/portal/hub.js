const puppeteer = require('puppeteer-core');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BASE = 'http://example.dyndns.org:18188';
const TEST_DIR = 'C:/Users/USER/.goclaw/workspace/billionman/games/titles/zz-test-game';
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const errors = [];
  const p = await b.newPage();
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
  await p.screenshot({ path: 'hub_mobile.png', fullPage: true });
  console.log('cards:', await p.$$eval('.card', els => els.map(e => e.getAttribute('href'))));
  // enter game via card
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle0' }), p.tap('.card')]);
  console.log('entered:', p.url());
  await p.waitForFunction(() => typeof state !== 'undefined' && state && !busy);
  const path = await p.evaluate(() => solve(clone(state), 3000));
  const tap = async i => { const r = await p.evaluate(i => { const e = tubeEls[i].getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; }, i); await p.touchscreen.tap(r[0], r[1]); };
  for (const [a, c] of path) { await p.waitForFunction(() => !busy); await tap(a); await sleep(50); await tap(c); }
  await p.waitForFunction(() => document.querySelector('#win').classList.contains('show'), { timeout: 15000 });
  console.log('won level; stored ms_level =', await p.evaluate(() => localStorage.getItem('ms_level')));
  await p.screenshot({ path: 'game_header.png', clip: { x: 0, y: 0, width: 390, height: 80 } });
  // home button
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle0' }), p.evaluate(() => document.querySelector('a[href="/"]').click())]);
  console.log('back home:', p.url(), 'progress text:', await p.$eval('.progress', e => e.textContent).catch(() => null));
  // add a dummy game folder -> should appear without restart
  fs.mkdirSync(TEST_DIR, { recursive: true });
  fs.writeFileSync(TEST_DIR + '/index.html', '<!doctype html><title>t</title><a href="/">home</a>');
  fs.writeFileSync(TEST_DIR + '/game.json', JSON.stringify({ title: '테스트 게임', description: '자동 추가 확인용', tags: ['테스트'], color: '#1ccfa6', added: '2026-09-16' }));
  await p.reload({ waitUntil: 'networkidle0' });
  console.log('after adding folder:', await p.$$eval('.card .title', els => els.map(e => e.textContent)));
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
  await p.reload({ waitUntil: 'networkidle0' });
  console.log('after removing folder:', await p.$$eval('.card .title', els => els.map(e => e.textContent)));
  await p.screenshot({ path: 'hub_mobile_after.png' });
  await p.setViewport({ width: 1280, height: 800 });
  await p.reload({ waitUntil: 'networkidle0' });
  await p.screenshot({ path: 'hub_desktop.png' });
  console.log('errors:', errors.length ? errors : 'none');
  await b.close();
})().catch(e => { console.error('FAIL', e); try { fs.rmSync(TEST_DIR, { recursive: true, force: true }); } catch {} process.exit(1); });
