'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const profile = JSON.parse(fs.readFileSync(path.join(root, 'public-release.json'), 'utf8'));
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function walk(dir, prefix = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (entry.name === '.git') return [];
    assert(!entry.isSymbolicLink(), 'Symbolic link: ' + prefix + entry.name);
    return entry.isDirectory() ? walk(path.join(dir, entry.name), prefix + entry.name + '/') : [prefix + entry.name];
  });
}
const files = walk(root);
assert.deepEqual(fs.readdirSync(path.join(root, 'titles')).sort(), [...profile.games].sort(), 'Unreviewed game included');
for (const name of files) {
  assert(!/(^|\/)(data|logs|runtime|dist|node_modules|_backup|_trash|_staging|import)(\/|$)/i.test(name), 'Private/generated folder: ' + name);
  const approvedBinary = (profile.reviewedBinaryFiles || []).find(entry => entry.path === name);
  if (approvedBinary) assert.equal(digest(fs.readFileSync(path.join(root, name))), approvedBinary.sha256, 'Reviewed binary changed: ' + name);
  assert(!/\.(zip|b64|exe|dll|db|sqlite|key|png|jpe?g|webp|glb|gltf|fbx|woff2?)$/i.test(name) || approvedBinary, 'Unselected binary/package: ' + name);
  assert(!/(license-build\.local|\.generated\.cs|deployment|staging-20|before-install|\.mcp-backup-)/i.test(name), 'Private snapshot: ' + name);
  assert(!/(^|\/)(arrow-escape|brick-breaker|dice-link|idle-hero|lumen-defense|magic-sort|neon-drop|neon-pinball|rift-forge|runner|survivor|sweet-match|swish-shot|zombie-defense)(\/|$)/.test(name), 'Excluded title: ' + name);
}
for (const name of ['LICENSE','THIRD_PARTY_NOTICES.md','SECURITY.md','PRIVACY.md','CONTRIBUTING.md','docs/PUBLIC_RELEASE_REVIEW.md','docs/THIRD_PARTY_COMPONENTS.json']) assert(files.includes(name), 'Missing notice: ' + name);
for (const id of profile.games) {
  const game = path.join(root, 'titles', id), inventory = JSON.parse(fs.readFileSync(path.join(game, 'RIGHTS_MANIFEST.json'), 'utf8'));
  const actual = walk(game).filter(name => name !== 'RIGHTS_MANIFEST.json').sort();
  assert.deepEqual(inventory.files.map(x => x.path).sort(), actual, id + ' rights inventory');
  for (const entry of inventory.files) {
    assert.equal(digest(fs.readFileSync(path.join(game, entry.path))), entry.sha256, id + '/' + entry.path + ' changed');
    assert(entry.source && entry.method && entry.license, id + '/' + entry.path + ' provenance fields');
  }
  for (const name of ['i18n.js','i18n.css','strings.js','strings.json']) assert.equal(digest(fs.readFileSync(path.join(game, 'ui', name))), digest(fs.readFileSync(path.join(root, 'ui', name))), id + ' translation resources');
}
const components = JSON.parse(fs.readFileSync(path.join(root, 'docs/THIRD_PARTY_COMPONENTS.json'), 'utf8'));
for (const file of components.files) assert.equal(digest(fs.readFileSync(path.join(root, file.path))), file.sha256, 'Component hash: ' + file.path);
console.log(JSON.stringify({ games: profile.games, files: files.length, componentFiles: components.files.length, rightsInventories: 'verified', scope: 'Selected snapshot; secret scan and legal assessment are separate' }));
