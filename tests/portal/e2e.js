const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const errors = [];
  for (const lv of [1, 6, 18]) {
    const p = await b.newPage();
    p.on('pageerror', e => errors.push(`lv${lv}: ${e.message}`));
    p.on('console', m => { if (m.type() === 'error') errors.push(`lv${lv} console: ${m.text()}`); });
    await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await p.goto(`http://example.dyndns.org:18188/?level=${lv}`, { waitUntil: 'networkidle0' });
    await sleep(600);
    const m = await p.evaluate(() => ({ iw: innerWidth, sw: document.documentElement.scrollWidth, grid: document.querySelector('#grid').getBoundingClientRect().width, footer: document.querySelector('footer').scrollWidth }));
    console.log(`lv${lv}`, JSON.stringify(m));
    await p.screenshot({ path: `m_lv${lv}.png` });
    const path = await p.evaluate(() => solve(clone(state), 3000));
    console.log(`lv${lv} solution steps`, path.length);
    const tap = async i => { const r = await p.evaluate(i => { const e = tubeEls[i].getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; }, i); await p.touchscreen.tap(r[0], r[1]); };
    for (let k = 0; k < path.length; k++) {
      const [a, c] = path[k];
      await p.waitForFunction(() => !busy);
      await tap(a); await sleep(60); await tap(c);
      if (k === 2 && lv !== 1) { await sleep(450); await p.screenshot({ path: `m_lv${lv}_pour.png` }); }
    }
    await p.waitForFunction(() => document.querySelector('#win').classList.contains('show'), { timeout: 15000 });
    console.log(`lv${lv} WIN overlay shown, moves=`, await p.evaluate(() => undoStack.length));
    if (lv === 6) await p.screenshot({ path: `m_lv6_win.png` });
    await p.close();
  }
  console.log('errors:', errors.length ? errors : 'none');
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
