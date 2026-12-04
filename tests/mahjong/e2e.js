const puppeteer = require('C:/Users/USER/AppData/Local/Temp/claude/C--Users-USER--goclaw-data-fakechat-workspaces-agent-billionman-ws-direct-a7dbaf4a-182d-4e0a-a82d-44e8abc2228d/a304e09b-523e-5c0d-b6fd-fdcb026fbaf3/scratchpad/node_modules/puppeteer-core');
const D = __dirname + '/';
const BASE = 'http://127.0.0.1:18188/mahjong/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  p.on('response', r => { if (r.status() >= 400) errs.push('http ' + r.status() + ' ' + r.url()); });
  p.on('requestfailed', r => errs.push('reqfail ' + r.url()));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.goto(BASE, { waitUntil: 'networkidle0' });
  await p.evaluate(() => localStorage.clear());
  await p.goto(BASE, { waitUntil: 'networkidle0' });
  await sleep(500);

  const info = () => p.evaluate(() => ({
    lvl: document.querySelector('#lvl').textContent, left: +document.querySelector('#left').textContent,
    sel: [...document.querySelectorAll('.tile.sel')].map(e => +e.dataset.i), hint: [...document.querySelectorAll('.tile.hint')].map(e => +e.dataset.i),
    faces: [...document.querySelectorAll('.tile')].map(e => e.dataset.f).join(','), removed: [...document.querySelectorAll('.tile.removed')].map(e => e.dataset.i).join(','),
    sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
  }));
  const pointOf = i => p.evaluate(i => {
    const el = document.querySelector(`.tile[data-i="${i}"]`); const r = el.getBoundingClientRect();
    for (const fy of [0.5, 0.7, 0.3, 0.85, 0.15]) for (const fx of [0.5, 0.7, 0.3, 0.85, 0.15]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy, h = document.elementFromPoint(x, y);
      if (h && h.closest('.tile') === el) return [x, y];
    }
    return null;
  }, i);
  const tap = async i => { const pt = await pointOf(i); if (!pt) throw new Error('no visible point for ' + i); await p.touchscreen.tap(pt[0], pt[1]); await sleep(60); };
  const tiles = () => p.evaluate(() => [...document.querySelectorAll('.tile:not(.removed):not(.fly)')].map(e => ({ i: +e.dataset.i, f: +e.dataset.f, blk: e.classList.contains('blk') })));
  const grp = f => f < 34 ? f : f < 38 ? 34 : 35;
  const shown = sel => p.$eval(sel, e => e.classList.contains('show'));
  const playOut = async (maxIt) => {
    let guard = 0, stuck = 0;
    while (guard++ < maxIt) {
      if (await shown('#win')) break;
      if (await shown('#stuck')) { stuck++; await p.click('#stuckShuffle'); await sleep(500); continue; }
      await p.click('#hint'); await sleep(60);
      const h = (await info()).hint;
      if (h.length !== 2) { await sleep(600); continue; }
      await tap(h[0]); await tap(h[1]);
      await sleep(120);
    }
    await sleep(900);
    return { guard, stuck };
  };

  let s = await info();
  ok(s.lvl === '1' && s.left === 36, 'starts at level 1 with 36 tiles');
  ok(s.sw <= 390 && s.sh <= 844, `no page overflow (${s.sw}x${s.sh})`);
  ok(await p.$eval('a.icon', a => a.getAttribute('href')) === '/', 'home button links to /');

  // blocked tile tap
  const ts = await tiles();
  let blockedT = null;
  for (const t of ts.filter(t => t.blk)) if (await pointOf(t.i)) { blockedT = t; break; }
  await tap(blockedT.i);
  s = await info();
  const shook = await p.$eval(`.tile[data-i="${blockedT.i}"]`, e => e.classList.contains('shake'));
  ok(s.sel.length === 0 && shook && s.left === 36, 'tapping blocked tile does not select, shakes');
  await sleep(400);

  // non-matching pair
  const free = ts.filter(t => !t.blk);
  const A = free[0], B = free.find(t => grp(t.f) !== grp(A.f));
  await tap(A.i); s = await info();
  ok(s.sel.length === 1 && s.sel[0] === A.i, 'tap free tile selects it');
  await tap(B.i); s = await info();
  ok(s.sel.length === 1 && s.sel[0] === B.i && s.left === 36, 'non-matching tap moves selection, nothing removed');
  await tap(B.i); s = await info();
  ok(s.sel.length === 0, 'tapping selected tile deselects');

  // hint
  await p.click('#hint'); await sleep(200); s = await info();
  const hf = s.hint.map(i => ts.find(t => t.i === i));
  ok(s.hint.length === 2 && grp(hf[0].f) === grp(hf[1].f) && !hf[0].blk && !hf[1].blk, 'hint highlights a free matching pair');
  await tap(s.hint[0]); await sleep(250);
  const s2 = await info();
  ok(s2.sel.length === 1 && s2.hint.length === 2, 'selecting a hinted tile keeps the hint glow');
  await p.screenshot({ path: D + 'e2e_hint_selected.png' });
  await tap(s.hint[1]); await sleep(200); s = await info();
  ok(s.left === 34, 'matching hinted pair removes 2 tiles');
  await sleep(500);
  // undo
  await p.click('#undo'); await sleep(400); s = await info();
  ok(s.left === 36 && s.removed === '', 'undo restores the pair');
  for (let k = 0; k < 2; k++) { await p.click('#hint'); await sleep(100); const h = (await info()).hint; await tap(h[0]); await tap(h[1]); await sleep(550); }
  s = await info();
  ok(s.left === 32, 'two more matches -> 32 left');
  const beforeReload = s;
  await sleep(300);
  await p.reload({ waitUntil: 'networkidle0' }); await sleep(500);
  s = await info();
  ok(s.left === 32 && s.faces === beforeReload.faces && s.removed === beforeReload.removed && s.lvl === '1', 'reload restores in-progress board');
  ok(await p.$eval('#undo', e => !e.disabled), 'undo history restored after reload');

  // mute toggle persistence
  await p.click('#mute'); await sleep(100);
  ok(await p.evaluate(() => localStorage.getItem('mj_mute')) === 'true', 'mute persisted');
  await p.click('#mute');
  // dim toggle
  await p.click('#dimBtn'); await sleep(100);
  ok(await p.evaluate(() => localStorage.getItem('mj_dim')) === 'false' && !(await p.$eval('#tiles', e => e.classList.contains('dim'))), 'dim toggle off works + persisted');
  await p.click('#dimBtn'); await sleep(1600);

  // clear level 1 by taps
  let r = await playOut(60);
  ok(await shown('#win'), `level 1 cleared by taps -> complete overlay (iterations ${r.guard}, stuck ${r.stuck})`);
  await p.screenshot({ path: D + 'e2e_win.png' });
  ok(await p.evaluate(() => localStorage.getItem('mj_level')) === '2' && await p.evaluate(() => localStorage.getItem('mj_save')) === null, 'mj_level=2 saved and board save cleared');
  await p.click('#next'); await sleep(600); s = await info();
  ok(s.lvl === '2' && s.left === 46, 'next level loads level 2 (46 tiles)');

  // shuffle
  const facesBefore = s.faces.split(',').map(Number);
  await p.click('#shuffle'); await sleep(900); s = await info();
  const facesAfter = s.faces.split(',').map(Number);
  const ms = a => a.map(grp).sort((x, y) => x - y).join();
  ok(ms(facesBefore) === ms(facesAfter) && s.faces !== facesBefore.join(','), 'shuffle keeps tile groups multiset, changes arrangement');
  ok(await p.$eval('#shufBadge', e => e.textContent) === '2', 'shuffle count decremented');
  await p.click('#undo'); await sleep(300); s = await info();
  ok(s.faces === facesBefore.join(','), 'undo reverts a shuffle');
  await p.click('#shuffle'); await sleep(900);
  r = await playOut(80);
  ok(await shown('#win'), `level 2 (after shuffle) cleared via hints (stuck ${r.stuck})`);

  // stuck detection via crafted save
  await p.evaluate(() => {
    localStorage.setItem('mj_level', '1');
    const faces = Array.from({ length: 36 }, (_, i) => i < 34 ? i : (i === 34 ? 34 : 38));
    localStorage.setItem('mj_save', JSON.stringify({ lv: 1, n: 36, faces, rem: '0'.repeat(36), undo: [], sh: 1, t: 5 }));
  });
  await p.goto(BASE, { waitUntil: 'networkidle0' }); await sleep(600);
  ok(await shown('#stuck'), 'no-moves overlay appears with shuffle offer');
  ok(await p.$eval('#stuckShuffle', e => !e.disabled && e.textContent.includes('1')), 'stuck overlay shuffle button shows remaining count');
  await p.screenshot({ path: D + 'e2e_stuck.png' });

  // biggest level on mobile: hint + a few matches work, timing of hint
  await p.goto(BASE + '?level=13', { waitUntil: 'networkidle0' }); await sleep(500);
  s = await info();
  ok(s.left === 144, 'level 13 turtle has 144 tiles');
  const t0 = Date.now(); await p.click('#hint'); const hintMs = Date.now() - t0; await sleep(100);
  const hh = (await info()).hint;
  ok(hh.length === 2, `hint works on 144-tile board (${hintMs}ms)`);
  await tap(hh[0]); await sleep(200);
  await p.screenshot({ path: D + 'e2e_lv13_hint.png' });
  await tap(hh[1]); await sleep(600);
  ok((await info()).left === 142, 'match on big board');

  // desktop
  const d = await ctx.newPage();
  d.on('pageerror', e => errs.push('pageerror ' + e.message));
  d.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  await d.setViewport({ width: 1280, height: 800 });
  await d.goto(BASE + '?level=13', { waitUntil: 'networkidle0' }); await sleep(400);
  const dv = await d.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }));
  ok(dv.sw <= 1280 && dv.sh <= 800, 'desktop no overflow');
  ok(errs.length === 0, 'no page/console errors: ' + JSON.stringify(errs));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'E2E ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
