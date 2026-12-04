'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createAnalytics } = require('../../lib/analytics');
const { createSiteTools } = require('../../lib/mcp-site');

function tempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-site-'));
  fs.mkdirSync(path.join(root, 'hub'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  fs.writeFileSync(path.join(root, 'hub', 'index.html'), `<!doctype html><html><body><main id="app"><a href="/admin">admin</a><a href="/manual">manual</a><a href="/account">account</a></main><script>function boot(){fetch('/api/games');}boot();</script></body></html>`);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('analytics records home, game, and page visits with privacy-safe hashing', t => {
  const root = tempRoot(t);
  const analytics = createAnalytics({ root });
  const req1 = { method: 'GET', socket: { remoteAddress: '203.0.113.10' }, headers: { 'user-agent': 'Mozilla/5.0 TestA' } };
  const req2 = { method: 'GET', socket: { remoteAddress: '203.0.113.20' }, headers: { 'user-agent': 'Mozilla/5.0 TestB' } };
  const botReq = { method: 'GET', socket: { remoteAddress: '203.0.113.30' }, headers: { 'user-agent': 'Googlebot/2.1' } };

  analytics.record({ kind: 'home', id: 'home', req: req1 });
  analytics.record({ kind: 'game', id: 'ludo', req: req1 });
  analytics.record({ kind: 'page', id: 'stats', req: req2 });
  analytics.record({ kind: 'home', id: 'home', req: botReq }); // ignored bot
  analytics.flush();

  const snap = analytics.snapshot();
  assert.equal(snap.onlineNow, 2);
  assert.equal(snap.todayVisits, 3);
  assert.equal(snap.todayUnique, 2);
  assert.equal(snap.totalVisits, 3);
  assert.deepEqual(snap.topGames, [{ id: 'ludo', visits: 1 }]);
  assert.deepEqual(snap.pages, [{ slug: 'stats', visits: 1 }]);

  const persisted = fs.readFileSync(path.join(root, 'data', 'analytics.json'), 'utf8');
  assert.ok(!persisted.includes('203.0.113.10'), 'Raw IP must never be persisted');
  assert.ok(!persisted.includes('Mozilla/5.0'), 'Raw UA must never be persisted');
});

test('arcade_site_read and arcade_site_write edit hub, create /pages/stats, and block unsafe edits', t => {
  const root = tempRoot(t);
  const analytics = createAnalytics({ root });
  const site = createSiteTools({ root, publicUrl: () => 'https://games.example.com', analytics });

  // 1) Read status & hub
  const st0 = site.read({ action: 'status' });
  assert.equal(st0.customHub, false);
  assert.ok(st0.apis['/api/stats']);
  const hub0 = site.read({ action: 'read_hub' });
  assert.ok(hub0.content.includes('id="app"'));

  // 2) Update hub adding a /api/stats widget
  const updatedHtml = hub0.content.replace('boot();', "boot(); fetch('/api/stats');");
  const upd = site.write({ action: 'update_hub', content: updatedHtml, expected_sha256: hub0.sha256 });
  assert.equal(upd.updated, true);
  assert.equal(upd.customHub, true);
  assert.ok(fs.existsSync(path.join(root, 'data', 'hub', 'index.html')));

  // Stale sha256 rejected
  assert.throws(() => site.write({ action: 'update_hub', content: updatedHtml, expected_sha256: hub0.sha256 }), /sha256|변경/);
  // Password input rejected
  assert.throws(() => site.write({ action: 'update_hub', content: updatedHtml.replace('</main>', '<input type="password"></main>'), allow_layout_rewrite: true }), /비밀번호/);

  // 3) Create custom stats page /pages/stats/
  const pageRes = site.write({
    action: 'write_page',
    slug: 'stats',
    files: [{ path: 'index.html', content: '<!doctype html><html><body><h1>Live Stats</h1><script>fetch("/api/stats");</script></body></html>' }],
  });
  assert.equal(pageRes.url, 'https://games.example.com/pages/stats/');
  const rd = site.read({ action: 'read_page', slug: 'stats', path: 'index.html' });
  assert.ok(rd.content.includes('Live Stats'));

  // Reserved slug & disallowed extension rejected
  assert.throws(() => site.write({ action: 'write_page', slug: 'admin', files: [{ path: 'index.html', content: '<html><body></body></html>' }] }));
  assert.throws(() => site.write({ action: 'write_page', slug: 'bad', files: [{ path: 'run.exe', content: 'x' }] }));

  // 4) Reset hub & delete page cleanly
  const rst = site.write({ action: 'reset_hub' });
  assert.equal(rst.customHub, false);
  const del = site.write({ action: 'delete_page', slug: 'stats' });
  assert.equal(del.deleted, true);
  assert.equal(site.read({ action: 'status' }).pages.length, 0);
});
