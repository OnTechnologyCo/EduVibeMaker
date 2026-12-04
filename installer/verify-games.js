'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.resolve(__dirname, '..');
const ids = JSON.parse(fs.readFileSync(path.join(__dirname, 'default-games.json'), 'utf8'));
if (ids.length !== 3 || new Set(ids).size !== 3) throw new Error('설치 기본 게임은 정확히 3종이어야 합니다.');
const report = [];
function walk(dir, prefix = '') { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => { if (e.isSymbolicLink()) throw new Error('게임 패키지의 심볼릭 링크는 금지됩니다.'); return e.isDirectory() ? walk(path.join(dir, e.name), prefix + e.name + '/') : [prefix + e.name]; }); }
for (const id of ids) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('잘못된 게임 ID');
  const dir = path.join(root, 'titles', id), manifest = JSON.parse(fs.readFileSync(path.join(dir, 'RIGHTS_MANIFEST.json'), 'utf8'));
  const names = walk(dir).filter(n => n !== 'RIGHTS_MANIFEST.json');
  if (!names.includes('CREDITS.txt') || !names.includes('index.html') || !names.includes('game.json')) throw new Error(id + ': 필수 파일 없음');
  if (names.length !== manifest.files.length) throw new Error(id + ': 파일별 검토 기록 수 불일치');
  for (const name of names) {
    const entry = manifest.files.find(f => f.path === name), bytes = fs.readFileSync(path.join(dir, name));
    if (!entry || entry.sha256 !== crypto.createHash('sha256').update(bytes).digest('hex')) throw new Error(id + '/' + name + ': 권리 기록 해시 불일치');
    if (!entry.method || !entry.source) throw new Error(id + '/' + name + ': 제작 근거 없음');
    if (!/\.(html|json|svg|txt)$/.test(name) && !/^ui\/(i18n\.(js|css)|strings\.(js|json))$/.test(name)) throw new Error(id + '/' + name + ': 미검토 배포 파일');
    const external = [...bytes.toString('utf8').matchAll(/https?:\/\/[^\s"'<>]+/g)].map(m => m[0]).filter(u => u !== 'http://www.w3.org/2000/svg');
    if (external.length && !/^ui\/strings\.(js|json)$/.test(name)) throw new Error(id + '/' + name + ': 외부 참조 개별 검토 필요');
  }
  report.push({ id, files: names.length + 1, review: manifest.review, limitations: manifest.limitations });
}
console.log(JSON.stringify({ games: report, checkedAt: new Date().toISOString(), scope: 'Selected three games only; no worldwide legal clearance.' }, null, 2));
