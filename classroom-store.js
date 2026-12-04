// EduVibeMaker Browser-Native Classroom Store (GitHub Pages / Open Agentic Web Edition)
// Pre-seeded with realistic K-12 classroom activity data & persisted in localStorage.
const STORE_KEY = 'eduvibemaker_oaw_state_v1';

export const LESSONS = [
  {
    id: 'fraction-pizza-lab',
    title: 'Fraction Pizza Factory',
    titleKo: '분수 피자 팩토리',
    gradeLevel: 'elementary',
    gradeLabel: 'Elementary · Grades 3–5',
    gradeLabelKo: '초등 3~5학년',
    subject: 'Math',
    subjectKo: '수학',
    estimatedMinutes: 8,
    learningObjective: 'Master unit fractions, proper fractions, and equivalent fractions (e.g., 1/2 = 3/6, 3/4 = 6/8) by slicing interactive SVG pizzas.',
    color: '#ea580c',
    url: './lessons/fraction-pizza-lab/index.html',
    cover: './lessons/fraction-pizza-lab/cover.svg',
    tags: ['Elementary Math', 'Fractions', 'Visual Lab'],
  },
  {
    id: 'linear-laser-lab',
    title: 'Linear Function Laser Lab',
    titleKo: '일차함수 레이저 랩',
    gradeLevel: 'middle',
    gradeLabel: 'Middle · Grade 8',
    gradeLabelKo: '중등 2학년',
    subject: 'Math',
    subjectKo: '수학',
    estimatedMinutes: 10,
    learningObjective: 'Explore slope (a) and y-intercept (b) in y = ax + b on a coordinate plane with live Δx/Δy slope triangles.',
    color: '#2563eb',
    url: './lessons/linear-laser-lab/index.html',
    cover: './lessons/linear-laser-lab/cover.svg',
    tags: ['Middle Math', 'Linear Functions', 'Simulation'],
  },
  {
    id: 'vocab-context-rush',
    title: 'CSAT Vocab Context Rush',
    titleKo: '수능 영단어 문맥 챌린지',
    gradeLevel: 'high',
    gradeLabel: 'High · Grades 10–12',
    gradeLabelKo: '고등 1~3학년',
    subject: 'English',
    subjectKo: '영어',
    estimatedMinutes: 8,
    learningObjective: 'Deduce academic English vocabulary from context using etymology hints (bene-, contra-, spec-, trans-) and auto-generated review notes.',
    color: '#7c3aed',
    url: './lessons/vocab-context-rush/index.html',
    cover: './lessons/vocab-context-rush/cover.svg',
    tags: ['High School English', 'Etymology', 'Auto Review'],
  },
  {
    id: 'class-quiz-battle',
    title: 'Classroom Quiz Battle Builder',
    titleKo: '우리 반 퀴즈 배틀 빌더',
    gradeLevel: 'all',
    gradeLabel: 'All Grades · K–12',
    gradeLabelKo: '전 학년 공통',
    subject: 'Quiz & Custom',
    subjectKo: '퀴즈·협동',
    estimatedMinutes: 10,
    learningObjective: 'Run built-in K-12 decks or let teachers/AI agents generate & launch custom formative quizzes in seconds.',
    color: '#059669',
    url: './lessons/class-quiz-battle/index.html',
    cover: './lessons/class-quiz-battle/cover.svg',
    tags: ['Teacher Custom', 'AI-Generated Quiz', 'Formative'],
  },
];

function defaultState() {
  const now = Date.now();
  return {
    currentUser: { id: 'st_minjun', displayName: 'Minjun Kim', classCode: 'Grade-5B', avatar: '🦊', role: 'student' },
    classInfo: {
      code: 'Grade-5B',
      name: 'Elementary Grade 5-B',
      teacherName: 'Ms. Park (Homeroom)',
      notice: 'Today’s mission: Complete Fraction Pizza Factory (80%+ accuracy) and share your achievement card in the Class Showcase!',
      assignedLessons: ['fraction-pizza-lab', 'class-quiz-battle'],
    },
    results: [
      {
        id: 'res_seed_1',
        completedAt: new Date(now - 3600000 * 3).toISOString(),
        classCode: 'Grade-5B',
        studentId: 'st_minjun',
        studentName: 'Minjun Kim',
        avatar: '🦊',
        lessonId: 'fraction-pizza-lab',
        lessonTitle: 'Fraction Pizza Factory',
        gradeLevel: 'elementary',
        subject: 'Math',
        score: 860,
        maxScore: 1000,
        accuracy: 88,
        durationSec: 112,
        wrongItems: ['Equivalent Fractions (2/3 = 4/6)'],
        teacherFeedback: {
          stamp: '🌟 Great Job!',
          publicComment: 'Awesome visual intuition on unit fractions! Let’s review 2/3 = 4/6 together tomorrow.',
          teacherPrivateMemo: 'PRIVATE_TEACHER_MEMO: Pair with Seoyeon for equivalent fraction peer practice.',
          teacherName: 'Ms. Park',
        },
      },
      {
        id: 'res_seed_2',
        completedAt: new Date(now - 3600000 * 2).toISOString(),
        classCode: 'Grade-5B',
        studentId: 'st_seoyeon',
        studentName: 'Seoyeon Lee',
        avatar: '🌟',
        lessonId: 'fraction-pizza-lab',
        lessonTitle: 'Fraction Pizza Factory',
        gradeLevel: 'elementary',
        subject: 'Math',
        score: 960,
        maxScore: 1000,
        accuracy: 100,
        durationSec: 94,
        wrongItems: [],
        teacherFeedback: {
          stamp: '🏆 Concept Master',
          publicComment: '100% first-try accuracy across all 8 pizza fraction challenges!',
          teacherPrivateMemo: 'PRIVATE_TEACHER_MEMO: Ready for Grade 6 fraction multiplication challenge.',
          teacherName: 'Ms. Park',
        },
      },
      {
        id: 'res_seed_3',
        completedAt: new Date(now - 3600000 * 1).toISOString(),
        classCode: 'Grade-5B',
        studentId: 'st_jiho',
        studentName: 'Jiho Choi',
        avatar: '🚀',
        lessonId: 'linear-laser-lab',
        lessonTitle: 'Linear Function Laser Lab',
        gradeLevel: 'middle',
        subject: 'Math',
        score: 740,
        maxScore: 1050,
        accuracy: 75,
        durationSec: 158,
        wrongItems: ['Negative Slope (y = -x + 3)', 'Equivalent Fractions (2/3 = 4/6)'],
        teacherFeedback: null,
      },
    ],
    reports: {},
    customQuizzes: [],
    posts: [
      {
        id: 'post_seed_1',
        createdAt: new Date(now - 3600000 * 1.8).toISOString(),
        authorId: 'st_seoyeon',
        authorName: 'Seoyeon Lee',
        avatar: '🌟',
        classCode: 'Grade-5B',
        lessonId: 'fraction-pizza-lab',
        lessonTitle: 'Fraction Pizza Factory',
        score: 960,
        maxScore: 1000,
        accuracy: 100,
        durationSec: 94,
        badge: '🏆 100% Perfect',
        message: 'Finally nailed 3/4 = 6/8 on the 8-slice pizza board! Multiplying top and bottom by 2 made it click!',
        likes: ['st_minjun', 'teacher'],
        comments: [
          { id: 'c1', authorName: 'Minjun Kim', avatar: '🦊', authorRole: 'student', text: 'Whoa 100%! Thanks for the multiply-by-2 tip, trying 6/8 again now!' },
          { id: 'c2', authorName: 'Ms. Park', avatar: '👩‍🏫', authorRole: 'teacher', text: 'Fantastic peer tip, Seoyeon! Proud of both of you for helping each other.' },
        ],
      },
    ],
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.results)) return parsed;
    }
  } catch {}
  const st = defaultState();
  saveState(st);
  return st;
}

export function saveState(state) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {}
  window.dispatchEvent(new CustomEvent('eduvibe-state-change', { detail: state }));
  return state;
}

export function resetDemoState() {
  const st = defaultState();
  saveState(st);
  return st;
}

export function getPublicClassroomStats(classCode = '') {
  const st = loadState();
  const cc = String(classCode || '').trim().toLowerCase();
  const filtered = st.results.filter(r => !cc || r.classCode.toLowerCase() === cc);
  const wrongMap = new Map();
  const byStudent = new Map();

  for (const r of filtered) {
    for (const w of r.wrongItems || []) wrongMap.set(w, (wrongMap.get(w) || 0) + 1);
    const key = r.studentName;
    const cur = byStudent.get(key) || { studentName: r.studentName, classCode: r.classCode, avatar: r.avatar, submissions: 0, totalScore: 0, sumAcc: 0, wrongItems: [] };
    cur.submissions += 1;
    cur.totalScore += r.score;
    cur.sumAcc += r.accuracy;
    cur.wrongItems.push(...(r.wrongItems || []));
    byStudent.set(key, cur);
  }

  const avgAccuracy = filtered.length ? Math.round(filtered.reduce((s, r) => s + r.accuracy, 0) / filtered.length) : 0;
  // IMPORTANT sly_data privacy filter: strip teacherPrivateMemo before returning to any agent!
  const sanitizedResults = filtered.map(r => ({
    id: r.id,
    classCode: r.classCode,
    studentName: r.studentName,
    lessonId: r.lessonId,
    lessonTitle: r.lessonTitle,
    subject: r.subject,
    score: r.score,
    maxScore: r.maxScore,
    accuracy: r.accuracy,
    durationSec: r.durationSec,
    wrongItems: r.wrongItems,
    publicFeedback: r.teacherFeedback ? { stamp: r.teacherFeedback.stamp, publicComment: r.teacherFeedback.publicComment } : null,
  }));

  return {
    classCode: classCode || st.classInfo.code,
    totalSubmissions: filtered.length,
    uniqueStudents: byStudent.size,
    avgAccuracy,
    topMissedConcepts: [...wrongMap.entries()].sort((a, b) => b[1] - a[1]).map(([concept, count]) => ({ concept, count })),
    students: [...byStudent.values()].map(s => ({
      studentName: s.studentName,
      classCode: s.classCode,
      avatar: s.avatar,
      submissions: s.submissions,
      avgAccuracy: Math.round(s.sumAcc / s.submissions),
      totalScore: s.totalScore,
      missedConcepts: [...new Set(s.wrongItems)],
    })),
    results: sanitizedResults,
    privacyBoundaryApplied: 'teacherPrivateMemo stripped per sly_data deny-by-default policy',
  };
}
