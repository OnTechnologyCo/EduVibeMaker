// EduVibeMaker Typed Site Actions (Open Agentic Web MVP Profile 0.3)
// Exposes read, navigate, and consent-gated write capabilities to the browser agent runtime.
import { LESSONS, loadState, saveState, getPublicClassroomStats } from './classroom-store.js';

export const SITE_ACTIONS = {
  website_list_lessons: {
    name: 'website_list_lessons',
    effect: 'read',
    description: 'List all K-12 interactive lessons available on EduVibeMaker with grade level, subject, and learning objectives.',
    parameters: {
      type: 'object',
      properties: {
        gradeLevel: { type: 'string', enum: ['all', 'elementary', 'middle', 'high'] },
      },
    },
    async execute(args = {}) {
      const gl = args.gradeLevel && args.gradeLevel !== 'all' ? args.gradeLevel : null;
      const items = gl ? LESSONS.filter(l => l.gradeLevel === gl || l.gradeLevel === 'all') : LESSONS;
      return {
        ok: true,
        count: items.length,
        lessons: items.map(l => ({
          id: l.id,
          title: l.title,
          gradeLevel: l.gradeLevel,
          gradeLabel: l.gradeLabel,
          subject: l.subject,
          estimatedMinutes: l.estimatedMinutes,
          learningObjective: l.learningObjective,
        })),
      };
    },
  },

  website_get_classroom_stats: {
    name: 'website_get_classroom_stats',
    effect: 'read',
    description: 'Read live classroom participation, average accuracy, student scores, and top missed concepts (private teacher memos strictly excluded).',
    parameters: {
      type: 'object',
      properties: {
        classCode: { type: 'string' },
      },
    },
    async execute(args = {}) {
      return { ok: true, ...getPublicClassroomStats(args.classCode || '') };
    },
  },

  website_open_lesson: {
    name: 'website_open_lesson',
    effect: 'navigate',
    description: 'Open one of the K-12 interactive lessons inside the EduVibeMaker live stage.',
    parameters: {
      type: 'object',
      properties: {
        lessonId: { type: 'string', enum: ['fraction-pizza-lab', 'linear-laser-lab', 'vocab-context-rush', 'class-quiz-battle'] },
      },
      required: ['lessonId'],
    },
    async execute(args = {}) {
      const lesson = LESSONS.find(l => l.id === args.lessonId);
      if (!lesson) return { ok: false, reason: `Unknown lessonId: ${args.lessonId}` };
      window.dispatchEvent(new CustomEvent('eduvibe-open-lesson', { detail: { lessonId: lesson.id } }));
      return { ok: true, opened: lesson.title, lessonId: lesson.id };
    },
  },

  website_create_custom_quiz: {
    name: 'website_create_custom_quiz',
    effect: 'write',
    description: 'Create and deploy a new custom K-12 multiple-choice quiz into the Classroom Quiz Battle Builder (requires visitor consent).',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        subject: { type: 'string' },
        gradeLevel: { type: 'string' },
        questions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              q: { type: 'string' },
              opts: { type: 'array', items: { type: 'string' } },
              ans: { type: 'integer' },
              exp: { type: 'string' },
            },
            required: ['q', 'opts', 'ans', 'exp'],
          },
        },
      },
      required: ['title', 'questions'],
    },
    async execute(args = {}) {
      if (!Array.isArray(args.questions) || !args.questions.length) {
        return { ok: false, reason: 'At least 1 question is required.' };
      }
      const st = loadState();
      const quiz = {
        id: 'quiz_' + Date.now().toString(36),
        title: String(args.title || 'AI-Designed Review Quiz').slice(0, 80),
        subject: String(args.subject || 'Math').slice(0, 30),
        gradeLevel: args.gradeLevel || 'elementary',
        createdAt: new Date().toISOString(),
        questions: args.questions.slice(0, 10),
      };
      st.customQuizzes = [quiz, ...(st.customQuizzes || [])].slice(0, 10);
      saveState(st);
      window.dispatchEvent(new CustomEvent('eduvibe-launch-custom-quiz', { detail: quiz }));
      return { ok: true, quizId: quiz.id, title: quiz.title, questionCount: quiz.questions.length };
    },
  },

  website_save_student_report: {
    name: 'website_save_student_report',
    effect: 'write',
    description: 'Save a narrative teacher evaluation report for a student into Teacher Studio (requires visitor consent).',
    parameters: {
      type: 'object',
      properties: {
        studentName: { type: 'string' },
        periodLabel: { type: 'string' },
        overallComment: { type: 'string' },
      },
      required: ['studentName', 'overallComment'],
    },
    async execute(args = {}) {
      const st = loadState();
      const name = String(args.studentName || '').trim();
      if (!name) return { ok: false, reason: 'studentName is required.' };
      st.reports[name] = {
        studentName: name,
        periodLabel: String(args.periodLabel || '2026 Formative Assessment').slice(0, 60),
        overallComment: String(args.overallComment || '').slice(0, 1200),
        teacherName: st.classInfo.teacherName,
        updatedAt: new Date().toISOString(),
      };
      saveState(st);
      window.dispatchEvent(new CustomEvent('eduvibe-open-report', { detail: { studentName: name } }));
      return { ok: true, savedFor: name, periodLabel: st.reports[name].periodLabel };
    },
  },

  website_post_showcase: {
    name: 'website_post_showcase',
    effect: 'write',
    description: 'Share an achievement or teacher encouragement card to the Class Showcase Feed (requires visitor consent).',
    parameters: {
      type: 'object',
      properties: {
        lessonTitle: { type: 'string' },
        message: { type: 'string' },
        score: { type: 'integer' },
        accuracy: { type: 'integer' },
      },
      required: ['message'],
    },
    async execute(args = {}) {
      const st = loadState();
      const u = st.currentUser;
      const post = {
        id: 'post_' + Date.now().toString(36),
        createdAt: new Date().toISOString(),
        authorId: u.id,
        authorName: u.displayName,
        avatar: u.avatar,
        classCode: u.classCode,
        lessonId: 'agentic-lesson',
        lessonTitle: String(args.lessonTitle || 'AI Agentic Classroom Activity').slice(0, 80),
        score: Number(args.score) || 100,
        maxScore: 100,
        accuracy: Number(args.accuracy) || 100,
        durationSec: 45,
        badge: '✨ Agent-Assisted Win',
        message: String(args.message || '').slice(0, 300),
        likes: [],
        comments: [],
      };
      st.posts = [post, ...st.posts];
      saveState(st);
      return { ok: true, postId: post.id };
    },
  },
};
