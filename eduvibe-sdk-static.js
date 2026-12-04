/* EduVibeMaker Browser-Native Static Classroom SDK (Open Agentic Web Edition)
 * Drop-in replacement for /ui/eduvibe-sdk.js so all 4 K-12 lessons run 100% client-side
 * on GitHub Pages while syncing scores, showcase posts, and analytics with Classroom Studio.
 */
(function (global) {
  const STORE_KEY = 'eduvibemaker_oaw_state_v1';

  function loadOawState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.results)) return parsed;
      }
    } catch {}
    return {
      currentUser: { id: 'st_minjun', displayName: 'Minjun Kim', classCode: 'Grade-5B', avatar: '🦊', role: 'student' },
      classInfo: { code: 'Grade-5B', name: 'Elementary Grade 5-B', teacherName: 'Ms. Park (Homeroom)' },
      results: [],
      reports: {},
      customQuizzes: [],
      posts: [],
    };
  }

  function saveOawState(st) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(st));
    } catch {}
    try {
      if (global.parent && global.parent !== global) {
        global.parent.postMessage({ type: 'eduvibe-state-updated' }, '*');
      }
    } catch {}
  }

  function getStudent() {
    const st = loadOawState();
    const u = st.currentUser || { id: 'st_minjun', displayName: 'Minjun Kim', classCode: 'Grade-5B', avatar: '🦊' };
    return {
      loggedIn: true,
      studentId: u.id,
      studentName: u.displayName,
      classCode: u.classCode,
      avatar: u.avatar || '🎓',
      username: u.id,
    };
  }

  function setStudent(studentName, classCode, avatar) {
    const st = loadOawState();
    st.currentUser = {
      ...(st.currentUser || { id: 'st_guest' }),
      displayName: String(studentName || '').trim().slice(0, 40) || 'Student',
      classCode: String(classCode || '').trim().slice(0, 40) || 'Grade-5B',
      avatar: avatar || (st.currentUser && st.currentUser.avatar) || '🎓',
    };
    saveOawState(st);
    return st.currentUser;
  }

  async function fetchMe() {
    const u = getStudent();
    return {
      loggedIn: true,
      student: { id: u.studentId, displayName: u.studentName, classCode: u.classCode, avatar: u.avatar, username: u.username },
      stats: null,
    };
  }

  async function reportResult(payload) {
    const st = loadOawState();
    const u = getStudent();
    const score = Number(payload.score) || 0;
    const maxScore = Math.max(1, Number(payload.maxScore) || 100);
    const accuracy = Number.isFinite(Number(payload.accuracy))
      ? Math.max(0, Math.min(100, Math.round(Number(payload.accuracy))))
      : Math.max(0, Math.min(100, Math.round((score / maxScore) * 100)));

    const rec = {
      id: 'res_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      completedAt: new Date().toISOString(),
      classCode: payload.classCode || u.classCode,
      studentId: u.studentId,
      studentName: payload.studentName || u.studentName,
      avatar: u.avatar || '🎓',
      lessonId: payload.lessonId || 'lesson',
      lessonTitle: payload.lessonTitle || payload.lessonId || 'Interactive Lesson',
      gradeLevel: payload.gradeLevel || 'all',
      subject: payload.subject || 'General',
      score,
      maxScore,
      accuracy,
      durationSec: Number(payload.durationSec) || 0,
      wrongItems: Array.isArray(payload.wrongItems) ? payload.wrongItems : [],
      teacherFeedback: null,
    };

    st.results = [rec, ...(st.results || [])];
    saveOawState(st);

    if (payload.bestKey) {
      try {
        const prev = Number(localStorage.getItem(payload.bestKey) || 0);
        if (score > prev) localStorage.setItem(payload.bestKey, String(score));
      } catch {}
    }
    return { ok: true, id: rec.id, result: rec };
  }

  async function shareToCommunity(payload) {
    const st = loadOawState();
    const u = getStudent();
    const acc = Number(payload.accuracy) || 0;
    const badge = acc >= 100 ? '🏆 100% Perfect' : acc >= 85 ? '⭐ Mastery Star' : '🎯 Challenge Complete';
    const post = {
      id: 'post_' + Date.now().toString(36),
      createdAt: new Date().toISOString(),
      authorId: u.studentId,
      authorName: u.studentName,
      avatar: u.avatar || '🎓',
      classCode: u.classCode,
      lessonId: payload.lessonId || 'lesson',
      lessonTitle: payload.lessonTitle || 'Interactive Lesson',
      score: Number(payload.score) || 0,
      maxScore: Number(payload.maxScore) || 100,
      accuracy: acc,
      durationSec: Number(payload.durationSec) || 0,
      badge,
      message: String(payload.message || '').trim().slice(0, 300) || `Completed ${payload.lessonTitle}!`,
      likes: [],
      comments: [],
    };
    st.posts = [post, ...(st.posts || [])];
    saveOawState(st);
    return { ok: true, post };
  }

  function renderShareWidget(container, summary) {
    if (!container) return;
    const u = getStudent();
    const box = document.createElement('div');
    box.style.cssText =
      'margin:18px auto 0;max-width:520px;padding:16px;border-radius:16px;background:rgba(240,249,255,.96);border:2px solid #7dd3fc;color:#0f172a;text-align:left;font-family:system-ui,-apple-system,"Malgun Gothic",sans-serif';
    box.innerHTML =
      `<div style="font-weight:800;font-size:15px;color:#0369a1;margin-bottom:8px">🏆 ${u.avatar} ${u.studentName} · Share to Class Showcase (우리 반 자랑)</div>` +
      '<textarea id="evShareMsg" rows="2" maxlength="300" style="width:100%;padding:10px;border-radius:10px;border:1px solid #94a3b8;font:14px inherit;resize:vertical"></textarea>' +
      '<div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap">' +
      '<button type="button" id="evShareBtn" style="padding:9px 16px;border-radius:10px;border:0;background:#0284c7;color:#fff;font:800 13.5px inherit;cursor:pointer">Post Achievement 🏆</button>' +
      '<span id="evShareStatus" style="font-size:13px;font-weight:700;color:#15803d"></span>' +
      '</div>';

    const msgEl = box.querySelector('#evShareMsg');
    msgEl.value = `Completed ${summary.lessonTitle} with ${summary.accuracy}% accuracy (${summary.score} pts)!`;
    const btn = box.querySelector('#evShareBtn');
    const status = box.querySelector('#evShareStatus');
    btn.onclick = async () => {
      btn.disabled = true;
      const out = await shareToCommunity({
        lessonId: summary.lessonId,
        lessonTitle: summary.lessonTitle,
        score: summary.score,
        maxScore: summary.maxScore,
        accuracy: summary.accuracy,
        durationSec: summary.durationSec,
        message: msgEl.value,
      });
      if (out.ok) {
        status.textContent = '✓ Shared to Class Showcase!';
        btn.textContent = 'Posted ✓';
      } else {
        btn.disabled = false;
        status.style.color = '#dc2626';
        status.textContent = 'Share failed';
      }
    };
    container.appendChild(box);
  }

  function playTone(freq, durationMs = 120, type = 'sine', gainVal = 0.08) {
    try {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      const ctx = global.__eduvibeAudio || (global.__eduvibeAudio = new AC());
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(gainVal, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationMs / 1000 + 0.02);
    } catch {}
  }

  function sfxCorrect() {
    playTone(587.33, 110, 'triangle', 0.09);
    setTimeout(() => playTone(880, 170, 'triangle', 0.09), 90);
  }
  function sfxWrong() {
    playTone(240, 180, 'sawtooth', 0.05);
    setTimeout(() => playTone(190, 220, 'sawtooth', 0.05), 110);
  }
  function sfxWin() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => playTone(f, 180, 'triangle', 0.09), i * 110));
  }

  function mountTopBar(containerSelector, lessonTitle) {
    const inFrame = global.parent && global.parent !== global;
    const bar = document.createElement('div');
    bar.className = 'eduvibe-topbar';
    bar.innerHTML =
      '<div style="display:flex;align-items:center;gap:8px">' +
      (inFrame
        ? '<button type="button" class="eduvibe-back" id="evCloseFrame">← Back to Studio</button>'
        : '<a href="../../index.html" class="eduvibe-back">← Classroom Studio</a>') +
      '</div>' +
      '<span class="eduvibe-lesson-name"></span>' +
      '<button type="button" class="eduvibe-student-pill" title="Switch demo student"></button>';
    bar.querySelector('.eduvibe-lesson-name').textContent = lessonTitle || document.title;

    const closeBtn = bar.querySelector('#evCloseFrame');
    if (closeBtn) {
      closeBtn.onclick = () => global.parent.postMessage({ type: 'eduvibe-close-lesson' }, '*');
    }

    const pill = bar.querySelector('.eduvibe-student-pill');
    const refreshPill = () => {
      const cur = getStudent();
      pill.textContent = `${cur.avatar} ${cur.classCode} · ${cur.studentName}`;
    };
    refreshPill();
    pill.onclick = () => {
      const cur = getStudent();
      const name = global.prompt('Student display name:', cur.studentName);
      if (name === null) return;
      const cls = global.prompt('Class code (e.g., Grade-5B):', cur.classCode);
      if (cls === null) return;
      setStudent(name, cls);
      refreshPill();
    };

    const style = document.createElement('style');
    style.textContent =
      '.eduvibe-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px;background:rgba(15,23,42,.92);backdrop-filter:blur(10px);color:#f8fafc;border-bottom:1px solid rgba(148,163,184,.2);font:600 14px system-ui,-apple-system,"Malgun Gothic",sans-serif;position:sticky;top:0;z-index:40}' +
      '.eduvibe-back{text-decoration:none;border:0;padding:6px 12px;border-radius:999px;white-space:nowrap;font:700 13px inherit;color:#38bdf8;background:rgba(56,189,248,.16);cursor:pointer}' +
      '.eduvibe-lesson-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}' +
      '.eduvibe-student-pill{border:1px solid rgba(250,204,21,.45);background:rgba(250,204,21,.14);color:#fde047;border-radius:999px;padding:6px 12px;font:600 13px inherit;cursor:pointer;white-space:nowrap}';
    document.head.appendChild(style);
    const host = containerSelector ? document.querySelector(containerSelector) : document.body;
    if (host) host.prepend(bar);
  }

  global.EduVibe = {
    getStudent,
    setStudent,
    fetchMe,
    reportResult,
    shareToCommunity,
    renderShareWidget,
    sfxCorrect,
    sfxWrong,
    sfxWin,
    mountTopBar,
  };
})(window);
