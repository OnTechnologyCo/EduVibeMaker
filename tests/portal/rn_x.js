const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const vp of [{ width: 390, height: 844, isMobile: true, hasTouch: true, n: 'mobile' }, { width: 1280, height: 800, n: 'desktop' }]) {
      const p = await b.newPage(); const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.setViewport(vp);
      await p.goto('http://127.0.0.1:18188/runner/', { waitUntil: 'networkidle0', timeout: 90000 });
      await p.waitForFunction(() => { const s = document.querySelector('#bShop'); return s && s.getBoundingClientRect().width > 0 && getComputedStyle(document.querySelector('#title') || s).visibility !== 'hidden'; }, { timeout: 60000 }).catch(() => {});
      await sleep(4000);
      for (const [openSel, screen, closeSel] of [['#bShop', '#shop', '#bShopClose'], ['#bSettings', '#settings', '#bSettingsClose']]) {
        const ob = await p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, openSel);
        if (vp.hasTouch) await p.touchscreen.tap(ob.x, ob.y); else await p.mouse.click(ob.x, ob.y);
        await sleep(700);
        const openState = await p.evaluate(s => document.querySelector(s).classList.contains('show'), screen);
        const xb = await p.evaluate(s => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; const hit = document.elementFromPoint(x, y); return { x, y, w: r.width, h: r.height, html: e.innerHTML.length, hit: hit ? (hit.id || hit.className || hit.tagName) + (hit.closest(s) ? ' (is X)' : ' (NOT X)') : 'none', pe: getComputedStyle(e).pointerEvents }; }, closeSel);
        if (vp.hasTouch) await p.touchscreen.tap(xb.x, xb.y); else await p.mouse.click(xb.x, xb.y);
        await sleep(700);
        const closed = await p.evaluate(s => !document.querySelector(s).classList.contains('show'), screen);
        console.log(vp.n, screen, 'opened', openState, 'X', JSON.stringify(xb), 'closed after X', closed);
        if (!closed) await p.screenshot({ path: `rn_x_${vp.n}_${screen.slice(1)}.png` });
        if (!closed) await p.evaluate(s => document.querySelector(s).classList.remove('show'), screen);
      }
      console.log(vp.n, 'errors', JSON.stringify(errs));
      await p.close();
    }
  } finally { await b.close(); }
})();
