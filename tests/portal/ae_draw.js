const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const p = await b.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://127.0.0.1:18188/arrow-escape/?level=1', { waitUntil: 'networkidle0' });
    // exhaustively simulate every exit animation frame for every arrow in levels 1..100 using the real startLevel/draw
    const r = await p.evaluate(() => {
      let frames = 0, fails = [];
      for (let lv = 1; lv <= 100; lv++) {
        level = lv; startLevel(true);
        for (const q of pieces) {
          const ray = rayOf(lvl.W, lvl.H, q.a.cells[q.L - 1], q.a.dir).length;
          const dist = 2 * q.L + ray + 0.5;
          for (let s = 0; s <= dist; s += 0.05) { try { draw(q, s, performance.now()); frames++; } catch (e) { fails.push({ lv, id: q.id, s: +s.toFixed(2), msg: e.message }); break; } }
        }
      }
      return { frames, fails: fails.slice(0, 5), failCount: fails.length };
    });
    console.log(JSON.stringify(r), 'pageerrors:', errs.length);
  } finally { await b.close(); }
})();
