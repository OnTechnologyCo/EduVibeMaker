'use strict';
// Full Classroom Lifecycle API + Multi-Context Playwright E2E Verification for EduVibeMaker
// Tests: Teacher PIN login -> Class & assignment publishing -> Student A & B register/login ->
// Lesson completion -> 1-click Showcase share -> Student B cheer & comment -> Profanity guard ->
// Teacher per-result feedback (public vs private) -> Comprehensive Student Report + Auto-draft ->
// Teacher [선생님] badge comment & moderation -> Student A sees public feedback (no private leak) -> UTF-8 BOM CSV
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = 19288;
const ADMIN_PORT = 19289;
const ACCOUNT_PORT = 19291;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = path.join(ROOT, 'data', 'classroom');
const SHOT_DIR = path.resolve(
  'C:/Users/NAJUNGHO/.gemini/antigravity-cli/brain/73a16a16-ee0b-4c61-be41-caf278c7aa4b/scratch'
);

async function waitForServer(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/healthz`);
      if (r.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('EduVibeMaker server did not start in time');
}

function cleanClassroomData() {
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch {}
}

async function run() {
  cleanClassroomData();
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(PORT),
      ADMIN_PORT: String(ADMIN_PORT),
      ACCOUNT_PORT: String(ACCOUNT_PORT),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderr = '';
  child.stderr.on('data', d => { stderr += d.toString(); });

  try {
    await waitForServer();
    console.log('[1/8] Server booted on', BASE);

    // 1. Lessons API check
    const lessons = await (await fetch(`${BASE}/api/lessons`)).json();
    assert.strictEqual(lessons.length, 4);

    // 2. Playwright Multi-Role Classroom Lifecycle (Teacher + Student A + Student B)
    process.env.PLAYWRIGHT_BROWSERS_PATH = 'D:/src/AutoCadAgent/.tools/browsers';
    const { chromium } = require('D:/src/AutoCadAgent/.tools/node_modules/playwright-core');
    const browser = await chromium.launch({ headless: true });

    const errors = [];
    const attachErrorListener = (page, label) => {
      page.on('pageerror', e => errors.push(`${label} pageerror: ${e.message}`));
      page.on('console', msg => { if (msg.type() === 'error') errors.push(`${label} console.error: ${msg.text()}`); });
    };

    const teacherCtx = await browser.newContext({ viewport: { width: 1280, height: 840 } });
    const studentACtx = await browser.newContext({ viewport: { width: 1280, height: 840 } });
    const studentBCtx = await browser.newContext({ viewport: { width: 1280, height: 840 } });

    const tPage = await teacherCtx.newPage(); attachErrorListener(tPage, 'Teacher');
    const aPage = await studentACtx.newPage(); attachErrorListener(aPage, 'StudentA');
    const bPage = await studentBCtx.newPage(); attachErrorListener(bPage, 'StudentB');

    // Step A: Teacher logs in with default PIN 1234 & creates class 6학년-3반 + assigns lessons
    await tPage.goto(`${BASE}/teacher`, { waitUntil: 'networkidle' });
    await tPage.fill('#tNameInput', '나정호 선생님');
    await tPage.fill('#tPinInput', '1234');
    await tPage.click('#teacherLoginForm button[type=submit]');
    await tPage.waitForSelector('#studioApp:not([hidden])');

    await tPage.click('button.tab[data-tab="classes"]');
    await tPage.fill('#cCode', '6학년-3반');
    await tPage.fill('#cName', '초등 6학년 3반');
    await tPage.selectOption('#cGrade', 'elementary');
    await tPage.fill('#cNotice', '오늘 3교시 과제: 우리 반 퀴즈 배틀 완료 후 자랑 게시판에 올려보세요!');
    await tPage.check('#assignChecks input[value="class-quiz-battle"]');
    await tPage.check('#assignChecks input[value="fraction-pizza-lab"]');
    await tPage.click('#classForm button[type=submit]');
    await tPage.waitForFunction(() => document.getElementById('classList')?.innerText.includes('6학년-3반'));
    console.log('[2/8] Teacher login, class creation & lesson assignment publishing verified');

    // Step B: Student A registers -> sees class notice & assigned badge -> completes quiz -> shares to Showcase
    await aPage.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await aPage.click('#openAuthBtn');
    await aPage.click('#tabRegister');
    await aPage.fill('#fUser', 'minjun06');
    await aPage.fill('#fPass', 'pass1234');
    await aPage.fill('#fName', '김민준');
    await aPage.selectOption('#fClass', '6학년-3반');
    await aPage.fill('#fNo', '7번');
    await aPage.click('.av-btn:has-text("🦊")');
    await aPage.click('#authSubmitBtn');
    await aPage.waitForFunction(() => document.getElementById('stHeadline')?.innerText.includes('김민준'));

    const noticeTxt = await aPage.textContent('#noticeBanner');
    assert.ok(noticeTxt.includes('오늘 3교시 과제'), 'Student must see teacher class notice');
    const assignedCount = await aPage.locator('.assign-pill').count();
    assert.strictEqual(assignedCount, 2, 'Student must see 2 teacher-assigned lesson badges');

    // Complete custom 3-question quiz
    await aPage.goto(`${BASE}/class-quiz-battle/`, { waitUntil: 'networkidle' });
    await aPage.click('#startCustomBtn');
    await aPage.click('button.opt:has-text("3. 목성")');
    await aPage.click('#nextBtn');
    await aPage.click('button.opt:has-text("2. 광합성")');
    await aPage.click('#nextBtn');
    await aPage.click('button.opt:has-text("2. 180도")');
    await aPage.click('#nextBtn');
    await aPage.waitForSelector('#evShareBtn');
    await aPage.fill('#evShareMsg', '6학년 3반 첫 100% 퍼펙트 달성! 광합성 문제 정말 재밌었어요!');
    await aPage.click('#evShareBtn');
    await aPage.waitForFunction(() => document.getElementById('evShareStatus')?.innerText.includes('등록 완료'));
    console.log('[3/8] Student A signup, lesson completion & 1-click showcase share verified');

    // Step C: Student B registers -> opens /community -> cheers & comments on Student A's showcase post
    await bPage.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await bPage.click('#openAuthBtn');
    await bPage.click('#tabRegister');
    await bPage.fill('#fUser', 'seoyeon06');
    await bPage.fill('#fPass', 'pass1234');
    await bPage.fill('#fName', '이서연');
    await bPage.selectOption('#fClass', '6학년-3반');
    await bPage.click('.av-btn:has-text("🌟")');
    await bPage.click('#authSubmitBtn');
    await bPage.waitForFunction(() => document.getElementById('stHeadline')?.innerText.includes('이서연'));

    await bPage.goto(`${BASE}/community`, { waitUntil: 'networkidle' });
    await bPage.waitForSelector('.post');
    const postTxt = await bPage.textContent('.post');
    assert.ok(postTxt.includes('김민준') && postTxt.includes('100% 퍼펙트'), 'Student B must see Student A showcase card');
    await bPage.click('.like-btn');
    await bPage.waitForFunction(() => document.querySelector('.like-btn')?.innerText.includes('1'));
    await bPage.fill('.cmt-form input', '민준아 100점 축하해! 나도 지금 바로 도전해 볼게!');
    await bPage.click('.cmt-form button');
    await bPage.waitForFunction(() => document.querySelector('.comments')?.innerText.includes('축하해'));

    // Profanity filter check via Node fetch using Student B's session cookie (keeps browser console 0-error)
    const bCookies = await studentBCtx.cookies();
    const bCookieHeader = bCookies.map(c => `${c.name}=${c.value}`).join('; ');
    const { posts: commPosts } = await (await fetch(`${BASE}/api/community/posts`)).json();
    const badCmtRes = await fetch(`${BASE}/api/community/posts/${commPosts[0].id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: bCookieHeader },
      body: JSON.stringify({ text: '야 바보새끼야' }),
    });
    assert.strictEqual(badCmtRes.status, 400, 'Profanity filter must block inappropriate comment');
    console.log('[4/8] Student B signup, showcase cheer, friend comment & profanity guard verified');

    // Step D: Teacher records per-result feedback (stamp + public + private) & generates printable Student Report
    await tPage.click('button.tab[data-tab="analytics"]');
    await tPage.click('#refreshBtn');
    await tPage.waitForFunction(() => document.getElementById('rows')?.innerText.includes('김민준'));
    await tPage.click('#rows button:has-text("피드백 작성")');
    await tPage.waitForSelector('#fbModal.open');
    await tPage.click('.stamp-btn:has-text("🌟 참 잘했어요")');
    await tPage.fill('#fbPublic', '광합성과 삼각형 내각을 완벽하게 이해했어요! 친구에게도 설명해 주면 좋겠어요.');
    await tPage.fill('#fbPrivate', '교사 전용 메모: 다음 시간 심화 과학 과제 추천');
    await tPage.click('#saveFbBtn');
    await tPage.waitForFunction(() => document.getElementById('rows')?.innerText.includes('참 잘했어요'));

    // Tab 2: Student Comprehensive Report & Auto-draft
    await tPage.click('button.tab[data-tab="reports"]');
    await tPage.waitForSelector('#repOverall');
    await tPage.click('#autoDraftBtn');
    const draftVal = await tPage.inputValue('#repOverall');
    assert.ok(draftVal.includes('김민준') && draftVal.includes('100%'), 'Auto-draft narrative report must reflect student data');
    await tPage.click('#saveReportBtn');
    await tPage.waitForTimeout(400);
    await tPage.screenshot({ path: path.join(SHOT_DIR, 'eduvibe_report.png'), fullPage: true });
    console.log('[5/8] Teacher per-result feedback & comprehensive printable student report verified');

    // Step E: Teacher posts official [선생님] badge comment in Moderation tab & verifies in /community
    await tPage.click('button.tab[data-tab="moderation"]');
    await tPage.waitForSelector('#modFeed form input');
    await tPage.fill('#modFeed form input', '민준이 100점, 서연이 따뜻한 응원 둘 다 최고예요!');
    await tPage.click('#modFeed form button[type=submit]');
    await tPage.waitForFunction(() => document.getElementById('modFeed')?.innerText.includes('[선생님]'));

    await bPage.reload({ waitUntil: 'networkidle' });
    await bPage.waitForSelector('.t-tag');
    const commHtmlText = await bPage.textContent('.post');
    assert.ok(commHtmlText.includes('선생님') && commHtmlText.includes('최고예요'), 'Teacher official badge comment must render in community feed');
    await bPage.screenshot({ path: path.join(SHOT_DIR, 'eduvibe_community.png'), fullPage: true });
    console.log('[6/8] Teacher official [선생님] badge reply & community moderation verified');

    // Step F: Student A views personal report card on Hub & confirms privateMemo is NOT exposed!
    await aPage.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await aPage.click('button:has-text("내 성적표 · 선생님 피드백")');
    await aPage.waitForSelector('#myPanel:not([hidden])');
    const myPanelTxt = await aPage.textContent('#myPanel');
    assert.ok(myPanelTxt.includes('🌟 참 잘했어요') && myPanelTxt.includes('완벽하게 이해했어요'), 'Student A must see teacher public feedback');
    assert.ok(myPanelTxt.includes('종합 학습 리포트') && myPanelTxt.includes('김민준'), 'Student A must see teacher comprehensive report');
    assert.ok(!myPanelTxt.includes('교사 전용 메모'), 'Private teacher memo must NEVER leak to student view');

    const studentApiRaw = await aPage.evaluate(async () => JSON.stringify(await (await fetch('/api/student/me')).json()));
    assert.ok(!studentApiRaw.includes('교사 전용 메모'), 'Private teacher memo must NEVER leak in /api/student/me');
    await aPage.screenshot({ path: path.join(SHOT_DIR, 'eduvibe_student_hub.png'), fullPage: false });
    console.log('[7/8] Student report card + public/private teacher feedback isolation verified');

    // Step G: Verify UTF-8 BOM CSV includes teacher stamp & public comment
    const csvBuf = Buffer.from(await (await fetch(`${BASE}/api/classroom/results.csv`)).arrayBuffer());
    assert.ok(csvBuf[0] === 0xef && csvBuf[1] === 0xbb && csvBuf[2] === 0xbf, 'CSV must have UTF-8 BOM');
    const csvText = csvBuf.slice(3).toString('utf8');
    assert.ok(csvText.includes('김민준') && csvText.includes('🌟 참 잘했어요') && csvText.includes('완벽하게 이해했어요'));
    console.log('[8/8] Excel UTF-8 BOM CSV export with teacher feedback verified');

    assert.strictEqual(errors.length, 0, `Browser errors detected: ${errors.join(' | ')}`);
    await browser.close();
    console.log('ALL 8/8 FULL-CLASSROOM-LIFECYCLE E2E CHECKS PASSED WITH 0 ERRORS!');
  } finally {
    child.kill('SIGTERM');
    cleanClassroomData();
    if (stderr.trim()) console.error('Server stderr:', stderr.trim());
  }
}

run().catch(e => {
  console.error('E2E FAILED:', e);
  process.exit(1);
});
