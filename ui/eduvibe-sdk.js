/* EduVibeMaker Classroom SDK — Auth, Results, Web Audio SFX, TopBar, and 1-Click Showcase Share Widget */
(function (global) {
  const STORAGE_KEY = 'eduvibe_student_v1';
  let cachedSession = null;

  function getStudent() {
    if (cachedSession && cachedSession.loggedIn && cachedSession.student) {
      return {
        loggedIn: true,
        studentId: cachedSession.student.id,
        studentName: cachedSession.student.displayName,
        classCode: cachedSession.student.classCode,
        avatar: cachedSession.student.avatar || '🎓',
        username: cachedSession.student.username,
      };
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            loggedIn: false,
            studentId: null,
            studentName: String(parsed.studentName || '').trim() || '체험 학생',
            classCode: String(parsed.classCode || '').trim() || '5학년-2반',
            avatar: parsed.avatar || '🎓',
          };
        }
      }
    } catch {}
    return { loggedIn: false, studentId: null, studentName: '체험 학생', classCode: '5학년-2반', avatar: '🎓' };
  }

  function setStudent(studentName, classCode, avatar) {
    const next = {
      studentName: String(studentName || '').trim().slice(0, 40) || '체험 학생',
      classCode: String(classCode || '').trim().slice(0, 40) || '5학년-2반',
      avatar: avatar || '🎓',
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
    return next;
  }

  async function fetchMe() {
    try {
      const res = await fetch('/api/student/me', { cache: 'no-store' });
      if (res.ok) {
        cachedSession = await res.json();
        if (cachedSession.loggedIn && cachedSession.student) {
          setStudent(cachedSession.student.displayName, cachedSession.student.classCode, cachedSession.student.avatar);
        }
        return cachedSession;
      }
    } catch {}
    cachedSession = { loggedIn: false, student: null, stats: null };
    return cachedSession;
  }

  async function reportResult(payload) {
    if (!cachedSession) await fetchMe();
    const st = getStudent();
    const body = {
      studentId: st.studentId || undefined,
      studentName: payload.studentName || st.studentName,
      classCode: payload.classCode || st.classCode,
      avatar: st.avatar || '🎓',
      lessonId: payload.lessonId,
      lessonTitle: payload.lessonTitle || payload.lessonId,
      gradeLevel: payload.gradeLevel || 'all',
      subject: payload.subject || '공통',
      score: Number(payload.score) || 0,
      maxScore: Number(payload.maxScore) || 100,
      accuracy: Number.isFinite(Number(payload.accuracy)) ? Number(payload.accuracy) : undefined,
      durationSec: Number(payload.durationSec) || 0,
      wrongItems: Array.isArray(payload.wrongItems) ? payload.wrongItems : [],
    };
    if (payload.bestKey) {
      try {
        const prev = Number(localStorage.getItem(payload.bestKey) || 0);
        if (body.score > prev) localStorage.setItem(payload.bestKey, String(body.score));
      } catch {}
    }
    try {
      const res = await fetch('/api/classroom/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) return { ok: false, status: res.status };
      return await res.json();
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }

  async function shareToCommunity(payload) {
    const res = await fetch('/api/community/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  }

  function renderShareWidget(container, summary) {
    if (!container) return;
    const box = document.createElement('div');
    box.style.cssText =
      'margin:18px auto 0;max-width:520px;padding:16px;border-radius:16px;background:rgba(240,249,255,.95);border:2px solid #7dd3fc;color:#0f172a;text-align:left;font-family:system-ui,-apple-system,"Malgun Gothic",sans-serif';

    const draw = () => {
      const st = getStudent();
      if (!st.loggedIn) {
        box.innerHTML =
          '<div style="font-weight:800;font-size:15px;color:#0369a1;margin-bottom:6px">🏆 우리 반 자랑 게시판에 올려볼까요?</div>' +
          '<p style="margin:0 0 10px;font-size:13px;color:#475569">학생 계정으로 로그인하면 완료 배지·점수를 자랑하고 친구들과 댓글로 응원할 수 있어요!</p>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<a href="/?auth=login" style="padding:8px 14px;border-radius:10px;background:#0284c7;color:#fff;text-decoration:none;font-weight:800;font-size:13px">로그인 · 회원가입하러 가기</a>' +
          '<a href="/community" style="padding:8px 14px;border-radius:10px;background:#fff;border:1px solid #cbd5e1;color:#0f172a;text-decoration:none;font-weight:700;font-size:13px">우리 반 자랑 구경하기 →</a>' +
          '</div>';
        return;
      }
      box.innerHTML =
        `<div style="font-weight:800;font-size:15px;color:#0369a1;margin-bottom:8px">🏆 ${st.avatar} ${st.studentName}님, 우리 반 자랑 게시판에 올리기</div>` +
        '<textarea id="evShareMsg" rows="2" maxlength="300" placeholder="예: 100% 달성! 처음엔 조금 헷갈렸는데 끝까지 해냈어요!" style="width:100%;padding:10px;border-radius:10px;border:1px solid #94a3b8;font:14px inherit;resize:vertical"></textarea>' +
        '<div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap">' +
        '<button type="button" id="evShareBtn" style="padding:9px 16px;border-radius:10px;border:0;background:#0284c7;color:#fff;font:800 13.5px inherit;cursor:pointer">자랑 게시물 올리기 🏆</button>' +
        '<a href="/community" style="font-size:13px;font-weight:700;color:#0369a1;text-decoration:none">자랑 게시판 열기 →</a>' +
        '<span id="evShareStatus" style="font-size:13px;font-weight:700;color:#15803d"></span>' +
        '</div>';

      const msgEl = box.querySelector('#evShareMsg');
      msgEl.value = `${summary.lessonTitle} ${summary.accuracy}% (${summary.score}점) 완료했어요!`;
      const btn = box.querySelector('#evShareBtn');
      const status = box.querySelector('#evShareStatus');
      btn.onclick = async () => {
        btn.disabled = true;
        const out = await shareToCommunity({
          lessonId: summary.lessonId,
          lessonTitle: summary.lessonTitle,
          resultId: summary.resultId || null,
          score: summary.score,
          maxScore: summary.maxScore,
          accuracy: summary.accuracy,
          durationSec: summary.durationSec,
          message: msgEl.value,
        });
        if (out.ok) {
          status.style.color = '#15803d';
          status.textContent = '✓ 등록 완료!';
          btn.textContent = '등록됨 ✓';
        } else {
          btn.disabled = false;
          status.style.color = '#dc2626';
          status.textContent = out.error || '등록 실패';
        }
      };
    };

    container.appendChild(box);
    fetchMe().then(draw);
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
    const bar = document.createElement('div');
    bar.className = 'eduvibe-topbar';
    bar.innerHTML =
      '<div style="display:flex;align-items:center;gap:8px"><a href="/" class="eduvibe-back">← 교실 홈</a><a href="/community" class="eduvibe-comm">🏆 우리 반 자랑</a></div>' +
      '<span class="eduvibe-lesson-name"></span>' +
      '<button type="button" class="eduvibe-student-pill" title="학생 정보 / 로그인"></button>';
    bar.querySelector('.eduvibe-lesson-name').textContent = lessonTitle || document.title;
    const pill = bar.querySelector('.eduvibe-student-pill');

    const refreshPill = () => {
      const cur = getStudent();
      pill.textContent = cur.loggedIn
        ? `${cur.avatar} ${cur.classCode} · ${cur.studentName} ✓`
        : `${cur.classCode} · ${cur.studentName} (체험)`;
    };
    refreshPill();
    fetchMe().then(refreshPill);

    pill.onclick = () => {
      const cur = getStudent();
      if (cur.loggedIn) {
        if (confirm(`${cur.classCode} ${cur.studentName}님으로 로그인 중입니다. 교실 홈(내 성적표/계정)으로 이동할까요?`)) {
          location.href = '/';
        }
        return;
      }
      const name = global.prompt('체험 학생 이름(또는 닉네임)을 입력하세요 (정식 회원가입은 교실 홈에서 가능):', cur.studentName);
      if (name === null) return;
      const cls = global.prompt('학급 코드를 입력하세요 (예: 5학년-2반, 중2-A):', cur.classCode);
      if (cls === null) return;
      setStudent(name, cls);
      refreshPill();
    };

    const style = document.createElement('style');
    style.textContent =
      '.eduvibe-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px;background:rgba(15,23,42,.9);backdrop-filter:blur(10px);color:#f8fafc;border-bottom:1px solid rgba(148,163,184,.2);font:600 14px system-ui,-apple-system,"Malgun Gothic",sans-serif;position:sticky;top:0;z-index:40}' +
      '.eduvibe-back,.eduvibe-comm{text-decoration:none;padding:6px 11px;border-radius:999px;white-space:nowrap;font-size:13px}' +
      '.eduvibe-back{color:#38bdf8;background:rgba(56,189,248,.14)}' +
      '.eduvibe-comm{color:#fde047;background:rgba(250,204,21,.14)}' +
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
