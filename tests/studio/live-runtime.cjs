'use strict';
// Connectivity/activity probes only. Never edits the installed portal or a user project.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict');
const { runProvider } = require('../../lib/providers');
(async () => {
  const permissionMode = process.argv[2] || 'restricted';
  const providers = [];
  for (const id of ['codex', 'claude', 'antigravity']) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-live-runtime-')), controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000), begin = Date.now(), activities = [], states = [];
    try {
      const output = await runProvider(id, { effort: 'low', permissionMode }, 'Respond only with JSON {"reply":"연결 상태를 확인했습니다.","files":[]}. Do not use tools, read/write files, run commands or browse.', {
        cwd, signal: controller.signal, onEvent: e => activities.push({ activity: e.activity, bytes: e.responseBytes }), onLifecycle: s => states.push(s.processAlive),
      });
      const value = JSON.parse(output.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, ''));
      assert.ok(Array.isArray(value.files)); assert.ok(activities.some(e => e.activity === 'completed')); assert.ok(activities.some(e => e.bytes > 0));
      assert.ok(states.includes(true) && states.at(-1) === false);
      const result = { provider: id, effort: 'low', permissionMode, elapsedMs: Date.now() - begin, activities: [...new Set(activities.map(e => e.activity))], responseBytes: activities.at(-1).bytes, processClosed: true };
      providers.push(result); console.log(JSON.stringify(result));
    } finally { clearTimeout(timer); assert.equal(path.dirname(cwd), path.resolve(os.tmpdir())); assert.ok(path.basename(cwd).startsWith('arcade-live-runtime-')); fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
  }
  fs.writeFileSync(path.join(__dirname, permissionMode === 'bypass' ? 'live-permissions-report.json' : 'live-runtime-report.json'), JSON.stringify({ at: new Date().toISOString(), providers, openai: 'SSE tested with mock; no live API key supplied.' }, null, 2));
})().catch(e => { console.error(e); process.exitCode = 1; });
