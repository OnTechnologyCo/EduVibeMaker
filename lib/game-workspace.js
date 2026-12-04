'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
const MAX_BYTES = 64 * 1024 * 1024, MAX_FILES = 2000, CONTEXT_BYTES = 600000;
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.md']);
const ASSET_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.avif': 'image/avif', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.ktx2': 'image/ktx2' };
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const json = value => JSON.parse(value.toString('utf8').replace(/^\uFEFF/, ''));
function safePath(name) {
  if (typeof name !== 'string' || name.length > 220 || name.split('/').some(p => !p || /^[.]/.test(p) || /[. ]$/.test(p) || /[<>:"\\|?*\x00-\x1f]/.test(p) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p))) throw new Error('지원하지 않는 게임 파일 경로입니다.');
  return name;
}
function protectedFile(name) {
  return /^(lib|vendor|STUDIO_HISTORY)\//i.test(name) || /(?:^|\/)(?:.*[._-])?(LICENSE|NOTICE|COPYING|CREDITS|RIGHTS_MANIFEST|ASSET_PROVENANCE|STUDIO_CHANGES)(?:[._-]|$)/i.test(name);
}
function noLinks(base, relative = '') {
  let current = base;
  if (fs.lstatSync(current).isSymbolicLink()) throw new Error('심볼릭 링크·연결 폴더는 사용할 수 없습니다.');
  for (const part of relative.split('/').filter(Boolean)) {
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error('심볼릭 링크·연결 폴더는 사용할 수 없습니다.');
  }
  return current;
}
function gameDir(root, id) {
  if (!ID.test(id || '')) throw new Error('기존 게임 ID를 확인하세요.');
  return noLinks(path.join(root, 'titles'), id);
}
// Identical canonical representation is used by the tray before replacing a game.
function fingerprint(files) {
  return sha([...files].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0).map(f => f.path + '\0' + f.sha256 + '\n').join(''));
}
function scan(directory) {
  noLinks(directory);
  const files = []; let bytes = 0, entries = 0;
  function walk(relative) {
    for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
      if (++entries > MAX_FILES * 2) throw new Error('게임 폴더 항목이 너무 많습니다.');
      const name = safePath(relative ? relative + '/' + entry.name : entry.name), file = path.join(directory, name), stat = fs.lstatSync(file);
      if (stat.isSymbolicLink()) throw new Error('게임 폴더 안의 링크는 지원하지 않습니다.');
      if (stat.isDirectory()) { walk(name); continue; }
      if (!stat.isFile()) throw new Error('일반 게임 파일만 사용할 수 있습니다.');
      if (files.length >= MAX_FILES || (bytes += stat.size) > MAX_BYTES) throw new Error('기존 게임은 최대 2,000개 파일·64MB까지 불러올 수 있습니다.');
      const ext = path.extname(name).toLowerCase();
      if (!TEXT.has(ext) && !ASSET_MIME[ext] && !(protectedFile(name) && !ext)) throw new Error(`지원하지 않는 파일을 확인하세요: ${name}`);
      files.push({ path: name, bytes: stat.size, sha256: sha(fs.readFileSync(file)) });
    }
  }
  walk(''); return files.sort((a, b) => a.path.localeCompare(b.path));
}
function installedGames(root) {
  const titles = path.join(root, 'titles'); if (!fs.existsSync(titles)) return [];
  noLinks(titles);
  return fs.readdirSync(titles, { withFileTypes: true }).filter(d => d.isDirectory() && ID.test(d.name)).flatMap(d => {
    try {
      const directory = gameDir(root, d.name), metaFile = noLinks(directory, 'game.json'); noLinks(directory, 'index.html');
      if (fs.statSync(metaFile).size > 100000) return [];
      const meta = json(fs.readFileSync(metaFile));
      return [{ id: d.name, title: String(meta.title || d.name), category: String(meta.category || ''), hidden: !!meta.hidden }];
    } catch { return []; }
  }).sort((a, b) => a.title.localeCompare(b.title, 'ko'));
}
function snapshotDir(root, c) {
  if (!/^[a-f0-9-]{36}$/.test(c.id)) throw new Error('잘못된 작업 사본 ID입니다.');
  return path.join(root, 'data', 'studio-sources', c.id);
}
function readOriginal(root, c, name) {
  safePath(name);
  const record = c.source.files.find(f => f.path === name);
  if (!record) throw new Error('작업 사본에 없는 파일입니다.');
  const bytes = fs.readFileSync(noLinks(snapshotDir(root, c), name));
  if (sha(bytes) !== record.sha256) throw new Error('보관한 원본 파일이 변경되었습니다. 기존 게임을 새로 불러오세요.');
  return bytes;
}
function priority(name) {
  if (name === 'game.json') return 0;
  if (name === 'index.html') return 1;
  if (/\.(m?js|css)$/.test(name)) return 2;
  return 3;
}
function capture(root, c) {
  const directory = gameDir(root, c.gameId), original = scan(directory), destination = snapshotDir(root, c);
  const files = {}, copied = []; let textBytes = 0;
  try {
    for (const record of [...original].sort((a, b) => priority(a.path) - priority(b.path))) {
      const bytes = fs.readFileSync(noLinks(directory, record.path));
      if (sha(bytes) !== record.sha256) throw new Error('게임을 불러오는 동안 파일이 변경되었습니다. 다시 시도하세요.');
      const file = path.join(destination, record.path); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes);
      let editable = TEXT.has(path.extname(record.path).toLowerCase()) && !protectedFile(record.path) && record.bytes <= 800000 && record.path.length <= 150 && record.path.split('/').every(p => /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(p));
      let content;
      if (editable) {
        try { content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { editable = false; }
        const size = editable ? Buffer.byteLength(JSON.stringify(content)) : 0;
        if (editable && textBytes + size > 1800000) editable = false;
        if (editable) { textBytes += size; files[record.path] = content; }
      }
      copied.push({ ...record, editable });
    }
    if (!files['index.html'] || !files['game.json']) throw new Error('index.html과 game.json은 수정 가능한 UTF-8 텍스트여야 합니다.');
    const meta = json(Buffer.from(files['game.json']));
    if (!meta || typeof meta.title !== 'string') throw new Error('게임 제목을 확인하세요.');
    const baseHash = fingerprint(original);
    if (fingerprint(scan(directory)) !== baseHash) throw new Error('게임이 변경되었습니다. 다시 불러오세요.');
    const contextPaths = []; let contextBytes = 0;
    for (const name of Object.keys(files).sort((a, b) => priority(a) - priority(b))) {
      const size = Buffer.byteLength(JSON.stringify(files[name])) + Buffer.byteLength(JSON.stringify(name)) + 3;
      if (contextBytes + size <= CONTEXT_BYTES - 2) { contextPaths.push(name); contextBytes += size; }
    }
    return { files, contextPaths, source: { baseHash, meta, capturedAt: new Date().toISOString(), files: copied } };
  } catch (error) {
    // This path is derived only from our validated UUID under private studio-sources.
    if (fs.existsSync(destination)) fs.rmSync(destination, { recursive: true, force: true });
    throw error;
  }
}
function contextFor(c, paths = c.contextPaths) {
  if (!Array.isArray(paths) || paths.some(p => typeof p !== 'string' || !Object.hasOwn(c.files, p))) throw new Error('분석에 포함할 소스 파일을 확인하세요.');
  const selected = Object.fromEntries([...new Set(['game.json', ...paths])].map(p => [p, c.files[p]]));
  if (Buffer.byteLength(JSON.stringify(selected)) > CONTEXT_BYTES) throw new Error('한 번에 분석할 소스는 600KB까지 선택하세요. 파일을 나누어 분석·수정할 수 있습니다.');
  return selected;
}
function prepareUpdate(c, generated) {
  for (const [name, content] of Object.entries(generated)) {
    const original = c.source.files.find(f => f.path.toLowerCase() === name.toLowerCase());
    if (original && original.path !== name) throw new Error('원본과 대소문자만 다른 파일 이름은 사용할 수 없습니다.');
    if (protectedFile(name) || (original && !original.editable)) throw new Error(`원본 에셋·라이선스 파일은 보존해야 합니다: ${name}`);
    if (content !== c.files[name] && original && !c.contextPaths.includes(name)) throw new Error(`분석할 소스에서 먼저 선택해야 수정할 수 있습니다: ${name}`);
    if (c.source.files.some(f => f.path.startsWith(name + '/') || name.startsWith(f.path + '/'))) throw new Error('원본 파일과 폴더 경로가 충돌합니다.');
  }
  const meta = { ...c.source.meta, ...json(Buffer.from(generated['game.json'])) };
  if (typeof meta.title !== 'string' || !meta.title.trim()) throw new Error('게임 제목이 필요합니다.');
  meta.id = c.gameId; meta.hidden = true; meta.studioId = c.id;
  delete meta.studioUpdate;
  generated['game.json'] = JSON.stringify(meta, null, 2) + '\n';
  return generated;
}
function bundle(root, c, reviewed, baseHash = c.source.baseHash) {
  const files = Object.fromEntries(c.source.files.map(f => [f.path, readOriginal(root, c, f.path)]));
  for (const [name, value] of Object.entries(c.files)) files[name] = Buffer.from(value);
  const meta = { ...c.source.meta, ...json(files['game.json']), id: c.gameId, hidden: reviewed ? !!c.source.meta.hidden : true, studioId: c.id, studioRevision: c.revision, studioUpdate: { format: 1, baseHash } };
  files['game.json'] = Buffer.from(JSON.stringify(meta, null, 2) + '\n');
  const originals = new Map(c.source.files.map(f => [f.path, f]));
  let previous = {};
  if (files['RIGHTS_MANIFEST.json']) {
    const archive = `STUDIO_HISTORY/${c.id}/RIGHTS_MANIFEST.json`;
    files[archive] = files['RIGHTS_MANIFEST.json'];
    try { const value = json(files['RIGHTS_MANIFEST.json']); if (value && typeof value === 'object' && !Array.isArray(value)) previous = value; } catch {}
  }
  if (!files['CREDITS.txt']) files['CREDITS.txt'] = Buffer.from(`${meta.title}\n기존 게임의 AI 보조 수정. 원본의 저작자·권리 관계는 별도 확인이 필요합니다.\n기존 소유자 권리를 유지하며 새로운 공개 라이선스를 부여하지 않습니다.\n`);
  const changed = Object.entries(files).filter(([name, value]) => name !== 'RIGHTS_MANIFEST.json' && sha(value) !== originals.get(name)?.sha256).map(([name]) => name);
  let history = [];
  if (files['STUDIO_CHANGES.json']) {
    const original = files['STUDIO_CHANGES.json']; files[`STUDIO_HISTORY/${c.id}/STUDIO_CHANGES.json`] = original;
    try { const parsed = json(original); if (Array.isArray(parsed.updates)) history = parsed.updates; } catch {}
  }
  files['STUDIO_CHANGES.json'] = Buffer.from(JSON.stringify({ updates: [...history, ...(c.updateHistory || []).filter(entry => entry.revision !== c.revision), { conversation: c.id, revision: c.revision, provider: c.provider, at: new Date().toISOString(), originalHash: c.source.baseHash, reviewed, changed }] }, null, 2));
  const oldEntries = new Map((Array.isArray(previous.files) ? previous.files : []).filter(f => f && typeof f.path === 'string').map(f => [f.path, f]));
  const entries = Object.entries(files).filter(([name]) => name !== 'RIGHTS_MANIFEST.json').map(([name, value]) => {
    const before = oldEntries.get(name), original = originals.get(name), modified = !!original && sha(value) !== original.sha256;
    return { ...(before || { method: original ? 'Preserved existing file; original provenance requires review' : 'Studio update record or AI-assisted addition' }), path: name, sha256: sha(value), bytes: value.length,
      ...(modified ? { previousSha256: original.sha256, aiAssisted: true, modification: 'AI studio update; original source/license notices retained', provider: c.provider } : {}),
      ...(!original ? { addedByStudio: true } : {}) };
  });
  files['RIGHTS_MANIFEST.json'] = Buffer.from(JSON.stringify({ ...previous, gameId: c.gameId, reviewStatus: reviewed ? 'administrator-reviewed-update' : 'pending-update-review', studioReview: { at: new Date().toISOString(), conversation: c.id, revision: c.revision, limitations: '기존 고지·출처 기록을 보존한 수정본의 파일 해시입니다. 원본의 전체 권리 관계나 세계적 무침해를 새로 보증하지 않습니다.' }, files: entries }, null, 2));
  if (Object.values(files).reduce((n, value) => n + value.length, 0) > MAX_BYTES || Object.keys(files).length > MAX_FILES) throw new Error('업데이트 패키지 용량 한도를 초과했습니다.');
  return files;
}
module.exports = { ASSET_MIME, CONTEXT_BYTES, safePath, fingerprint, scan, gameDir, installedGames, capture, readOriginal, contextFor, prepareUpdate, bundle };
