const fs = require('fs');
const PAL = [
  { m: '#e53935', l: '#ff7a6b', d: '#9e1c1a', t: '#fbd3d0' },
  { m: '#21a049', l: '#5ad67c', d: '#0f5f2a', t: '#cdeed6' },
  { m: '#f5b300', l: '#ffdb4d', d: '#9a6a00', t: '#fdefc0' },
  { m: '#1e7fe0', l: '#5cb0ff', d: '#0d4a92', t: '#cfe3fa' },
];
const TRACK = [];
{ const add = (x, y) => TRACK.push([x, y]);
  for (let x = 1; x <= 5; x++) add(x, 6); for (let y = 5; y >= 0; y--) add(6, y); add(7, 0); for (let y = 0; y <= 5; y++) add(8, y);
  for (let x = 9; x <= 14; x++) add(x, 6); add(14, 7); for (let x = 14; x >= 9; x--) add(x, 8); for (let y = 9; y <= 14; y++) add(8, y);
  add(7, 14); for (let y = 14; y >= 9; y--) add(6, y); for (let x = 5; x >= 0; x--) add(x, 8); add(0, 7); add(0, 6); }
const rotCW = ([x, y], n) => { for (let i = 0; i < n; i++) [x, y] = [14 - y, x]; return [x, y]; };
function starPts(cx, cy, R, r) { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R; p.push((cx + Math.cos(a) * rr).toFixed(3) + ',' + (cy + Math.sin(a) * rr).toFixed(3)); } return p.join(' '); }
const YARD = [[2, 2], [4, 2], [2, 4], [4, 4]];
let b = '';
b += `<rect x="-0.35" y="-0.35" width="15.7" height="15.7" rx=".5" fill="#12245e"/><rect width="15" height="15" fill="#fff"/>`;
for (let c = 0; c < 4; c++) {
  const p = PAL[c];
  b += `<g transform="rotate(${90 * c} 7.5 7.5)"><rect width="6" height="6" fill="url(#yg${c})"/>`;
  b += `<rect x=".95" y="1.05" width="4.1" height="4.1" rx=".5" fill="#000" fill-opacity=".25"/><rect x=".95" y=".95" width="4.1" height="4.1" rx=".5" fill="#fff"/>`;
  YARD.forEach(([x, y], i) => { if (!(c === 0 && i === 3) && !(c === 2 && i === 0)) b += `<circle cx="${x}" cy="${y}" r=".64" fill="${p.t}" stroke="${p.m}" stroke-width=".12"/>`; else b += `<circle cx="${x}" cy="${y}" r=".64" fill="${p.t}" stroke="${p.m}" stroke-width=".12"/>`; });
  for (let x = 1; x <= 5; x++) b += `<rect x="${x}" y="7" width="1" height="1" fill="${p.m}"/>`;
  b += `<rect x="1" y="6" width="1" height="1" fill="${p.m}"/><polygon points="${starPts(1.5, 6.5, .36, .15)}" fill="#fff"/>`;
  b += `<polygon points="0.12,7.4 0.52,7.4 0.52,7.2 0.88,7.5 0.52,7.8 0.52,7.6 0.12,7.6" fill="${p.m}"/>`;
  b += `<polygon points="${starPts(6.5, 2.5, .38, .16)}" fill="#eef1f7" stroke="#8a95ad" stroke-width=".06"/>`;
  b += `<polygon points="6,6 7.5,7.5 6,9" fill="url(#yg${c})" stroke="#fff" stroke-width=".05"/></g>`;
}
let lines = '';
for (const [x, y] of TRACK) lines += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
for (let c = 0; c < 4; c++) for (let q = 1; q <= 5; q++) { const [x, y] = rotCW([q, 7], c); lines += `<rect x="${x}" y="${y}" width="1" height="1"/>`; }
b += `<g fill="none" stroke="#7d89a6" stroke-width=".05">${lines}</g>`;

const pin = (c, x, y, s) => `<g transform="translate(${x} ${y}) scale(${s}) translate(-20 -46.5)"><ellipse cx="20" cy="46.5" rx="11" ry="3.3" fill="#000" fill-opacity=".35"/><path d="M20 46.5C15 37.5 5 30.5 5 18.5a15 15 0 1 1 30 0C35 30.5 25 37.5 20 46.5Z" fill="url(#tg${c})" stroke="${PAL[c].d}" stroke-width="1.8"/><circle cx="20" cy="18.5" r="8.2" fill="#fff"/><circle cx="20" cy="18.5" r="4.4" fill="url(#tg${c})"/><ellipse cx="13" cy="10.5" rx="4.6" ry="2.6" fill="#fff" fill-opacity=".6" transform="rotate(-38 13 10.5)"/></g>`;

let defs = '';
PAL.forEach((p, c) => {
  defs += `<linearGradient id="yg${c}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.l}"/><stop offset=".6" stop-color="${p.m}"/><stop offset="1" stop-color="${p.d}"/></linearGradient>`;
  defs += `<radialGradient id="tg${c}" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="${p.l}"/><stop offset=".55" stop-color="${p.m}"/><stop offset="1" stop-color="${p.d}"/></radialGradient>`;
});
let rays = '';
for (let i = 0; i < 18; i++) rays += `<path d="M300 120 L${300 + 600 * Math.cos(i * Math.PI / 9)} ${120 + 600 * Math.sin(i * Math.PI / 9)} L${300 + 600 * Math.cos((i + .5) * Math.PI / 9)} ${120 + 600 * Math.sin((i + .5) * Math.PI / 9)}Z"/>`;

const cell = 12.2; // board 183px
const letters = [['L', '#e53935'], ['U', '#21a049'], ['D', '#f5b300'], ['O', '#1e7fe0']];
let title = '';
letters.forEach(([ch, col], i) => {
  const x = 222 + i * 42, y = 92 + (i % 2) * 6;
  title += `<text x="${x}" y="${y}" text-anchor="middle" font-family="'Arial Black','Segoe UI Black',Impact,sans-serif" font-weight="900" font-size="50" fill="#000" fill-opacity=".25" transform="translate(0 4)">${ch}</text>`;
  title += `<text x="${x}" y="${y}" text-anchor="middle" font-family="'Arial Black','Segoe UI Black',Impact,sans-serif" font-weight="900" font-size="50" fill="${col}" stroke="#fff" stroke-width="7" stroke-linejoin="round" paint-order="stroke">${ch}</text>`;
});
// die (isometric-ish)
const die = `<g transform="translate(312 178) rotate(-14)">
  <rect x="-30" y="-30" width="60" height="60" rx="13" fill="#000" fill-opacity=".25" transform="translate(4 6)"/>
  <rect x="-30" y="-30" width="60" height="60" rx="13" fill="url(#dieg)"/>
  <rect x="-30" y="-30" width="60" height="60" rx="13" fill="none" stroke="#c9cedd" stroke-width="2"/>
  ${[[-15, -15], [15, -15], [-15, 0], [15, 0], [-15, 15], [15, 15]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="url(#pip)"/>`).join('')}
</g>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240">
<defs>${defs}
<radialGradient id="bg" cx="70%" cy="40%" r="85%"><stop offset="0" stop-color="#4a8bff"/><stop offset="1" stop-color="#132c78"/></radialGradient>
<radialGradient id="dieg" cx=".3" cy=".25" r=".9"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#eef0f6"/><stop offset="1" stop-color="#cdd2e1"/></radialGradient>
<radialGradient id="pip" cx=".35" cy=".3"><stop offset="0" stop-color="#5a6070"/><stop offset="1" stop-color="#101219"/></radialGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#000820" flood-opacity=".55"/></filter>
</defs>
<rect width="400" height="240" fill="url(#bg)"/>
<g fill="#fff" fill-opacity=".05">${rays}</g>
<g transform="translate(16 30) rotate(-7 92 92)" filter="url(#sh)"><g transform="scale(${cell})">${b}</g>
  ${pin(0, 1.5 * cell, 6.3 * cell + 4, 0.34)}${pin(0, 11.5 * cell, 8.3 * cell + 4, 0.34)}${pin(1, 6.5 * cell, 3.3 * cell + 4, 0.34)}${pin(2, 8.5 * cell, 12.3 * cell + 4, 0.34)}${pin(3, 3.5 * cell, 8.3 * cell + 4, 0.34)}
</g>
${title}
<text x="285" y="128" text-anchor="middle" font-family="'Malgun Gothic','Apple SD Gothic Neo',sans-serif" font-weight="700" font-size="17" fill="#dbe6ff" letter-spacing="1">주사위 보드게임</text>
${pin(0, 232, 218, 1.1)}${pin(1, 382, 224, 0.85)}
${die}
</svg>
`;
fs.writeFileSync('C:/Users/USER/.goclaw/workspace/billionman/games/titles/ludo/cover.svg', svg);
console.log('cover written', svg.length);
