
/*ENGINE-START*/
const E = (() => {
  const OFFSET = [0, 13, 26, 39];
  const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
  const LAST = 50, FIN = 56;
  // 52칸 메인 트랙 (빨강 출발칸 기준, 시계 방향). 좌표 [x, y], 15x15 격자
  const TRACK = [];
  (function () {
    const add = (x, y) => TRACK.push([x, y]);
    for (let x = 1; x <= 5; x++) add(x, 6);
    for (let y = 5; y >= 0; y--) add(6, y);
    add(7, 0);
    for (let y = 0; y <= 5; y++) add(8, y);
    for (let x = 9; x <= 14; x++) add(x, 6);
    add(14, 7);
    for (let x = 14; x >= 9; x--) add(x, 8);
    for (let y = 9; y <= 14; y++) add(8, y);
    add(7, 14);
    for (let y = 14; y >= 9; y--) add(6, y);
    for (let x = 5; x >= 0; x--) add(x, 8);
    add(0, 7);
    add(0, 6);
  })();
  const rotCW = (p, n) => { let [x, y] = p; for (let i = 0; i < n; i++) [x, y] = [14 - y, x]; return [x, y]; };
  // 칸 좌표: 트랙(0..50) 또는 홈 컬럼(51..55). 마당(-1)/도착(56)은 null
  function cellOf(c, p) {
    if (p >= 0 && p <= LAST) return TRACK[(p + OFFSET[c]) % 52];
    if (p > LAST && p < FIN) return rotCW([p - LAST, 7], c);
    return null;
  }
  const absOf = (c, p) => (p >= 0 && p <= LAST ? (p + OFFSET[c]) % 52 : -1);

  function newGame(cfg) {
    const count = cfg.count === 2 ? 2 : 4;
    const human = ((cfg.human | 0) % 4 + 4) % 4;
    const mode = cfg.mode === 'friends' ? 'friends' : cfg.mode === 'auto' ? 'auto' : 'cpu';
    const cols = count === 2 ? [human, (human + 2) % 4] : [0, 1, 2, 3].map(i => (human + i) % 4);
    return {
      v: 1, mode, count, human,
      players: cols.map((c, i) => ({ c, human: mode === 'friends' ? true : mode === 'auto' ? false : i === 0 })),
      cur: 0, dice: 0, sixes: 0, phase: 'roll', winner: -1, turns: 0,
      tokens: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
    };
  }
  const curColor = st => st.players[st.cur].c;

  function legalMoves(st, c, d) {
    const out = [];
    st.tokens[c].forEach((p, t) => {
      if (p === -1) { if (d === 6) out.push({ c, t, from: -1, to: 0 }); }
      else if (p < FIN && p + d <= FIN) out.push({ c, t, from: p, to: p + d });
    });
    return out;
  }
  // 같은 결과를 내는 이동(같은 칸의 말들) 중복 제거
  function uniqueMoves(moves) {
    const seen = new Set();
    return moves.filter(m => { if (seen.has(m.from)) return false; seen.add(m.from); return true; });
  }
  // 주사위 결과 적용: 6 연속 카운트, 세 번째 6이면 몰수
  function applyRoll(st, d) {
    st.dice = d;
    st.sixes = d === 6 ? st.sixes + 1 : 0;
    if (st.sixes >= 3) return { forfeit: true, moves: [] };
    const moves = legalMoves(st, curColor(st), d);
    if (moves.length) st.phase = 'move';
    return { forfeit: false, moves };
  }
  function victimsAt(st, c, to) {
    const out = [];
    if (to < 0 || to > LAST) return out;
    const a = absOf(c, to);
    if (SAFE.has(a)) return out;
    for (const pl of st.players) {
      if (pl.c === c) continue;
      st.tokens[pl.c].forEach((p, t) => { if (absOf(pl.c, p) === a) out.push({ c: pl.c, t, from: p }); });
    }
    return out;
  }
  function applyMove(st, m) {
    const captured = victimsAt(st, m.c, m.to);
    st.tokens[m.c][m.t] = m.to;
    for (const v of captured) st.tokens[v.c][v.t] = -1;
    return { captured, finished: m.to === FIN };
  }
  const allHome = (st, c) => st.tokens[c].every(p => p === FIN);
  function endTurn(st, extra) {
    st.turns++;
    const c = curColor(st);
    if (allHome(st, c)) { st.winner = c; st.phase = 'over'; return; }
    st.phase = 'roll';
    if (!extra) { st.sixes = 0; st.cur = (st.cur + 1) % st.players.length; }
  }
  // 해당 절대칸을 상대가 1~6칸 뒤에서 노리는 수
  function threatAt(st, c, a, ignore) {
    if (a < 0 || SAFE.has(a)) return 0;
    let n = 0;
    for (const pl of st.players) {
      if (pl.c === c) continue;
      st.tokens[pl.c].forEach((p, t) => {
        if (p < 0 || p > LAST) return;
        if (ignore && ignore.some(v => v.c === pl.c && v.t === t)) return;
        const dist = (a - absOf(pl.c, p) + 52) % 52;
        if (dist >= 1 && dist <= 6 && p + dist <= LAST) n++;
      });
    }
    return n;
  }
  function scoreMove(st, m, rnd) {
    const { c, from, to } = m;
    let s = rnd() * 6;
    const vic = victimsAt(st, c, to);
    if (vic.length) s += 120 + vic.reduce((q, v) => q + v.from, 0) * 0.8;
    if (to === FIN) s += 90;
    else if (to > LAST && from <= LAST) s += 55;
    const fromThreat = from >= 0 && from <= LAST ? threatAt(st, c, absOf(c, from)) : 0;
    const toThreat = to <= LAST ? threatAt(st, c, absOf(c, to), vic) : 0;
    if (fromThreat > 0 && toThreat === 0) s += 60 + from * 0.3;
    if (to <= LAST && SAFE.has(absOf(c, to))) s += 30;
    if (from === -1) s += 40;
    s -= toThreat * 30;
    if (from >= 0) s += from * 0.35;
    return s;
  }
  function cpuPick(st, moves, rnd) {
    rnd = rnd || Math.random;
    let best = null, bs = -Infinity;
    for (const m of moves) { const s = scoreMove(st, m, rnd); if (s > bs) { bs = s; best = m; } }
    return best;
  }
  function progress(st, c) { return st.tokens[c].reduce((q, p) => q + (p === FIN ? 60 : p + 1), 0); }
  function ranking(st) {
    return st.players.slice().sort((a, b) => {
      if (a.c === st.winner) return -1;
      if (b.c === st.winner) return 1;
      return progress(st, b.c) - progress(st, a.c);
    });
  }
  function valid(st) {
    try {
      return st && st.v === 1 && Array.isArray(st.players) && st.players.length >= 2 && Array.isArray(st.tokens) && st.tokens.length === 4 &&
        st.tokens.every(a => Array.isArray(a) && a.length === 4 && a.every(p => Number.isInteger(p) && p >= -1 && p <= FIN)) &&
        st.cur >= 0 && st.cur < st.players.length && ['roll', 'move', 'over'].includes(st.phase);
    } catch (e) { return false; }
  }
  return { OFFSET, SAFE, LAST, FIN, TRACK, rotCW, cellOf, absOf, newGame, curColor, legalMoves, uniqueMoves, applyRoll, victimsAt, applyMove, allHome, endTurn, threatAt, cpuPick, progress, ranking, valid };
})();
/*ENGINE-END*/

// ---------- utils ----------
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const QS = new URLSearchParams(location.search);
const FAST = QS.get('fast') === '1';
const D = ms => (FAST ? 0 : ms);
const wait = ms => new Promise(r => setTimeout(r, ms));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const PAL = [
  { n: '빨강', m: '#e53935', l: '#ff7a6b', d: '#9e1c1a', t: '#fbd3d0' },
  { n: '초록', m: '#21a049', l: '#5ad67c', d: '#0f5f2a', t: '#cdeed6' },
  { n: '노랑', m: '#f5b300', l: '#ffdb4d', d: '#9a6a00', t: '#fdefc0' },
  { n: '파랑', m: '#1e7fe0', l: '#5cb0ff', d: '#0d4a92', t: '#cfe3fa' },
];

// ---------- sound ----------
let actx = null, muted = store.get('ludo_mute', false);
function audio() {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch (e) { actx = null; }
  return actx;
}
function tone(f, dur, { type = 'sine', vol = 0.12, delay = 0, to = null } = {}) {
  if (muted || FAST) return;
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
let hopN = 0;
function sfx(k) {
  switch (k) {
    case 'roll': for (let q = 0; q < 7; q++) tone(260 + Math.random() * 520, 0.035, { type: 'square', vol: 0.035, delay: q * 0.075 + Math.random() * 0.02 }); break;
    case 'land': tone(180, 0.09, { type: 'triangle', vol: 0.12, to: 110 }); break;
    case 'hop': tone(620 + (hopN++ % 6) * 45, 0.055, { type: 'triangle', vol: 0.09, to: 900 + (hopN % 6) * 40 }); break;
    case 'six': tone(880, 0.09, { type: 'triangle', vol: 0.1 }); tone(1320, 0.2, { type: 'triangle', vol: 0.1, delay: 0.08 }); break;
    case 'out': tone(392, 0.1, { type: 'triangle', vol: 0.1 }); tone(587, 0.16, { type: 'triangle', vol: 0.1, delay: 0.08 }); break;
    case 'capture': tone(880, 0.35, { type: 'sawtooth', vol: 0.07, to: 110 }); tone(140, 0.25, { type: 'square', vol: 0.07, delay: 0.05, to: 60 }); tone(1500, 0.08, { type: 'square', vol: 0.04 }); break;
    case 'home': [659, 880, 1047, 1319].forEach((f, q) => tone(f, 0.18, { type: 'triangle', vol: 0.1, delay: q * 0.07 })); break;
    case 'bad': tone(220, 0.16, { type: 'sawtooth', vol: 0.04, to: 130 }); break;
    case 'turn': tone(523, 0.08, { vol: 0.06 }); break;
    case 'select': tone(620, 0.09, { type: 'triangle', to: 840 }); break;
    case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, q) => tone(f, 0.26, { type: 'triangle', vol: 0.12, delay: q * 0.1 })); break;
    case 'lose': [523, 440, 392, 330].forEach((f, q) => tone(f, 0.3, { type: 'triangle', vol: 0.1, delay: q * 0.15 })); break;
  }
}
const ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
const ICON_USER = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.3"/><path d="M3.5 21c.8-4.6 4.2-7 8.5-7s7.7 2.4 8.5 7z"/></svg>';
const ICON_BOT = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="11" y="1.5" width="2" height="4" rx="1"/><circle cx="12" cy="2.5" r="1.8"/><rect x="3.5" y="6" width="17" height="13" rx="4.5"/><circle cx="9" cy="12" r="2" fill="#223"/><circle cx="15" cy="12" r="2" fill="#223"/><rect x="8.5" y="15.5" width="7" height="1.6" rx=".8" fill="#223"/><rect x="1" y="10" width="2" height="5" rx="1"/><rect x="21" y="10" width="2" height="5" rx="1"/></svg>';

// ---------- geometry (view) ----------
let st = null, cfg = Object.assign({ mode: 'cpu', count: 4, human: 0 }, store.get('ludo_cfg', {}));
let viewK = 1; // 반시계 회전 횟수: 기준 색(첫 사람)이 왼쪽 아래에 오게
let runId = 0, busy = false, picking = null, lastSnap = null, forced = [];
const tokEls = [[], [], [], []];
const YARD = [[2, 2], [4, 2], [2, 4], [4, 4]];
const rotCWf = (p, n) => { let [x, y] = p; for (let i = 0; i < n; i++) [x, y] = [15 - y, x]; return [x, y]; };
const toView = p => { let [x, y] = p; for (let i = 0; i < viewK; i++) [x, y] = [y, 15 - x]; return [x, y]; };
const cornerOf = c => ((c - viewK) % 4 + 4) % 4; // 0 TL, 1 TR, 2 BR, 3 BL
function baseCenter(c, t, p) {
  if (p === -1) return rotCWf(YARD[t], c);
  if (p === E.FIN) return rotCWf([6.55, 7.5], c);
  const [x, y] = E.cellOf(c, p);
  return [x + 0.5, y + 0.5];
}
const viewCenter = (c, t, p) => toView(baseCenter(c, t, p));

// ---------- board svg ----------
function starPts(cx, cy, R, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R; pts.push((cx + Math.cos(a) * rr).toFixed(3) + ',' + (cy + Math.sin(a) * rr).toFixed(3)); }
  return pts.join(' ');
}
function buildDefs() {
  let s = '';
  PAL.forEach((p, c) => {
    s += `<radialGradient id="tg${c}" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="${p.l}"/><stop offset=".55" stop-color="${p.m}"/><stop offset="1" stop-color="${p.d}"/></radialGradient>`;
  });
  $('#gdefs').innerHTML = s;
}
function boardSVG() {
  const inPlay = new Set(st ? st.players.map(p => p.c) : [0, 1, 2, 3]);
  let s = `<svg viewBox="-0.2 -0.2 15.4 15.4" xmlns="http://www.w3.org/2000/svg"><defs>`;
  PAL.forEach((p, c) => {
    s += `<linearGradient id="yg${c}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.l}"/><stop offset=".6" stop-color="${p.m}"/><stop offset="1" stop-color="${p.d}"/></linearGradient>`;
    s += `<radialGradient id="sp${c}" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${p.t}"/></radialGradient>`;
  });
  s += `</defs><rect x="-0.2" y="-0.2" width="15.4" height="15.4" rx=".35" fill="#12245e"/><g transform="rotate(${-90 * viewK} 7.5 7.5)"><rect width="15" height="15" fill="#fff"/>`;
  // 색별 요소 (빨강 기준 좌표를 회전)
  for (let c = 0; c < 4; c++) {
    const p = PAL[c];
    s += `<g transform="rotate(${90 * c} 7.5 7.5)">`;
    s += `<rect width="6" height="6" fill="url(#yg${c})"/>`;
    s += `<rect x=".95" y="1.05" width="4.1" height="4.1" rx=".5" fill="rgba(0,0,0,.25)"/><rect x=".95" y=".95" width="4.1" height="4.1" rx=".5" fill="#fff"/>`;
    YARD.forEach(([x, y]) => { s += `<circle cx="${x}" cy="${y + .06}" r=".66" fill="rgba(0,0,0,.18)"/><circle cx="${x}" cy="${y}" r=".64" fill="url(#sp${c})" stroke="${p.m}" stroke-width=".12"/>`; });
    for (let x = 1; x <= 5; x++) s += `<rect x="${x}" y="7" width="1" height="1" fill="${p.m}"/>`;
    s += `<rect x="1" y="6" width="1" height="1" fill="${p.m}"/>`;
    s += `<polygon points="${starPts(1.5, 6.5, .36, .15)}" fill="#fff" fill-opacity=".92"/>`;
    s += `<polygon points="0.12,7.4 0.52,7.4 0.52,7.2 0.88,7.5 0.52,7.8 0.52,7.6 0.12,7.6" fill="${p.m}"/>`;
    s += `<polygon points="${starPts(6.5, 2.5, .38, .16)}" fill="#eef1f7" stroke="#8a95ad" stroke-width=".06" stroke-linejoin="round"/>`;
    s += `<polygon points="6,6 7.5,7.5 6,9" fill="url(#yg${c})" stroke="#fff" stroke-width=".05"/>`;
    if (!inPlay.has(c)) s += `<rect width="6" height="6" fill="#fff" fill-opacity=".38"/>`;
    s += `</g>`;
  }
  // 격자선
  let lines = '';
  for (const [x, y] of E.TRACK) lines += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  for (let c = 0; c < 4; c++) for (let q = 1; q <= 5; q++) { const [x, y] = E.rotCW([q, 7], c); lines += `<rect x="${x}" y="${y}" width="1" height="1"/>`; }
  s += `<g fill="none" stroke="#7d89a6" stroke-width=".045">${lines}</g>`;
  s += `<rect x="6" y="6" width="3" height="3" fill="none" stroke="#7d89a6" stroke-width=".045"/>`;
  s += `<g fill="none" stroke="#12245e" stroke-width=".06"><rect width="6" height="6"/><rect x="9" width="6" height="6"/><rect y="9" width="6" height="6"/><rect x="9" y="9" width="6" height="6"/></g>`;
  s += `</g></svg>`;
  return s;
}

// ---------- tokens ----------
function pinSVG(c) {
  const p = PAL[c];
  return `<svg viewBox="0 0 40 50"><ellipse cx="20" cy="46.5" rx="11" ry="3.3" fill="rgba(0,0,0,.35)"/><path d="M20 46.5C15 37.5 5 30.5 5 18.5a15 15 0 1 1 30 0C35 30.5 25 37.5 20 46.5Z" fill="url(#tg${c})" stroke="${p.d}" stroke-width="1.8"/><circle cx="20" cy="18.5" r="8.2" fill="#fff" stroke="rgba(0,0,0,.18)"/><circle cx="20" cy="18.5" r="4.4" fill="url(#tg${c})"/><ellipse cx="13" cy="10.5" rx="4.6" ry="2.6" fill="rgba(255,255,255,.6)" transform="rotate(-38 13 10.5)"/></svg>`;
}
function buildTokens() {
  const layer = $('#toks');
  layer.innerHTML = '';
  for (let k = 0; k < 4; k++) { const g = document.createElement('div'); g.className = 'glow'; g.dataset.k = k; layer.appendChild(g); }
  for (let c = 0; c < 4; c++) tokEls[c] = [];
  for (const pl of st.players) {
    for (let t = 0; t < 4; t++) {
      const el = document.createElement('div');
      el.className = 'tok';
      el.innerHTML = `<div class="bob">${pinSVG(pl.c)}</div>`;
      el._c = pl.c; el._t = t;
      layer.appendChild(el);
      tokEls[pl.c][t] = el;
    }
  }
}
let cellPx = 24;
function tf(x, y, s) {
  const w = cellPx * 0.92, h = cellPx * 1.15;
  return `translate(${(x * cellPx - w / 2).toFixed(2)}px,${((y + 0.3) * cellPx - h).toFixed(2)}px) scale(${s})`;
}
const STACK = {
  1: [[0, 0]], 2: [[-0.22, 0], [0.22, 0]], 3: [[-0.22, -0.14], [0.22, -0.14], [0, 0.16]], 4: [[-0.22, -0.16], [0.22, -0.16], [-0.22, 0.16], [0.22, 0.16]],
};
function layoutTargets() {
  const groups = new Map(), out = [];
  for (const pl of st.players) for (let t = 0; t < 4; t++) {
    const p = st.tokens[pl.c][t];
    const [x, y] = viewCenter(pl.c, t, p);
    const key = x.toFixed(2) + ',' + y.toFixed(2);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ c: pl.c, t, p, x, y });
  }
  for (const g of groups.values()) {
    const n = g.length, fin = g[0].p === E.FIN;
    const offs = STACK[Math.min(n, 4)];
    const sc = (n === 1 ? 1 : n === 2 ? 0.74 : 0.6) * (fin ? 0.72 : 1);
    g.forEach((o, i) => {
      const [dx, dy] = offs[i % offs.length];
      const k = fin ? 0.75 : 1;
      out.push({ ...o, x: o.x + dx * k, y: o.y + dy * k, s: sc });
    });
  }
  return out;
}
function placeTokens(animate) {
  if (!st) return;
  for (const o of layoutTargets()) {
    const el = tokEls[o.c][o.t];
    if (!el) continue;
    el._x = o.x; el._y = o.y; el._s = o.s;
    el.style.transition = animate && !FAST ? 'transform .22s ease-out' : 'none';
    el.style.transform = tf(o.x, o.y, o.s);
    el.style.zIndex = String(10 + Math.round(o.y * 10));
  }
}

// ---------- layout ----------
function layout() {
  const stage = $('#stage');
  const w = stage.clientWidth, h = stage.clientHeight;
  let ph = 66, bs = Math.max(200, Math.floor(Math.min(w, h - 2 * ph - 62, 660)));
  ph = Math.round(Math.max(56, Math.min(86, (h - bs - 62) / 2, (bs - 70) / 4.2)));
  if (ph < 66) bs = Math.max(200, Math.floor(Math.min(w, h - 2 * ph - 62, 660)));
  document.documentElement.style.setProperty('--ph', ph + 'px');
  document.documentElement.style.setProperty('--bs', bs + 'px');
  cellPx = bs / 15;
  document.documentElement.style.setProperty('--cell', cellPx + 'px');
  $$('.glow').forEach(g => {
    const k = +g.dataset.k;
    g.style.left = (k === 1 || k === 2 ? 9 * cellPx : 0) + 'px';
    g.style.top = (k >= 2 ? 9 * cellPx : 0) + 'px';
  });
  placeTokens(false);
}

// ---------- die ----------
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const FACE_ROT = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
const dieEl = document.createElement('div');
dieEl.className = 'die';
dieEl.setAttribute('role', 'button');
dieEl.setAttribute('aria-label', '주사위 굴리기');
dieEl.innerHTML = '<div class="cube">' + [1, 2, 3, 4, 5, 6].map(v => `<div class="face f${v}">${Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[v].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`).join('') + '</div>';
const cubeEl = dieEl.querySelector('.cube');
let spin = 0;
function setDieFace(v, animate) {
  const [rx, ry] = FACE_ROT[v] || [0, 0];
  if (animate) spin += 2;
  cubeEl.style.transition = animate && !FAST ? '' : 'none';
  cubeEl.style.transform = `rotateX(${rx + 360 * spin}deg) rotateY(${ry - 360 * spin}deg) rotateZ(${180 * spin}deg)`;
}
cubeEl.style.transform = 'rotateX(0deg) rotateY(0deg) rotateZ(0deg)';

// ---------- panels / hud ----------
function playerName(i) {
  const pl = st.players[i];
  if (st.mode === 'friends') return `${PAL[pl.c].n} (P${i + 1})`;
  if (pl.human) return '나';
  return st.mode === 'auto' ? `컴퓨터 ${i + 1}` : st.players.length === 2 ? '컴퓨터' : `컴퓨터 ${i}`;
}
function renderPanels() {
  const pnls = $$('.pnl');
  pnls.forEach(p => { p.className = 'pnl' + (+p.dataset.k === 1 || +p.dataset.k === 2 ? ' r' : '') + ' off'; p.innerHTML = ''; });
  st.players.forEach((pl, i) => {
    const k = cornerOf(pl.c), el = pnls.find(p => +p.dataset.k === k), P = PAL[pl.c];
    el.classList.remove('off');
    el.style.setProperty('--pc', P.m); el.style.setProperty('--pl', P.l); el.style.setProperty('--pd', P.d);
    el.dataset.c = pl.c;
    el.innerHTML = `<div class="ava">${pl.human ? ICON_USER : ICON_BOT}</div><div class="pinfo"><div class="pname">${playerName(i)}</div><div class="dots">${'<b></b>'.repeat(4)}</div></div><div class="dslot"></div>`;
  });
  updatePanels();
}
function updatePanels() {
  const pnls = $$('.pnl');
  st.players.forEach((pl, i) => {
    const el = pnls.find(p => +p.dataset.k === cornerOf(pl.c));
    const home = st.tokens[pl.c].filter(p => p === E.FIN).length;
    el.querySelectorAll('.dots b').forEach((b, q) => b.classList.toggle('on', q < home));
    el.classList.toggle('active', st.phase !== 'over' && i === st.cur);
  });
  const cp = st.players[st.cur], active = pnls.find(p => +p.dataset.k === cornerOf(cp.c));
  const slot = active.querySelector('.dslot');
  if (dieEl.parentNode !== slot) slot.appendChild(dieEl);
  $$('.glow').forEach(g => g.classList.toggle('on', st.phase !== 'over' && +g.dataset.k === cornerOf(cp.c)));
  // 상단 상태
  const P = PAL[cp.c];
  $('#turnPill').style.setProperty('--pc', P.m);
  let txt;
  if (st.phase === 'over') txt = '게임 종료';
  else if (st.mode === 'friends') txt = `${P.n} 차례` + (picking ? ' · 말 선택' : '');
  else if (cp.human) txt = picking ? '움직일 말을 고르세요' : st.phase === 'roll' ? '주사위를 굴리세요' : '내 차례';
  else txt = `${playerName(st.cur)} 차례`;
  $('#turnText').textContent = txt;
}

function logMsg(i, msg) {
  const el = $('#log');
  if (i < 0) { el.innerHTML = ''; return; }
  el.style.setProperty('--lc', PAL[st.players[i].c].l);
  el.innerHTML = `<b>${playerName(i)}</b>${msg}`;
}

// ---------- persistence ----------
function save() {
  if (!st) return;
  lastSnap = JSON.stringify(st);
  if (st.phase === 'over' || st.mode === 'auto') store.del('ludo_game');
  else store.set('ludo_game', st);
}

// ---------- flow ----------
function startRun(state) {
  runId++;
  st = state; busy = false; picking = null;
  viewK = (st.players[0].c + 1) % 4;
  document.body.classList.toggle('fast', FAST);
  $('#boardSvg').innerHTML = boardSVG();
  buildTokens();
  logMsg(-1);
  renderPanels();
  layout();
  if (st.dice) setDieFace(st.dice, false);
  step();
}
function newGame(c) {
  cfg = Object.assign({}, cfg, c || {});
  if (cfg.mode !== 'auto') store.set('ludo_cfg', cfg);
  const s = E.newGame(cfg);
  startRun(s);
  if (!FAST) for (const pl of st.players) tokEls[pl.c].forEach((el, t) => { el.classList.add('pop'); el.querySelector('.bob').style.animationDelay = (t * 0.06 + st.players.indexOf(pl) * 0.1) + 's'; setTimeout(() => { el.classList.remove('pop'); el.querySelector('.bob').style.animationDelay = ''; }, 1200); });
}
function step() {
  const id = runId;
  picking = null;
  clearHighlights();
  save();
  updatePanels();
  if (st.phase === 'over') return finishGame();
  const pl = st.players[st.cur];
  dieEl.classList.toggle('tapme', st.phase === 'roll' && pl.human);
  if (st.phase === 'roll') {
    if (pl.human) return;
    setTimeout(() => { if (id === runId) rollAction(); }, D(650));
    return;
  }
  // move phase
  const moves = E.legalMoves(st, pl.c, st.dice);
  if (!moves.length) { E.endTurn(st, st.dice === 6); return step(); }
  const uniq = E.uniqueMoves(moves);
  if (pl.human && uniq.length > 1) {
    picking = uniq;
    uniq.forEach(m => st.tokens[m.c].forEach((p, t) => { if (p === m.from) tokEls[m.c][t].classList.add('mv'); }));
    updatePanels();
    return;
  }
  const m = pl.human ? uniq[0] : E.cpuPick(st, moves);
  setTimeout(() => { if (id === runId) moveAction(m); }, D(pl.human ? 280 : 420));
}
function clearHighlights() { $$('.tok.mv').forEach(el => el.classList.remove('mv')); }

async function rollAction() {
  if (busy || !st || st.phase !== 'roll') return;
  const id = runId;
  busy = true;
  dieEl.classList.remove('tapme');
  const d = forced.length ? forced.shift() : 1 + Math.floor(Math.random() * 6);
  if (!FAST) { dieEl.classList.remove('rolling'); void dieEl.offsetWidth; dieEl.classList.add('rolling'); }
  sfx('roll');
  setDieFace(d, true);
  await wait(D(720));
  if (id !== runId) return;
  dieEl.classList.remove('rolling');
  sfx(d === 6 ? 'six' : 'land');
  const r = E.applyRoll(st, d);
  const pl = st.players[st.cur];
  if (r.forfeit) {
    logMsg(st.cur, '6이 세 번 나와 차례를 넘겨요');
    toast('6이 세 번! 차례가 넘어가요', 1300); sfx('bad');
    await wait(D(1100)); if (id !== runId) return;
    E.endTurn(st, false); busy = false; return step();
  }
  if (!r.moves.length) {
    logMsg(st.cur, `${d} · 움직일 말이 없어요`);
    if (pl.human || st.mode === 'friends') toast(d === 6 ? '움직일 말이 없어요 · 한 번 더!' : '움직일 수 있는 말이 없어요', 1000);
    await wait(D(pl.human ? 950 : 650)); if (id !== runId) return;
    E.endTurn(st, d === 6); busy = false; return step();
  }
  await wait(D(pl.human ? 120 : 300)); if (id !== runId) return;
  busy = false;
  step();
}

async function hop(el, from, to, dur, fs) {
  el.style.transition = 'none';
  const a = tf(from[0], from[1], fs || 1), b = tf(to[0], to[1], 1);
  const mx = (from[0] + to[0]) / 2, my = (from[1] + to[1]) / 2 - 0.55;
  el.style.transform = b;
  if (FAST) return;
  try {
    await el.animate([{ transform: a }, { transform: `translate(${((mx) * cellPx - cellPx * 0.46).toFixed(2)}px,${((my + 0.3) * cellPx - cellPx * 1.15).toFixed(2)}px) scale(1.12)`, offset: 0.5 }, { transform: b }], { duration: dur, easing: 'ease-in-out' }).finished;
  } catch (e) {}
}
function fxAt(x, y, color, sparks) {
  if (FAST) return;
  const layer = $('#toks');
  const b = document.createElement('div');
  b.className = 'burst'; b.style.setProperty('--bc', color);
  b.style.left = x * cellPx + 'px'; b.style.top = y * cellPx + 'px';
  b.style.zIndex = 400;
  layer.appendChild(b);
  setTimeout(() => b.remove(), 700);
  for (let i = 0; i < sparks; i++) {
    const sp = document.createElement('div'), a = (i / sparks) * Math.PI * 2, r = cellPx * (1.2 + Math.random() * 0.8);
    sp.className = 'spark'; sp.style.setProperty('--bc', i % 2 ? '#fff' : color);
    sp.style.left = x * cellPx + 'px'; sp.style.top = y * cellPx + 'px';
    sp.style.setProperty('--dx', Math.cos(a) * r + 'px'); sp.style.setProperty('--dy', Math.sin(a) * r + 'px');
    sp.style.zIndex = 400;
    layer.appendChild(sp);
    setTimeout(() => sp.remove(), 800);
  }
}

async function moveAction(m) {
  if (busy || !st || st.phase !== 'move') return;
  const id = runId;
  busy = true; picking = null; clearHighlights(); updatePanels();
  const el = tokEls[m.c][m.t];
  const before = st.tokens.map(a => a.slice());
  const res = E.applyMove(st, m);
  // 잡힌 말은 이동 애니메이션 동안 제자리에 둔다
  const capturedNow = res.captured;
  capturedNow.forEach(v => { st.tokens[v.c][v.t] = v.from; });
  st.tokens[m.c][m.t] = m.from;
  // 경로 hop
  el.style.zIndex = 900;
  let cur = [el._x, el._y], curS = el._s || 1;
  const path = m.from === -1 ? [0] : Array.from({ length: m.to - m.from }, (_, i) => m.from + 1 + i);
  if (m.from === -1) sfx('out');
  for (const p of path) {
    const nxt = viewCenter(m.c, m.t, p);
    if (m.from !== -1) sfx('hop');
    await hop(el, cur, nxt, m.from === -1 ? 320 : 175, curS);
    if (id !== runId) return;
    cur = nxt; curS = 1;
    el._x = nxt[0]; el._y = nxt[1]; el._s = 1;
  }
  st.tokens[m.c][m.t] = m.to;
  if (capturedNow.length) {
    capturedNow.forEach(v => { st.tokens[v.c][v.t] = -1; });
    sfx('capture');
    fxAt(cur[0], cur[1], PAL[m.c].m, 12);
    if (!FAST) { $('#board').classList.remove('shakeb'); void $('#board').offsetWidth; $('#board').classList.add('shakeb'); }
    await Promise.all(capturedNow.map(async v => {
      const ve = tokEls[v.c][v.t];
      const [tx, ty] = viewCenter(v.c, v.t, -1);
      ve.style.transition = 'none'; ve.style.zIndex = 950;
      const a = tf(ve._x, ve._y, ve._s), b = tf(tx, ty, 1);
      ve.style.transform = b; ve._x = tx; ve._y = ty; ve._s = 1;
      if (FAST) return;
      try {
        await ve.animate([{ transform: a }, { transform: a + ' scale(1.4) rotate(-25deg)', offset: 0.18 }, { transform: tf((ve._x + cur[0]) / 2, Math.min(ty, cur[1]) - 2.2, 1.3) + ' rotate(360deg)', offset: 0.6 }, { transform: b }], { duration: 650, easing: 'ease-in-out' }).finished;
      } catch (e) {}
    }));
    if (id !== runId) return;
  }
  if (capturedNow.length) logMsg(st.cur, `${PAL[capturedNow[0].c].n} 말을 잡았어요!`);
  else if (res.finished) logMsg(st.cur, '말 하나가 집에 도착!');
  else if (m.from === -1) logMsg(st.cur, '새 말 출발!');
  else logMsg(st.cur, `${st.dice}칸 이동`);
  if (res.finished) { sfx('home'); fxAt(...viewCenter(m.c, m.t, E.FIN), PAL[m.c].l, 14); }
  placeTokens(true);
  void before;
  const extra = st.dice === 6 || capturedNow.length > 0 || res.finished;
  const pl = st.players[st.cur];
  await wait(D(capturedNow.length ? 250 : 160));
  if (id !== runId) return;
  E.endTurn(st, extra);
  if (st.phase !== 'over' && extra && (pl.human || st.mode === 'friends')) {
    toast(capturedNow.length ? '잡았다! 한 번 더!' : res.finished ? '도착! 한 번 더!' : '6! 한 번 더!', 900);
  }
  busy = false;
  step();
}

function onBoardTap(e) {
  audio();
  if (!picking || busy) return;
  const r = $('#toks').getBoundingClientRect();
  const px = (e.clientX - r.left) / cellPx, py = (e.clientY - r.top) / cellPx;
  let best = null, bd = 1.25;
  for (const m of picking) {
    st.tokens[m.c].forEach((p, t) => {
      if (p !== m.from) return;
      const el = tokEls[m.c][t];
      const cx = el._x, cy = el._y + 0.3 - 0.6 * el._s;
      const dd = Math.hypot(px - cx, py - cy);
      if (dd < bd) { bd = dd; best = { ...m, t }; }
    });
  }
  if (best) { sfx('select'); moveAction(best); }
}
function onDieTap() {
  audio();
  if (!st || busy || st.phase !== 'roll' || !st.players[st.cur].human) return;
  rollAction();
}

// ---------- end ----------
async function finishGame() {
  const id = runId;
  $$('.glow').forEach(g => g.classList.remove('on'));
  const w = st.players.find(p => p.c === st.winner);
  const humanWon = st.mode === 'cpu' && w && w.human;
  if (st.mode === 'cpu') {
    store.set('ludo_played', (+store.get('ludo_played', 0) || 0) + 1);
    if (humanWon) store.set('ludo_wins', (+store.get('ludo_wins', 0) || 0) + 1);
  }
  window.__ludoResult = { winner: st.winner, turns: st.turns, games: (window.__ludoResult ? window.__ludoResult.games : 0) + 1 };
  await wait(D(700));
  if (id !== runId) return;
  const rk = E.ranking(st);
  const wi = st.players.indexOf(w);
  if (st.mode === 'cpu') {
    $('#winTitle').textContent = humanWon ? '승리!' : '아쉬워요!';
    $('#winInfo').textContent = humanWon ? `통산 ${store.get('ludo_wins', 0)}승 달성` : `${playerName(wi)}가 먼저 도착했어요`;
  } else {
    $('#winTitle').textContent = `${PAL[st.winner].n} 승리!`;
    $('#winInfo').textContent = `${st.turns}턴 만에 모든 말이 도착했어요`;
  }
  $('#rankList').innerHTML = rk.map((pl, i) => {
    const home = st.tokens[pl.c].filter(p => p === E.FIN).length;
    return `<div class="rk${i === 0 ? ' first' : ''}"><span class="no">${i + 1}</span><span class="cd" style="--pc:${PAL[pl.c].m}"></span><span class="nm">${playerName(st.players.indexOf(pl))}</span><em>${home}/4 도착</em></div>`;
  }).join('');
  if (humanWon || st.mode !== 'cpu') { sfx('win'); confetti(); } else sfx('lose');
  $('#win').classList.add('show');
}

// ---------- setup ----------
function renderSetup() {
  $$('#optMode button').forEach(b => b.classList.toggle('on', b.dataset.v === cfg.mode));
  $$('#optCount button').forEach(b => b.classList.toggle('on', +b.dataset.v === cfg.count));
  $('#colorLabel').textContent = cfg.mode === 'friends' ? '첫 번째 플레이어 색' : '내 색';
  $('#optColor').innerHTML = PAL.map((p, c) => `<button data-c="${c}" class="${c === cfg.human ? 'on' : ''}" aria-label="${p.n}"><svg viewBox="0 0 40 50">${pinSVG(c).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg></button>`).join('');
  $$('#optColor button').forEach(b => b.onclick = () => { cfg.human = +b.dataset.c; sfx('select'); renderSetup(); });
  const wins = store.get('ludo_wins', 0), played = store.get('ludo_played', 0);
  $('#stats').innerHTML = `<span>승리 <b>${wins}</b></span><span>·</span><span>플레이 <b>${played}</b></span>`;
}
function openSetup() {
  const resumable = st && st.phase !== 'over';
  if (resumable) runId++; // 진행 중 게임 일시정지
  busy = false;
  $('#resumeBtn').classList.toggle('hide', !resumable);
  renderSetup();
  $('#setup').classList.add('show');
}
$$('#optMode button').forEach(b => b.onclick = () => { cfg.mode = b.dataset.v; sfx('select'); renderSetup(); });
$$('#optCount button').forEach(b => b.onclick = () => { cfg.count = +b.dataset.v; sfx('select'); renderSetup(); });
$('#startBtn').onclick = () => { audio(); sfx('select'); $('#setup').classList.remove('show'); newGame(); };
$('#resumeBtn').onclick = () => {
  audio(); $('#setup').classList.remove('show');
  let s = null; try { s = JSON.parse(lastSnap); } catch (e) {}
  if (E.valid(s)) startRun(s); else newGame();
};
$('#againBtn').onclick = () => { audio(); $('#win').classList.remove('show'); newGame(); };
$('#menuBtn').onclick = () => { $('#win').classList.remove('show'); openSetup(); };
$('#newBtn').onclick = () => { audio(); if ($('#win').classList.contains('show')) return; openSetup(); };
$('#mute').onclick = () => { muted = !muted; store.set('ludo_mute', muted); $('#mute').innerHTML = muted ? ICON_OFF : ICON_ON; if (!muted) sfx('select'); };
$('#toks').addEventListener('pointerdown', e => { e.preventDefault(); onBoardTap(e); });
dieEl.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); onDieTap(); });
addEventListener('keydown', e => {
  if ((e.code === 'Space' || e.code === 'Enter') && !$('#setup').classList.contains('show') && !$('#win').classList.contains('show')) { e.preventDefault(); onDieTap(); }
});

// ---------- toast / confetti ----------
let toastT;
function toast(msg, ms = 1600) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), FAST ? 50 : ms);
}
function confetti() {
  if (FAST) return;
  const cv = $('#fx'), g = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
  const W = cv.width = innerWidth * dpr, H = cv.height = innerHeight * dpr;
  const cols = PAL.map(p => p.m).concat(['#fff', '#ffd54a']);
  const ps = Array.from({ length: 170 }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.45,
    vx: (Math.random() - 0.5) * W * 0.022, vy: -Math.random() * H * 0.026 - H * 0.006,
    r: (5 + Math.random() * 6) * dpr, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3,
  }));
  let f = 0;
  (function frame() {
    g.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.vy += H * 0.0009; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore();
    }
    if (++f < 190) requestAnimationFrame(frame); else g.clearRect(0, 0, W, H);
  })();
}

// ---------- debug hooks (테스트용) ----------
window.__ludo = {
  E,
  state: () => st,
  isBusy: () => busy,
  picking: () => picking,
  start: c => { $('#setup').classList.remove('show'); $('#win').classList.remove('show'); newGame(c); },
  setDice: arr => { forced = arr.slice(); },
  load: s => { $('#setup').classList.remove('show'); $('#win').classList.remove('show'); startRun(s); },
};

// ---------- boot ----------
let rz;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(layout, 60); });
$('#mute').innerHTML = muted ? ICON_OFF : ICON_ON;
buildDefs();
(function boot() {
  if (QS.get('auto') === '1') { newGame({ mode: 'auto', count: 4, human: 0 }); return; }
  const saved = store.get('ludo_game', null);
  if (E.valid(saved) && saved.phase !== 'over') { startRun(saved); toast('이어서 플레이해요', 1200); return; }
  st = E.newGame(cfg);
  viewK = (st.players[0].c + 1) % 4;
  $('#boardSvg').innerHTML = boardSVG();
  buildTokens(); renderPanels(); layout();
  $$('.glow').forEach(g => g.classList.remove('on'));
  $$('.pnl').forEach(p => p.classList.remove('active'));
  st = null;
  openSetup();
})();
