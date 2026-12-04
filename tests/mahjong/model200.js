const fs = require('fs');
const html = fs.readFileSync('C:/Users/USER/.goclaw/workspace/billionman/games/titles/mahjong/index.html', 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
fs.writeFileSync(__dirname + '/extracted.js', scripts.join('\n'));
const src = scripts[0];
const model = src.slice(src.indexOf('// ==MODEL START=='), src.indexOf('// ==MODEL END=='));
const M = new Function(model + '; return {LAYOUTS,buildLayout,layoutForLevel,isFree,freeList,generateDeal,reshuffle,availablePairs,solve,faceGroup,rng,removalOrder};')();
let fail = 0; const bad = (...a) => { fail++; console.log('FAIL', ...a); };
// layout validation
M.LAYOUTS.forEach((_, i) => {
  const L = M.buildLayout(i);
  let w = 0, h = 0;
  for (const t of L.tiles) { w = Math.max(w, t.x / 2 + 1); h = Math.max(h, t.y / 2 + 1); }
  const zs = Math.max(...L.tiles.map(t => t.z)) + 1;
  if (L.n % 2) bad('odd layout', i, L.n);
  for (let a = 0; a < L.n; a++) for (let b = a + 1; b < L.n; b++) {
    const A = L.tiles[a], B = L.tiles[b];
    if (A.z === B.z && Math.abs(A.x - B.x) < 2 && Math.abs(A.y - B.y) < 2) bad('overlap', i, A, B);
  }
  for (let a = 0; a < L.n; a++) { const A = L.tiles[a]; if (A.z > 0 && !L.tiles.some(B => B.z === A.z - 1 && Math.abs(A.x - B.x) < 2 && Math.abs(A.y - B.y) < 2)) bad('floating', i, A); }
  console.log(`layout ${i} ${L.name}: ${L.n} tiles, ${w}x${h} tiles, ${zs} layers, free at start ${M.freeList(L, new Array(L.n).fill(false)).length}`);
});
// free-tile logic unit test: row of 3
{
  const L = M.buildLayout(0); // 4x6 + 2x4 + 2x2
  const rem = new Array(L.n).fill(false);
  const find = (x, y, z) => L.tiles.findIndex(t => t.x === x * 2 && t.y === y * 2 && t.z === z);
  if (!M.isFree(L, rem, find(0, 0, 0))) bad('corner should be free');
  if (M.isFree(L, rem, find(1, 0, 0))) bad('middle of row should be blocked');
  if (M.isFree(L, rem, find(1, 1, 0))) bad('covered should be blocked');
  if (!M.isFree(L, rem, find(1, 2, 2))) bad('top should be free');
  rem[find(0, 0, 0)] = true;
  if (!M.isFree(L, rem, find(1, 0, 0))) bad('after left removed should be free');
}
const t0 = Date.now();
const lvStats = [];
for (let lv = 1; lv <= 200; lv++) {
  const { L, faces, order } = M.generateDeal(lv);
  if (!order) { bad('no order', lv); continue; }
  if (L.n % 2) bad('odd', lv);
  // face counts
  const cnt = {}; faces.forEach(f => { cnt[f] = (cnt[f] || 0) + 1; });
  const gcnt = {}; faces.forEach(f => { const g = M.faceGroup(f); gcnt[g] = (gcnt[g] || 0) + 1; });
  Object.entries(gcnt).forEach(([g, c]) => { if (c % 2) bad('odd group', lv, g, c); if (c > 4) bad('group >4', lv, g, c); });
  Object.entries(cnt).forEach(([f, c]) => { if (f >= 34 && c > 1) bad('flower/season dup', lv, f, c); });
  if (faces.some(f => !(f >= 0 && f < 42))) bad('bad face', lv);
  // replay order
  const rem = new Array(L.n).fill(false); let ok = true;
  for (const [a, b] of order) {
    if (!M.isFree(L, rem, a) || !M.isFree(L, rem, b) || M.faceGroup(faces[a]) !== M.faceGroup(faces[b])) { ok = false; break; }
    rem[a] = rem[b] = true;
  }
  if (!ok || rem.includes(false)) bad('replay failed', lv);
  // determinism
  const again = M.generateDeal(lv);
  if (again.faces.join() !== faces.join()) bad('non-deterministic', lv);
  // independent solver
  const s0 = Date.now();
  const path = M.solve(L, new Array(L.n).fill(false), faces, 12000);
  if (!path) bad('solver could not solve', lv);
  lvStats.push(`lv${lv}:${L.name}/${L.n} solver ${path ? 'ok' : 'FAIL'} ${Date.now() - s0}ms`);
  // reshuffle mid-game keeps solvable
  const rem2 = new Array(L.n).fill(false);
  for (const [a, b] of order.slice(0, Math.floor(order.length / 3))) rem2[a] = rem2[b] = true;
  const r = M.reshuffle(L, rem2, faces, M.rng(lv));
  const g1 = {}, g2 = {};
  faces.forEach((f, i) => { if (!rem2[i]) g1[M.faceGroup(f)] = (g1[M.faceGroup(f)] || 0) + 1; });
  r.faces.forEach((f, i) => { if (!rem2[i]) g2[M.faceGroup(f)] = (g2[M.faceGroup(f)] || 0) + 1; });
  if (JSON.stringify(Object.entries(g1).sort()) !== JSON.stringify(Object.entries(g2).sort())) bad('reshuffle changed multiset', lv);
  if (!r.solvable) bad('reshuffle not solvable', lv);
  else if (!M.solve(L, rem2, r.faces, 12000)) bad('reshuffle solver fail', lv);
}
console.log(lvStats.join('\n'));
// removal order success rate per layout
M.LAYOUTS.forEach((_, i) => {
  const L = M.buildLayout(i); let okc = 0;
  for (let s = 0; s < 40; s++) if (M.removalOrder(L, new Array(L.n).fill(false), M.rng(s * 31 + 7), 1)) okc++;
  console.log(`layout ${i} single-attempt success ${okc}/40`);
});
console.log('time', Date.now() - t0, 'ms', fail ? `FAILURES ${fail}` : 'ALL PASS');
process.exit(fail ? 1 : 0);
