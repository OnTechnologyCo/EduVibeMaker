const puppeteer = require('C:/Users/USER/AppData/Local/Temp/claude/C--Users-USER--goclaw-data-fakechat-workspaces-agent-billionman-ws-direct-a7dbaf4a-182d-4e0a-a82d-44e8abc2228d/a304e09b-523e-5c0d-b6fd-fdcb026fbaf3/scratchpad/node_modules/puppeteer-core');
const assert = require('assert');
const OUT = __dirname + '/';
const BASE = 'http://127.0.0.1:18188/ludo/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
function watch(page, tag) {
  page.on('pageerror', e => errors.push(`[${tag}] pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`[${tag}] console: ${m.text()}`); });
}
async function waitFor(page, fn, timeout = 20000, arg) {
  await page.waitForFunction(fn, { timeout, polling: 50 }, arg);
}
(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
  try {
    // ---------- (a) full CPU games, fast ----------
    {
      const page = await browser.newPage();
      watch(page, 'sim');
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
      await page.goto(BASE + '?fast=1&auto=1', { waitUntil: 'load' });
      const N = 6;
      for (let g = 1; g <= N; g++) {
        const t0 = Date.now();
        let lastTurns = -1, stale = 0;
        for (;;) {
          const info = await page.evaluate(() => ({ r: window.__ludoResult, turns: window.__ludo.state().turns, phase: window.__ludo.state().phase }));
          if (info.r && info.r.games >= g) {
            const st = await page.evaluate(() => window.__ludo.state());
            assert.ok(st.winner >= 0 && st.tokens[st.winner].every(p => p === 56), 'winner has all home');
            console.log(`game ${g}: players=${st.players.length} winner=${st.winner} turns=${st.turns} ${(Date.now() - t0)}ms`);
            break;
          }
          if (info.turns === lastTurns) { if (++stale > 60) throw new Error('stuck state: ' + JSON.stringify(info)); } else stale = 0;
          lastTurns = info.turns;
          if (Date.now() - t0 > 120000) throw new Error('game timeout');
          await sleep(100);
        }
        await sleep(50);
        const winShown = await page.evaluate(() => document.querySelector('#win').classList.contains('show'));
        assert.ok(winShown, 'win overlay shown');
        if (g < N) await page.evaluate(g => window.__ludo.start({ mode: 'auto', count: g % 2 ? 2 : 4, human: g % 4 }), g);
      }
      await page.close();
    }

    // ---------- (b) real UI: tap die, tap highlighted token ----------
    const page = await browser.newPage();
    watch(page, 'ui');
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await page.goto(BASE, { waitUntil: 'networkidle0' });
    await page.evaluate(() => { localStorage.clear(); });
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.ok(await page.evaluate(() => document.querySelector('#setup').classList.contains('show')), 'setup shown on first visit');
    // start with defaults
    await page.tap('#startBtn');
    await sleep(1400);
    let st = await page.evaluate(() => window.__ludo.state());
    assert.strictEqual(st.players.length, 4); assert.ok(st.players[0].human);
    // first roll forced 6 -> single unique move -> auto-move out
    await page.evaluate(() => window.__ludo.setDice([6, 2]));
    const dieBox = async () => { const b = await (await page.$('.die')).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    let [dx, dy] = await dieBox();
    await page.touchscreen.tap(dx, dy);
    await waitFor(page, () => window.__ludo.state().tokens[window.__ludo.state().players[0].c].some(p => p === 0) && window.__ludo.state().phase === 'roll' && !window.__ludo.isBusy(), 8000);
    console.log('UI: roll 6 brought token out (auto-move)');
    // extra roll (same player) -> 2 -> the token moves 2 (only legal)
    [dx, dy] = await dieBox();
    await page.touchscreen.tap(dx, dy);
    await waitFor(page, () => { const s = window.__ludo.state(); return s.tokens[s.players[0].c].includes(2); }, 8000);
    console.log('UI: extra roll after 6 worked, token at 2');

    // set up a position with choices
    await page.evaluate(() => {
      const L = window.__ludo, s = L.E.newGame({ count: 4, human: 0, mode: 'cpu' });
      s.tokens = [[5, 20, -1, -1], [3, 30, 56, -1], [9, 44, -1, -1], [1, 12, 56, 53]];
      L.load(s); L.setDice([4]);
    });
    await sleep(400);
    [dx, dy] = await dieBox();
    await page.touchscreen.tap(dx, dy);
    await waitFor(page, () => !!window.__ludo.picking(), 5000);
    const mvCount = await page.$$eval('.tok.mv', a => a.length);
    assert.strictEqual(mvCount, 2, 'two highlighted tokens');
    await sleep(700);
    await page.screenshot({ path: OUT + 'm-mid.png' });
    // tap highlighted token #1 (pos 20)
    const target = await page.evaluate(() => {
      const els = [...document.querySelectorAll('.tok.mv')];
      const s = window.__ludo.state();
      const el = els.find(e => s.tokens[e._c][e._t] === 20);
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height * 0.45];
    });
    await page.touchscreen.tap(target[0], target[1]);
    await waitFor(page, () => window.__ludo.state().tokens[0][1] === 24, 5000);
    console.log('UI: tapped highlighted token, moved 20 -> 24');
    await sleep(300);
    assert.strictEqual(await page.evaluate(() => window.__ludo.state().tokens[0][0]), 5, 'other token untouched');
    // CPU turns proceed
    await waitFor(page, () => window.__ludo.state().cur !== 0, 8000);
    await waitFor(page, () => window.__ludo.state().turns >= 3, 20000);
    console.log('UI: CPU turns proceed');
    await page.screenshot({ path: OUT + 'm-cpu.png' });

    // ---------- (c) reload resumes ----------
    await waitFor(page, () => window.__ludo.state().cur === 0 && window.__ludo.state().phase === 'roll' && !window.__ludo.isBusy(), 30000);
    const savedRaw = await page.evaluate(() => localStorage.getItem('ludo_game'));
    const saved = JSON.parse(savedRaw);
    await page.reload({ waitUntil: 'load' });
    await sleep(150);
    const resumed = await page.evaluate(() => window.__ludo.state());
    assert.deepStrictEqual(resumed.tokens, saved.tokens, 'tokens restored');
    assert.strictEqual(resumed.cur, saved.cur); assert.strictEqual(resumed.phase, saved.phase);
    assert.ok(!(await page.evaluate(() => document.querySelector('#setup').classList.contains('show'))), 'no setup on resume');
    console.log('reload: resumed identical state, turns=' + resumed.turns);
    await sleep(800);
    await page.screenshot({ path: OUT + 'm-resume.png' });

    // ---------- win overlay via real taps ----------
    await page.evaluate(() => {
      const L = window.__ludo, s = L.E.newGame({ count: 4, human: 0, mode: 'cpu' });
      s.tokens = [[56, 56, 56, 53], [20, 30, 56, -1], [9, 44, 56, -1], [1, 12, 56, 50]];
      L.load(s); L.setDice([3]);
    });
    const winsBefore = await page.evaluate(() => +localStorage.getItem('ludo_wins') || 0);
    await sleep(300);
    [dx, dy] = await dieBox();
    await page.touchscreen.tap(dx, dy);
    await waitFor(page, () => document.querySelector('#win').classList.contains('show'), 8000);
    await sleep(900);
    await page.screenshot({ path: OUT + 'm-win.png' });
    const winsAfter = await page.evaluate(() => +localStorage.getItem('ludo_wins'));
    assert.strictEqual(winsAfter, winsBefore + 1, 'win counted');
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('ludo_game')), null, 'save cleared');
    console.log('win overlay shown, ludo_wins=' + winsAfter);
    // again button -> new game
    await page.tap('#againBtn');
    await sleep(700);
    st = await page.evaluate(() => window.__ludo.state());
    assert.ok(st.tokens.every(a => a.every(p => p === -1)) && st.phase === 'roll', 'restart works');
    // menu -> setup, 2 players friends
    await page.tap('#newBtn');
    await sleep(500);
    assert.ok(await page.evaluate(() => !document.querySelector('#resumeBtn').classList.contains('hide')), 'resume visible');
    await page.tap('#optMode button[data-v="friends"]');
    await page.tap('#optCount button[data-v="2"]');
    await page.tap('#optColor button[data-c="2"]');
    await sleep(300);
    await page.screenshot({ path: OUT + 'm-setup2.png' });
    await page.tap('#startBtn');
    await sleep(900);
    st = await page.evaluate(() => window.__ludo.state());
    assert.deepStrictEqual(st.players.map(p => [p.c, p.human]), [[2, true], [0, true]], 'friends 2p');
    await page.screenshot({ path: OUT + 'm-friends.png' });
    // mute toggle persisted
    await page.tap('#mute');
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('ludo_mute')), 'true');
    // overflow check
    const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }));
    assert.ok(dims.sw <= 390 && dims.sh <= 844, 'no overflow ' + JSON.stringify(dims));
    await page.tap('#mute');

    // desktop
    const dp = await browser.newPage();
    watch(dp, 'desktop');
    await dp.setViewport({ width: 1280, height: 800 });
    await dp.goto(BASE, { waitUntil: 'networkidle0' });
    await dp.evaluate(() => {
      const L = window.__ludo, s = L.E.newGame({ count: 4, human: 3, mode: 'cpu' });
      s.tokens = [[5, 22, -1, 52], [3, 30, 56, -1], [8, 44, -1, -1], [0, 12, 56, 53]];
      s.phase = 'move'; s.dice = 3; s.cur = 0;
      L.load(s);
    });
    await sleep(900);
    await dp.screenshot({ path: OUT + 'd-mid.png' });
    const dd = await dp.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }));
    assert.ok(dd.sw <= 1280 && dd.sh <= 800, 'desktop no overflow');
    // cover (favicon 404 on raw svg navigation is expected, so no error watcher here)
    const cp = await browser.newPage();
    await cp.setViewport({ width: 400, height: 240, deviceScaleFactor: 2 });
    const resp = await cp.goto(BASE + 'cover.svg', { waitUntil: 'load' });
    assert.strictEqual(resp.status(), 200, 'cover served');
    await cp.screenshot({ path: OUT + 'cover.png' });
    await cp.goto('about:blank');
    await cp.setViewport({ width: 360, height: 216, deviceScaleFactor: 1 });
    await cp.setContent('<body style="margin:0;background:#222"><img src="' + BASE + 'cover.svg" width="360" height="216"></body>', { waitUntil: 'load' });
    await cp.screenshot({ path: OUT + 'cover360.png' });
  } finally {
    await browser.close();
  }
  console.log('errors:', errors.length ? errors : 'none');
  if (errors.length) process.exit(1);
  console.log('ALL E2E PASSED');
})().catch(e => { console.error('FAIL', e); console.log(errors); process.exit(1); });
