const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const p = await b.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await p.goto('http://127.0.0.1:18188/ludo/', { waitUntil: 'networkidle0' });
    await sleep(1500);
    console.log('setup shown:', await p.evaluate(() => document.querySelector('#setup').classList.contains('show')));
    await p.screenshot({ path: 'ludo_setup_fixed.png' });
    // start button still works
    const sb = await p.evaluate(() => { const r = document.querySelector('#startBtn').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.touchscreen.tap(...sb); await sleep(800);
    console.log('game started:', await p.evaluate(() => !document.querySelector('#setup').classList.contains('show')));
    await p.goto('http://127.0.0.1:18188/ludo/', { waitUntil: 'networkidle0' }); await sleep(1200);
    await p.evaluate(() => localStorage.removeItem('ludo_game'));
    await p.goto('http://127.0.0.1:18188/ludo/', { waitUntil: 'networkidle0' }); await sleep(1200);
    const hb = await p.evaluate(() => { const e = document.querySelector('header a[href="/"]'); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await Promise.all([p.waitForNavigation({ timeout: 10000 }).catch(() => {}), p.touchscreen.tap(...hb)]);
    console.log('home from setup ->', p.url());
    console.log('errors', JSON.stringify(errs));
  } finally { await b.close(); }
})();
