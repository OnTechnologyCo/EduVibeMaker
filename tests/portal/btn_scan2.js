const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    for (const [g, labels] of [['survivor', ['게임 목록으로', '소리 켜기/끄기']], ['ludo', ['게임 목록']]]) {
      const p = await b.newPage();
      await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
      await p.goto(`http://127.0.0.1:18188/${g}/`, { waitUntil: 'networkidle0' });
      await sleep(2500);
      const r = await p.evaluate(labels => labels.map(l => {
        const el = [...document.querySelectorAll('button,a')].find(e => (e.getAttribute('aria-label') || e.textContent.trim()).startsWith(l));
        const rc = el.getBoundingClientRect(); const h = document.elementFromPoint(rc.left + rc.width / 2, rc.top + rc.height / 2);
        const anc = []; let a = h; while (a && anc.length < 5) { anc.push(a.tagName + (a.id ? '#' + a.id : '') + (a.getAttribute && a.getAttribute('class') ? '.' + a.getAttribute('class').split(' ')[0] : '')); a = a.parentElement; }
        return { l, el: el.outerHTML.slice(0, 120), hitChain: anc.join(' < '), elZ: getComputedStyle(el).zIndex };
      }), labels);
      console.log(g, JSON.stringify(r, null, 1));
      await p.screenshot({ path: `scan_${g}.png` });
      await p.close();
    }
  } finally { await b.close(); }
})();
