// Actual Claude analysis/edit of a disposable copy of an existing board game. Never published.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict');
const { createStudio } = require('../../lib/studio');
const workspace = require('../../lib/game-workspace');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-live-update-'));
const port = 19893, origin = `http://127.0.0.1:${port}`; let studio, cookie = '';
async function api(route, value) {
  const res = await fetch(origin + route, { method: value ? 'POST' : 'GET', headers: { Cookie: cookie, Origin: origin, 'X-Arcade-Request': '1', 'Content-Type': 'application/json' }, ...(value ? { body: JSON.stringify(value) } : {}) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error); return { data, res };
}
async function waitJob(id) {
  for (let i = 0; i < 150; i++) { await new Promise(r => setTimeout(r, 1000)); const { data } = await api('/api/conversations/' + id); if (data.job.status !== 'running') { assert.equal(data.job.status, 'done', data.job.error); return data; } }
  throw new Error('Live update timeout');
}
(async () => {
  try {
    fs.cpSync(path.join(repo, 'titles/ludo'), path.join(root, 'titles/ludo'), { recursive: true });
    for (const file of ['GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    const gameRoot = path.join(root, 'titles/ludo'), before = workspace.fingerprint(workspace.scan(gameRoot));
    studio = createStudio({ root, port, portalPort: 19892 }); await new Promise(r => studio.server.listen(port, '127.0.0.1', r));
    const login = await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'temporary-live-update-password-123' }); cookie = login.res.headers.get('set-cookie').split(';')[0];
    await api('/api/settings', { providers: { claude: { model: 'sonnet', effort: 'low' } } });
    let { data: c } = await api('/api/conversations', { kind: 'update', gameId: 'ludo', provider: 'claude' });
    await api(`/api/conversations/${c.id}/messages`, { provider: 'claude', mode: 'analyze', message: '실제 소스를 보고 이 게임의 이름, 턴 진행 구조, localStorage 저장 키를 간단히 분석해줘. 6문장 이내로 설명하고 files는 빈 배열로 반환해. 읽지 않은 자료나 테스트 결과는 주장하지 마.' });
    c = await waitJob(c.id); assert.equal(c.revision, 0); assert.match(c.messages.at(-1).content, /루도|ludo/i); const analysis = c.messages.at(-1).content;
    await api(`/api/conversations/${c.id}/messages`, { provider: 'claude', message: '업데이트 연결 확인만 해줘. game.json의 description 끝에 " (업데이트 검증)"을 붙여줘. 나머지 필드와 다른 파일은 바꾸지 말고 game.json 하나만 반환해. 새 게임 제작이 아니라 기존 파일의 작은 수정이다.' });
    c = await waitJob(c.id); assert.equal(c.revision, 1);
    const metadata = JSON.parse((await api(`/api/conversations/${c.id}/file?path=game.json`)).data.content);
    assert.match(metadata.description, /업데이트 검증/); assert.equal(metadata.id, 'ludo');
    assert.equal(workspace.fingerprint(workspace.scan(gameRoot)), before);
    const report = { at: new Date().toISOString(), provider: 'claude', model: 'sonnet', effort: 'low', analysis, analysisRevision: 0, modifiedRevision: c.revision, existingGameId: metadata.id, liveFilesUnchanged: true, published: false };
    fs.writeFileSync(path.join(__dirname, 'live-update-report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally {
    if (studio) await studio.close();
    assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-live-update-')); fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
