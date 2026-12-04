const fs = require('fs');
const html = fs.readFileSync('C:/Users/USER/.goclaw/workspace/billionman/games/titles/mahjong/index.html', 'utf8');
const src = html.slice(html.indexOf('// ---------- 패 그림'), html.indexOf("$('#sprite')"));
const faceSvg = new Function(src + '; return faceSvg;')();
const CHUNG = `<rect x="21" y="40" width="48" height="32" rx="4" fill="none" stroke="#cc2f24" stroke-width="9"/><rect x="40.5" y="12" width="9" height="96" rx="2" fill="#cc2f24"/>`;
const used = new Set();
const W = 62, H = 80, E = 7;
let tiles = '';
function tile(x, y, f, extra = '') {
  used.add(f);
  let sh = '';
  for (let k = E; k >= 1; k--) { const u = (k - 1) / (E - 1); const c = [228 + (150 - 228) * u, 216 + (128 - 216) * u, 184 + (86 - 184) * u].map(Math.round); sh += `<rect x="${x + k}" y="${y + k}" width="${W}" height="${H}" rx="6" fill="rgb(${c})"/>`; }
  tiles += `<g><rect x="${x + E + 2}" y="${y + E + 4}" width="${W}" height="${H}" rx="7" fill="#000" opacity=".3" filter="url(#blur)"/>${sh}<rect x="${x}" y="${y}" width="${W}" height="${H}" rx="6" fill="url(#ivory)"/>${extra}<use href="#f${f}" x="${x + 3}" y="${y + 3}" width="${W - 6}" height="${H - 6}"/></g>`;
}
const sel = (x, y, c, a) => `<rect x="${x + 2}" y="${y + 2}" width="${W - 4}" height="${H - 4}" rx="5" fill="${c}" fill-opacity="${a}" stroke="${c}" stroke-width="3.5"/>`;
const bx = Math.round((400 - (W * 5 + 4 + E)) / 2), by1 = 38, by2 = by1 + H + 1;
[4, 10, 34, 0, 41].forEach((f, i) => tile(bx + i * (W + 1), by1, f));
[17, 7, 33, 39, 2].forEach((f, i) => tile(bx + i * (W + 1), by2, f));
[9, 'c', 5].forEach((f, i) => { const x = bx + (W + 1) * (0.5 + i) + (W + 1) * 0.5 - E, y = by1 + (H + 1) * 0.5 - E; if (f === 'c') tile(x, y, 'c'); else tile(x, y, f); });
tile(bx + (W + 1) * 2 - 2 * E, by1 + (H + 1) * 0.5 - 2 * E, 31, '');
// highlight: top 中 selected + matching one glow
tiles = tiles.replace(/<use href="#f31"([^>]*)\/><\/g>$/, (m, rest) => `${sel(bx + (W + 1) * 2 - 2 * E, by1 + (H + 1) * 0.5 - 2 * E, '#e39b0b', .22)}<use href="#f31"${rest}/></g>`);
const symbols = [...used].map(f => `<symbol id="f${f}" viewBox="0 0 90 120">${f === 'c' ? faceSvg(20).replace(/>\d</, '>3<') : f === 31 ? CHUNG : faceSvg(f)}</symbol>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240">
<defs>
<radialGradient id="bg" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#23796a"/><stop offset=".6" stop-color="#155045"/><stop offset="1" stop-color="#0a2d27"/></radialGradient>
<linearGradient id="ivory" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset=".55" stop-color="#f8f1df"/><stop offset="1" stop-color="#ecdfbf"/></linearGradient>
<filter id="blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>
${symbols}
</defs>
<rect width="400" height="240" fill="url(#bg)"/>
${tiles}
<g fill="#ffe08a"><circle cx="330" cy="40" r="3"/><circle cx="348" cy="58" r="2"/><circle cx="62" cy="206" r="2.5"/><path d="M356 26l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5z"/><path d="M48 30l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2z" opacity=".8"/></g>
</svg>`;
fs.writeFileSync('C:/Users/USER/.goclaw/workspace/billionman/games/titles/mahjong/cover.svg', svg);
console.log('cover bytes', svg.length);
