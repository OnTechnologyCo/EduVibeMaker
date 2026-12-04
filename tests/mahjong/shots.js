const puppeteer = require('C:/Users/USER/AppData/Local/Temp/claude/C--Users-USER--goclaw-data-fakechat-workspaces-agent-billionman-ws-direct-a7dbaf4a-182d-4e0a-a82d-44e8abc2228d/a304e09b-523e-5c0d-b6fd-fdcb026fbaf3/scratchpad/node_modules/puppeteer-core');
const D = __dirname + '/';
const BASE = 'http://127.0.0.1:18188/mahjong/';
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const mk = async (vp) => { const p = await b.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); }); await p.setViewport(vp); return p; };
  const mob = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  const desk = { width: 1280, height: 800 };
  // cover
  const c = await mk({ width: 400, height: 240, deviceScaleFactor: 2 });
  await c.goto(BASE + 'cover.svg'); await c.screenshot({ path: D + 'cover.png' });
  const hub = await mk({ width: 360, height: 216, deviceScaleFactor: 2 });
  await hub.setContent(`<body style="margin:0"><img src="${BASE}cover.svg" style="width:360px;height:216px;display:block"></body>`); await new Promise(r => setTimeout(r, 500)); await hub.screenshot({ path: D + 'cover_img360.png' });
  for (const [lv, tag] of (process.argv[2] || '1,13,7,4').split(',').map(v => [v, v])) {
    const p = await mk(mob);
    await p.goto(BASE + '?level=' + lv, { waitUntil: 'networkidle0' });
    await p.evaluate(() => localStorage.removeItem('mj_save'));
    await p.goto(BASE + '?level=' + lv, { waitUntil: 'networkidle0' });
    await new Promise(r => setTimeout(r, 600));
    await p.screenshot({ path: D + `m_lv${tag}.png` });
    const ov = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight, tiles: (() => { const r = document.querySelector('#tiles'); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; document.querySelectorAll('.tile').forEach(t => { const q = t.getBoundingClientRect(); x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom); }); const bd = document.querySelector('#board').getBoundingClientRect(); return { x0, y0, x1, y1, board: [bd.left, bd.top, bd.right, bd.bottom], fw: getComputedStyle(r).getPropertyValue('--fw') }; })() }));
    console.log('mobile lv', lv, JSON.stringify(ov));
    if (lv === '13') {
      const d = await mk(desk);
      await d.goto(BASE + '?level=' + lv, { waitUntil: 'networkidle0' });
      await new Promise(r => setTimeout(r, 600));
      await d.screenshot({ path: D + `d_lv${tag}.png` });
    }
  }
  console.log('errors', errs);
  await b.close();
})();
