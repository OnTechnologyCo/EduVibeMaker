// Explicit provider connectivity test; uses existing CLI logins, never logs credentials.
const { runProvider, locate } = require('../../lib/providers');
const fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const report = [];
  for (const id of (process.argv[2] ? [process.argv[2]] : ['claude', 'codex', 'antigravity'])) {
    const cli = locate(id); if (!cli) { report.push({ id, status: 'not-installed' }); continue; }
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-cli-smoke-')), controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      const text = await runProvider(id, { effort: process.argv[3] || '' }, 'Reply ONLY with JSON {"reply":"connection ok","files":[]}. Do not use tools. Do not read or write any files. Do not run commands.', { cwd, signal: controller.signal });
      const value = JSON.parse(text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, ''));
      if (!Array.isArray(value.files)) throw new Error('Unexpected response schema');
      report.push({ id, status: 'connected', effort: process.argv[3] || 'default', reply: value.reply });
    } catch (e) { report.push({ id, status: 'failed', error: e.message.replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 1000) }); }
    finally { clearTimeout(timer); fs.rmSync(cwd, { recursive: true, force: true }); }
    console.log(JSON.stringify(report.at(-1)));
  }
  const reportFile = path.join(__dirname, process.argv[3] ? `live-effort-${process.argv[2]}-report.json` : 'live-smoke-report.json');
  const previous = process.argv[2] && fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')).providers.filter(p => p.id !== process.argv[2]) : [];
  fs.writeFileSync(reportFile, JSON.stringify({ at: new Date().toISOString(), providers: [...previous, ...report], openai: 'No API key supplied; request/response tested with mock in integration test.' }, null, 2));
})().catch(e => { console.error(e.message); process.exitCode = 1; });
