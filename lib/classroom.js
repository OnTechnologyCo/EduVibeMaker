'use strict';
// EduVibeMaker Classroom LMS Engine
// - Student accounts (scrypt password hashing + HttpOnly session cookie)
// - Teacher PIN auth (default 1234 for instant local demo, changeable anytime)
// - Classes & lesson assignment/publishing control
// - Student lesson results + per-result Teacher Feedback & Praise Stamps
// - Student Comprehensive Learning Reports (teacher narrative comments + print/PDF data)
// - Excel-safe UTF-8 BOM CSV export
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_RECORDS = 10000;
const MAX_BODY_BYTES = 32 * 1024;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const USER_RE = /^[a-zA-Z0-9_.-]{3,24}$/;

function cleanText(val, maxLen = 120) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function cleanMultiline(val, maxLen = 1500) {
  if (typeof val !== 'string') return '';
  return val.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function csvCell(val) {
  const s = String(val == null ? '' : val);
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  try {
    const derived = crypto.scryptSync(String(password), salt, 32);
    const expected = Buffer.from(key, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function isLoopback(req) {
  const addr = req.socket?.remoteAddress || '';
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(addr) && !req.headers['x-forwarded-for'];
}

function sendJson(res, status, obj, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(JSON.stringify(obj));
}

async function readJsonBody(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('요청 크기가 너무 큽니다.'), { status: 413 });
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw Object.assign(new Error('JSON 형식이 올바르지 않습니다.'), { status: 400 });
  }
}

function createClassroom({ root }) {
  const dir = path.join(root, 'data', 'classroom');
  const resultsFile = path.join(dir, 'results.jsonl');
  const studentsFile = path.join(dir, 'students.json');
  const classesFile = path.join(dir, 'classes.json');
  const reportsFile = path.join(dir, 'reports.json');
  const teacherFile = path.join(dir, 'teacher-auth.json');

  const studentSessions = new Map(); // sid -> { studentId, expires }
  const teacherSessions = new Map(); // tid -> { teacherName, expires }

  function ensureDir() {
    fs.mkdirSync(dir, { recursive: true });
  }

  function atomicWriteJson(file, data) {
    ensureDir();
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  }

  function readJsonFile(file, fallback) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return fallback;
    }
  }

  // ---- Teacher Auth ----
  function getTeacherConfig() {
    const cfg = readJsonFile(teacherFile, null);
    if (cfg && cfg.pinHash) return cfg;
    const def = {
      teacherName: '담임 선생님',
      pinHash: hashPassword('1234'),
      isDefaultPin: true,
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(teacherFile, def);
    return def;
  }

  function getTeacherSession(req) {
    const cookies = parseCookies(req);
    const tid = cookies.eduvibe_tid;
    if (!tid) return null;
    const sess = teacherSessions.get(tid);
    if (!sess || sess.expires < Date.now()) {
      teacherSessions.delete(tid);
      return null;
    }
    return sess;
  }

  function requireTeacher(req) {
    const sess = getTeacherSession(req);
    if (sess) return sess;
    throw Object.assign(new Error('교사 로그인이 필요합니다.'), { status: 401 });
  }

  // ---- Classes & Assignments ----
  function loadClasses() {
    const data = readJsonFile(classesFile, null);
    if (Array.isArray(data) && data.length) return data;
    const initial = [
      {
        code: '5학년-2반',
        name: '초등 5학년 2반',
        gradeLevel: 'elementary',
        teacherName: '담임 선생님',
        notice: '오늘의 추천 수업: 분수 피자 팩토리를 완료하고 우리 반 자랑 게시판에 올려보세요!',
        assignedLessons: ['fraction-pizza-lab', 'class-quiz-battle'],
        createdAt: new Date().toISOString(),
      },
      {
        code: '중2-A',
        name: '중학교 2학년 A반',
        gradeLevel: 'middle',
        teacherName: '수학 선생님',
        notice: '일차함수 레이저 랩 8단계 도전 후 오답 개념을 확인해 보세요.',
        assignedLessons: ['linear-laser-lab', 'class-quiz-battle'],
        createdAt: new Date().toISOString(),
      },
      {
        code: '고1-1반',
        name: '고등학교 1학년 1반',
        gradeLevel: 'high',
        teacherName: '영어 선생님',
        notice: '수능 영단어 문맥 챌린지 10문항 완료 후 오답 노트를 정리해 보세요.',
        assignedLessons: ['vocab-context-rush', 'class-quiz-battle'],
        createdAt: new Date().toISOString(),
      },
    ];
    atomicWriteJson(classesFile, initial);
    return initial;
  }

  function upsertClass(payload) {
    const code = cleanText(payload.code, 40);
    if (!code) throw Object.assign(new Error('학급 코드가 필요합니다. (예: 5학년-2반)'), { status: 400 });
    const list = loadClasses();
    const existingIdx = list.findIndex(c => c.code.toLowerCase() === code.toLowerCase());
    const entry = {
      code,
      name: cleanText(payload.name || code, 60) || code,
      gradeLevel: ['elementary', 'middle', 'high', 'all'].includes(payload.gradeLevel) ? payload.gradeLevel : 'all',
      teacherName: cleanText(payload.teacherName || '담임 선생님', 40) || '담임 선생님',
      notice: cleanMultiline(payload.notice || '', 300),
      assignedLessons: Array.isArray(payload.assignedLessons)
        ? payload.assignedLessons.map(x => cleanText(String(x), 64)).filter(x => ID_RE.test(x))
        : (existingIdx >= 0 ? list[existingIdx].assignedLessons : []),
      createdAt: existingIdx >= 0 ? list[existingIdx].createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) list[existingIdx] = entry;
    else list.push(entry);
    atomicWriteJson(classesFile, list);
    return entry;
  }

  // ---- Students Auth ----
  function loadStudents() {
    const arr = readJsonFile(studentsFile, []);
    return Array.isArray(arr) ? arr : [];
  }

  function publicStudent(st) {
    if (!st) return null;
    return {
      id: st.id,
      username: st.username,
      displayName: st.displayName,
      classCode: st.classCode,
      studentNo: st.studentNo || '',
      avatar: st.avatar || '🎓',
      createdAt: st.createdAt,
    };
  }

  function getStudentSession(req) {
    const cookies = parseCookies(req);
    const sid = cookies.eduvibe_sid;
    if (!sid) return null;
    const sess = studentSessions.get(sid);
    if (!sess || sess.expires < Date.now()) {
      studentSessions.delete(sid);
      return null;
    }
    const st = loadStudents().find(s => s.id === sess.studentId);
    return st ? publicStudent(st) : null;
  }

  function registerStudent(payload) {
    const username = cleanText(payload.username, 24).toLowerCase();
    const password = String(payload.password || '');
    const displayName = cleanText(payload.displayName, 40);
    const classCode = cleanText(payload.classCode, 40) || '5학년-2반';
    const studentNo = cleanText(String(payload.studentNo || ''), 12);
    const avatar = cleanText(payload.avatar || '🎓', 8) || '🎓';

    if (!USER_RE.test(username)) {
      throw Object.assign(new Error('아이디는 영문/숫자 3~24자로 입력해 주세요.'), { status: 400 });
    }
    if (password.length < 4 || password.length > 100) {
      throw Object.assign(new Error('비밀번호는 4자 이상으로 입력해 주세요.'), { status: 400 });
    }
    if (!displayName) {
      throw Object.assign(new Error('학생 이름(또는 별명)을 입력해 주세요.'), { status: 400 });
    }

    const students = loadStudents();
    if (students.some(s => s.username === username)) {
      throw Object.assign(new Error('이미 사용 중인 아이디입니다.'), { status: 409 });
    }

    const student = {
      id: `st_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      username,
      passwordHash: hashPassword(password),
      displayName,
      classCode,
      studentNo,
      avatar,
      createdAt: new Date().toISOString(),
    };
    students.push(student);
    atomicWriteJson(studentsFile, students);
    return publicStudent(student);
  }

  function loginStudent(payload) {
    const username = cleanText(payload.username, 24).toLowerCase();
    const password = String(payload.password || '');
    const students = loadStudents();
    const st = students.find(s => s.username === username);
    if (!st || !verifyPassword(password, st.passwordHash)) {
      throw Object.assign(new Error('아이디 또는 비밀번호가 일치하지 않습니다.'), { status: 401 });
    }
    return publicStudent(st);
  }

  function issueStudentCookie(studentId) {
    const sid = crypto.randomBytes(24).toString('hex');
    studentSessions.set(sid, { studentId, expires: Date.now() + 7 * 86400000 });
    return `eduvibe_sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 86400}`;
  }

  function issueTeacherCookie(teacherName) {
    const tid = crypto.randomBytes(24).toString('hex');
    teacherSessions.set(tid, { teacherName, expires: Date.now() + 12 * 3600000 });
    return `eduvibe_tid=${tid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${12 * 3600}`;
  }

  // ---- Results & Teacher Feedback ----
  let resultsCache = null;

  function loadResults() {
    if (resultsCache) return resultsCache;
    try {
      const raw = fs.readFileSync(resultsFile, 'utf8');
      resultsCache = raw
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean)
        .map(l => {
          try { return JSON.parse(l); } catch { return null; }
        })
        .filter(Boolean);
    } catch {
      resultsCache = [];
    }
    return resultsCache;
  }

  function saveAllResults(records) {
    ensureDir();
    const tmp = resultsFile + '.tmp';
    const body = records.map(r => JSON.stringify(r)).join('\n') + (records.length ? '\n' : '');
    fs.writeFileSync(tmp, body, 'utf8');
    fs.renameSync(tmp, resultsFile);
  }

  function addResult(payload, loggedStudent = null) {
    if (!payload || typeof payload !== 'object') {
      throw Object.assign(new Error('유효한 JSON 데이터가 필요합니다.'), { status: 400 });
    }
    const lessonId = cleanText(payload.lessonId || payload.gameId || '', 64).toLowerCase();
    if (!ID_RE.test(lessonId)) {
      throw Object.assign(new Error('유효한 lessonId가 필요합니다.'), { status: 400 });
    }
    const studentId = loggedStudent ? loggedStudent.id : cleanText(payload.studentId || '', 40);
    const studentName = loggedStudent ? loggedStudent.displayName : (cleanText(payload.studentName || '체험 학생', 40) || '체험 학생');
    const classCode = loggedStudent ? loggedStudent.classCode : (cleanText(payload.classCode || '5학년-2반', 40) || '5학년-2반');
    const avatar = loggedStudent ? loggedStudent.avatar : (cleanText(payload.avatar || '🎓', 8) || '🎓');
    const lessonTitle = cleanText(payload.lessonTitle || lessonId, 80) || lessonId;
    const gradeLevel = ['elementary', 'middle', 'high', 'all'].includes(payload.gradeLevel) ? payload.gradeLevel : 'all';
    const subject = cleanText(payload.subject || '공통', 30) || '공통';
    const score = Number.isFinite(Number(payload.score)) ? Math.max(0, Math.min(1000000, Math.round(Number(payload.score)))) : 0;
    const maxScore = Number.isFinite(Number(payload.maxScore)) ? Math.max(1, Math.min(1000000, Math.round(Number(payload.maxScore)))) : Math.max(100, score || 100);
    let accuracy = Number(payload.accuracy);
    if (!Number.isFinite(accuracy)) accuracy = Math.round((Math.min(score, maxScore) / maxScore) * 100);
    accuracy = Math.max(0, Math.min(100, Math.round(accuracy)));
    const durationSec = Number.isFinite(Number(payload.durationSec))
      ? Math.max(0, Math.min(86400, Math.round(Number(payload.durationSec))))
      : 0;
    const wrongItems = Array.isArray(payload.wrongItems)
      ? payload.wrongItems.map(x => cleanText(String(x), 80)).filter(Boolean).slice(0, 12)
      : [];

    const record = {
      id: `res_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      completedAt: new Date().toISOString(),
      classCode,
      studentId: studentId || null,
      studentName,
      avatar,
      lessonId,
      lessonTitle,
      gradeLevel,
      subject,
      score,
      maxScore,
      accuracy,
      durationSec,
      wrongItems,
      teacherFeedback: null, // { stamp, publicComment, privateMemo, teacherName, updatedAt }
    };

    const list = loadResults();
    list.push(record);
    if (list.length > MAX_RECORDS) {
      list.splice(0, list.length - MAX_RECORDS);
      saveAllResults(list);
    } else {
      ensureDir();
      fs.appendFileSync(resultsFile, JSON.stringify(record) + '\n', 'utf8');
    }
    return record;
  }

  function updateResultFeedback(resultId, payload, teacherName) {
    const list = loadResults();
    const rec = list.find(r => r.id === resultId);
    if (!rec) throw Object.assign(new Error('해당 활동 기록을 찾을 수 없습니다.'), { status: 404 });
    rec.teacherFeedback = {
      stamp: cleanText(payload.stamp || '', 30),
      publicComment: cleanMultiline(payload.publicComment || '', 400),
      privateMemo: cleanMultiline(payload.privateMemo || '', 400),
      teacherName: cleanText(teacherName || '담임 선생님', 40),
      updatedAt: new Date().toISOString(),
    };
    saveAllResults(list);
    return rec;
  }

  function queryResults({ classCode = '', lessonId = '', gradeLevel = '', studentId = '', studentName = '', limit = 500, includePrivate = false } = {}) {
    const all = loadResults();
    const cc = cleanText(classCode, 40).toLowerCase();
    const lid = cleanText(lessonId, 64).toLowerCase();
    const gl = cleanText(gradeLevel, 20).toLowerCase();
    const sid = cleanText(studentId, 40);
    const sname = cleanText(studentName, 40).toLowerCase();

    const filtered = all.filter(r => {
      if (cc && r.classCode.toLowerCase() !== cc) return false;
      if (lid && r.lessonId.toLowerCase() !== lid) return false;
      if (gl && gl !== 'all' && r.gradeLevel !== gl) return false;
      if (sid && r.studentId !== sid) return false;
      if (sname && r.studentName.toLowerCase() !== sname) return false;
      return true;
    });

    const uniqueStudents = new Set(filtered.map(r => r.studentId || `${r.classCode}::${r.studentName}`)).size;
    const totalSubmissions = filtered.length;
    const avgAccuracy = totalSubmissions ? Math.round(filtered.reduce((s, r) => s + (r.accuracy || 0), 0) / totalSubmissions) : 0;
    const avgScore = totalSubmissions ? Math.round(filtered.reduce((s, r) => s + (r.score || 0), 0) / totalSubmissions) : 0;

    const wrongFreq = new Map();
    const byLessonMap = new Map();
    const byStudentMap = new Map();
    const classCodes = new Set([...loadClasses().map(c => c.code), ...all.map(r => r.classCode)]);

    for (const r of filtered) {
      for (const w of r.wrongItems || []) wrongFreq.set(w, (wrongFreq.get(w) || 0) + 1);
      const curL = byLessonMap.get(r.lessonId) || {
        lessonId: r.lessonId,
        lessonTitle: r.lessonTitle,
        subject: r.subject,
        gradeLevel: r.gradeLevel,
        submissions: 0,
        sumAccuracy: 0,
        sumScore: 0,
      };
      curL.submissions += 1;
      curL.sumAccuracy += r.accuracy || 0;
      curL.sumScore += r.score || 0;
      byLessonMap.set(r.lessonId, curL);

      const sKey = r.studentId || `${r.classCode}::${r.studentName}`;
      const curS = byStudentMap.get(sKey) || {
        studentKey: sKey,
        studentId: r.studentId || null,
        studentName: r.studentName,
        classCode: r.classCode,
        avatar: r.avatar || '🎓',
        submissions: 0,
        totalScore: 0,
        sumAccuracy: 0,
        subjects: {},
        wrongTopics: [],
        lastActiveAt: r.completedAt,
      };
      curS.submissions += 1;
      curS.totalScore += r.score || 0;
      curS.sumAccuracy += r.accuracy || 0;
      curS.lastActiveAt = r.completedAt;
      if (!curS.subjects[r.subject]) curS.subjects[r.subject] = { count: 0, sumAcc: 0 };
      curS.subjects[r.subject].count += 1;
      curS.subjects[r.subject].sumAcc += r.accuracy || 0;
      for (const w of r.wrongItems || []) curS.wrongTopics.push(w);
      byStudentMap.set(sKey, curS);
    }

    const topWrongTopics = [...wrongFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([topic, count]) => ({ topic, count }));

    const byLesson = [...byLessonMap.values()]
      .map(x => ({
        lessonId: x.lessonId,
        lessonTitle: x.lessonTitle,
        subject: x.subject,
        gradeLevel: x.gradeLevel,
        submissions: x.submissions,
        avgAccuracy: Math.round(x.sumAccuracy / x.submissions),
        avgScore: Math.round(x.sumScore / x.submissions),
      }))
      .sort((a, b) => b.submissions - a.submissions);

    const byStudent = [...byStudentMap.values()]
      .map(s => ({
        studentKey: s.studentKey,
        studentId: s.studentId,
        studentName: s.studentName,
        classCode: s.classCode,
        avatar: s.avatar,
        submissions: s.submissions,
        totalScore: s.totalScore,
        avgAccuracy: Math.round(s.sumAccuracy / s.submissions),
        subjectMastery: Object.entries(s.subjects).map(([subject, v]) => ({
          subject,
          count: v.count,
          avgAccuracy: Math.round(v.sumAcc / v.count),
        })),
        wrongTopics: [...new Set(s.wrongTopics)].slice(0, 6),
        lastActiveAt: s.lastActiveAt,
      }))
      .sort((a, b) => b.totalScore - a.totalScore);

    const maxRows = Math.max(1, Math.min(2000, Number(limit) || 500));
    const results = filtered.slice(-maxRows).reverse().map(r => {
      if (includePrivate || !r.teacherFeedback) return r;
      return {
        ...r,
        teacherFeedback: {
          stamp: r.teacherFeedback.stamp,
          publicComment: r.teacherFeedback.publicComment,
          teacherName: r.teacherFeedback.teacherName,
          updatedAt: r.teacherFeedback.updatedAt,
        },
      };
    });

    return {
      summary: {
        totalSubmissions,
        uniqueStudents,
        avgAccuracy,
        avgScore,
        classCodes: [...classCodes].sort(),
        topWrongTopics,
        byLesson,
        byStudent,
      },
      results,
    };
  }

  // ---- Comprehensive Student Reports (Teacher Narrative Evaluation) ----
  function loadReports() {
    const data = readJsonFile(reportsFile, {});
    return data && typeof data === 'object' ? data : {};
  }

  function saveReport(studentKey, payload, teacherName) {
    const key = cleanText(studentKey, 80);
    if (!key) throw Object.assign(new Error('studentKey가 필요합니다.'), { status: 400 });
    const reports = loadReports();
    reports[key] = {
      studentKey: key,
      studentName: cleanText(payload.studentName || '', 40),
      classCode: cleanText(payload.classCode || '', 40),
      periodLabel: cleanText(payload.periodLabel || '2026학년도 수시 평가', 60),
      overallComment: cleanMultiline(payload.overallComment || '', 1500),
      strengths: cleanMultiline(payload.strengths || '', 600),
      nextSteps: cleanMultiline(payload.nextSteps || '', 600),
      teacherName: cleanText(teacherName || '담임 선생님', 40),
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(reportsFile, reports);
    return reports[key];
  }

  function toCsv(filters = {}, includePrivate = false) {
    const { results } = queryResults({ ...filters, limit: 2000, includePrivate });
    const header = [
      '제출시각', '학급코드', '학생이름', '수업활동', '학교급', '과목',
      '점수', '만점', '정답률(%)', '소요시간(초)', '오답메모', '교사칭찬도장', '교사의견',
    ];
    const gradeKo = { elementary: '초등', middle: '중등', high: '고등', all: '공통' };
    const lines = [header.map(csvCell).join(',')];
    for (const r of results) {
      lines.push(
        [
          r.completedAt, r.classCode, r.studentName, r.lessonTitle,
          gradeKo[r.gradeLevel] || r.gradeLevel, r.subject,
          r.score, r.maxScore, r.accuracy, r.durationSec,
          (r.wrongItems || []).join(' | '),
          r.teacherFeedback?.stamp || '',
          r.teacherFeedback?.publicComment || '',
        ].map(csvCell).join(',')
      );
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function clearResults({ classCode = '' } = {}) {
    const cc = cleanText(classCode, 40).toLowerCase();
    const all = loadResults();
    const before = all.length;
    if (!cc) {
      resultsCache = [];
      saveAllResults([]);
      return { removed: before };
    }
    const kept = all.filter(r => r.classCode.toLowerCase() !== cc);
    resultsCache = kept;
    saveAllResults(kept);
    return { removed: before - kept.length };
  }

  async function handle(req, res, pathname) {
    const url = new URL(req.url, 'http://localhost');
    const q = {
      classCode: url.searchParams.get('classCode') || '',
      lessonId: url.searchParams.get('lessonId') || '',
      gradeLevel: url.searchParams.get('gradeLevel') || '',
      studentId: url.searchParams.get('studentId') || '',
      studentName: url.searchParams.get('studentName') || '',
      limit: url.searchParams.get('limit') || '500',
    };

    try {
      // ---- Student Auth Routes ----
      if (pathname === '/api/student/me' && req.method === 'GET') {
        const st = getStudentSession(req);
        let myStats = null;
        if (st) {
          const data = queryResults({ studentId: st.id, includePrivate: false });
          const reports = loadReports();
          myStats = {
            totalSubmissions: data.summary.totalSubmissions,
            avgAccuracy: data.summary.avgAccuracy,
            totalScore: data.results.reduce((a, b) => a + (b.score || 0), 0),
            recentResults: data.results.slice(0, 10),
            teacherReport: reports[st.id] || reports[`${st.classCode}::${st.displayName}`] || null,
          };
        }
        return sendJson(res, 200, { loggedIn: !!st, student: st, stats: myStats });
      }
      if (pathname === '/api/student/register' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const st = registerStudent(body);
        return sendJson(res, 201, { ok: true, student: st }, { 'Set-Cookie': issueStudentCookie(st.id) });
      }
      if (pathname === '/api/student/login' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const st = loginStudent(body);
        return sendJson(res, 200, { ok: true, student: st }, { 'Set-Cookie': issueStudentCookie(st.id) });
      }
      if (pathname === '/api/student/logout' && req.method === 'POST') {
        const sid = parseCookies(req).eduvibe_sid;
        if (sid) studentSessions.delete(sid);
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': 'eduvibe_sid=; Path=/; HttpOnly; Max-Age=0' });
      }

      // ---- Teacher Auth Routes ----
      if (pathname === '/api/teacher/me' && req.method === 'GET') {
        const sess = getTeacherSession(req);
        const cfg = getTeacherConfig();
        return sendJson(res, 200, {
          loggedIn: !!sess,
          teacherName: sess?.teacherName || cfg.teacherName,
          isDefaultPin: !!cfg.isDefaultPin,
        });
      }
      if (pathname === '/api/teacher/login' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const cfg = getTeacherConfig();
        if (!verifyPassword(String(body.pin || ''), cfg.pinHash)) {
          return sendJson(res, 401, { ok: false, error: '교사 PIN이 일치하지 않습니다.' });
        }
        const name = cleanText(body.teacherName || cfg.teacherName, 40) || cfg.teacherName;
        return sendJson(res, 200, { ok: true, teacherName: name, isDefaultPin: !!cfg.isDefaultPin }, {
          'Set-Cookie': issueTeacherCookie(name),
        });
      }
      if (pathname === '/api/teacher/logout' && req.method === 'POST') {
        const tid = parseCookies(req).eduvibe_tid;
        if (tid) teacherSessions.delete(tid);
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': 'eduvibe_tid=; Path=/; HttpOnly; Max-Age=0' });
      }
      if (pathname === '/api/teacher/pin' && req.method === 'POST') {
        requireTeacher(req);
        const body = await readJsonBody(req);
        const newPin = String(body.newPin || '');
        if (newPin.length < 4 || newPin.length > 64) {
          return sendJson(res, 400, { ok: false, error: '새 PIN/비밀번호는 4자 이상이어야 합니다.' });
        }
        const cfg = getTeacherConfig();
        const updated = {
          teacherName: cleanText(body.teacherName || cfg.teacherName, 40) || cfg.teacherName,
          pinHash: hashPassword(newPin),
          isDefaultPin: false,
          updatedAt: new Date().toISOString(),
        };
        atomicWriteJson(teacherFile, updated);
        return sendJson(res, 200, { ok: true, teacherName: updated.teacherName });
      }

      // ---- Classes & Assignment Publishing ----
      if (pathname === '/api/classes' && req.method === 'GET') {
        return sendJson(res, 200, { classes: loadClasses() });
      }
      if (pathname === '/api/classes' && req.method === 'POST') {
        const sess = requireTeacher(req);
        const body = await readJsonBody(req);
        const cls = upsertClass({ ...body, teacherName: body.teacherName || sess.teacherName });
        return sendJson(res, 201, { ok: true, classInfo: cls });
      }

      // ---- Classroom Results & Teacher Feedback ----
      if (pathname === '/api/classroom/results' && req.method === 'GET') {
        const isTeacher = !!getTeacherSession(req);
        return sendJson(res, 200, queryResults({ ...q, includePrivate: isTeacher }));
      }
      if (pathname === '/api/classroom/results.csv' && req.method === 'GET') {
        const isTeacher = !!getTeacherSession(req);
        const csv = toCsv(q, isTeacher);
        const stamp = new Date().toISOString().slice(0, 10);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="eduvibemaker-results-${stamp}.csv"`,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.end(csv);
      }
      if (pathname === '/api/classroom/results' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const st = getStudentSession(req);
        const rec = addResult(body, st);
        return sendJson(res, 201, { ok: true, record: rec });
      }
      if (pathname === '/api/classroom/results' && req.method === 'DELETE') {
        if (!isLoopback(req) && !getTeacherSession(req)) {
          return sendJson(res, 403, { ok: false, error: '교사 로그인 또는 로컬 서버 PC에서만 초기화할 수 있습니다.' });
        }
        return sendJson(res, 200, { ok: true, ...clearResults({ classCode: q.classCode }) });
      }

      const fbMatch = /^\/api\/classroom\/results\/([a-zA-Z0-9_-]+)\/feedback$/.exec(pathname);
      if (fbMatch && (req.method === 'POST' || req.method === 'PATCH')) {
        const sess = requireTeacher(req);
        const body = await readJsonBody(req);
        const updated = updateResultFeedback(fbMatch[1], body, sess.teacherName);
        return sendJson(res, 200, { ok: true, record: updated });
      }

      // ---- Student Comprehensive Reports ----
      if (pathname === '/api/classroom/reports' && req.method === 'GET') {
        const reports = loadReports();
        const key = url.searchParams.get('studentKey') || '';
        if (key) return sendJson(res, 200, { report: reports[key] || null });
        return sendJson(res, 200, { reports });
      }
      if (pathname === '/api/classroom/reports' && req.method === 'POST') {
        const sess = requireTeacher(req);
        const body = await readJsonBody(req);
        const saved = saveReport(body.studentKey, body, sess.teacherName);
        return sendJson(res, 200, { ok: true, report: saved });
      }

      // ---- Enrolled Students Directory (Teacher only) ----
      if (pathname === '/api/classroom/students' && req.method === 'GET') {
        requireTeacher(req);
        const cc = q.classCode.toLowerCase();
        const students = loadStudents()
          .filter(s => !cc || s.classCode.toLowerCase() === cc)
          .map(publicStudent);
        return sendJson(res, 200, { students });
      }

      return false;
    } catch (err) {
      return sendJson(res, err.status || 400, { ok: false, error: err.message });
    }
  }

  return {
    addResult,
    queryResults,
    toCsv,
    clearResults,
    getStudentSession,
    getTeacherSession,
    requireTeacher,
    loadResults,
    handle,
  };
}

module.exports = { createClassroom, readJsonBody, sendJson, cleanText, cleanMultiline };
