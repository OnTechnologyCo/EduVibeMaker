const puppeteer = require('C:/Users/USER/AppData/Local/Temp/claude/C--Users-USER--goclaw-data-fakechat-workspaces-agent-billionman-ws-direct-a7dbaf4a-182d-4e0a-a82d-44e8abc2228d/a304e09b-523e-5c0d-b6fd-fdcb026fbaf3/scratchpad/node_modules/puppeteer-core');
const OUT = __dirname + '/';
const URL = 'http://127.0.0.1:18188/ludo/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
  const errors = [];
  const mk = async (w, h, mobile) => {
    const page = await browser.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 2 });
    await page.goto(URL, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    return page;
  };
  const overflow = page => page.evaluate(() => {
    const bad = [...document.querySelectorAll('.pnl')].filter(p => !p.classList.contains('off')).some(p => { const r = p.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; });
    const prows = [...document.querySelectorAll('.prow')].map(r => { const ps = [...r.children].map(c => c.getBoundingClientRect()); return ps[0].right <= ps[1].left + 1; });
    return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight, panelOut: bad, noOverlap: prows };
  });
  let page = await mk(390, 844, true);
  await page.screenshot({ path: OUT + 'm-setup.png' });
  await page.tap('#startBtn');
  await sleep(1500);
  await page.screenshot({ path: OUT + 'm-start.png' });
  // CPU panel active (right bottom)
  await page.evaluate(() => {
    const L = window.__ludo, s = L.E.newGame({ count: 4, human: 0, mode: 'cpu' });
    s.tokens = [[5, 22, -1, 52], [3, 30, 56, -1], [8, 44, -1, -1], [0, 12, 56, 53]];
    s.cur = 3; s.phase = 'roll';
    L.load(s);
  });
  await sleep(250);
  await page.screenshot({ path: OUT + 'm-cputurn.png' });
  console.log('390 cpu', await overflow(page));
  // friends 4p
  await page.evaluate(() => {
    const L = window.__ludo, s = L.E.newGame({ count: 4, human: 1, mode: 'friends' });
    s.cur = 2;
    L.load(s);
  });
  await sleep(600);
  await page.screenshot({ path: OUT + 'm-friends4.png' });
  console.log('390 friends', await overflow(page));
  await page.close();
  // small phone
  page = await mk(360, 640, true);
  await page.tap('#startBtn');
  await sleep(300);
  await page.evaluate(() => {
    const L = window.__ludo, s = L.E.newGame({ count: 4, human: 2, mode: 'friends' });
    s.cur = 1; L.load(s);
  });
  await sleep(600);
  await page.screenshot({ path: OUT + 's-friends.png' });
  console.log('360x640', await overflow(page));
  await page.close();
  // cover at 360
  const cp = await browser.newPage();
  await cp.setViewport({ width: 400, height: 240, deviceScaleFactor: 2 });
  await cp.setContent('<body style="margin:0;background:#222"><img src="' + URL + 'cover.svg" width="400" height="240" style="display:block"></body>', { waitUntil: 'load' });
  await cp.screenshot({ path: OUT + 'cover.png' });
  await cp.setViewport({ width: 360, height: 216, deviceScaleFactor: 1 });
  await cp.setContent('<body style="margin:0;background:#222"><img src="' + URL + 'cover.svg" width="360" height="216" style="display:block"></body>', { waitUntil: 'load' });
  await cp.screenshot({ path: OUT + 'cover360.png' });
  console.log(errors);
  await browser.close();
})();
