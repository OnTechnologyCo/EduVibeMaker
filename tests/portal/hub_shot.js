const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const p = await b.newPage();
    await p.setViewport({ width: 1280, height: 720 });
    await p.goto('http://127.0.0.1:18188/', { waitUntil: 'networkidle0' });
    await new Promise(r => setTimeout(r, 800));
    await p.screenshot({ path: 'C:/Users/USER/AppData/Local/BillionArcade/manual/hub.png' });
  } finally { await b.close(); }
})();
