const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const vps = [
  { width: 360, height: 640, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  { width: 360, height: 780, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  { width: 412, height: 915, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true },
  { width: 390, height: 664, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  { width: 844, height: 390, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  { width: 768, height: 1024, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { width: 1920, height: 969, deviceScaleFactor: 1 },
  { width: 1366, height: 657, deviceScaleFactor: 1 },
];
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    for (const vp of vps) {
      const p = await b.newPage();
      await p.setViewport(vp);
      await p.goto('http://127.0.0.1:18188/arrow-escape/?level=27', { waitUntil: 'networkidle0' });
      await sleep(1000);
      const r = await p.evaluate(() => {
        const svg = document.querySelector('#board svg'); const rc = svg.getBoundingClientRect(); const W = AE.lvl.W;
        const res = { total: 0, blocked: [], wrongPick: [], offscreen: 0 };
        for (const q of AE.pieces) for (const c of q.a.cells) {
          res.total++;
          const x = rc.left + (c % W + 0.5) * AE.cell, y = rc.top + (Math.floor(c / W) + 0.5) * AE.cell;
          if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) { res.offscreen++; continue; }
          const e = document.elementFromPoint(x, y);
          if (!e || !e.closest('#board')) { res.blocked.push((e && (e.id || e.className || e.tagName)) + '@' + Math.round(x) + ',' + Math.round(y)); continue; }
          const id = pickArrow(x, y);
          if (id !== q.id) res.wrongPick.push(q.id + '->' + id);
        }
        res.cell = +AE.cell.toFixed(1); res.svg = [Math.round(rc.left), Math.round(rc.top), Math.round(rc.width), Math.round(rc.height)];
        res.blocked = [...new Set(res.blocked.map(s => s.split('@')[0]))].concat(res.blocked.length ? [res.blocked.length + ' cells'] : []);
        res.wrongPick = res.wrongPick.length;
        return res;
      });
      console.log(`${vp.width}x${vp.height}`, JSON.stringify(r));
      await p.close();
    }
  } finally { await b.close(); }
})();
