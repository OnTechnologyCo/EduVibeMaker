const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const games = ['magic-sort', 'block-puzzle', 'arrow-escape', 'sweet-match', 'ludo', 'mahjong', 'survivor', 'runner', 'idle-hero'];
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const g of games) {
      const p = await b.newPage();
      await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
      await p.goto(`http://127.0.0.1:18188/${g}/`, { waitUntil: 'networkidle0', timeout: 90000 }).catch(() => {});
      await sleep(g === 'runner' || g === 'idle-hero' ? 7000 : 2500);
      const r = await p.evaluate(() => {
        const bad = [], ok = [];
        for (const el of document.querySelectorAll('button, a[href], [role=button]')) {
          const rc = el.getBoundingClientRect(); const cs = getComputedStyle(el);
          if (rc.width < 4 || rc.height < 4 || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
          if (rc.bottom < 0 || rc.top > innerHeight || rc.right < 0 || rc.left > innerWidth) continue;
          // skip elements inside hidden/transparent ancestors
          let a = el, hiddenAnc = false; while (a && a !== document.body) { const s = getComputedStyle(a); if (+s.opacity === 0 || s.visibility === 'hidden' || s.pointerEvents === 'none') { hiddenAnc = true; break; } a = a.parentElement; }
          if (hiddenAnc) continue;
          const x = rc.left + rc.width / 2, y = rc.top + rc.height / 2, h = document.elementFromPoint(x, y);
          const name = (el.id || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 12) || el.className);
          if (!h || !(h === el || el.contains(h))) bad.push(name + ' <- covered by ' + (h ? (h.id || h.className || h.tagName) : 'none')); else ok.push(name);
        }
        return { ok: ok.length, bad };
      });
      console.log(g.padEnd(13), 'visible buttons ok:', r.ok, r.bad.length ? 'COVERED: ' + JSON.stringify(r.bad) : '');
      await p.close();
    }
  } finally { await b.close(); }
})();
