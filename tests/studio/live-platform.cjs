// Actual CLI generation against an isolated member-site configuration.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict');
const { createPlatform } = require('../../lib/platform'), { createStudio } = require('../../lib/studio');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-live-platform-'));
const port = 20093, origin = `http://127.0.0.1:${port}`; let studio, platform, cookie = '';
async function api(route, data) { const res = await fetch(origin + route, { method: data ? 'POST' : 'GET', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, ...(data ? { body: JSON.stringify(data) } : {}) }); const value = await res.json(); if (!res.ok) throw new Error(value.error); return { res, value }; }
(async () => {
  try {
    fs.copyFileSync(path.join(repo, 'PLATFORM_GUIDE.md'), path.join(root, 'PLATFORM_GUIDE.md'));
    fs.cpSync(path.join(repo, 'hub'), path.join(root, 'hub'), { recursive: true });
    platform = createPlatform({ root, port: 20095, portalPort: 20092 });
    studio = createStudio({ root, port, portalPort: 20092, platform }); await new Promise(r => studio.server.listen(port, '127.0.0.1', r));
    cookie = (await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'isolated-platform-live-password' })).res.headers.get('set-cookie').split(';')[0];
    await api('/api/settings', { providers: { claude: { model: 'sonnet', effort: 'low' } } });
    let c = (await api('/api/conversations', { kind: 'platform', provider: 'claude' })).value;
    await api(`/api/conversations/${c.id}/messages`, { provider: 'claude', message: '사이트 이름을 동네 게임 공방으로 바꾸고 3000원 후원 테스트 상품 1개를 추가해줘. 상품 ID는 creator-support로 해줘. 회원 서비스 enabled는 false로 유지해줘. 개인정보와 회원 데이터는 없으니 추측하지 말고 나머지 설정을 유지해. 실제 청구 없는 테스트임을 설명해줘.' });
    for (let i = 0; i < 180; i++) { await new Promise(r => setTimeout(r, 1000)); c = (await api('/api/conversations/' + c.id)).value; if (c.job.status !== 'running') break; }
    assert.equal(c.job.status, 'done', c.job.error); assert.equal(c.revision, 1);
    const cfg = JSON.parse((await api(`/api/conversations/${c.id}/file?path=platform.json`)).value.content);
    assert.equal(cfg.siteName, '동네 게임 공방'); assert.equal(cfg.enabled, false); assert.equal(cfg.products[0].id, 'creator-support'); assert.equal(cfg.products[0].price, 3000);
    await api(`/api/conversations/${c.id}/publish`, { reviewed: true }); assert.equal(platform.configuration().siteName, '동네 게임 공방');
    const report = { at: new Date().toISOString(), provider: 'claude', model: 'sonnet', effort: 'low', revision: c.revision, siteName: cfg.siteName, productCount: cfg.products.length, productPrice: cfg.products[0].price, appliedToIsolatedFixture: true, publishedToRealSite: false, reply: c.messages.at(-1).content };
    fs.writeFileSync(path.join(__dirname, 'live-platform-report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally { if (studio) await studio.close(); if (platform) platform.close(); assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-live-platform-')); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
