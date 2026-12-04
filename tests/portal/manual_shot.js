const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const p = await b.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.on('requestfailed', r => errs.push('fail ' + r.url()));
    await p.setViewport({ width: 1280, height: 900 });
    await p.goto('file:///C:/Users/USER/AppData/Local/BillionArcade/MANUAL.html', { waitUntil: 'load' });
    const info = await p.evaluate(() => ({ path: document.getElementById('installPath').textContent, prompt: document.querySelector('pre.prompt code').textContent.split('\n')[0], imgsBroken: [...document.images].filter(i => !i.naturalWidth).map(i => i.src), sw: document.documentElement.scrollWidth }));
    console.log(JSON.stringify(info));
    await p.screenshot({ path: 'manual_top.png' });
    await p.evaluate(() => document.getElementById('ai').scrollIntoView());
    await new Promise(r => setTimeout(r, 300));
    await p.screenshot({ path: 'manual_ai.png' });
    await p.setViewport({ width: 390, height: 844, isMobile: true });
    await p.goto('file:///C:/Users/USER/AppData/Local/BillionArcade/MANUAL.html#ai', { waitUntil: 'load' });
    console.log('mobile overflow:', await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));
    await p.screenshot({ path: 'manual_mobile.png' });
    console.log('errors', JSON.stringify(errs));
  } finally { await b.close(); }
})();
