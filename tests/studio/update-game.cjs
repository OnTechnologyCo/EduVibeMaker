'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const puppeteer = require('puppeteer-core');
const { createStudio } = require('../../lib/studio');
const workspace = require('../../lib/game-workspace');
const repo = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-update-test-'));
const origin = 'http://127.0.0.1:19693', checks = [], sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
let studio, browser, cookie = '', lastPrompt;
function ok(value, name) { assert.ok(value, name); checks.push(name); console.log('PASS ' + name); }
async function request(route, data) {
  const res = await fetch(origin + route, { method: data === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const value = res.headers.get('content-type')?.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, value, headers: res.headers };
}
async function waitJob(id) {
  for (let i = 0; i < 100; i++) { const c = (await request('/api/conversations/' + id)).value; if (c.job.status !== 'running') return c; await sleep(30); }
  throw new Error('Job timed out');
}
function fixture(id, hidden = true) {
  const files = {
    'index.html': '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{background:#182036;color:white;font:16px system-ui;padding:20px}button{padding:15px}img{width:40px}</style><h1>기존 보드</h1><img id="icon" src="assets/icon.png"><button id="play">점수 올리기</button><p id="score">0</p><p id="data"></p><script type="module" src="main.mjs"></script></html>',
    'main.mjs': 'const button=document.querySelector("#play");let score=0;button.onclick=()=>{score+=1;document.querySelector("#score").textContent=score};fetch("./levels.json").then(r=>r.json()).then(data=>document.querySelector("#data").textContent=data.name);',
    'levels.json': JSON.stringify({ name: '원본 레벨' }),
    'game.json': JSON.stringify({ id, title: '기존 보드', category: '보드', added: '2020-01-01', order: 7, hidden, progress: { key: 'fixture_best', label: '최고 {v}' }, custom: { keep: true } }),
    'assets/icon.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCAAAAABJRU5ErkJggg==', 'base64'),
    'lib/helper.js': '// Test fixture helper, preserved as read-only library.\n',
    'LICENSE': 'TEST OWNER NOTICE. Preserve this exact file.\n',
    'CREDITS.txt': 'Original test fixture author notice.\n',
  };
  files['RIGHTS_MANIFEST.json'] = JSON.stringify({ gameId: id, limitations: 'Original fixture provenance', files: Object.entries(files).map(([name, value]) => ({ path: name, sha256: sha(value), source: 'Independent test fixture', license: 'Existing owner rights retained' })) });
  for (const [name, value] of Object.entries(files)) { const file = path.join(root, 'titles', id, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, value); }
  return files;
}
function importZip(filename) {
  return JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; $GamesDir=$env:ARCADE_UPDATE_ROOT; $LogDir=Join-Path $GamesDir logs; . $env:ARCADE_IMPORT_MODULE; try { $r=Import-GameZip $env:ARCADE_UPDATE_ZIP replace; @{ok=$true;backup=$r.Backup}|ConvertTo-Json -Compress } catch { @{ok=$false;error=$_.Exception.Message}|ConvertTo-Json -Compress }'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ARCADE_UPDATE_ROOT: root, ARCADE_IMPORT_MODULE: path.join(repo, 'tray/GameManager.ps1'), ARCADE_UPDATE_ZIP: filename } }));
}
(async () => {
  try {
    fs.cpSync(path.join(repo, 'admin'), path.join(root, 'admin'), { recursive: true });
    for (const file of ['GAME_DEV_GUIDE.md', 'LICENSING_POLICY.md']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
    const original = fixture('existing-board'), directory = path.join(root, 'titles/existing-board');
    fixture('second-board', false);
    const baseHash = workspace.fingerprint(workspace.scan(directory));
    studio = createStudio({ root, port: 19693, portalPort: 19692, modelDiscovery: async id => require('../../lib/models').localCatalog(id), runner: async (_id, _cfg, prompt) => {
      lastPrompt = prompt; await sleep(50);
      if (prompt.includes('이번 요청은 분석 전용')) return JSON.stringify({ reply: '현재 게임은 main.mjs에서 점수를 올리고 levels.json을 읽습니다.', files: [{ path: 'main.mjs', content: '// must not be applied in analysis mode' }] });
      const messages = JSON.parse(prompt.split('\n대화:\n').at(-1)), command = messages.at(-1).content;
      if (command === 'BREAK_NOTICE') return JSON.stringify({ reply: '잘못된 고지 수정 검사', files: [{ path: 'CREDITS.txt', content: 'remove notice' }] });
      if (command === 'BREAK_CASE') return JSON.stringify({ reply: '잘못된 경로 검사', files: [{ path: 'Assets/icon.png', content: 'x' }] });
      return JSON.stringify({ reply: '점수가 두 배씩 올라가도록 수정했습니다. 미리보기에서 확인하세요.', files: [{ path: 'main.mjs', content: original['main.mjs'].replace('score+=1', command === 'THREE' ? 'score+=3' : 'score+=2') }] });
    } });
    await new Promise(resolve => studio.server.listen(19693, '127.0.0.1', resolve));
    ok((await request('/api/games')).status === 401, 'Existing game inventory requires authentication');
    const setup = await request('/api/setup', { code: fs.readFileSync(path.join(root, 'data/admin-setup.txt'), 'utf8'), password: 'update-test-password-123' }); cookie = setup.headers.get('set-cookie').split(';')[0];
    const games = (await request('/api/games')).value;
    ok(games.length === 2 && games.some(g => g.hidden), 'Existing game picker includes hidden games');
    ok((await request('/api/conversations', { kind: 'game', gameId: 'existing-board', provider: 'codex' })).status === 400, 'New game still cannot overwrite existing ID');
    ok((await request('/api/conversations', { kind: 'update', gameId: '../outside', provider: 'codex' })).status === 400, 'Existing game import rejects traversal');
    let c = (await request('/api/conversations', { kind: 'update', gameId: 'existing-board', provider: 'codex' })).value;
    ok(c.kind === 'update' && c.revision === 0 && c.files.some(f => f.path === 'assets/icon.png' && !f.editable), 'Snapshot contains editable source and preserved assets');
    ok(workspace.fingerprint(workspace.scan(directory)) === baseHash, 'Opening update never changes live game');
    const asset = await request(`/preview/${c.id}/${c.previewToken}/assets/icon.png`);
    ok(Buffer.compare(asset.value, original['assets/icon.png']) === 0, 'Preview serves original binary asset byte for byte');
    await request(`/api/conversations/${c.id}/messages`, { message: '분석해줘', provider: 'codex', mode: 'analyze' }); c = await waitJob(c.id);
    ok(c.revision === 0 && c.messages.at(-1).content.includes('main.mjs') && (await request(`/api/conversations/${c.id}/file?path=main.mjs`)).value.content === original['main.mjs'], 'Analysis mode retains source even if provider returns files');
    ok(lastPrompt.includes('score+=1') && lastPrompt.includes('fixture_best') && lastPrompt.includes('assets/icon.png') && !lastPrompt.includes('iVBORw0KGgo'), 'LLM receives actual game source, save metadata and asset inventory, not binary data');
    ok((await request(`/api/conversations/${c.id}/publish`, { reviewed: true })).status === 400, 'Analysis-only conversation cannot publish');
    await request(`/api/conversations/${c.id}/context`, { paths: ['index.html'] });
    await request(`/api/conversations/${c.id}/messages`, { message: 'DOUBLE', provider: 'claude' }); c = await waitJob(c.id);
    ok(c.job.status === 'error' && c.revision === 0, 'Provider cannot replace source omitted from selected context');
    await request(`/api/conversations/${c.id}/context`, { paths: ['index.html', 'main.mjs', 'levels.json'] });
    await request(`/api/conversations/${c.id}/messages`, { message: 'BREAK_NOTICE', provider: 'claude' }); c = await waitJob(c.id);
    ok(c.job.status === 'error' && c.revision === 0, 'Existing rights notices cannot be overwritten by LLM');
    await request(`/api/conversations/${c.id}/messages`, { message: 'DOUBLE', provider: 'claude' }); c = await waitJob(c.id);
    ok(c.revision === 1 && c.files.find(f => f.path === 'main.mjs').changed, 'LLM edit produces changed-file draft');
    ok(workspace.fingerprint(workspace.scan(directory)) === baseHash, 'Generating draft keeps live game unchanged');

    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 1280, height: 1000 }); await page.goto(origin); await page.waitForSelector('#password'); await page.type('#password', 'update-test-password-123'); await page.click('#authSubmit'); await page.waitForSelector('#workspace:not([hidden])');
    await page.click('#newButton'); await page.select('#kind', 'update'); await page.waitForFunction(() => document.querySelector('#existingGame').options.length === 3);
    ok(await page.$eval('#existingGame', el => [...el.options].some(o => o.textContent.includes('(숨김)'))), 'Browser can select hidden existing game');
    await page.select('#existingGame', 'existing-board'); await page.click('#newSubmit'); await page.waitForFunction(() => document.querySelector('#projectKind').textContent === 'GAME UPDATE');
    ok(await page.$eval('#analyzeButton', el => !el.hidden) && await page.$eval('#contextBox', el => !el.hidden), 'Update UI offers analysis and source selection');
    await page.click('#analyzeButton'); await page.waitForFunction(() => document.querySelector('#messages').textContent.includes('main.mjs'));
    ok(await page.$eval('#publishButton', el => el.disabled), 'Analysis button returns explanation without enabling publication');
    await page.type('#message', 'DOUBLE'); await page.click('#sendButton'); await page.waitForFunction(() => document.querySelector('#jobStatus').textContent.includes('초안 1'));
    let frame;
    for (let i = 0; i < 50; i++) { frame = page.frames().find(f => f.url().includes('/preview/')); if (frame && await frame.$('#play')) break; await sleep(80); }
    await frame.waitForFunction(() => document.querySelector('#data').textContent === '원본 레벨');
    await frame.click('#play'); await frame.waitForFunction(() => document.querySelector('#score').textContent === '2');
    ok(await frame.$eval('#icon', el => el.complete && el.naturalWidth === 1), 'Updated preview plays and loads preserved PNG and fetched JSON');
    ok(await frame.evaluate(() => { try { return !!parent.document; } catch { return false; } }) === false, 'Existing game preview remains isolated from administrator DOM');
    const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
    for (const width of [1280, 390, 360]) {
      await page.setViewport({ width, height: 844 });
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Update UI fits ${width}px`);
      await page.screenshot({ path: path.join(shots, `update-game-${width}.png`), fullPage: true });
    }
    ok(errors.length === 0, 'Update preview and administrator have no JavaScript errors');
    ok((await request(`/api/conversations/${c.id}/publish`, { reviewed: false })).status === 400, 'Update publication requires review');
    const publish = (await request(`/api/conversations/${c.id}/publish`, { reviewed: true })).value;
    ok(publish.status === 'queued' && workspace.fingerprint(workspace.scan(directory)) === baseHash, 'Reviewed update is queued without direct live write');
    ok((await request(`/api/conversations/${c.id}/publish`, { reviewed: true })).value.basename === publish.basename, 'Repeated publish is idempotent');
    const installed = importZip(path.join(root, 'import', publish.basename + '.zip'));
    ok(installed.ok, 'Actual tray importer accepts matching original fingerprint: ' + (installed.error || 'ok'));
    ok(fs.readFileSync(path.join(installed.backup, 'main.mjs'), 'utf8') === original['main.mjs'], 'Actual update creates recoverable original backup');
    const meta = JSON.parse(fs.readFileSync(path.join(directory, 'game.json')));
    ok(meta.id === 'existing-board' && meta.hidden === true && meta.progress.key === 'fixture_best' && meta.added === '2020-01-01' && meta.custom.keep, 'Update preserves ID, hidden state, save key and extra metadata');
    for (const name of ['assets/icon.png', 'lib/helper.js', 'LICENSE', 'CREDITS.txt']) assert.equal(sha(fs.readFileSync(path.join(directory, name))), sha(original[name]));
    ok(true, 'Binary assets, library and original notices are byte-identical');
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'RIGHTS_MANIFEST.json')));
    ok(manifest.limitations === 'Original fixture provenance' && manifest.files.find(f => f.path === 'main.mjs').source === 'Independent test fixture' && manifest.files.find(f => f.path === 'main.mjs').previousSha256 === sha(original['main.mjs']), 'Rights manifest retains prior attribution and records modified hash history');
    ok(fs.readFileSync(path.join(directory, 'STUDIO_HISTORY', c.id, 'RIGHTS_MANIFEST.json'), 'utf8') === original['RIGHTS_MANIFEST.json'], 'Original rights manifest archived without rewriting');
    for (const file of manifest.files) assert.equal(sha(fs.readFileSync(path.join(directory, file.path))), file.sha256);
    ok(true, 'Published manifest hashes match every delivered file');
    ok((await request('/api/conversations/' + c.id)).value.publication.status === 'installed', 'Studio detects successful existing-game update');
    await request(`/api/conversations/${c.id}/messages`, { message: 'THREE', provider: 'codex' }); c = await waitJob(c.id);
    const second = await request(`/api/conversations/${c.id}/publish`, { reviewed: true });
    ok(second.status === 200 && importZip(path.join(root, 'import', second.value.basename + '.zip')).ok, 'Same conversation supports a second update using installed revision fingerprint');

    let conflict = (await request('/api/conversations', { kind: 'update', gameId: 'second-board', provider: 'codex' })).value;
    await request(`/api/conversations/${conflict.id}/messages`, { message: 'DOUBLE', provider: 'codex' }); conflict = await waitJob(conflict.id);
    fs.appendFileSync(path.join(root, 'titles/second-board/main.mjs'), '\n// concurrent source change');
    ok((await request(`/api/conversations/${conflict.id}/publish`, { reviewed: true })).status === 400, 'Changes made before publication block stale overwrite');
    let late = (await request('/api/conversations', { kind: 'update', gameId: 'existing-board', provider: 'codex' })).value;
    await request(`/api/conversations/${late.id}/messages`, { message: 'DOUBLE', provider: 'codex' }); late = await waitJob(late.id);
    const latePublish = (await request(`/api/conversations/${late.id}/publish`, { reviewed: true })).value;
    const liveFile = path.join(directory, 'main.mjs'); fs.appendFileSync(liveFile, '\n// changed while ZIP queued'); const liveHash = sha(fs.readFileSync(liveFile));
    const rejected = importZip(path.join(root, 'import', latePublish.basename + '.zip'));
    ok(!rejected.ok && sha(fs.readFileSync(liveFile)) === liveHash, 'Tray rejects stale queued ZIP without changing live files');
    const malicious = path.join(root, 'titles/linked-board'); fs.mkdirSync(malicious);
    fs.symlinkSync(directory, path.join(malicious, 'outside'), 'junction');
    assert.throws(() => workspace.scan(malicious)); ok(true, 'Snapshot refuses linked directories outside game boundary');
    // Read-only audit of real repository games: no game changes or public publication.
    const observed = workspace.installedGames(repo);
    for (const game of observed) workspace.scan(workspace.gameDir(repo, game.id));
    ok(observed.length >= 3, 'Existing repository game inventories pass snapshot path and size rules');
    fs.writeFileSync(path.join(__dirname, 'update-game-report.json'), JSON.stringify({ at: new Date().toISOString(), passed: checks.length, checks, inspectedGames: observed.length, provider: 'mock; actual tray and Chrome; live games unchanged' }, null, 2));
    console.log(JSON.stringify({ passed: checks.length }));
  } finally {
    if (browser) await browser.close(); if (studio) await studio.close();
    const link = path.join(root, 'titles/linked-board/outside'); if (fs.existsSync(link)) fs.unlinkSync(link);
    assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'arcade-update-test-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
