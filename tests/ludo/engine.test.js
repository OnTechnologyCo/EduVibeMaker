const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { execSync } = require('child_process');
const FILE = 'C:/Users/USER/.goclaw/workspace/billionman/games/titles/ludo/index.html';
const html = fs.readFileSync(FILE, 'utf8');

// 1) syntax check of full inline script
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
assert.strictEqual(scripts.length, 1);
const sp = path.join(__dirname, 'inline.js');
fs.writeFileSync(sp, scripts[0]);
execSync(`node --check "${sp}"`);
console.log('node --check OK');

// 2) engine
const src = html.split('/*ENGINE-START*/')[1].split('/*ENGINE-END*/')[0];
const E = new Function(src + '; return E;')();
let pass = 0;
const ok = (c, msg) => { assert.ok(c, msg); pass++; };

// track geometry
ok(E.TRACK.length === 52, 'track 52');
ok(new Set(E.TRACK.map(p => p.join(','))).size === 52, 'no duplicate track cells');
for (let i = 0; i < 52; i++) {
  const [x1, y1] = E.TRACK[i], [x2, y2] = E.TRACK[(i + 1) % 52];
  ok(Math.abs(x1 - x2) <= 1 && Math.abs(y1 - y2) <= 1 && !(x1 === x2 && y1 === y2), 'adjacent ' + i);
  // not inside yards or center
  const inYard = (x1 < 6 || x1 > 8) && (y1 < 6 || y1 > 8);
  ok(!inYard, 'track not in yard ' + i);
  ok(!(x1 >= 6 && x1 <= 8 && y1 >= 6 && y1 <= 8), 'track not in center ' + i);
}
// rotation symmetry: TRACK[i+13] == rotCW(TRACK[i])
for (let i = 0; i < 52; i++) ok(E.rotCW(E.TRACK[i], 1).join() === E.TRACK[(i + 13) % 52].join(), 'rot sym ' + i);
const expectStart = { 0: [1, 6], 1: [8, 1], 2: [13, 8], 3: [6, 13] };
const yardRange = { 0: [0, 0], 1: [9, 0], 2: [9, 9], 3: [0, 9] };
const all = new Set();
for (let c = 0; c < 4; c++) {
  ok(E.cellOf(c, 0).join() === expectStart[c].join(), 'start square color ' + c);
  const cells = [];
  for (let p = 0; p <= 55; p++) cells.push(E.cellOf(c, p).join());
  ok(new Set(cells).size === 56, 'no dups in path of color ' + c);
  // home column: 51..55 adjacent chain from 50, pointing to center
  for (let p = 50; p < 55; p++) {
    const [a, b] = E.cellOf(c, p), [x, y] = E.cellOf(c, p + 1);
    ok(Math.abs(a - x) + Math.abs(b - y) === 1, `home col adjacency c${c} p${p}`);
  }
  const [hx, hy] = E.cellOf(c, 55);
  ok(Math.abs(hx - 7) + Math.abs(hy - 7) === 2 && (hx === 7 || hy === 7), 'last home square next to center c' + c);
  for (let p = 51; p <= 55; p++) all.add(E.cellOf(c, p).join());
  ok(E.cellOf(c, -1) === null && E.cellOf(c, 56) === null, 'yard/finish null');
  // start square is adjacent to the color's yard corner
  const [sx, sy] = E.cellOf(c, 0), [yx, yy] = yardRange[c];
  ok(sx >= yx - 1 && sx <= yx + 6 && sy >= yy - 1 && sy <= yy + 6, 'start near yard c' + c);
  // entry (pos 50) is 1 step before home column
  ok(E.absOf(c, 50) === (E.OFFSET[c] + 50) % 52, 'abs 50');
}
ok(all.size === 20, 'home columns distinct');
for (const a of E.TRACK) ok(!all.has(a.join()), 'home col not on track');
// safe squares: 4 starts + 4 stars, each 8 after start
ok(E.SAFE.size === 8, '8 safe');
for (let c = 0; c < 4; c++) { ok(E.SAFE.has(E.OFFSET[c]), 'start safe'); ok(E.SAFE.has(E.OFFSET[c] + 8), 'star safe'); }

// rules
let st = E.newGame({ count: 4, human: 0, mode: 'cpu' });
ok(st.players.map(p => p.c).join() === '0,1,2,3' && st.players[0].human && !st.players[1].human, 'players');
ok(E.newGame({ count: 2, human: 1 }).players.map(p => p.c).join() === '1,3', '2p opposite');
ok(E.newGame({ count: 4, human: 2, mode: 'friends' }).players.every(p => p.human), 'friends all human');
// need 6 to exit
for (let d = 1; d <= 5; d++) ok(E.legalMoves(st, 0, d).length === 0, 'no exit on ' + d);
ok(E.legalMoves(st, 0, 6).length === 4 && E.uniqueMoves(E.legalMoves(st, 0, 6)).length === 1, 'exit on 6, deduped');
// no move on non-6 → turn passes
let r = E.applyRoll(st, 3);
ok(!r.forfeit && r.moves.length === 0 && st.phase === 'roll', 'no moves');
E.endTurn(st, false); ok(st.cur === 1, 'pass turn');
// extra roll on 6
st = E.newGame({ count: 4, human: 0 });
r = E.applyRoll(st, 6); ok(st.phase === 'move' && r.moves.length === 4, '6 -> move');
let res = E.applyMove(st, r.moves[0]); ok(st.tokens[0][0] === 0 && !res.captured.length, 'token out');
E.endTurn(st, true); ok(st.cur === 0 && st.sixes === 1 && st.phase === 'roll', 'extra roll keeps turn');
// triple 6 forfeit
E.applyRoll(st, 6); E.applyMove(st, { c: 0, t: 0, from: 0, to: 6 }); E.endTurn(st, true);
r = E.applyRoll(st, 6); ok(r.forfeit && st.sixes === 3, 'third six forfeits');
E.endTurn(st, false); ok(st.cur === 1 && st.sixes === 0, 'forfeit passes, sixes reset');
// non-6 resets sixes
st = E.newGame({ count: 4, human: 0 }); st.tokens[0][0] = 5;
E.applyRoll(st, 6); ok(st.sixes === 1); E.applyMove(st, { c: 0, t: 0, from: 5, to: 11 }); E.endTurn(st, true);
E.applyRoll(st, 2); ok(st.sixes === 0, 'sixes reset on non-6');
// exact finish
st = E.newGame({ count: 4, human: 0 }); st.tokens[0] = [53, -1, -1, -1];
ok(E.legalMoves(st, 0, 3).length === 1 && E.legalMoves(st, 0, 3)[0].to === 56, 'exact finish');
ok(E.legalMoves(st, 0, 4).length === 0, 'no overshoot');
ok(E.legalMoves(st, 0, 6).length === 3, 'overshoot 6 only yard exits');
res = E.applyMove(st, { c: 0, t: 0, from: 53, to: 56 }); ok(res.finished, 'finished flag');
st.tokens[0] = [56, 56, 56, 55]; res = E.applyMove(st, { c: 0, t: 3, from: 55, to: 56 });
E.endTurn(st, true); ok(st.phase === 'over' && st.winner === 0, 'win detection');
// capture: red at rel 10 (abs 10), green lands on abs 10: green rel = (10-13+52)%52 = 49
st = E.newGame({ count: 4, human: 0 }); st.tokens[0][2] = 10; st.tokens[1][0] = 45;
r = E.legalMoves(st, 1, 4); res = E.applyMove(st, r.find(m => m.t === 0));
ok(res.captured.length === 1 && st.tokens[0][2] === -1 && st.tokens[1][0] === 49, 'capture');
// no capture on safe (star abs 8 = green rel 47)
st = E.newGame({ count: 4, human: 0 }); st.tokens[0][2] = 8; st.tokens[1][0] = 45;
res = E.applyMove(st, { c: 1, t: 0, from: 45, to: 47 });
ok(res.captured.length === 0 && st.tokens[0][2] === 8, 'no capture on star');
// no capture on start square (abs 13): red rel 13, green exits
st = E.newGame({ count: 4, human: 0 }); st.tokens[0][1] = 13;
res = E.applyMove(st, { c: 1, t: 0, from: -1, to: 0 });
ok(res.captured.length === 0 && st.tokens[0][1] === 13, 'no capture on start square');
// no capture own color / home column
st = E.newGame({ count: 4, human: 0 }); st.tokens[0] = [20, 17, -1, -1];
res = E.applyMove(st, { c: 0, t: 1, from: 17, to: 20 }); ok(res.captured.length === 0 && st.tokens[0][0] === 20, 'own color stacks');
// home column tokens can't be captured: red at 52 (home col); green cannot reach
ok(E.victimsAt(st, 1, 51 - 13).length === 0, 'none');
// 2-player: capture only among players
// CPU priorities
st = E.newGame({ count: 4, human: 0 }); st.tokens[0] = [10, 30, -1, -1]; st.tokens[1][0] = 23 - 13 + 52 - 52; // green abs 10? set explicitly below
st.tokens[1] = [-1, -1, -1, -1]; st.tokens[2][0] = (33 - 26 + 52) % 52; // yellow at abs 33
let m = E.cpuPick(st, E.legalMoves(st, 0, 3), () => 0.5); ok(m.t === 1 && m.to === 33, 'cpu prefers capture');
st = E.newGame({ count: 4, human: 0 }); st.tokens[0] = [53, 20, -1, -1];
m = E.cpuPick(st, E.legalMoves(st, 0, 3), () => 0.5); ok(m.t === 0, 'cpu prefers finish');
st = E.newGame({ count: 4, human: 0 }); st.tokens[0] = [4, 20, -1, -1];
m = E.cpuPick(st, E.legalMoves(st, 0, 4), () => 0.5); ok(m.t === 0 && m.to === 8, 'cpu prefers safe star');
st = E.newGame({ count: 4, human: 0 }); st.tokens[0] = [30, 20, -1, -1];
m = E.cpuPick(st, E.legalMoves(st, 0, 6), () => 0.5); ok(m.from === -1, 'cpu brings out on 6');
// danger escape: red at abs 30, blue behind at abs 27 (blue rel = 27-39+52=40)
st = E.newGame({ count: 4, human: 0 }); st.tokens[0] = [30, 14, -1, -1]; st.tokens[3][0] = 40;
m = E.cpuPick(st, E.legalMoves(st, 0, 5), () => 0.5); ok(m.t === 0, 'cpu escapes danger');

// 3) full simulated games
function sim(count, seed) {
  let s = seed; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const g = E.newGame({ count, human: seed % 4, mode: 'auto' });
  let rolls = 0;
  while (g.phase !== 'over') {
    if (++rolls > 20000) throw new Error('stuck');
    const d = 1 + Math.floor(rnd() * 6);
    const rr = E.applyRoll(g, d);
    if (rr.forfeit) { E.endTurn(g, false); continue; }
    if (!rr.moves.length) { E.endTurn(g, d === 6); continue; }
    const mv = E.cpuPick(g, rr.moves, rnd);
    const re = E.applyMove(g, mv);
    // invariants
    for (const pl of g.players) for (const p of g.tokens[pl.c]) if (p < -1 || p > 56) throw new Error('bad pos');
    E.endTurn(g, d === 6 || re.captured.length > 0 || re.finished);
    assert.ok(E.valid(g));
  }
  assert.ok(E.allHome(g, g.winner));
  return rolls;
}
const wins = [0, 0, 0, 0]; let tot = 0;
for (let i = 1; i <= 400; i++) { tot += sim(i % 3 === 0 ? 2 : 4, i * 7919); }
console.log('400 simulated games OK, avg rolls', Math.round(tot / 400));
console.log('assertions passed:', pass);
