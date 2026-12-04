'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

function verifyHelp(root = path.resolve(__dirname, '..')) {
  const docs = ['MANUAL.html', 'README.md', 'GAME_DEV_GUIDE.md', 'PORTAL_DEV_GUIDE.md', 'PLATFORM_GUIDE.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'LICENSING_POLICY.md', 'config.example.json', 'admin/index.html', 'admin/app.js'];
  const forbidden = [process.env.USERPROFILE, path.resolve(__dirname, '..')].filter(Boolean).map(value => value.toLowerCase());
  if ((process.env.USERNAME || '').length >= 5 && !/^(user|admin|administrator)$/i.test(process.env.USERNAME)) forbidden.push(process.env.USERNAME.toLowerCase());
  // Compare locally configured addresses without printing or copying those addresses into reports.
  for (const base of [path.resolve(__dirname, '..'), path.join(process.env.LOCALAPPDATA || '.', 'BillionArcade')]) {
    for (const name of ['config.json', 'data/admin.json']) {
      try { const cfg = JSON.parse(fs.readFileSync(path.join(base, name), 'utf8').replace(/^\uFEFF/, '')); for (const key of ['publicUrl', 'accountPublicUrl', 'directUrl']) { try { const hostname = new URL(cfg[key]).hostname; if (!/^(localhost|127\.|0\.)|(^|\.)example\.(com|org|net)$/.test(hostname)) forbidden.push(hostname.toLowerCase()); } catch {} } } catch {}
    }
  }
  for (const file of docs) {
    const text = fs.readFileSync(path.join(root, file), 'utf8'), lower = text.toLowerCase();
    if (forbidden.some(value => lower.includes(value)) || /[a-z]:[\\/]Users[\\/](?!<|\{)[^\s<>"']+/i.test(text) || /\b(?:192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)\b/.test(text)) throw new Error('설명서 개인정보/실제 경로 확인 필요: ' + file);
  }
  const manual = path.join(root, 'manual'), review = JSON.parse(fs.readFileSync(path.join(manual, 'CAPTURE_REVIEW.json'), 'utf8'));
  const images = fs.readdirSync(manual).filter(file => /\.(png|jpe?g|webp|svg)$/i.test(file)).sort();
  if (review.schemaVersion !== 1 || JSON.stringify(Object.keys(review.images).sort()) !== JSON.stringify(images)) throw new Error('도움말 캡처 검토 목록이 일치하지 않습니다.');
  for (const file of images) {
    const data = fs.readFileSync(path.join(manual, file)), item = review.images[file];
    if (!item.privacyReviewed || crypto.createHash('sha256').update(data).digest('hex') !== item.sha256) throw new Error('변경된 캡처의 개인정보 시각 검토 필요: ' + file);
    if (file.endsWith('.png')) for (let offset = 8; offset + 12 <= data.length;) { const size = data.readUInt32BE(offset), type = data.toString('ascii', offset + 4, offset + 8); if (['tEXt', 'iTXt', 'zTXt', 'eXIf'].includes(type)) throw new Error('캡처에 불필요한 메타데이터가 있습니다: ' + file); offset += size + 12; }
  }
  return { documents: docs.length, reviewedImages: images.length, actualValuesPrinted: false, limitation: 'Text pattern and visually reviewed image hash check; not general OCR or a personal-data audit of user content.' };
}
module.exports = { verifyHelp };
if (require.main === module) { try { console.log(JSON.stringify(verifyHelp(process.argv[2] ? path.resolve(process.argv[2]) : undefined))); } catch (error) { console.error(error.message); process.exitCode = 1; } }
