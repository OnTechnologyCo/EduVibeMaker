const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL0 = process.argv[2] || 'http://127.0.0.1:18188/arrow-escape/';
const levels = (process.argv[3] || '27,32,50').split(',').map(Number);
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    for (const lv of levels) {
      const p = await b.newPage(); const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
      await p.goto(`${URL0}?level=${lv}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
      // play in solve order, but tap the RISKY arrow as soon as it is free
      let taps = 0, frozen = false;
      for (let g = 0; g < 80; g++) {
        const t = await p.evaluate(() => {
          const svg = document.querySelector('#board svg'); const rc = svg.getBoundingClientRect(); const W = AE.lvl.W;
          const alive = AE.pieces.filter(q => q.alive); if (!alive.length) return null;
          const free = alive.filter(q => blockerOf(q).id < 0 && !q.anim);
          if (!free.length) return { wait: true };
          free.sort((a, b2) => (2 * b2.L + blockerOf(b2).ray) - (2 * a.L + blockerOf(a).ray));
          const q = free[0]; const c = q.a.cells[q.a.cells.length - 1];
          return { id: q.id, x: rc.left + (c % W + 0.5) * AE.cell, y: rc.top + (Math.floor(c / W) + 0.5) * AE.cell };
        });
        if (!t) break;
        if (t.wait) { await sleep(300); continue; }
        await p.touchscreen.tap(t.x, t.y); taps++;
        await sleep(1100);
        if (await p.evaluate(id => AE.pieces[id].alive || !!AE.pieces[id].anim, t.id)) { frozen = true; break; }
      }
      const win = await p.evaluate(() => document.querySelector('#win').classList.contains('show'));
      console.log(`lv${lv}: taps ${taps}, frozen ${frozen}, win ${win}, errors ${JSON.stringify(errs)}`);
      await p.close();
    }
  } finally { await b.close(); }
})();
