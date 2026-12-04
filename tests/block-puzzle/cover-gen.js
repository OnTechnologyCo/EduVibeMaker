const fs = require('fs');
const C = { r: '#f0434f', o: '#ff8b21', y: '#ffc81f', g: '#3fcf5b', c: '#23c2e8', b: '#4273f2', p: '#a653ec' };
const rows = [
  '........',
  '.bb.....',
  'pb......',
  'pp..o.cc',
  'rrg...cb',
  'r.gc.c.b',
  'ooo.cyyb',
  'o.ppp.yb',
];
const ghost = [[3, 4], [4, 4], [5, 4], [4, 5]]; // T piece, completes row 4
const cs = 23, BX = 30, BY = 24, pad = 8;
let s = '';
const blk = (x, y, col, size = cs, extra = '') => `<use href="#k" x="${x}" y="${y}" width="${size}" height="${size}" color="${col}"${extra}/>`;
s += `<rect x="${BX - pad}" y="${BY - pad + 5}" width="${cs * 8 + pad * 2}" height="${cs * 8 + pad * 2}" rx="14" fill="#080e32" fill-opacity=".35"/>`;
s += `<rect x="${BX - pad}" y="${BY - pad}" width="${cs * 8 + pad * 2}" height="${cs * 8 + pad * 2}" rx="14" fill="#121a45" stroke="#8caaff" stroke-opacity=".2" stroke-width="1.5"/>`;
for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) s += `<rect x="${BX + x * cs + 1}" y="${BY + y * cs + 1}" width="${cs - 2}" height="${cs - 2}" fill="#1e2863"/>`;
for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
  const ch = rows[y][x];
  if (ch === '.') continue;
  s += blk(BX + x * cs, BY + y * cs, y === 4 ? C.y : C[ch]);
}
for (const [x, y] of ghost) s += blk(BX + x * cs, BY + y * cs, C.y);
// highlighted row glow
s += `<rect x="${BX + 1}" y="${BY + 4 * cs + 1}" width="${cs * 8 - 2}" height="${cs - 2}" rx="6" fill="#fff" fill-opacity=".22" stroke="#fff" stroke-opacity=".9" stroke-width="2" filter="url(#glow)"/>`;
// floating dragged piece above
const fx = BX + 3 * cs + 18, fy = BY + 0 * cs + 10, fs2 = 26;
let fp = '';
for (const [x, y] of [[0, 0], [1, 0], [2, 0], [1, 1]]) fp += blk(fx + x * fs2, fy + y * fs2, C.y, fs2);
s += `<g filter="url(#drop)">${fp}</g>`;
// right side: combo badge + tray
const RX = 258;
s += `<g transform="translate(318 50) rotate(-6)"><rect x="-58" y="-24" width="116" height="46" rx="14" fill="#a2226a"/><rect x="-58" y="-28" width="116" height="46" rx="14" fill="url(#pink)"/><text x="0" y="3" text-anchor="middle" font-family="Fredoka,Arial Rounded MT Bold,Arial,sans-serif" font-weight="700" font-size="24" fill="#fff" stroke="#b01e6c" stroke-width="1" paint-order="stroke">COMBO <tspan fill="#fff36b">x3</tspan></text></g>`;
const tray = (cells, col, ox, oy, sz) => cells.map(([x, y]) => blk(ox + x * sz, oy + y * sz, col, sz)).join('');
s += `<rect x="${RX}" y="98" width="124" height="120" rx="16" fill="#0c1440" fill-opacity=".28"/>`;
s += tray([[0, 0], [0, 1], [0, 2], [1, 2]], C.p, RX + 16, 112, 18);
s += tray([[0, 0], [1, 0], [0, 1], [1, 1]], C.g, RX + 68, 112, 18);
s += tray([[1, 0], [2, 0], [0, 1], [1, 1]], C.c, RX + 26, 180, 15);
s += tray([[0, 0], [1, 0], [2, 0], [3, 0]], C.r, RX + 72, 192, 11);
// sparkles
const star = (x, y, r, col, op = 1) => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z" fill="${col}" fill-opacity="${op}"/>`;
s += star(40, 124, 9, '#fff') + star(222, 110, 11, '#fff36b') + star(236, 132, 6, '#fff') + star(62, 142, 5, '#fff36b') + star(200, 86, 6, '#fff', .8) + star(386, 96, 7, '#fff', .8);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240">
<defs>
<radialGradient id="bg" cx="45%" cy="25%" r="85%"><stop offset="0" stop-color="#5282e6"/><stop offset=".5" stop-color="#3456b8"/><stop offset="1" stop-color="#1f3483"/></radialGradient>
<linearGradient id="face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="pink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7ac0"/><stop offset="1" stop-color="#e8409a"/></linearGradient>
<filter id="drop" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="2" dy="10" stdDeviation="6" flood-color="#050a28" flood-opacity=".6"/></filter>
<filter id="glow" x="-10%" y="-80%" width="120%" height="260%"><feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#ffe45c" flood-opacity=".9"/></filter>
<symbol id="k" viewBox="0 0 24 24">
<rect x=".5" y=".5" width="23" height="23" rx="3" fill="currentColor"/>
<path d="M.5 .5h23l-3.6 3.6H4.1z" fill="#fff" fill-opacity=".48"/>
<path d="M.5 .5l3.6 3.6v15.8L.5 23.5z" fill="#fff" fill-opacity=".22"/>
<path d="M23.5 .5v23l-3.6-3.6V4.1z" fill="#000" fill-opacity=".2"/>
<path d="M.5 23.5h23l-3.6-3.6H4.1z" fill="#000" fill-opacity=".4"/>
<rect x="4.1" y="4.1" width="15.8" height="15.8" fill="url(#face)"/>
<rect x="5.2" y="5.2" width="3.6" height="3.6" rx="1" fill="#fff" fill-opacity=".85"/>
<rect x="9.6" y="5.4" width="4.8" height="1.7" rx=".8" fill="#fff" fill-opacity=".35"/>
<rect x=".5" y=".5" width="23" height="23" rx="3" fill="none" stroke="#000" stroke-opacity=".35" stroke-width=".8"/>
</symbol>
</defs>
<rect width="400" height="240" fill="url(#bg)"/>
${s}
</svg>
`;
fs.writeFileSync('C:/Users/USER/.goclaw/workspace/billionman/games/titles/block-puzzle/cover.svg', svg, 'utf8');
console.log('ok', svg.length);
