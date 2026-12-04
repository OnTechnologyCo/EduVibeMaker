const puppeteer = require('C:/Users/USER/AppData/Local/Temp/claude/C--Users-USER--goclaw-data-fakechat-workspaces-agent-billionman-ws-direct-a7dbaf4a-182d-4e0a-a82d-44e8abc2228d/a304e09b-523e-5c0d-b6fd-fdcb026fbaf3/scratchpad/node_modules/puppeteer-core');
const OUT = __dirname + '/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.goto('http://127.0.0.1:18188/ludo/', { waitUntil: 'networkidle0' });
  await page.evaluate(() => {
    const L = window.__ludo, s = L.E.newGame({ count: 4, human: 0, mode: 'cpu' });
    // red at 18 -> +5 = 23 (abs 23); green at abs 23 => green rel 10
    s.tokens = [[18, -1, -1, -1], [10, 2, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]];
    L.load(s); L.setDice([5]);
  });
  await sleep(300);
  const b = await (await page.$('.die')).boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await sleep(1350);
  await page.screenshot({ path: OUT + 'a-hop.png' });
  await sleep(330);
  await page.screenshot({ path: OUT + 'a-capture.png' });
  await sleep(1200);
  await page.screenshot({ path: OUT + 'a-after.png' });
  console.log(await page.evaluate(() => JSON.stringify(window.__ludo.state().tokens)), errors);
  await browser.close();
})();
