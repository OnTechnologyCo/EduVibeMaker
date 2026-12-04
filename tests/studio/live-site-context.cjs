'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict');
const { createStudio } = require('../../lib/studio'), { createPlatform } = require('../../lib/platform'), site = require('../../lib/site-workspace');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-live-site-'));
const installedPage = path.join(process.env.LOCALAPPDATA, 'BillionArcade/data/hub/index.html');
const original = fs.readFileSync(fs.existsSync(installedPage) ? installedPage : path.join(repo, 'hub/index.html'), 'utf8');
const origin = 'http://127.0.0.1:20493'; let studio, platform, cookie = '';
async function api(url, data) { const res = await fetch(origin + url, { method: data ? 'POST' : 'GET', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, ...(data ? { body: JSON.stringify(data) } : {}) }); const value = await res.json(); assert.ok(res.ok, value.error); return { res, value }; }
async function job(c) { for (let i = 0; i < 610; i++) { await new Promise(r => setTimeout(r, 1000)); c = (await api('/api/conversations/' + c.id)).value; if (!(i % 15)) console.log(JSON.stringify({ kind: c.kind, status: c.job.status, phase: c.job.phase, elapsed: i + 1 })); if (c.job.status !== 'running') { assert.equal(c.job.status, 'done', c.job.error); return c; } } throw new Error('Timeout'); }
(async () => {
  try {
    fs.mkdirSync(path.join(root, 'hub')); fs.writeFileSync(path.join(root, 'hub/index.html'), original); fs.copyFileSync(path.join(repo, 'PLATFORM_GUIDE.md'), path.join(root, 'PLATFORM_GUIDE.md'));
    platform = createPlatform({ root, port: 20495, portalPort: 20492 }); studio = createStudio({ root, port: 20493, portalPort: 20492, platform }); await new Promise(r => studio.server.listen(20493, '127.0.0.1', r));
    cookie = (await api('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'live-site-fixture-password' })).res.headers.get('set-cookie').split(';')[0];
    await api('/api/settings', { providers: { claude: { model: 'sonnet', effort: 'low' } } });
    let c = (await api('/api/conversations', { kind: 'portal', provider: 'claude' })).value;
    await api(`/api/conversations/${c.id}/messages`, { provider: 'claude', message: '현재 화면의 게임 목록, 카테고리 선택, 진행 저장 표시, 이벤트와 스타일을 모두 유지하고 HTML의 <title> 요소 내용만 "연동 검증 아케이드"로 바꿔줘. 브라우저 테스트를 했다고 쓰지 마. 그 외 코드는 그대로 보존해줘.' }); c = await job(c);
    const changed = (await api(`/api/conversations/${c.id}/file?path=index.html`)).value.content;
    assert.equal(changed, original.replace(/<title>[^<]*<\/title>/i, '<title>연동 검증 아케이드</title>')); assert.ok(c.siteAnalysis.findings.length && c.siteReview); await api(`/api/conversations/${c.id}/publish`, { reviewed: true });
    let member = (await api('/api/conversations', { kind: 'platform', provider: 'claude' })).value;
    await api(`/api/conversations/${member.id}/messages`, { provider: 'claude', message: '방금 불러온 메인 페이지의 기존 게임과 필터·진행 표시·디자인을 그대로 보존해줘. 회원 설정의 사이트 이름은 동네 게임 공방으로 바꾸고 creator-support ID의 3000원 후원 테스트 상품 1개만 추가해줘. enabled는 false로 유지하고 다른 설정은 유지해줘. 아직 메인에 회원 링크가 없다면 기존 화면은 건드리지 말고 서버의 회원 연결 메뉴 자동 추가 기능을 사용해줘. 실제 청구가 없는 테스트이며 이 설정은 아직 공개되지 않는다고 설명해줘.' }); member = await job(member);
    const cfg = JSON.parse((await api(`/api/conversations/${member.id}/file?path=platform.json`)).value.content);
    const main = (await api(`/api/conversations/${member.id}/file?path=portal.html`)).value.content;
    assert.equal(cfg.siteName, '동네 게임 공방'); assert.equal(cfg.enabled, false); assert.equal(cfg.products[0].id, 'creator-support'); assert.equal(cfg.products[0].price, 3000); site.verifyHTML(changed, main);
    await api(`/api/conversations/${member.id}/publish`, { reviewed: true }); assert.equal(platform.configuration().siteName, cfg.siteName); assert.equal(fs.readFileSync(path.join(root, 'data/hub/index.html'), 'utf8'), main);
    assert.equal(fs.readFileSync(fs.existsSync(installedPage) ? installedPage : path.join(repo, 'hub/index.html'), 'utf8'), original);
    const report = { at: new Date().toISOString(), provider: 'claude', model: 'sonnet', effort: 'low', source: 'isolated copy of current installed custom page', sourceBytes: Buffer.byteLength(original), portalAnalysisFindings: c.siteAnalysis.findings.length, portalExactTitleOnlyChange: true, memberAnalysisFindings: member.siteAnalysis.findings.length, originalFunctions: site.inventory(original).functions, memberLinks: site.inventory(main).links.filter(h => h.startsWith('/account')), productPrice: cfg.products[0].price, realSiteUnchanged: true, appliedOnlyToTemporaryFixture: true };
    fs.writeFileSync(path.join(__dirname, 'live-site-context-report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally { if (studio) await studio.close(); if (platform) platform.close(); assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-live-site-')); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
