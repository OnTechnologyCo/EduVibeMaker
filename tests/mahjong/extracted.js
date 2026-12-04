
// ==MODEL START== (DOM 없이 node에서도 실행 가능)
const HALF = 2;
const faceGroup = f => f < 34 ? f : (f < 38 ? 34 : 35);
function rng(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffleArr(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// 좌표 단위: 패 1칸. x,y는 0.5 단위 허용. z는 층.
function R(t, z, x, y, w, h) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) t.push([Math.round((x + i) * HALF), Math.round((y + j) * HALF), z]); }
const LAYOUTS = [
  { name: '첫걸음', b: t => { R(t, 0, 0, 0, 4, 6); R(t, 1, 1, 1, 2, 4); R(t, 2, 1, 2, 2, 2); } },
  { name: '쌍둥이 탑', b: t => { R(t, 0, 0, 0, 2, 6); R(t, 0, 3, 0, 2, 6); R(t, 0, 2, 2, 1, 2); R(t, 1, 0, 1, 2, 4); R(t, 1, 3, 1, 2, 4); R(t, 2, 0.5, 2, 1, 2); R(t, 2, 3.5, 2, 1, 2); } },
  { name: '다이아몬드', b: t => {
    R(t, 0, 2, 0, 2, 1); R(t, 0, 1, 1, 4, 1); R(t, 0, 0, 2, 6, 4); R(t, 0, 1, 6, 4, 1); R(t, 0, 2, 7, 2, 1);
    R(t, 1, 2, 1, 2, 1); R(t, 1, 1, 2, 4, 4); R(t, 1, 2, 6, 2, 1);
    R(t, 2, 2, 3, 2, 2); } },
  { name: '성', b: t => {
    R(t, 0, 0, 0, 6, 7);
    R(t, 1, 0, 0, 2, 2); R(t, 1, 4, 0, 2, 2); R(t, 1, 0, 5, 2, 2); R(t, 1, 4, 5, 2, 2); R(t, 1, 2, 2.5, 2, 2);
    R(t, 2, 0.5, 0.5, 1, 1); R(t, 2, 4.5, 0.5, 1, 1); R(t, 2, 0.5, 5.5, 1, 1); R(t, 2, 4.5, 5.5, 1, 1); R(t, 2, 2.5, 2.5, 1, 2); } },
  { name: '나비', b: t => {
    R(t, 0, 0, 1, 3, 3); R(t, 0, 4, 1, 3, 3); R(t, 0, 0, 5, 3, 3); R(t, 0, 4, 5, 3, 3); R(t, 0, 3, 1.5, 1, 6); R(t, 0, 2, 0, 1, 1); R(t, 0, 4, 0, 1, 1);
    R(t, 1, 0.5, 1.5, 2, 2); R(t, 1, 4.5, 1.5, 2, 2); R(t, 1, 0.5, 5.5, 2, 2); R(t, 1, 4.5, 5.5, 2, 2); R(t, 1, 3, 2, 1, 5);
    R(t, 2, 1, 2, 1, 1); R(t, 2, 5, 2, 1, 1); R(t, 2, 1, 6, 1, 1); R(t, 2, 5, 6, 1, 1); R(t, 2, 3, 3, 1, 3); } },
  { name: '피라미드', b: t => { R(t, 0, 0, 0, 6, 8); R(t, 1, 1, 1, 4, 6); R(t, 2, 2, 2, 2, 4); } },
  { name: '하트', b: t => {
    R(t, 0, 0.5, 0, 2, 1); R(t, 0, 4.5, 0, 2, 1); R(t, 0, 0, 1, 7, 3); R(t, 0, 0.5, 4, 6, 1); R(t, 0, 1, 5, 5, 1); R(t, 0, 1.5, 6, 4, 1); R(t, 0, 2, 7, 3, 1); R(t, 0, 2.5, 8, 2, 1); R(t, 0, 3, 9, 1, 1);
    R(t, 1, 0.5, 1, 2, 1); R(t, 1, 4.5, 1, 2, 1); R(t, 1, 0.5, 2, 6, 2); R(t, 1, 1, 4, 5, 1); R(t, 1, 1.5, 5, 4, 1); R(t, 1, 2, 6, 3, 1); R(t, 1, 2.5, 7, 2, 1);
    R(t, 2, 1, 2, 5, 1); R(t, 2, 1.5, 3, 4, 1); R(t, 2, 2, 4, 3, 1); } },
  { name: '세 기둥', b: t => {
    R(t, 0, 0, 0, 7, 8);
    R(t, 1, 0, 0, 1, 8); R(t, 1, 3, 0, 1, 8); R(t, 1, 6, 0, 1, 8);
    R(t, 2, 0, 2, 1, 4); R(t, 2, 3, 2, 1, 4); R(t, 2, 6, 2, 1, 4);
    R(t, 3, 0, 3, 1, 2); R(t, 3, 6, 3, 1, 2); } },
  { name: '등불', b: t => {
    R(t, 0, 1, 0, 5, 9); R(t, 0, 0, 2, 1, 5); R(t, 0, 6, 2, 1, 5);
    R(t, 1, 1.5, 0.5, 4, 8); R(t, 2, 2, 2, 3, 5); R(t, 3, 3, 3.5, 1, 2); } },
  { name: '산', b: t => { R(t, 0, 0, 0, 7, 10); R(t, 1, 1, 1, 5, 6); R(t, 2, 1.5, 2, 4, 3); } },
  { name: '요새', b: t => {
    R(t, 0, 0, 0, 7, 10);
    R(t, 1, 0, 0, 7, 1); R(t, 1, 0, 9, 7, 1); R(t, 1, 0, 1, 1, 8); R(t, 1, 6, 1, 1, 8); R(t, 1, 2, 2, 3, 6);
    R(t, 2, 2.5, 3, 2, 3); } },
  { name: '계단식 정원', b: t => { R(t, 0, 0, 0, 7, 10); R(t, 1, 0.5, 0.5, 6, 9); R(t, 2, 1.5, 2, 4, 2); } },
  { name: '거북이', b: t => {
    R(t, 0, 1, 1, 5, 9); R(t, 0, 0, 1.5, 1, 2); R(t, 0, 6, 1.5, 1, 2); R(t, 0, 0, 6.5, 1, 2); R(t, 0, 6, 6.5, 1, 2); R(t, 0, 2.5, 0, 2, 1); R(t, 0, 3, 10, 1, 1);
    R(t, 1, 1, 1, 5, 9); R(t, 2, 1.5, 1.5, 4, 8); R(t, 3, 2.5, 3, 2, 5); R(t, 4, 3, 5, 1, 1); } },
];

function buildLayout(idx) {
  const raw = [];
  LAYOUTS[idx].b(raw);
  raw.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
  const minX = Math.min(...raw.map(p => p[0])), minY = Math.min(...raw.map(p => p[1]));
  const tiles = raw.map(([x, y, z]) => ({ x: x - minX, y: y - minY, z }));
  const n = tiles.length, above = [], left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = tiles[i]; above.push([]); left.push([]); right.push([]);
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const b = tiles[j], dx = b.x - a.x, dy = Math.abs(b.y - a.y);
      if (b.z > a.z && Math.abs(dx) < 2 && dy < 2) above[i].push(j);
      else if (b.z === a.z && dy < 2) { if (dx === -2) left[i].push(j); else if (dx === 2) right[i].push(j); }
    }
  }
  return { idx, name: LAYOUTS[idx].name, tiles, n, above, left, right };
}
const layoutForLevel = lv => lv <= LAYOUTS.length ? lv - 1 : 3 + ((lv - LAYOUTS.length - 1) % (LAYOUTS.length - 3));

function isFree(L, rem, i) {
  if (rem[i]) return false;
  for (const j of L.above[i]) if (!rem[j]) return false;
  let lo = true, ro = true;
  for (const j of L.left[i]) if (!rem[j]) { lo = false; break; }
  if (lo) return true;
  for (const j of L.right[i]) if (!rem[j]) { ro = false; break; }
  return ro;
}
function freeList(L, rem) { const f = []; for (let i = 0; i < L.n; i++) if (isFree(L, rem, i)) f.push(i); return f; }

// 위치만 보고 무작위로 "자유로운 두 칸"을 제거해 나가는 순서를 만든다. 이 역순이 곧 해답이 된다.
function removalOrder(L, rem0, r, attempts) {
  const total = rem0.reduce((s, v) => s + (v ? 0 : 1), 0);
  for (let a = 0; a < attempts; a++) {
    const rem = rem0.slice(), order = [];
    let left = total, ok = true;
    while (left > 0) {
      const free = freeList(L, rem);
      if (free.length < 2) { ok = false; break; }
      let pick = null;
      for (let k = 0; k < 14 && !pick; k++) {
        const p = Math.floor(r() * free.length);
        let q = Math.floor(r() * (free.length - 1)); if (q >= p) q++;
        const i = free[p], j = free[q];
        rem[i] = rem[j] = true;
        const good = left === 2 || freeList(L, rem).length >= 2;
        rem[i] = rem[j] = false;
        if (good) pick = [i, j];
      }
      if (!pick) { ok = false; break; }
      rem[pick[0]] = rem[pick[1]] = true; left -= 2; order.push(pick);
    }
    if (ok) return order;
  }
  return null;
}

function makePairs(nPairs, r) {
  // 수패·삭패·만패·자패·꽃/계절이 고르게 섞이도록 번갈아 뽑는다
  const cats = [[0, 9], [9, 18], [18, 27], [27, 34], [34, 36]].map(([a, b]) => shuffleArr(Array.from({ length: b - a }, (_, k) => a + k), r));
  const pattern = shuffleArr([0, 1, 2, 3], r).concat(shuffleArr([0, 1, 2, 4], r), shuffleArr([0, 1, 2, 3], r));
  const groups = [];
  for (let k = 0; groups.length < 36; k++) { const c = cats[pattern[k % pattern.length]]; if (c.length) groups.push(c.pop()); else if (k > 400) break; }
  const pairs = [];
  for (const g of groups) {
    if (pairs.length >= nPairs) break;
    const need = Math.min(2, nPairs - pairs.length);
    if (g < 34) { for (let q = 0; q < need; q++) pairs.push([g, g]); }
    else {
      const base = g === 34 ? 34 : 38, fs = shuffleArr([base, base + 1, base + 2, base + 3], r);
      for (let q = 0; q < need; q++) pairs.push([fs[2 * q], fs[2 * q + 1]]);
    }
  }
  return shuffleArr(pairs, r);
}

function generateDeal(lv) {
  const L = buildLayout(layoutForLevel(lv));
  const r = rng(lv * 7919 + 1013);
  const rem = new Array(L.n).fill(false);
  const order = removalOrder(L, rem, r, 600);
  const pairs = makePairs(L.n / 2, r);
  const faces = new Array(L.n).fill(0);
  if (order) order.forEach(([a, b], k) => { faces[a] = pairs[k][0]; faces[b] = pairs[k][1]; });
  else { const fl = shuffleArr(pairs.flat(), r); fl.forEach((f, i) => { faces[i] = f; }); }
  return { L, faces, order };
}

// 남은 패를 다시 섞는다. 가능하면 풀 수 있는 배치로.
function reshuffle(L, rem, faces, r) {
  const idx = []; for (let i = 0; i < L.n; i++) if (!rem[i]) idx.push(i);
  const byG = new Map();
  idx.forEach(i => { const g = faceGroup(faces[i]); if (!byG.has(g)) byG.set(g, []); byG.get(g).push(faces[i]); });
  const pairs = [];
  byG.forEach(arr => { shuffleArr(arr, r); for (let q = 0; q + 1 < arr.length; q += 2) pairs.push([arr[q], arr[q + 1]]); });
  shuffleArr(pairs, r);
  const nf = faces.slice();
  const order = removalOrder(L, rem, r, 300);
  if (order) order.forEach(([a, b], k) => { nf[a] = pairs[k][0]; nf[b] = pairs[k][1]; });
  else { const fl = shuffleArr(idx.map(i => faces[i]), r); idx.forEach((i, k) => { nf[i] = fl[k]; }); }
  return { faces: nf, solvable: !!order };
}

function availablePairs(L, rem, faces) {
  const byG = new Map(), out = [];
  for (const i of freeList(L, rem)) { const g = faceGroup(faces[i]); if (!byG.has(g)) byG.set(g, []); byG.get(g).push(i); }
  let matches = 0;
  byG.forEach(arr => {
    matches += Math.floor(arr.length / 2);
    for (let a = 0; a < arr.length; a++) for (let b = a + 1; b < arr.length; b++) out.push([arr[a], arr[b]]);
  });
  return { pairs: out, matches };
}

// 제한된 탐색 풀이기(무작위 재시작 DFS). 해답 경로 또는 null.
function solve(L, rem0, faces, budget) {
  const n = L.n, grp = faces.map(faceGroup);
  const idxOf = new Map();
  for (let i = 0; i < n; i++) if (!rem0[i]) { if (!idxOf.has(grp[i])) idxOf.set(grp[i], []); idxOf.get(grp[i]).push(i); }
  const r = rng(n * 131 + 7);
  let nodes = 0;
  const seen = new Set();
  for (let attempt = 0; nodes < budget; attempt++) {
    const rem = rem0.slice(), path = [], cap = nodes + (attempt === 0 ? budget * 0.1 : 250);
    let left = rem.reduce((s, v) => s + (v ? 0 : 1), 0);
    const noise = attempt === 0 ? 0 : 4;
    const cnt = new Map(); idxOf.forEach((arr, g) => cnt.set(g, arr.length));
    const score = (i, j) => {
      let s = 0;
      rem[i] = rem[j] = true;
      for (const k of [i, j]) {
        for (const m of L.left[k]) if (!rem[m] && isFree(L, rem, m)) s++;
        for (const m of L.right[k]) if (!rem[m] && isFree(L, rem, m)) s++;
      }
      for (let m = 0; m < n; m++) if (!rem[m] && (L.above[m].includes(i) || L.above[m].includes(j)) && isFree(L, rem, m)) s += 2;
      // 같은 그룹 나머지 두 장이 서로 덮고 있으면 막다른 길
      const rest = idxOf.get(grp[i]).filter(m => !rem[m]);
      if (rest.length === 2 && (L.above[rest[0]].includes(rest[1]) || L.above[rest[1]].includes(rest[0]))) s -= 100;
      rem[i] = rem[j] = false;
      return s + r() * noise;
    };
    const rec = () => {
      if (left === 0) return true;
      if (++nodes > cap) return false;
      const key = rem.map(v => v ? 1 : 0).join('');
      if (seen.has(key)) return false;
      const byG = new Map();
      for (const i of freeList(L, rem)) { if (!byG.has(grp[i])) byG.set(grp[i], []); byG.get(grp[i]).push(i); }
      let moves = [], safe = null;
      byG.forEach((arr, g) => {
        if (arr.length < 2) return;
        if (arr.length === cnt.get(g)) { if (!safe) safe = [arr[0], arr[1]]; return; }
        for (let a = 0; a < arr.length; a++) for (let b = a + 1; b < arr.length; b++) moves.push([arr[a], arr[b]]);
      });
      if (safe) moves = [safe];
      else if (moves.length > 1) moves = moves.map(m => [score(m[0], m[1]), m]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
      for (const [i, j] of moves) {
        const g = grp[i];
        rem[i] = rem[j] = true; left -= 2; cnt.set(g, cnt.get(g) - 2); path.push([i, j]);
        if (rec()) return true;
        rem[i] = rem[j] = false; left += 2; cnt.set(g, cnt.get(g) + 2); path.pop();
        if (nodes > cap) return false;
      }
      seen.add(key);
      return false;
    };
    if (rec()) return path;
  }
  return null;
}
// ==MODEL END==

const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

// ---------- 패 그림 ----------
const CB = '#1c5aa8', CG = '#14804a', CR = '#cc2f24', INK = '#1d2a55';
const DARK = { [CB]: '#0e3a75', [CG]: '#0a5530', [CR]: '#8c1c14' };
const SERIF = `font-family="'Noto Serif KR','Batang','Songti SC',serif" font-weight="900" text-anchor="middle"`;
function dot(x, y, r, c) {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${(r * 0.62).toFixed(1)}" fill="#fffaf0"/><circle cx="${x}" cy="${y}" r="${(r * 0.34).toFixed(1)}" fill="${c}"/>`;
}
function stick(x, y, h, c, w = 12) {
  const d = DARK[c], hw = w / 2;
  return `<rect x="${x - hw}" y="${y - h / 2}" width="${w}" height="${h}" rx="${hw}" fill="${c}"/>` +
    `<rect x="${x - hw - 1.5}" y="${y - h / 2}" width="${w + 3}" height="4.5" rx="2.2" fill="${d}"/>` +
    `<rect x="${x - hw - 1.5}" y="${y - 2.3}" width="${w + 3}" height="4.6" rx="2.3" fill="${d}"/>` +
    `<rect x="${x - hw - 1.5}" y="${y + h / 2 - 4.5}" width="${w + 3}" height="4.5" rx="2.2" fill="${d}"/>` +
    `<rect x="${x - hw + 2.5}" y="${y - h / 2 + 6}" width="2.6" height="${Math.max(2, h / 2 - 10)}" rx="1.3" fill="#fff" opacity=".45"/>` +
    `<rect x="${x - hw + 2.5}" y="${y + 4.5}" width="2.6" height="${Math.max(2, h / 2 - 10)}" rx="1.3" fill="#fff" opacity=".45"/>`;
}
function faceSvg(f) {
  if (f < 9) {
    const n = f + 1;
    if (n === 1) {
      let s = `<circle cx="45" cy="60" r="36" fill="${CB}"/><circle cx="45" cy="60" r="30" fill="#fffaf0"/><circle cx="45" cy="60" r="26" fill="${CG}"/><circle cx="45" cy="60" r="17" fill="#fffaf0"/><circle cx="45" cy="60" r="12" fill="${CR}"/><circle cx="45" cy="60" r="4.5" fill="#fffaf0"/>`;
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; s += `<circle cx="${(45 + Math.cos(a) * 21.5).toFixed(1)}" cy="${(60 + Math.sin(a) * 21.5).toFixed(1)}" r="2.4" fill="#fffaf0"/>`; }
      return s;
    }
    const P = {
      2: [[45, 33, 18, CG], [45, 87, 18, CB]],
      3: [[21, 25, 14.5, CB], [45, 60, 14.5, CR], [69, 95, 14.5, CG]],
      4: [[25, 33, 15.5, CB], [65, 33, 15.5, CG], [25, 87, 15.5, CG], [65, 87, 15.5, CB]],
      5: [[22, 27, 13.5, CB], [68, 27, 13.5, CG], [45, 60, 13.5, CR], [22, 93, 13.5, CG], [68, 93, 13.5, CB]],
      6: [[26, 21, 13.5, CG], [64, 21, 13.5, CG], [26, 60, 13.5, CR], [64, 60, 13.5, CR], [26, 99, 13.5, CR], [64, 99, 13.5, CR]],
      7: [[18, 17, 10.5, CG], [45, 29, 10.5, CG], [72, 41, 10.5, CG], [27, 72, 11.5, CR], [63, 72, 11.5, CR], [27, 101, 11.5, CR], [63, 101, 11.5, CR]],
      8: [27, 63].flatMap(x => [18, 46, 74, 102].map(y => [x, y, 12.5, CB])),
      9: [[22, CB], [60, CR], [98, CG]].flatMap(([y, c]) => [19, 45, 71].map(x => [x, y, 11.8, c])),
    }[n];
    return P.map(p => dot(...p)).join('');
  }
  if (f < 18) {
    const n = f - 8;
    switch (n) {
      case 1: return `<path d="M45 46 C32 24 16 22 8 32 C22 34 34 42 44 54Z" fill="${CG}"/><path d="M45 46 C58 24 74 22 82 32 C68 34 56 42 46 54Z" fill="#2fa062"/>` + stick(45, 78, 64, CG, 16) + `<circle cx="45" cy="24" r="10" fill="${CR}"/><circle cx="41" cy="21" r="3" fill="#fff" opacity=".5"/>`;
      case 2: return stick(45, 33, 44, CG) + stick(45, 87, 44, CB);
      case 3: return stick(45, 33, 44, CB) + stick(26, 87, 44, CG) + stick(64, 87, 44, CG);
      case 4: return stick(26, 33, 44, CG) + stick(64, 33, 44, CB) + stick(26, 87, 44, CB) + stick(64, 87, 44, CG);
      case 5: return stick(20, 33, 44, CG) + stick(70, 33, 44, CB) + stick(45, 60, 44, CR) + stick(20, 87, 44, CB) + stick(70, 87, 44, CG);
      case 6: return [20, 45, 70].map(x => stick(x, 33, 44, CG) + stick(x, 87, 44, CB)).join('');
      case 7: return stick(45, 21, 30, CR) + [20, 45, 70].map(x => stick(x, 60, 30, CG) + stick(x, 98, 30, CG)).join('');
      case 8: return [15, 35, 55, 75].map((x, k) => stick(x, 33, 44, k % 3 ? CB : CG) + stick(x, 87, 44, k % 3 ? CG : CB)).join('');
      case 9: return [20, 45, 70].map(x => [22, 60, 98].map(y => stick(x, y, 32, x === 45 ? CR : (x === 20 ? CG : CB), 11)).join('')).join('');
    }
  }
  if (f < 27) {
    const n = f - 17;
    return `<text x="45" y="64" font-size="64" fill="${INK}" ${SERIF}>${n}</text><text x="45" y="111" font-size="44" fill="${CR}" ${SERIF}>萬</text>`;
  }
  if (f < 31) return `<text x="45" y="86" font-size="72" fill="${INK}" ${SERIF}>${'東南西北'[f - 27]}</text>`;
  if (f === 31) return `<text x="45" y="89" font-size="80" fill="${CR}" ${SERIF}>中</text>`;
  if (f === 32) return `<text x="45" y="86" font-size="70" fill="${CG}" ${SERIF}>發</text>`;
  if (f === 33) return `<rect x="15" y="15" width="60" height="90" rx="7" fill="none" stroke="${CB}" stroke-width="7"/><rect x="26" y="26" width="38" height="68" rx="3" fill="none" stroke="${CB}" stroke-width="3"/>`;
  if (f < 38) {
    const col = ['#e0457b', '#8e4fc9', '#e59a12', '#2a8fd0'][f - 34];
    let s = `<path d="M45 64 Q41 88 45 112" stroke="${CG}" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M44 96 C56 80 72 80 78 86 C68 96 56 100 44 100Z" fill="${CG}"/><path d="M45 86 C34 74 20 74 13 80 C22 90 34 92 45 90Z" fill="#2fa062"/>`;
    for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / 5; s += `<circle cx="${(45 + Math.cos(a) * 19).toFixed(1)}" cy="${(46 + Math.sin(a) * 19).toFixed(1)}" r="15" fill="${col}"/>`; }
    s += `<circle cx="45" cy="46" r="10" fill="#fff4c2"/><circle cx="45" cy="46" r="5.5" fill="#e8a317"/>`;
    return s;
  }
  const frame = `<rect x="6" y="6" width="78" height="108" rx="10" fill="none" stroke="#c9962e" stroke-width="3.5"/><rect x="12" y="12" width="66" height="96" rx="6" fill="none" stroke="#c9962e" stroke-width="1.5" opacity=".6"/>`;
  switch (f) {
    case 38: return frame + `<ellipse cx="45" cy="96" rx="26" ry="6" fill="#a47a45"/><path d="M45 96 V58" stroke="#2f8a45" stroke-width="5" stroke-linecap="round"/><path d="M45 70 C28 70 18 54 20 36 C36 38 46 52 45 70Z" fill="#3aa35a"/><path d="M45 62 C60 58 70 42 70 26 C54 28 44 42 45 62Z" fill="#6cc46b"/>`;
    case 39: {
      let s = frame + `<circle cx="45" cy="60" r="17" fill="#f7a823"/>`;
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, c = Math.cos(a), si = Math.sin(a); s += `<line x1="${(45 + c * 24).toFixed(1)}" y1="${(60 + si * 24).toFixed(1)}" x2="${(45 + c * 34).toFixed(1)}" y2="${(60 + si * 34).toFixed(1)}" stroke="#e5611c" stroke-width="5.5" stroke-linecap="round"/>`; }
      return s;
    }
    case 40: return frame + `<path d="M45 96 V70" stroke="#8a4a1c" stroke-width="4" stroke-linecap="round"/><path d="M45 20 L51 38 L66 30 L61 48 L78 52 L64 62 L70 76 L52 70 L45 84 L38 70 L20 76 L26 62 L12 52 L29 48 L24 30 L39 38Z" fill="#d9531e" stroke="#b33c12" stroke-width="2" stroke-linejoin="round"/>`;
    default: {
      let s = frame;
      for (let k = 0; k < 3; k++) {
        const a = k * Math.PI / 3, c = Math.cos(a), si = Math.sin(a);
        s += `<line x1="${(45 - si * 34).toFixed(1)}" y1="${(60 - c * 34).toFixed(1)}" x2="${(45 + si * 34).toFixed(1)}" y2="${(60 + c * 34).toFixed(1)}" stroke="#2f7fc4" stroke-width="5" stroke-linecap="round"/>`;
        for (const sg of [1, -1]) {
          const ex = 45 + sg * si * 22, ey = 60 + sg * c * 22;
          for (const side of [1, -1]) {
            const b = a + side * Math.PI / 4;
            s += `<line x1="${ex.toFixed(1)}" y1="${ey.toFixed(1)}" x2="${(ex + sg * Math.sin(b) * 11).toFixed(1)}" y2="${(ey + sg * Math.cos(b) * 11).toFixed(1)}" stroke="#2f7fc4" stroke-width="4" stroke-linecap="round"/>`;
          }
        }
      }
      return s + `<circle cx="45" cy="60" r="6" fill="#2f7fc4"/>`;
    }
  }
}
$('#sprite').innerHTML = Array.from({ length: 42 }, (_, f) => `<symbol id="f${f}" viewBox="0 0 90 120">${faceSvg(f)}</symbol>`).join('');

// ---------- 소리 ----------
let actx = null, noiseBuf = null, muted = store.get('mj_mute', false);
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
function clack(delay = 0, freq = 1900, vol = 0.22) {
  if (muted) return;
  const a = audio(); if (!a) return;
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 0.12, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  }
  const t = a.currentTime + delay, src = a.createBufferSource(), bp = a.createBiquadFilter(), g = a.createGain();
  src.buffer = noiseBuf; bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 2.5;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  src.connect(bp).connect(g).connect(a.destination);
  src.start(t); src.stop(t + 0.12);
}
function sfx(k) {
  switch (k) {
    case 'tap': clack(0, 2100, 0.2); tone(720, 0.05, { type: 'triangle', vol: 0.04 }); break;
    case 'match': clack(0, 1600, 0.3); tone(880, 0.22, { vol: 0.1, delay: 0.03 }); tone(1318.5, 0.3, { vol: 0.09, delay: 0.1 }); break;
    case 'bad': tone(170, 0.12, { type: 'sawtooth', vol: 0.03, to: 120 }); break;
    case 'miss': tone(392, 0.1, { type: 'triangle', vol: 0.07, to: 300 }); break;
    case 'hint': tone(1046.5, 0.16, { vol: 0.08 }); tone(1568, 0.22, { vol: 0.07, delay: 0.1 }); break;
    case 'undo': tone(660, 0.12, { type: 'triangle', vol: 0.07, to: 440 }); break;
    case 'shuffle': for (let q = 0; q < 9; q++) clack(q * 0.045, 1400 + Math.random() * 1400, 0.16); break;
    case 'win': [523.3, 587.3, 659.3, 784, 880, 1046.5, 1318.5].forEach((f, q) => tone(f, 0.3, { type: 'triangle', vol: 0.1, delay: q * 0.08 })); break;
  }
}
const ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
const ICON_EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg>';

// ---------- 게임 상태 ----------
const MAX_SHUFFLE = 3;
const qs = new URLSearchParams(location.search);
let level = parseInt(qs.get('level'), 10) || store.get('mj_level', 1);
if (!(level >= 1)) level = 1;
let dimOn = store.get('mj_dim', true);
let L, faces, rem, undoStack, shufLeft, elapsed, sel = -1, els = [], overlayOn = false, won = false;
let hintPair = null, hintTimer = 0, restartArmed = 0, blockedTold = false, geom = null;
const tilesEl = $('#tiles');

function startLevel(tryRestore) {
  const deal = generateDeal(level);
  L = deal.L;
  faces = deal.faces;
  rem = new Array(L.n).fill(false);
  undoStack = []; shufLeft = MAX_SHUFFLE; elapsed = 0; sel = -1; won = false;
  if (tryRestore) {
    const sv = store.get('mj_save', null);
    if (sv && sv.lv === level && sv.n === L.n && Array.isArray(sv.faces) && sv.faces.length === L.n && typeof sv.rem === 'string' && sv.rem.length === L.n) {
      faces = sv.faces.map(v => v | 0);
      rem = [...sv.rem].map(c => c === '1');
      undoStack = Array.isArray(sv.undo) ? sv.undo : [];
      shufLeft = Math.max(0, Math.min(MAX_SHUFFLE, sv.sh | 0));
      elapsed = sv.t | 0;
    }
  }
  store.set('mj_level', level);
  hideOverlays();
  buildTiles();
  save();
  if (!rem.includes(false)) { won = false; win(); }
  else checkStuck();
}

function save() {
  if (!L || won) return;
  store.set('mj_save', { lv: level, n: L.n, faces, rem: rem.map(v => v ? '1' : '0').join(''), undo: undoStack.slice(-200), sh: shufLeft, t: elapsed });
}

function buildTiles() {
  tilesEl.classList.add('noanim');
  tilesEl.innerHTML = '';
  els = L.tiles.map((t, i) => {
    const el = document.createElement('div');
    el.className = 'tile' + (rem[i] ? ' removed' : '');
    el.dataset.i = i;
    el.innerHTML = `<div class="face"><svg viewBox="0 0 90 120"><use href="#f${faces[i]}"/></svg></div>`;
    el._face = el.firstChild;
    el._use = el.querySelector('use');
    el.dataset.f = faces[i];
    el.addEventListener('pointerdown', e => { e.preventDefault(); onTap(i); });
    tilesEl.appendChild(el);
    return el;
  });
  place();
  refresh();
  requestAnimationFrame(() => requestAnimationFrame(() => tilesEl.classList.remove('noanim')));
}

function place() {
  if (!L) return;
  const board = $('#board');
  const bw = board.clientWidth - 8, bh = board.clientHeight - 8;
  const HR = 1.3, ER = 0.1;
  let minL = 1e9, maxR = -1e9, minT = 1e9, maxB = -1e9;
  for (const t of L.tiles) {
    const l = t.x / 2 - t.z * ER, tp = t.y / 2 * HR - t.z * ER;
    minL = Math.min(minL, l); maxR = Math.max(maxR, l + 1 + ER * 0.3);
    minT = Math.min(minT, tp); maxB = Math.max(maxB, tp + HR + ER * 0.3);
  }
  let W = Math.min(bw / (maxR - minL), bh / (maxB - minT), 112);
  W = Math.max(16, Math.floor(W / 2) * 2);
  const H = Math.round(W * HR / 2) * 2, e = Math.max(2, Math.round(W * ER));
  const fw = W - e - 1, fh = H - e - 1;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const pos = L.tiles.map(t => {
    const lx = t.x / 2 * W - t.z * e, ly = t.y / 2 * H - t.z * e;
    x0 = Math.min(x0, lx); y0 = Math.min(y0, ly); x1 = Math.max(x1, lx + W); y1 = Math.max(y1, ly + H);
    return [lx, ly];
  });
  const ox = Math.round((board.clientWidth - (x1 - x0)) / 2 - x0), oy = Math.round((board.clientHeight - (y1 - y0)) / 2 - y0);
  const shades = [];
  for (let k = 1; k <= e; k++) {
    const u = (k - 1) / Math.max(1, e - 1);
    const c = [[228, 216, 184], [150, 128, 86]].reduce((a, b) => a.map((v, q) => Math.round(v + (b[q] - v) * u)));
    shades.push(`${k}px ${k}px 0 rgb(${c.join(',')})`);
  }
  shades.push(`${e + 1}px ${e + 2}px ${Math.round(e * 1.4)}px rgba(0,0,0,.38)`);
  shades.push('inset 0 1px 0 #fff', 'inset -1px -1px 0 rgba(120,100,60,.12)');
  tilesEl.style.setProperty('--ext', shades.join(','));
  tilesEl.style.setProperty('--fw', fw + 'px');
  tilesEl.style.setProperty('--fh', fh + 'px');
  tilesEl.style.setProperty('--rad', Math.max(3, Math.round(W * 0.09)) + 'px');
  tilesEl.style.setProperty('--bw', Math.max(2, Math.round(W * 0.05)) + 'px');
  L.tiles.forEach((t, i) => {
    const el = els[i];
    el.style.left = (pos[i][0] + ox) + 'px';
    el.style.top = (pos[i][1] + oy) + 'px';
    el.style.zIndex = t.z * 1000 + t.y * 20 + t.x + 1;
  });
  geom = { W, H, e };
}

function refresh() {
  let left = 0;
  for (let i = 0; i < L.n; i++) {
    if (rem[i]) continue;
    left++;
    els[i].classList.toggle('blk', !isFree(L, rem, i));
    els[i].classList.toggle('sel', i === sel);
  }
  const av = availablePairs(L, rem, faces);
  $('#lvl').textContent = level;
  $('#lname').textContent = `${L.name} · ${L.n}패`;
  $('#left').textContent = left;
  $('#pairs').textContent = av.matches;
  $('#pairsPill').classList.toggle('warn', left > 0 && av.matches === 0);
  $('#undo').disabled = !undoStack.length;
  $('#shufBadge').textContent = shufLeft;
  $('#shuffle').disabled = shufLeft <= 0;
  $('#mute').innerHTML = muted ? ICON_OFF : ICON_ON;
  $('#dimBtn').innerHTML = dimOn ? ICON_EYE : ICON_EYE_OFF;
  $('#dimBtn').classList.toggle('off', !dimOn);
  tilesEl.classList.toggle('dim', dimOn);
  updateTime();
  return { left, av };
}
function updateTime() {
  const m = Math.floor(elapsed / 60), s = elapsed % 60;
  $('#time').textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function clearHint() {
  clearTimeout(hintTimer);
  if (hintPair) hintPair.forEach(i => els[i] && els[i].classList.remove('hint'));
  hintPair = null;
}
function setSel(i) {
  if (sel >= 0 && els[sel]) els[sel].classList.remove('sel');
  sel = i;
  if (i >= 0) els[i].classList.add('sel');
}
function shake(i) {
  const f = els[i]._face;
  f.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px) rotate(-2deg)' }, { transform: 'translateX(5px) rotate(2deg)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 300 });
  els[i].classList.add('shake');
  setTimeout(() => els[i] && els[i].classList.remove('shake'), 320);
}

function onTap(i) {
  audio();
  if (overlayOn || won || rem[i]) return;
  if (!isFree(L, rem, i)) {
    shake(i); sfx('bad');
    if (!blockedTold) { blockedTold = true; toast('위에 패가 있거나 양옆이 막힌 패는 고를 수 없어요'); }
    return;
  }
  if (sel < 0) { if (!hintPair || !hintPair.includes(i)) clearHint(); setSel(i); sfx('tap'); return; }
  if (sel === i) { setSel(-1); sfx('tap'); return; }
  if (faceGroup(faces[sel]) === faceGroup(faces[i])) { doMatch(sel, i); return; }
  shake(sel); sfx('miss'); clearHint(); setSel(i);
}

function tileCenter(i) {
  const r = els[i].getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}

function doMatch(a, b) {
  clearHint();
  setSel(-1);
  const [ax, ay] = tileCenter(a), [bx, by] = tileCenter(b);
  rem[a] = rem[b] = true;
  undoStack.push([a, b]);
  sfx('match');
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const sx = bx >= ax ? 1 : -1, half = geom.W * 0.46;
  const tgt = { [a]: [mx - sx * half - ax, my - ay], [b]: [mx + sx * half - bx, my - by] };
  for (const i of [a, b]) {
    const el = els[i];
    el.classList.remove('sel', 'hint');
    el.classList.add('fly');
    el.style.zIndex = 90000;
    const [dx, dy] = tgt[i];
    const anim = el.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.9}px,${dy * 0.9 - 10}px) scale(1.08)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px,${dy - 14}px) scale(.7)`, opacity: 0 },
    ], { duration: 460, easing: 'ease-in-out', fill: 'forwards' });
    el._anim = anim;
    anim.onfinish = () => { if (rem[i]) el.classList.add('removed'); el.classList.remove('fly'); anim.cancel(); el._anim = null; restoreZ(i); };
  }
  setTimeout(() => burst(mx, my - 10, 26, ['#ffe08a', '#fff6d6', '#ffd24a', '#8ff0d6']), 250);
  const { left } = refresh();
  save();
  if (left === 0) { won = true; setTimeout(win, 520); return; }
  checkStuck(560);
}
function restoreZ(i) { const t = L.tiles[i]; els[i].style.zIndex = t.z * 1000 + t.y * 20 + t.x + 1; }

let stuckTimer = 0;
function checkStuck(delay = 0) {
  clearTimeout(stuckTimer);
  stuckTimer = setTimeout(() => {
    if (won || overlayOn) return;
    if (rem.includes(false) && availablePairs(L, rem, faces).matches === 0) showStuck();
  }, delay);
}
function showStuck() {
  setSel(-1); clearHint();
  $('#stuckShuffle').disabled = shufLeft <= 0;
  $('#stuckShuffle').textContent = `섞기 (${shufLeft}회 남음)`;
  $('#stuckUndo').disabled = !undoStack.length;
  $('#stuckMsg').innerHTML = shufLeft > 0 ? '더 이상 맞출 수 있는 패가 없어요.<br>패를 섞어서 계속해 보세요.' : '섞기를 모두 썼어요.<br>되돌리거나 처음부터 다시 해 보세요.';
  $('#stuckRestart').style.display = shufLeft > 0 ? 'none' : '';
  $('#stuck').classList.add('show');
  overlayOn = true;
  sfx('miss');
}
function hideOverlays() {
  $('#stuck').classList.remove('show');
  $('#win').classList.remove('show');
  overlayOn = false;
}

function undo() {
  if (won || !undoStack.length) return;
  hideOverlays(); clearHint(); setSel(-1);
  const u = undoStack.pop();
  if (Array.isArray(u)) {
    for (const i of u) {
      rem[i] = false;
      const el = els[i];
      if (el._anim) { el._anim.cancel(); el._anim = null; }
      el.classList.remove('removed', 'fly');
      restoreZ(i);
      el.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.05)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 280, easing: 'ease-out' });
    }
  } else if (u && Array.isArray(u.faces)) {
    faces = u.faces.slice();
    els.forEach((el, i) => { el._use.setAttribute('href', '#f' + faces[i]); el.dataset.f = faces[i]; });
  }
  sfx('undo');
  refresh(); save();
  checkStuck(300);
}

function doShuffle() {
  if (won) return;
  if (shufLeft <= 0) { toast('섞기를 모두 사용했어요'); return; }
  hideOverlays(); clearHint(); setSel(-1);
  shufLeft--;
  undoStack.push({ faces: faces.slice() });
  const res = reshuffle(L, rem, faces, rng((Date.now() ^ (elapsed * 131) ^ (level * 7)) | 0));
  sfx('shuffle');
  els.forEach((el, i) => {
    if (rem[i]) return;
    el._face.animate([{ transform: 'rotateY(0) scale(1)' }, { transform: 'rotateY(90deg) scale(.9)', offset: 0.5 }, { transform: 'rotateY(0) scale(1)' }], { duration: 420, easing: 'ease-in-out', delay: Math.random() * 120 });
  });
  setTimeout(() => {
    faces = res.faces;
    els.forEach((el, i) => { el._use.setAttribute('href', '#f' + faces[i]); el.dataset.f = faces[i]; });
    refresh(); save();
    if (!res.solvable) toast('섞었지만 이 배치는 끝까지 풀기 어려울 수 있어요');
    checkStuck(400);
  }, 250);
  refresh();
}

function hint() {
  if (won || overlayOn) return;
  clearHint(); setSel(-1);
  const av = availablePairs(L, rem, faces);
  if (!av.pairs.length) { showStuck(); return; }
  const path = solve(L, rem, faces, L.n > 90 ? 12000 : 20000);
  let pair = path && path.length ? path[0] : null;
  if (!pair) {
    pair = av.pairs[0];
    toast('이 짝을 맞추면 막힐 수도 있어요. 섞기를 고려해 보세요', 2600);
  }
  hintPair = pair;
  pair.forEach(i => els[i].classList.add('hint'));
  sfx('hint');
  hintTimer = setTimeout(clearHint, 3500);
}

function restart() {
  if (won) return;
  const now = Date.now();
  if (now - restartArmed > 2500) { restartArmed = now; toast('한 번 더 누르면 이 레벨을 처음부터 시작해요', 2500); return; }
  restartArmed = 0;
  store.del('mj_save');
  startLevel(false);
  sfx('shuffle');
  toast('처음부터 다시 시작해요', 1400);
}

function win() {
  if (overlayOn && $('#win').classList.contains('show')) return;
  won = true;
  clearTimeout(stuckTimer);
  hideOverlays();
  sfx('win'); confetti();
  store.set('mj_level', level + 1);
  store.del('mj_save');
  const m = Math.floor(elapsed / 60), s = elapsed % 60;
  $('#winTime').textContent = `${m}:${String(s).padStart(2, '0')}`;
  $('#winTiles').textContent = L.n;
  $('#winName').textContent = `레벨 ${level} · ${L.name}`;
  $('#win').classList.add('show');
  overlayOn = true;
}

let toastT;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------- 파티클 ----------
const fxCv = $('#fx'), fxG = fxCv.getContext('2d');
let parts = [], fxRun = false;
function sizeFx() { const d = window.devicePixelRatio || 1; fxCv.width = innerWidth * d; fxCv.height = innerHeight * d; }
function burst(x, y, n, cols) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 4;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, g: 0.06, r: 2 + Math.random() * 3, c: cols[k % cols.length], life: 34 + Math.random() * 20, t: 0, star: true });
  }
  runFx();
}
function confetti() {
  const cols = ['#e8c170', '#cc2f24', '#1c5aa8', '#14804a', '#fffaf0', '#e0457b', '#f7a823'];
  for (let k = 0; k < 180; k++) {
    parts.push({ x: innerWidth / 2 + (Math.random() - 0.5) * innerWidth * 0.3, y: innerHeight * 0.4, vx: (Math.random() - 0.5) * innerWidth * 0.022, vy: -Math.random() * innerHeight * 0.025 - innerHeight * 0.006, g: innerHeight * 0.0009, r: 5 + Math.random() * 6, c: cols[k % cols.length], life: 190, t: 0, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3 });
  }
  runFx();
}
function runFx() {
  if (fxRun) return;
  fxRun = true;
  sizeFx();
  const d = window.devicePixelRatio || 1;
  (function step() {
    fxG.clearRect(0, 0, fxCv.width, fxCv.height);
    parts = parts.filter(p => p.t < p.life);
    for (const p of parts) {
      p.t++; p.vy += p.g; p.vx *= 0.985; p.x += p.vx; p.y += p.vy;
      fxG.save();
      fxG.translate(p.x * d, p.y * d);
      fxG.fillStyle = p.c;
      if (p.star) { fxG.globalAlpha = Math.max(0, 1 - p.t / p.life); fxG.beginPath(); fxG.arc(0, 0, p.r * d, 0, Math.PI * 2); fxG.fill(); }
      else { p.a += p.va; fxG.rotate(p.a); fxG.fillRect(-p.r * d / 2, -p.r * d / 4, p.r * d, p.r * d / 2); }
      fxG.restore();
    }
    if (parts.length) requestAnimationFrame(step);
    else { fxG.clearRect(0, 0, fxCv.width, fxCv.height); fxRun = false; }
  })();
}

// ---------- 이벤트 ----------
$('#undo').onclick = undo;
$('#hint').onclick = hint;
$('#shuffle').onclick = doShuffle;
$('#restart').onclick = restart;
$('#stuckShuffle').onclick = doShuffle;
$('#stuckUndo').onclick = undo;
$('#stuckRestart').onclick = () => { restartArmed = Date.now(); restart(); };
$('#mute').onclick = () => { muted = !muted; store.set('mj_mute', muted); refresh(); if (!muted) sfx('tap'); };
$('#dimBtn').onclick = () => { dimOn = !dimOn; store.set('mj_dim', dimOn); refresh(); toast(dimOn ? '막힌 패를 어둡게 표시해요' : '막힌 패 표시를 껐어요', 1500); };
$('#next').onclick = () => {
  hideOverlays();
  level++;
  if (qs.has('level')) window.history.replaceState(null, '', location.pathname);
  store.del('mj_save');
  startLevel(false);
};
$('#board').addEventListener('pointerdown', e => { if (e.target === e.currentTarget || e.target === tilesEl) { setSel(-1); } });
setInterval(() => {
  if (!L || won || overlayOn || document.hidden) return;
  elapsed++;
  updateTime();
  if (elapsed % 5 === 0) save();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);
let rzT;
addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { place(); if (fxRun) sizeFx(); }, 60); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { els.forEach(el => { el._use.setAttribute('href', el._use.getAttribute('href')); }); });

startLevel(true);
