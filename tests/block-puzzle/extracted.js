
const N = 8;
const PAL = ['#f0434f', '#ff8b21', '#ffc81f', '#3fcf5b', '#23c2e8', '#4273f2', '#a653ec', '#737ea3'];
const GRAY = 7;
const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = n => Math.floor(Math.random() * n);
const easeOutBack = t => { const c = 1.9; t -= 1; return 1 + (c + 1) * t * t * t + c * t * t; };
const easeOut = t => 1 - (1 - t) * (1 - t) * (1 - t);

// ---------- shapes ----------
function parseRows(rows) { const c = []; rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') c.push([x, y]); })); return c; }
function norm(cells) {
  const mx = Math.min(...cells.map(c => c[0])), my = Math.min(...cells.map(c => c[1]));
  return cells.map(([x, y]) => [x - mx, y - my]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}
const rotCells = cells => norm(cells.map(([x, y]) => [-y, x]));
const mirCells = cells => norm(cells.map(([x, y]) => [-x, y]));
const cellsKey = cells => cells.map(c => c.join('.')).join('_');
function variants(rows, mirror) {
  const base = norm(parseRows(rows)), out = new Map();
  for (const s of mirror ? [base, mirCells(base)] : [base]) {
    let c = s;
    for (let i = 0; i < 4; i++) { out.set(cellsKey(c), c); c = rotCells(c); }
  }
  return [...out.values()];
}
// [pattern, mirror, total weight]
const GROUPS = [
  [['#'], false, 2],
  [['##'], false, 4.5],
  [['###'], false, 5],
  [['####'], false, 3.4],
  [['#####'], false, 2.2],
  [['##', '##'], false, 4.2],
  [['###', '###', '###'], false, 1.6],
  [['###', '###'], false, 2.4],
  [['##', '#.'], false, 4],
  [['#.', '#.', '##'], true, 5],
  [['###', '#..', '#..'], false, 2.4],
  [['###', '.#.'], false, 3.2],
  [['.##', '##.'], true, 2.6],
];
const SHAPES = [], SHAPE_BY_KEY = new Map();
for (const [rows, mirror, w] of GROUPS) {
  const vs = variants(rows, mirror);
  for (const cells of vs) {
    const s = { cells, key: cellsKey(cells), n: cells.length, w: Math.max(...cells.map(c => c[0])) + 1, h: Math.max(...cells.map(c => c[1])) + 1, weight: w / vs.length };
    SHAPES.push(s); SHAPE_BY_KEY.set(s.key, s);
  }
}

// ---------- board logic ----------
function fits(bd, s, x, y) {
  if (x < 0 || y < 0 || x + s.w > N || y + s.h > N) return false;
  for (const [cx, cy] of s.cells) if (bd[(y + cy) * N + x + cx] >= 0) return false;
  return true;
}
function fitsAnywhere(bd, s) {
  for (let y = 0; y <= N - s.h; y++) for (let x = 0; x <= N - s.w; x++) if (fits(bd, s, x, y)) return true;
  return false;
}
function putPiece(bd, s, x, y, color) { for (const [cx, cy] of s.cells) bd[(y + cy) * N + x + cx] = color; }
function findLines(bd) {
  const rows = [], cols = [];
  for (let i = 0; i < N; i++) {
    let r = true, c = true;
    for (let j = 0; j < N; j++) { if (bd[i * N + j] < 0) r = false; if (bd[j * N + i] < 0) c = false; }
    if (r) rows.push(i);
    if (c) cols.push(i);
  }
  return { rows, cols };
}
function lineCells(rows, cols) {
  const set = new Set();
  for (const r of rows) for (let j = 0; j < N; j++) set.add(r * N + j);
  for (const c of cols) for (let j = 0; j < N; j++) set.add(j * N + c);
  return set;
}
function clearCells(bd, set) { for (const i of set) bd[i] = -1; }

// can all shapes be placed in some order (with clears)? budget-limited DFS
function solvable(bd, shapes) {
  let nodes = 0, aborted = false;
  function rec(b, rest) {
    const tried = new Set();
    for (let i = 0; i < rest.length; i++) {
      const s = rest[i];
      if (tried.has(s)) continue;
      tried.add(s);
      const others = rest.filter((_, j) => j !== i);
      for (let y = 0; y <= N - s.h; y++) for (let x = 0; x <= N - s.w; x++) {
        if (!fits(b, s, x, y)) continue;
        if (!others.length) return true;
        if (++nodes > 4000) { aborted = true; return false; }
        const nb = b.slice();
        putPiece(nb, s, x, y, 0);
        const { rows, cols } = findLines(nb);
        if (rows.length || cols.length) clearCells(nb, lineCells(rows, cols));
        if (rec(nb, others)) return true;
        if (aborted) return false;
      }
    }
    return false;
  }
  if (rec(bd, shapes)) return true;
  return aborted && shapes.every(s => fitsAnywhere(bd, s));
}

function pickShape(bd) {
  const filled = bd.reduce((a, v) => a + (v >= 0), 0) / (N * N);
  const hard = Math.min(1.4, 1 + score / 12000);
  let total = 0;
  const ws = SHAPES.map(s => { const w = s.weight * (s.n >= 5 ? hard : 1) * (filled > 0.55 && s.n <= 3 ? 1.25 : 1); total += w; return w; });
  let r = Math.random() * total;
  for (let i = 0; i < SHAPES.length; i++) { r -= ws[i]; if (r <= 0) return SHAPES[i]; }
  return SHAPES[0];
}
function helpfulShape(bd) {
  const list = SHAPES.slice().sort(() => Math.random() - 0.5);
  for (const s of list) {
    for (let y = 0; y <= N - s.h; y++) for (let x = 0; x <= N - s.w; x++) {
      if (!fits(bd, s, x, y)) continue;
      const nb = bd.slice(); putPiece(nb, s, x, y, 0);
      const { rows, cols } = findLines(nb);
      if (rows.length + cols.length) return s;
    }
  }
  return null;
}
function dealSet(bd) {
  const filled = bd.reduce((a, v) => a + (v >= 0), 0) / (N * N);
  let fallback = null;
  for (let a = 0; a < 40; a++) {
    const set = [pickShape(bd), pickShape(bd), pickShape(bd)];
    if (a < 24 && filled > 0.2 && Math.random() < 0.18 + filled * 0.45) {
      const h = helpfulShape(bd);
      if (h) set[rand(3)] = h;
    }
    if (solvable(bd, set)) return set;
    if (!fallback && set.some(s => fitsAnywhere(bd, s))) fallback = set;
  }
  if (fallback) return fallback;
  const ok = SHAPES.filter(s => fitsAnywhere(bd, s));
  if (ok.length) return [0, 1, 2].map(() => ok[rand(ok.length)]);
  return [pickShape(bd), pickShape(bd), pickShape(bd)];
}

// ---------- sound ----------
let actx = null, muted = !!store.get('bp_mute', false);
function audio() {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch (e) { actx = null; }
  return actx;
}
function tone(f, dur, { type = 'sine', vol = 0.12, delay = 0, to = null } = {}) {
  if (muted) return;
  const a = audio(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.03);
}
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093];
function sfx(kind, a = 1, b = 1) {
  switch (kind) {
    case 'pick': tone(560, 0.07, { type: 'triangle', vol: 0.08, to: 760 }); break;
    case 'place': tone(150, 0.1, { type: 'triangle', vol: 0.22, to: 90 }); tone(420, 0.05, { type: 'square', vol: 0.025, delay: 0.005 }); break;
    case 'back': tone(330, 0.12, { type: 'sine', vol: 0.08, to: 200 }); break;
    case 'clear': {
      const start = Math.min(4, b - 1);
      for (let q = 0; q < 3 + a; q++) tone(SCALE[Math.min(SCALE.length - 1, start + q)], 0.16, { type: 'triangle', vol: 0.11, delay: q * 0.055 });
      tone(90, 0.25, { type: 'sine', vol: 0.18, to: 50 });
      break;
    }
    case 'combo': tone(1568, 0.1, { type: 'square', vol: 0.03, delay: 0.2 }); tone(2093, 0.18, { type: 'triangle', vol: 0.08, delay: 0.26 }); break;
    case 'deal': [0, 1, 2].forEach(q => tone(700 + q * 140, 0.05, { type: 'sine', vol: 0.05, delay: 0.1 + q * 0.07 })); break;
    case 'all': [523, 659, 784, 1047, 1319, 1568].forEach((f, q) => tone(f, 0.26, { type: 'triangle', vol: 0.11, delay: 0.1 + q * 0.07 })); break;
    case 'over': [392, 330, 262, 196].forEach((f, q) => tone(f, 0.28, { type: 'triangle', vol: 0.12, delay: q * 0.16 })); break;
    case 'best': [784, 988, 1175, 1568].forEach((f, q) => tone(f, 0.22, { type: 'triangle', vol: 0.11, delay: q * 0.09 })); break;
  }
}
function buzz(ms) { try { if (!muted && navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
const ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>';

// ---------- state ----------
let board = new Int8Array(N * N).fill(-1);
let tray = [null, null, null];   // {shape, color, born}
let score = 0, shownScore = 0, best = Number(store.get('bp_best', 0)) || 0, startBest = best;
let combo = 0, sinceClear = 0, gameOver = false, bestPopped = false;
let drag = null, ret = null;
const popAt = new Map();        // cell index -> time placed
let clearing = [];              // {x, y, color, t0, burst}
let flashes = [];               // {kind:'row'|'col', i, t0}
let parts = [];
let shakeT0 = -1e9, shakeAmp = 0, goT0 = 0;

// ---------- layout / canvas ----------
const cv = $('#cv'), g = cv.getContext('2d'), stage = $('#stage');
let W = 0, H = 0, dpr = 1, cell = 40, B = 320, bx = 0, by = 0, trayY = 0, trayX = 0, trayH = 0, slotW = 0, tcell = 20, framePad = 6;
const sprites = new Map();

function layout() {
  const r = stage.getBoundingClientRect();
  if (r.width !== W || r.height !== H) { drag = null; ret = null; }
  W = r.width; H = r.height;
  dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  framePad = 6;
  const maxByW = W - framePad * 2 - 4;
  const maxByH = (H - framePad * 2 - 16) / 1.43;
  cell = Math.max(16, Math.floor(Math.min(maxByW, maxByH) / N));
  B = cell * N;
  trayH = cell * 2.9;
  const gap = cell * 0.6;
  const total = framePad * 2 + B + gap + trayH;
  const spare = Math.max(0, H - total);
  bx = Math.round((W - B) / 2);
  by = Math.round(framePad + spare * 0.3);
  trayY = Math.round(by + B + framePad + gap + spare * 0.22);
  const trayW = Math.min(W, B * 1.1);
  trayX = (W - trayW) / 2;
  slotW = trayW / 3;
  tcell = Math.min(cell * 0.56, (slotW - 16) / 5, (trayH - 6) / 5);
  sprites.clear();

  kick();
}

function rr(x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function hex(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function mix(h, toWhite, a) { const t = toWhite ? 255 : 0; return 'rgb(' + hex(h).map(v => Math.round(v + (t - v) * a)).join(',') + ')'; }

function sprite(ci) {
  const S = Math.max(8, Math.round(cell * dpr)), k = ci + '_' + S;
  let c = sprites.get(k);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = S;
  const q = c.getContext('2d'), base = PAL[ci], b = S * 0.15, r = S * 0.12;
  const path = (x, y, w, h, rad) => { q.beginPath(); q.moveTo(x + rad, y); q.arcTo(x + w, y, x + w, y + h, rad); q.arcTo(x + w, y + h, x, y + h, rad); q.arcTo(x, y + h, x, y, rad); q.arcTo(x, y, x + w, y, rad); q.closePath(); };
  const poly = (pts, fill) => { q.beginPath(); pts.forEach(([x, y], i) => i ? q.lineTo(x, y) : q.moveTo(x, y)); q.closePath(); q.fillStyle = fill; q.fill(); };
  const m = Math.max(0.5, S * 0.02);
  q.save(); path(m, m, S - 2 * m, S - 2 * m, r); q.clip();
  q.fillStyle = base; q.fillRect(0, 0, S, S);
  poly([[0, 0], [S, 0], [S - b, b], [b, b]], mix(base, true, 0.5));
  poly([[0, 0], [b, b], [b, S - b], [0, S]], mix(base, true, 0.24));
  poly([[S, 0], [S, S], [S - b, S - b], [S - b, b]], mix(base, false, 0.2));
  poly([[0, S], [S, S], [S - b, S - b], [b, S - b]], mix(base, false, 0.4));
  const gr = q.createLinearGradient(0, b, 0, S - b);
  gr.addColorStop(0, mix(base, true, 0.2)); gr.addColorStop(0.55, base); gr.addColorStop(1, mix(base, false, 0.06));
  q.fillStyle = gr; q.fillRect(b, b, S - 2 * b, S - 2 * b);
  q.fillStyle = 'rgba(255,255,255,.85)'; path(b + S * 0.05, b + S * 0.05, S * 0.15, S * 0.15, S * 0.04); q.fill();
  q.fillStyle = 'rgba(255,255,255,.35)'; path(b + S * 0.23, b + S * 0.06, S * 0.2, S * 0.07, S * 0.035); q.fill();
  q.restore();
  q.strokeStyle = 'rgba(0,0,0,.35)'; q.lineWidth = Math.max(1, S * 0.03);
  path(m, m, S - 2 * m, S - 2 * m, r); q.stroke();
  sprites.set(k, c);
  return c;
}
function block(ci, x, y, s, alpha = 1) {
  if (alpha <= 0) return;
  if (alpha < 1) { g.globalAlpha = alpha; g.drawImage(sprite(ci), x, y, s, s); g.globalAlpha = 1; }
  else g.drawImage(sprite(ci), x, y, s, s);
}
function pieceAt(shape, ci, cx, cy, s, alpha = 1) {
  const x0 = cx - shape.w * s / 2, y0 = cy - shape.h * s / 2;
  for (const [x, y] of shape.cells) block(ci, x0 + x * s, y0 + y * s, s, alpha);
}
const slotCenter = i => [trayX + slotW * (i + 0.5), trayY + trayH / 2];
const liftFor = (shape, mouse) => shape.h * cell / 2 + cell * (mouse ? 0.45 : 1.25);

// ---------- rendering ----------
let rafOn = false;
function kick() { if (!rafOn) { rafOn = true; requestAnimationFrame(frame); } }
function frame() { if (render(performance.now())) requestAnimationFrame(frame); else rafOn = false; }

function render(now) {
  let busy = false;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);

  // score tween
  if (shownScore !== score) {
    shownScore = shownScore < score ? Math.min(score, shownScore + Math.max(1, Math.ceil((score - shownScore) * 0.18))) : score;
    setScoreText(shownScore.toLocaleString('en-US'));
    busy = true;
  }

  const st = now - shakeT0;
  if (st < 320) { const k = (1 - st / 320) * shakeAmp; g.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k); busy = true; }

  // board frame
  g.fillStyle = 'rgba(8,14,50,.35)'; rr(bx - framePad, by - framePad + 5, B + framePad * 2, B + framePad * 2, 14); g.fill();
  g.fillStyle = '#121a45'; rr(bx - framePad, by - framePad, B + framePad * 2, B + framePad * 2, 14); g.fill();
  g.strokeStyle = 'rgba(140,170,255,.18)'; g.lineWidth = 1.5; rr(bx - framePad + 0.75, by - framePad + 0.75, B + framePad * 2 - 1.5, B + framePad * 2 - 1.5, 13.5); g.stroke();
  g.fillStyle = '#1e2863';
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g.fillRect(bx + x * cell + 1, by + y * cell + 1, cell - 2, cell - 2);

  // preview (ghost + lines that would clear)
  const pv = drag && drag.snap;
  const pvColor = drag ? drag.piece.color : 0;

  // placed blocks
  const goElapsed = gameOver ? now - goT0 : -1;
  for (let i = 0; i < N * N; i++) {
    const v = board[i];
    if (v < 0) continue;
    const x = i % N, y = (i / N) | 0;
    let ci = v;
    if (pv && pv.cells.has(i)) ci = pvColor;
    if (gameOver && goElapsed > y * 70 + x * 12) ci = GRAY;
    const t0 = popAt.get(i);
    if (t0 !== undefined) {
      const t = (now - t0) / 220;
      if (t >= 1) popAt.delete(i);
      else {
        busy = true;
        const s = cell * (0.72 + 0.28 * easeOutBack(clamp(t, 0, 1)));
        block(ci, bx + x * cell + (cell - s) / 2, by + y * cell + (cell - s) / 2, s);
        continue;
      }
    }
    block(ci, bx + x * cell, by + y * cell, cell);
  }
  if (gameOver && goElapsed < N * 70 + N * 12 + 100) busy = true;

  if (pv) {
    busy = true;
    for (const [cx, cy] of drag.piece.shape.cells) {
      const X = bx + (pv.x + cx) * cell, Y = by + (pv.y + cy) * cell;
      block(pvColor, X, Y, cell, pv.lines ? 0.95 : 0.42);
    }
    if (pv.lines) {
      const pulse = 0.18 + 0.14 * Math.sin(now / 90);
      g.fillStyle = `rgba(255,255,255,${pulse})`;
      for (const r of pv.rows) { rr(bx, by + r * cell, B, cell, 6); g.fill(); }
      for (const c of pv.cols) { rr(bx + c * cell, by, cell, B, 6); g.fill(); }
      g.save(); g.shadowColor = PAL[pvColor]; g.shadowBlur = 16 * dpr; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2;
      for (const r of pv.rows) { rr(bx + 1, by + r * cell + 1, B - 2, cell - 2, 6); g.stroke(); }
      for (const c of pv.cols) { rr(bx + c * cell + 1, by + 1, cell - 2, B - 2, 6); g.stroke(); }
      g.restore();
    }
  }

  // line flashes
  flashes = flashes.filter(f => {
    const t = (now - f.t0) / 420;
    if (t >= 1) return false;
    busy = true;
    const a = (1 - t) * 0.75, grow = cell * 0.12 * easeOut(t);
    g.fillStyle = `rgba(255,255,255,${a})`;
    if (f.kind === 'row') { rr(bx - grow, by + f.i * cell + cell * 0.1 - grow * 0.3, B + grow * 2, cell * 0.8 + grow * 0.6, 8); }
    else { rr(bx + f.i * cell + cell * 0.1 - grow * 0.3, by - grow, cell * 0.8 + grow * 0.6, B + grow * 2, 8); }
    g.fill();
    return true;
  });

  // clearing cells
  clearing = clearing.filter(c => {
    const t = (now - c.t0) / 330;
    busy = true;
    const X = bx + c.x * cell, Y = by + c.y * cell;
    if (t < 0) { block(c.color, X, Y, cell); return true; }
    if (!c.burst) { c.burst = true; burst(X + cell / 2, Y + cell / 2, c.color, 5); }
    if (t >= 1) return false;
    const s = cell * (1 - 0.8 * easeOut(t)) * (t < 0.15 ? 1 + t : 1.15 - (t - 0.15) * 0.18);
    g.save();
    g.translate(X + cell / 2, Y + cell / 2); g.rotate(t * 0.6);
    block(c.color, -s / 2, -s / 2, s, 1 - t * 0.6);
    g.globalAlpha = Math.max(0, 0.9 - t * 1.8); g.fillStyle = '#fff'; rr(-s / 2, -s / 2, s, s, s * 0.14); g.fill();
    g.restore();
    return true;
  });

  // tray
  for (let i = 0; i < 3; i++) {
    const p = tray[i];
    if (!p || (drag && drag.i === i) || (ret && ret.i === i)) continue;
    const [cx, cy] = slotCenter(i);
    const t = (now - p.born) / 380;
    if (t < 1) {
      busy = true;
      if (t < 0) continue;
      const e = easeOutBack(t);
      pieceAt(p.shape, p.color, cx + (1 - easeOut(t)) * 60, cy, tcell * Math.max(0.05, e), Math.min(1, t * 3));
    } else {
      const ok = gameOver ? false : fitsAnywhere(board, p.shape);
      pieceAt(p.shape, gameOver ? GRAY : p.color, cx, cy, tcell, ok ? 1 : 0.38);
    }
  }

  // returning piece
  if (ret) {
    const t = (now - ret.t0) / 190;
    const [cx, cy] = slotCenter(ret.i);
    if (t >= 1 || !tray[ret.i]) ret = null;
    else {
      busy = true;
      const e = easeOut(t);
      pieceAt(ret.piece.shape, ret.piece.color, ret.x + (cx - ret.x) * e, ret.y + (cy - ret.y) * e, ret.s + (tcell - ret.s) * e);
    }
  }

  // particles
  if (parts.length) {
    busy = true;
    const dt = 1 / 60;
    parts = parts.filter(p => {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.vy += 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
      g.save(); g.globalAlpha = Math.min(1, p.life * 2.2); g.translate(p.x, p.y); g.rotate(p.a);
      g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 2, p.s, p.s);
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(-p.s / 2, -p.s / 2, p.s / 2, p.s / 2);
      g.restore();
      return true;
    });
  }

  // dragged piece
  if (drag) {
    busy = true;
    const t = clamp((now - drag.t0) / 130, 0, 1), e = easeOut(t);
    const s = tcell + (cell - tcell) * e;
    const cx = drag.px, cy = drag.py - drag.lift * e;
    g.save();
    g.shadowColor = 'rgba(5,10,40,.45)'; g.shadowBlur = 14 * dpr; g.shadowOffsetY = 8 * dpr;
    pieceAt(drag.piece.shape, drag.piece.color, cx, cy, s);
    g.restore();
  }
  return busy;
}

function burst(x, y, color, n) {
  for (let k = 0; k < n; k++) {
    const ang = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 360;
    parts.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 260, a: Math.random() * 6, va: (Math.random() - 0.5) * 14, s: cell * (0.12 + Math.random() * 0.16), life: 0.55 + Math.random() * 0.45, c: PAL[color] });
  }
  if (parts.length > 500) parts.splice(0, parts.length - 500);
}

// ---------- popups / hud ----------
function popup(cls, html, x, y, delay = 0) {
  const d = document.createElement('div');
  d.className = 'pop ' + cls;
  d.innerHTML = html;
  const margin = 110;
  d.style.left = clamp(x, Math.min(margin, W / 2), Math.max(W - margin, W / 2)) + 'px';
  d.style.top = y + 'px';
  if (delay) d.style.animationDelay = delay + 's';
  d.addEventListener('animationend', () => d.remove());
  $('#pops').appendChild(d);
  setTimeout(() => d.remove(), 2600 + delay * 1000);
}
let toastT;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
function updateHud() {
  $('#best').textContent = best.toLocaleString('en-US');
  const cb = $('#combo');
  if (combo >= 2 && !gameOver) {
    cb.firstChild.textContent = 'COMBO x' + combo;
    cb.querySelector('small').innerHTML = [0, 1, 2].map(k => `<i class="${k < 3 - sinceClear ? '' : 'off'}"></i>`).join('');
    cb.classList.add('on');
  } else cb.classList.remove('on');
  $('#mute').innerHTML = muted ? ICON_OFF : ICON_ON;
}
function setScoreText(v) { const s = $('#score'); s.textContent = v; s.classList.toggle('long', String(v).length > 6); }
function bumpScore() { const s = $('#score'); s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); }

// ---------- game flow ----------
function deal(delay = 0) {
  const shapes = dealSet(board);
  const cols = [0, 1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5);
  const now = performance.now();
  tray = shapes.map((shape, i) => ({ shape, color: cols[i], born: now + delay + i * 80 }));
  setTimeout(() => sfx('deal'), delay);
  kick();
}

function save() {
  if (gameOver) { store.del('bp_save'); return; }
  store.set('bp_save', { v: 1, board: Array.from(board), tray: tray.map(t => t ? [t.shape.key, t.color] : null), score, combo, sinceClear });
}
function load() {
  const s = store.get('bp_save', null);
  try {
    if (!s || s.v !== 1 || !Array.isArray(s.board) || s.board.length !== N * N || !Array.isArray(s.tray) || s.tray.length !== 3) return false;
    const tr = s.tray.map(t => {
      if (!t) return null;
      const shape = SHAPE_BY_KEY.get(t[0]);
      if (!shape) throw new Error('shape');
      return { shape, color: clamp(t[1] | 0, 0, 6), born: -1e9 };
    });
    if (!tr.some(Boolean)) return false;
    board = Int8Array.from(s.board.map(v => (Number.isInteger(v) && v >= 0 && v < 7) ? v : -1));
    tray = tr;
    score = Math.max(0, s.score | 0); shownScore = score;
    combo = Math.max(0, s.combo | 0); sinceClear = clamp(s.sinceClear | 0, 0, 3);
    return true;
  } catch (e) { return false; }
}

function newGame() {
  board = new Int8Array(N * N).fill(-1);
  score = 0; shownScore = 0; combo = 0; sinceClear = 0; gameOver = false; bestPopped = false;
  startBest = best;
  drag = null; ret = null; clearing = []; flashes = []; parts = []; popAt.clear();
  setScoreText('0');
  $('#over').classList.remove('show');
  deal(120);
  updateHud(); save(); kick();
}

function commit(i, gx, gy) {
  const piece = tray[i], shape = piece.shape, now = performance.now();
  tray[i] = null;
  putPiece(board, shape, gx, gy, piece.color);
  for (const [cx, cy] of shape.cells) popAt.set((gy + cy) * N + gx + cx, now);
  let gained = shape.n;
  const { rows, cols } = findLines(board);
  const lines = rows.length + cols.length;
  const pcx = bx + (gx + shape.w / 2) * cell, pcy = by + (gy + shape.h / 2) * cell;
  sfx('place'); buzz(8);
  if (lines) {
    sinceClear = 0; combo++;
    const pts = 10 * N * lines * (lines + 1) / 2 * Math.max(1, combo);
    gained += pts;
    const set = lineCells(rows, cols);
    const ox = gx + shape.w / 2 - 0.5, oy = gy + shape.h / 2 - 0.5;
    for (const idx of set) {
      const x = idx % N, y = (idx / N) | 0;
      const d = Math.hypot(x - ox, y - oy);
      clearing.push({ x, y, color: board[idx], t0: now + 60 + d * 32, burst: false });
      popAt.delete(idx);
    }
    rows.forEach(r => flashes.push({ kind: 'row', i: r, t0: now + 40 }));
    cols.forEach(c => flashes.push({ kind: 'col', i: c, t0: now + 40 }));
    clearCells(board, set);
    shakeT0 = now; shakeAmp = Math.min(14, 2 + lines * 3 + combo);
    sfx('clear', lines, combo); buzz(lines > 1 ? 30 : 15);
    // popups at center of cleared region
    const lx = rows.length && !cols.length ? bx + B / 2 : cols.length && !rows.length ? bx + (cols.reduce((a, c) => a + c, 0) / cols.length + 0.5) * cell : pcx;
    const ly = rows.length ? by + (rows.reduce((a, r) => a + r, 0) / rows.length + 0.5) * cell : pcy;
    const words = ['', '', 'Great!', 'Excellent!', 'Amazing!', 'Unbelievable!'];
    let py = ly;
    if (lines >= 2) { popup('praise', words[Math.min(5, lines)], bx + B / 2, clamp(py - cell * 0.4, by + cell, by + B - cell)); py += cell * 1.1; }
    if (combo >= 2) { popup('combo', `Combo <b>x${combo}</b>`, bx + B / 2, clamp(py, by + cell * 1.2, by + B - cell * 0.8)); sfx('combo'); }
    popup('plus', '+' + gained.toLocaleString('en-US'), lx, clamp(lines >= 2 || combo >= 2 ? py + cell * 1.1 : ly, by + cell * 0.6, by + B - cell * 0.4), 0.05);
    if (board.every(v => v < 0)) {
      const bonus = 300 * Math.max(1, combo);
      gained += bonus;
      setTimeout(() => { popup('all', 'ALL CLEAR!', bx + B / 2, by + B / 2 - cell); popup('plus', '+' + bonus, bx + B / 2, by + B / 2 + cell * 0.4, 0.2); sfx('all'); }, 350);
    }
  } else {
    sinceClear++;
    if (sinceClear >= 3) combo = 0;
    popup('plus', '+' + gained, pcx, pcy - cell * 0.6);
  }
  score += gained;
  bumpScore();
  if (score > best) {
    best = score; store.set('bp_best', best);
    if (startBest > 0 && !bestPopped) {
      bestPopped = true;
      setTimeout(() => { popup('kr', '최고 기록 달성!', bx + B / 2, by + cell * 0.9); sfx('best'); }, 450);
      const bb = $('#bestBox'); bb.classList.remove('pulse'); void bb.offsetWidth; bb.classList.add('pulse');
    }
  }
  if (!tray.some(Boolean)) deal(lines ? 280 : 120);
  updateHud();
  if (!checkGameOver(lines ? 700 : 350)) save();
  kick();
}

function checkGameOver(delay = 350) {
  if (gameOver) return true;
  if (!tray.some(Boolean)) return false;
  if (tray.some(t => t && fitsAnywhere(board, t.shape))) return false;
  gameOver = true;
  drag = null;
  store.del('bp_save');
  updateHud();
  setTimeout(() => {
    goT0 = performance.now(); kick();
    sfx('over'); buzz(40);
    setTimeout(() => {
      if (!gameOver) return;
      const isBest = score > startBest && score > 0;
      $('#finalScore').textContent = score.toLocaleString('en-US');
      $('#finalBest').textContent = best.toLocaleString('en-US');
      $('#ribbon').classList.toggle('on', isBest);
      $('#over').classList.add('show');
      if (isBest) {
        sfx('best');
        for (let k = 0; k < 6; k++) burst(W * (0.15 + k * 0.14), H * 0.35, k, 10);
        kick();
      }
    }, N * 82 + 450);
  }, delay);
  return true;
}

// ---------- input ----------
function localPt(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function computeSnap() {
  const { shape } = drag.piece;
  const cx = drag.px, cy = drag.py - drag.lift;
  const fx = (cx - shape.w * cell / 2 - bx) / cell, fy = (cy - shape.h * cell / 2 - by) / cell;
  const rx = Math.round(fx), ry = Math.round(fy);
  let bestP = null, bd = 1e9;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = rx + dx, y = ry + dy, d = Math.hypot(x - fx, y - fy);
    if (d < 0.75 && d < bd && fits(board, shape, x, y)) { bd = d; bestP = [x, y]; }
  }
  if (!bestP) { drag.snap = null; return; }
  const [x, y] = bestP;
  const nb = board.slice(); putPiece(nb, shape, x, y, 9);
  const { rows, cols } = findLines(nb);
  const lines = rows.length + cols.length;
  const cells = lines ? lineCells(rows, cols) : new Set();
  drag.snap = { x, y, rows, cols, lines, cells };
}

cv.addEventListener('pointerdown', e => {
  audio();
  if (gameOver || drag || e.button > 0) return;
  const [px, py] = localPt(e);
  if (py < trayY - cell * 0.5 || px < trayX - 10 || px > W - trayX + 10) return;
  const i = clamp(Math.floor((px - trayX) / slotW), 0, 2);
  if (!tray[i]) return;
  e.preventDefault();
  if (ret && ret.i === i) ret = null;
  drag = { i, id: e.pointerId, piece: tray[i], px, py, t0: performance.now(), lift: liftFor(tray[i].shape, e.pointerType === "mouse"), snap: null };
  try { cv.setPointerCapture(e.pointerId); } catch (err) {}
  computeSnap();
  sfx('pick');
  kick();
});
cv.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  e.preventDefault();
  [drag.px, drag.py] = localPt(e);
  computeSnap();
  kick();
});
function endDrag(e, cancel) {
  if (!drag || (e && e.pointerId !== drag.id)) return;
  if (e && !cancel) [drag.px, drag.py] = localPt(e);
  const d = drag;
  if (!cancel) computeSnap();
  drag = null;
  if (!cancel && d.snap && tray[d.i] === d.piece) { commit(d.i, d.snap.x, d.snap.y); return; }
  const t = clamp((performance.now() - d.t0) / 130, 0, 1), e2 = easeOut(t);
  ret = { i: d.i, piece: d.piece, x: d.px, y: d.py - d.lift * e2, s: tcell + (cell - tcell) * e2, t0: performance.now() };
  if (e2 > 0.5) sfx('back');
  kick();
}
cv.addEventListener('pointerup', e => endDrag(e, false));
cv.addEventListener('pointercancel', e => endDrag(e, true));
cv.addEventListener('lostpointercapture', e => { if (drag && e.pointerId === drag.id) endDrag(e, false); });
window.addEventListener('blur', () => { if (drag) endDrag(null, true); });
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('contextmenu', e => { if (e.target === cv) e.preventDefault(); });

$('#mute').onclick = () => { muted = !muted; store.set('bp_mute', muted); updateHud(); if (!muted) sfx('pick'); };
$('#restart').onclick = () => { if (gameOver) return newGame(); $('#confirm').classList.add('show'); };
$('#cancelNew').onclick = () => $('#confirm').classList.remove('show');
$('#okNew').onclick = () => { $('#confirm').classList.remove('show'); newGame(); };
$('#again').onclick = () => { audio(); newGame(); };
let rz;
window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(layout, 60); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { layout(); });

// debug/test hook
window.__bp = {
  state: () => ({ board: Array.from(board), tray: tray.map(t => t && { key: t.shape.key, color: t.color, fits: fitsAnywhere(board, t.shape) }), score, best, combo, gameOver }),
  shapes: () => SHAPES.map(s => s.key),
  set(boardArr, trayKeys, sc = 0) {
    board = Int8Array.from(boardArr);
    tray = trayKeys.map((k, i) => k ? { shape: SHAPE_BY_KEY.get(k), color: i % 7, born: -1e9 } : null);
    score = sc; shownScore = sc; combo = 0; sinceClear = 0; gameOver = false;
    clearing = []; flashes = []; popAt.clear();
    $('#over').classList.remove('show');
    updateHud(); if (!checkGameOver(100)) save(); kick();
  },
  // client coordinates: where to touch a tray slot, and where the finger must go to drop the piece with its top-left at (gx, gy)
  geom(i, gx, gy, mouse) {
    const r = cv.getBoundingClientRect(), p = tray[i];
    const [sx, sy] = slotCenter(i);
    const out = { start: [r.left + sx, r.top + sy], cell, bx: r.left + bx, by: r.top + by };
    if (p && gx != null) out.end = [r.left + bx + (gx + p.shape.w / 2) * cell, r.top + by + (gy + p.shape.h / 2) * cell + liftFor(p.shape, mouse)];
    return out;
  },
};

// ---------- boot ----------
layout();
updateHud();
$('#best').textContent = best.toLocaleString('en-US');
if (load()) {
  setScoreText(score.toLocaleString('en-US'));
  updateHud();
  if (!checkGameOver(300)) kick();
} else {
  newGame();
  if (!best) setTimeout(() => toast('블록을 끌어다 놓아 가로·세로 줄을 채워보세요!', 3200), 600);
}
