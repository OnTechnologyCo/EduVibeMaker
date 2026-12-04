'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict');
const { runProvider } = require('../../lib/providers'), language = require('../../lib/reply-language');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-live-language-'));
(async () => {
  try {
    const value = { reply: '已经保留了现有的游戏列表和筛选功能。尚未进行浏览器测试，也没有连接真实支付。请检查 `/account#shop` 链接。', files: { 'index.html': '<div id="中文">Keep original bytes</div>' }, findings: [{ feature: '保留现有 localStorage 键和 API 接口。', evidence: 'localStorage.setItem("中文", "value");' }] };
    let calls = 0;
    const result = await language.koreanFields(value, async prompt => { calls++; return runProvider('claude', { model: 'sonnet', effort: 'low' }, language.instruction + '\n' + prompt, { cwd: root, signal: AbortSignal.timeout(120000) }); });
    assert.equal(calls, 1); assert.ok(!language.needsKorean(result.reply)); assert.ok(!language.needsKorean(result.findings[0].feature)); assert.equal(result.files, value.files); assert.equal(result.findings[0].evidence, value.findings[0].evidence); assert.ok(result.reply.includes('/account#shop')); assert.ok(result.reply.includes('테스트') && result.reply.includes('결제'));
    fs.writeFileSync(path.join(__dirname, 'live-reply-language-report.json'), JSON.stringify({ at: new Date().toISOString(), provider: 'claude', model: 'sonnet', correctionCalls: calls, reply: result.reply, feature: result.findings[0].feature, sourceAndEvidenceUnchanged: true, realSiteChanged: false }, null, 2));
    console.log(JSON.stringify({ passed: true, reply: result.reply, feature: result.findings[0].feature }));
  } finally { assert.ok(root.startsWith(path.join(os.tmpdir(), 'arcade-live-language-'))); fs.rmSync(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
