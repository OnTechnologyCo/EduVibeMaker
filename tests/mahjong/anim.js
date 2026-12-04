const puppeteer = require('C:/Users/USER/AppData/Local/Temp/claude/C--Users-USER--goclaw-data-fakechat-workspaces-agent-billionman-ws-direct-a7dbaf4a-182d-4e0a-a82d-44e8abc2228d/a304e09b-523e-5c0d-b6fd-fdcb026fbaf3/scratchpad/node_modules/puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.goto('http://127.0.0.1:18188/mahjong/?level=5', { waitUntil: 'networkidle0' }); await sleep(400);
  await p.click('#hint'); await sleep(100);
  const h = await p.$$eval('.tile.hint', es => es.map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }));
  await p.touchscreen.tap(...h[0]); await sleep(50); await p.touchscreen.tap(...h[1]); await sleep(260);
  await p.screenshot({ path: __dirname + '/m_lv5_matchfx.png' });
  const d = await ctx.newPage(); await d.setViewport({ width: 1280, height: 800 });
  await d.goto('http://127.0.0.1:18188/mahjong/?level=4', { waitUntil: 'networkidle0' }); await sleep(400);
  await d.screenshot({ path: __dirname + '/d_lv4.png' });
  await b.close();
})();
