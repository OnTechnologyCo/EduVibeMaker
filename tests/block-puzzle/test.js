const puppeteer = require('C:/Users/USER/AppData/Local/Temp/claude/C--Users-USER--goclaw-data-fakechat-workspaces-agent-billionman-ws-direct-a7dbaf4a-182d-4e0a-a82d-44e8abc2228d/a304e09b-523e-5c0d-b6fd-fdcb026fbaf3/scratchpad/node_modules/puppeteer-core');
const fs = require('fs');
const URL = 'http://127.0.0.1:18188/block-puzzle/';
const SH = __dirname + '/shots/';
fs.mkdirSync(SH, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };

(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.createBrowserContext();
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await sleep(1200);
  await page.screenshot({ path: SH + 'm_start.png' });

  const dims = await page.evaluate(() => {
    const g = __bp.geom(2);
    const cv = document.querySelector('#cv').getBoundingClientRect();
    return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight, cvBottom: cv.bottom, boardRight: g.bx + g.cell * 8, trayCenterY: g.start[1], cell: g.cell, st: __bp.state() };
  });
  console.log(JSON.stringify({ ...dims, st: undefined }));
  ok(dims.sw <= dims.iw && dims.sh <= dims.ih, 'no page overflow at 390x844');
  ok(dims.boardRight <= dims.iw && dims.cvBottom <= dims.ih, 'board and canvas inside viewport');
  ok(dims.st.tray.filter(Boolean).length === 3 && dims.st.score === 0, 'fresh game has 3 tray pieces and score 0');

  async function drag(slot, gx, gy, { shot, mouse, off = [0, 0] } = {}) {
    const g = await page.evaluate((s, x, y, m) => __bp.geom(s, x, y, m), slot, gx, gy, !!mouse);
    const [sx, sy] = g.start; const ex = g.end[0] + off[0] * g.cell, ey = g.end[1] + off[1] * g.cell;
    const steps = 12;
    if (mouse) { await page.mouse.move(sx, sy); await page.mouse.down(); }
    else await page.touchscreen.touchStart(sx, sy);
    for (let k = 1; k <= steps; k++) {
      const x = sx + (ex - sx) * k / steps, y = sy + (ey - sy) * k / steps;
      if (mouse) await page.mouse.move(x, y); else await page.touchscreen.touchMove(x, y);
      await sleep(16);
    }
    await sleep(160);
    if (shot) await page.screenshot({ path: SH + shot });
    if (mouse) await page.mouse.up(); else await page.touchscreen.touchEnd();
  }
  const state = () => page.evaluate(() => __bp.state());

  // 1) seeded line clear via touch drag
  const K = { h3: '0.0_1.0_2.0', one: '0.0', sq2: '0.0_1.0_0.1_1.1' };
  const seed = Array(64).fill(-1);
  for (let x = 3; x < 8; x++) seed[7 * 8 + x] = x % 7;
  for (let y = 0; y < 7; y++) if (y !== 4) seed[y * 8 + 0] = 5;
  seed[3 * 8 + 5] = 2; seed[2 * 8 + 5] = 1; seed[5 * 8 + 6] = 6; seed[6 * 8 + 3] = 4; seed[6 * 8 + 4] = 4;
  await page.evaluate((b, t) => __bp.set(b, t, 0), seed, [K.h3, K.one, K.sq2]);
  await sleep(300);
  await drag(0, 0, 7, { shot: 'm_drag_preview.png', off: [0.3, 0.3] });
  await sleep(150);
  await page.screenshot({ path: SH + 'm_line_clear.png' });
  let st = await state();
  ok(st.board.slice(56).every(v => v < 0), 'row 7 cleared after dropping 3-line with touch drag');
  ok(st.score > 3, 'score increased after clear: ' + st.score);
  ok(st.tray[0] === null && st.tray[1] && st.tray[2], 'used piece removed from tray');
  const s1 = st.score;
  await sleep(700);
  await drag(1, 0, 4, { mouse: true });
  await sleep(200);
  st = await state();
  ok(st.board[4 * 8] >= 0 && st.score === s1 + 1, 'mouse drag places single, +1 point');
  const before = st;
  await drag(2, 0, 0);
  await sleep(300);
  st = await state();
  ok(st.tray[2] && st.score === before.score, 'invalid drop (occupied cells) returns piece to tray');

  // 2) combo + all clear
  const cb = Array(64).fill(-1);
  for (let x = 1; x < 8; x++) { cb[0 * 8 + x] = 1; cb[1 * 8 + x] = 2; }
  await page.evaluate((b, t) => __bp.set(b, t, 100), cb, [K.one, K.one, K.h3]);
  await sleep(200);
  await drag(0, 0, 0); await sleep(250);
  await drag(1, 0, 1); await sleep(120);
  await page.screenshot({ path: SH + 'm_combo.png' });
  st = await state();
  ok(st.combo === 2, 'combo counter reached 2 after consecutive clears (got ' + st.combo + ')');
  ok(st.score >= 100 + 1 + 80 + 1 + 160 + 300, 'combo multiplier + all-clear bonus applied: ' + st.score);
  await sleep(1500);

  // 3) real play with drags
  let moves = 0, lastScore = st.score, cleared = 0;
  for (let k = 0; k < 30; k++) {
    const target = await page.evaluate(() => {
      const s = __bp.state();
      if (s.gameOver) return null;
      let best = null;
      for (let i = 0; i < 3; i++) {
        const t = s.tray[i]; if (!t || !t.fits) continue;
        const cells = t.key.split('_').map(p => p.split('.').map(Number));
        const w = Math.max(...cells.map(c => c[0])) + 1, h = Math.max(...cells.map(c => c[1])) + 1;
        for (let y = 0; y <= 8 - h; y++) for (let x = 0; x <= 8 - w; x++) {
          if (!cells.every(([cx, cy]) => s.board[(y + cy) * 8 + x + cx] < 0)) continue;
          const nb = s.board.slice(); cells.forEach(([cx, cy]) => nb[(y + cy) * 8 + x + cx] = 0);
          let lines = 0; for (let a = 0; a < 8; a++) { let r = 1, c = 1; for (let b = 0; b < 8; b++) { if (nb[a * 8 + b] < 0) r = 0; if (nb[b * 8 + a] < 0) c = 0; } lines += r + c; }
          const sc = lines * 100 + y + (x === 0 || x + w === 8 ? 3 : 0);
          if (!best || sc > best.sc) best = { i, x, y, sc };
        }
      }
      return best;
    });
    if (!target) break;
    const pre = (await state()).board.filter(v => v >= 0).length;
    await drag(target.i, target.x, target.y, { mouse: k % 3 === 2 });
    await sleep(110);
    const s2 = await state();
    if (s2.score <= lastScore) { ok(false, 'move ' + k + ' did not increase score ' + JSON.stringify(target)); break; }
    if (s2.board.filter(v => v >= 0).length < pre) { cleared++; if (cleared === 2) await page.screenshot({ path: SH + 'm_play_clear.png' }); }
    lastScore = s2.score; moves++;
    if (k === 8) await page.screenshot({ path: SH + 'm_midgame.png' });
    await sleep(300);
  }
  ok(moves >= 10, `real play made ${moves} successful drag placements (${cleared} with clears), score ${lastScore}`);

  // 4) persistence
  await sleep(900);
  const snap = await state();
  if (!snap.gameOver) {
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(700);
    const after = await state();
    ok(JSON.stringify(after.board) === JSON.stringify(snap.board) && after.score === snap.score && JSON.stringify(after.tray.map(t => t && t.key)) === JSON.stringify(snap.tray.map(t => t && t.key)), 'reload resumes board, tray and score');
    ok(after.best === snap.best && after.best >= after.score, 'best score persisted: ' + after.best);
  } else console.log('(skipped reload-resume: game ended during random play)');

  // 5) game over via a real drag
  const go = Array(64).fill(3);
  for (let i = 0; i < 8; i++) go[i * 8 + i] = (i % 2 ? 4 : -1) , go[i * 8 + i] = -1;
  go[0 * 8 + 1] = -1;
  for (let i = 0; i < 64; i++) if (go[i] >= 0) go[i] = (i * 5 + (i >> 3)) % 7;
  await page.evaluate((b, t) => __bp.set(b, t, 50), go, [K.one, K.sq2, null]);
  await sleep(300);
  st = await state();
  ok(!st.gameOver, 'not game over while a piece still fits');
  await drag(0, 1, 0);
  await page.waitForFunction(() => document.querySelector('#over').classList.contains('show'), { timeout: 5000 });
  await sleep(600);
  await page.screenshot({ path: SH + 'm_gameover.png' });
  const goInfo = await page.evaluate(() => ({ st: __bp.state(), save: localStorage.getItem('bp_save'), best: localStorage.getItem('bp_best'), txt: document.querySelector('#over').innerText }));
  ok(goInfo.st.gameOver && goInfo.save === null, 'game over triggered and in-progress save removed');
  ok(typeof JSON.parse(goInfo.best) === 'number' && JSON.parse(goInfo.best) === goInfo.st.best, 'bp_best stored as plain number: ' + goInfo.best);
  ok(/다시하기/.test(goInfo.txt) && /최고/.test(goInfo.txt), 'overlay shows score/best/다시하기');
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(600);
  st = await state();
  ok(!st.gameOver && st.score === 0 && st.tray.filter(Boolean).length === 3, 'reload after game over starts a fresh game');
  // game over again then tap 다시하기
  await page.evaluate((b, t) => __bp.set(b, t, 70), go, [K.one, K.sq2, null]);
  await sleep(200);
  await drag(0, 1, 0);
  await page.waitForFunction(() => document.querySelector('#over').classList.contains('show'), { timeout: 5000 });
  await sleep(500);
  const btn = await page.$eval('#again', e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await page.touchscreen.tap(btn[0], btn[1]);
  await sleep(600);
  st = await page.evaluate(() => ({ s: __bp.state(), shown: document.querySelector('#over').classList.contains('show') }));
  ok(!st.shown && !st.s.gameOver && st.s.score === 0 && st.s.board.every(v => v < 0) && st.s.tray.filter(Boolean).length === 3, '다시하기 starts a fresh game');

  // 6) mute persistence / home link
  const mb = await page.$eval('#mute', e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await page.touchscreen.tap(mb[0], mb[1]);
  await sleep(100);
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
  const mute = await page.evaluate(() => ({ ls: localStorage.getItem('bp_mute'), icon: document.querySelector('#mute').innerHTML.includes('m22 9') }));
  ok(mute.ls === 'true' && mute.icon, 'mute state persisted across reload');
  ok((await page.$eval('header a.icon', e => e.getAttribute('href'))) === '/', 'home button links to /');

  // 7) desktop + resize
  const dp = await ctx.newPage();
  dp.on('pageerror', e => errors.push('desktop pageerror: ' + e.message));
  dp.on('console', m => { if (m.type() === 'error') errors.push('desktop console: ' + m.text()); });
  await dp.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await dp.goto(URL, { waitUntil: 'networkidle0' });
  await sleep(900);
  await dp.screenshot({ path: SH + 'd_start.png' });
  const dd = await dp.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }));
  ok(dd.sw <= 1280 && dd.sh <= 800, 'no overflow on desktop');
  await dp.setViewport({ width: 360, height: 640, deviceScaleFactor: 1 });
  await sleep(400);
  await dp.screenshot({ path: SH + 's_small.png' });
  const sm = await dp.evaluate(() => { const g = __bp.geom(0); return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, trayY: g.start[1], cell: g.cell }; });
  ok(sm.sw <= 360 && sm.sh <= 640 && sm.trayY < 640, 'resize to 360x640 fits: ' + JSON.stringify(sm));

  // 8) cover
  const cp = await ctx.newPage();
  await cp.setViewport({ width: 380, height: 360, deviceScaleFactor: 2 });
  await cp.setContent(`<body style="margin:0;background:#222;padding:10px"><img src="http://127.0.0.1:18188/block-puzzle/cover.svg" style="width:360px;display:block;border-radius:12px"><img src="http://127.0.0.1:18188/block-puzzle/cover.svg" style="width:200px;display:block;margin-top:10px;border-radius:8px"></body>`);
  await sleep(700);
  await cp.screenshot({ path: SH + 'cover.png' });

  ok(errors.length === 0, 'no page/console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
