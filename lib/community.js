'use strict';
// EduVibeMaker Classroom Showcase & Student Comments Community Engine
// - Students share completed lesson achievements ("자랑하기")
// - Classmates react with cheers/likes and supportive comments
// - Teachers get official [선생님] badge and 1-click moderation (hide/delete)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readJsonBody, sendJson, cleanText, cleanMultiline } = require('./classroom');

const MAX_POSTS = 500;
const BLOCKED_WORDS = ['시발', '씨발', '병신', '개새끼', '지랄', '좆', '꺼져', '미친놈', '바보새끼'];

function hasBlockedWord(text) {
  const norm = String(text || '').toLowerCase().replace(/\s+/g, '');
  return BLOCKED_WORDS.some(w => norm.includes(w));
}

function createCommunity({ root, classroom }) {
  const dir = path.join(root, 'data', 'classroom');
  const file = path.join(dir, 'community.json');

  function load() {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  function save(posts) {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(posts, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  }

  function computeBadge(accuracy, score) {
    if (accuracy >= 100) return '🏆 100% 퍼펙트';
    if (accuracy >= 85) return '⭐ 우수 성취';
    if (score >= 500) return '🔥 열정 도전자';
    return '🌱 성장 완료';
  }

  async function handle(req, res, pathname) {
    const url = new URL(req.url, 'http://localhost');

    try {
      // GET /api/community/posts?classCode=...&lessonId=...
      if (pathname === '/api/community/posts' && req.method === 'GET') {
        const cc = cleanText(url.searchParams.get('classCode') || '', 40).toLowerCase();
        const lid = cleanText(url.searchParams.get('lessonId') || '', 64).toLowerCase();
        const posts = load().filter(p => {
          if (cc && p.classCode.toLowerCase() !== cc) return false;
          if (lid && p.lessonId.toLowerCase() !== lid) return false;
          return true;
        });
        return sendJson(res, 200, { posts: posts.slice().reverse() });
      }

      // POST /api/community/posts — Share a completed achievement
      if (pathname === '/api/community/posts' && req.method === 'POST') {
        const student = classroom.getStudentSession(req);
        const teacher = classroom.getTeacherSession(req);
        if (!student && !teacher) {
          return sendJson(res, 401, { ok: false, error: '자랑 게시물은 학생 로그인 후 올릴 수 있습니다.' });
        }
        const body = await readJsonBody(req);
        const message = cleanMultiline(body.message || '', 300);
        if (!message) {
          return sendJson(res, 400, { ok: false, error: '완료 소감이나 자랑 한마디를 입력해 주세요!' });
        }
        if (hasBlockedWord(message)) {
          return sendJson(res, 400, { ok: false, error: '바르고 고운 말을 사용해 주세요.' });
        }
        const lessonId = cleanText(body.lessonId || 'general', 64);
        const lessonTitle = cleanText(body.lessonTitle || '교실 활동', 80);
        const score = Math.max(0, Math.min(1000000, Math.round(Number(body.score) || 0)));
        const maxScore = Math.max(1, Math.min(1000000, Math.round(Number(body.maxScore) || 100)));
        const accuracy = Math.max(0, Math.min(100, Math.round(Number(body.accuracy) || 0)));
        const durationSec = Math.max(0, Math.min(86400, Math.round(Number(body.durationSec) || 0)));
        const resultId = cleanText(body.resultId || '', 64) || null;

        const post = {
          id: `post_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          createdAt: new Date().toISOString(),
          authorId: student ? student.id : 'teacher',
          authorRole: teacher && !student ? 'teacher' : 'student',
          authorName: student ? student.displayName : teacher.teacherName,
          avatar: student ? student.avatar : '👩‍🏫',
          classCode: student ? student.classCode : (cleanText(body.classCode || '전체', 40) || '전체'),
          lessonId,
          lessonTitle,
          resultId,
          score,
          maxScore,
          accuracy,
          durationSec,
          badge: computeBadge(accuracy, score),
          message,
          likes: [],
          comments: [],
        };

        const posts = load();
        posts.push(post);
        if (posts.length > MAX_POSTS) posts.splice(0, posts.length - MAX_POSTS);
        save(posts);
        return sendJson(res, 201, { ok: true, post });
      }

      // POST /api/community/posts/:id/like — Toggle cheer/like
      const likeMatch = /^\/api\/community\/posts\/([a-zA-Z0-9_-]+)\/like$/.exec(pathname);
      if (likeMatch && req.method === 'POST') {
        const student = classroom.getStudentSession(req);
        const teacher = classroom.getTeacherSession(req);
        if (!student && !teacher) {
          return sendJson(res, 401, { ok: false, error: '응원하기는 로그인 후 이용할 수 있습니다.' });
        }
        const actorId = student ? student.id : 'teacher';
        const posts = load();
        const post = posts.find(p => p.id === likeMatch[1]);
        if (!post) return sendJson(res, 404, { ok: false, error: '게시물을 찾을 수 없습니다.' });
        const idx = post.likes.indexOf(actorId);
        let liked;
        if (idx >= 0) { post.likes.splice(idx, 1); liked = false; }
        else { post.likes.push(actorId); liked = true; }
        save(posts);
        return sendJson(res, 200, { ok: true, liked, likeCount: post.likes.length });
      }

      // POST /api/community/posts/:id/comments — Add supportive comment
      const cmtMatch = /^\/api\/community\/posts\/([a-zA-Z0-9_-]+)\/comments$/.exec(pathname);
      if (cmtMatch && req.method === 'POST') {
        const student = classroom.getStudentSession(req);
        const teacher = classroom.getTeacherSession(req);
        if (!student && !teacher) {
          return sendJson(res, 401, { ok: false, error: '댓글 작성은 로그인 후 이용할 수 있습니다.' });
        }
        const body = await readJsonBody(req);
        const text = cleanMultiline(body.text || '', 250);
        if (!text) return sendJson(res, 400, { ok: false, error: '댓글 내용을 입력해 주세요.' });
        if (hasBlockedWord(text)) {
          return sendJson(res, 400, { ok: false, error: '바르고 고운 말로 친구를 응원해 주세요.' });
        }
        const posts = load();
        const post = posts.find(p => p.id === cmtMatch[1]);
        if (!post) return sendJson(res, 404, { ok: false, error: '게시물을 찾을 수 없습니다.' });

        const asTeacher = !!teacher && (body.asTeacher || !student);
        const comment = {
          id: `cmt_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
          createdAt: new Date().toISOString(),
          authorId: asTeacher ? 'teacher' : student.id,
          authorRole: asTeacher ? 'teacher' : 'student',
          authorName: asTeacher ? teacher.teacherName : student.displayName,
          avatar: asTeacher ? '👩‍🏫' : student.avatar,
          classCode: asTeacher ? '교사' : student.classCode,
          text,
        };
        post.comments.push(comment);
        save(posts);
        return sendJson(res, 201, { ok: true, comment });
      }

      // DELETE /api/community/posts/:id — Author or Teacher can delete
      const delPostMatch = /^\/api\/community\/posts\/([a-zA-Z0-9_-]+)$/.exec(pathname);
      if (delPostMatch && req.method === 'DELETE') {
        const student = classroom.getStudentSession(req);
        const teacher = classroom.getTeacherSession(req);
        const posts = load();
        const idx = posts.findIndex(p => p.id === delPostMatch[1]);
        if (idx < 0) return sendJson(res, 404, { ok: false, error: '게시물을 찾을 수 없습니다.' });
        if (!teacher && (!student || posts[idx].authorId !== student.id)) {
          return sendJson(res, 403, { ok: false, error: '작성자 본인 또는 선생님만 삭제할 수 있습니다.' });
        }
        posts.splice(idx, 1);
        save(posts);
        return sendJson(res, 200, { ok: true });
      }

      // DELETE /api/community/posts/:postId/comments/:commentId — Author or Teacher can delete
      const delCmtMatch = /^\/api\/community\/posts\/([a-zA-Z0-9_-]+)\/comments\/([a-zA-Z0-9_-]+)$/.exec(pathname);
      if (delCmtMatch && req.method === 'DELETE') {
        const student = classroom.getStudentSession(req);
        const teacher = classroom.getTeacherSession(req);
        const posts = load();
        const post = posts.find(p => p.id === delCmtMatch[1]);
        if (!post) return sendJson(res, 404, { ok: false, error: '게시물을 찾을 수 없습니다.' });
        const cIdx = post.comments.findIndex(c => c.id === delCmtMatch[2]);
        if (cIdx < 0) return sendJson(res, 404, { ok: false, error: '댓글을 찾을 수 없습니다.' });
        if (!teacher && (!student || post.comments[cIdx].authorId !== student.id)) {
          return sendJson(res, 403, { ok: false, error: '작성자 본인 또는 선생님만 삭제할 수 있습니다.' });
        }
        post.comments.splice(cIdx, 1);
        save(posts);
        return sendJson(res, 200, { ok: true });
      }

      return false;
    } catch (err) {
      return sendJson(res, err.status || 400, { ok: false, error: err.message });
    }
  }

  return { load, save, handle };
}

module.exports = { createCommunity };
