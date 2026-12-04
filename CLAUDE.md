# EduVibeMaker — Claude / Coding Agent Project Guide (`CLAUDE.md`)

You are working on **EduVibeMaker**, a free, open-source (MIT), zero-dependency Node.js **K-12 AI Vibe-Coding Classroom Studio** where:
- **Teachers** create & assign interactive, gamified educational lessons via AI chat (Claude / ChatGPT / Gemini MCP), review live student mastery, write praise stamps + public/private feedback, generate printable A4/PDF student learning reports, and export UTF-8 BOM Excel CSVs.
- **Students** sign up/log in by class code, play K-12 lessons on Chromebooks/tablets/phones without app installs, inspect their personal report card & teacher feedback, and share completed achievements to the **Class Showcase & Comments Feed (`/community`)**.

## 1. Repository Architecture Map
- `server.js` — Main zero-dependency HTTP server (`PORT=18188`, `ADMIN_PORT=18189`, `ACCOUNT_PORT=18191`):
  - `/` → `hub/index.html` (Student Classroom Hub, auth modal, class notice, assigned lesson badges, grade/subject filters, personal report card)
  - `/teacher` → `teacher/index.html` (Teacher Studio: PIN auth, live analytics, per-result feedback, printable student report with auto-draft, class/assignment manager, community moderation)
  - `/community` → `community/index.html` (Class Showcase Feed: brag cards, 👏 likes, peer comments, official `[선생님]` comments)
  - `/admin` → `admin/index.html` (MCP / Tunnel / HTTPS admin console)
  - `/mcp` → `lib/mcp.js` + `lib/mcp-workspace.js` (Stateless Streamable HTTP + OAuth PKCE MCP server)
  - `/api/lessons` & `/api/games` → Dynamic scan of `titles/*/game.json`
  - `/api/classroom/*`, `/api/student/*`, `/api/teacher/*`, `/api/classes` → `lib/classroom.js`
  - `/api/community/*` → `lib/community.js`
  - `/ui/eduvibe-sdk.js` → Shared classroom SDK (`mountTopBar`, `reportResult`, `renderShareWidget`, Web Audio SFX)
- `titles/<lesson-id>/` — Self-contained K-12 interactive lesson modules (`fraction-pizza-lab`, `linear-laser-lab`, `vocab-context-rush`, `class-quiz-battle`)
- `installer/EduVibeMaker.iss` & `installer/build-inno.ps1` — Inno Setup 6 Windows installer bundling `runtime/node.exe`
- `tests/eduvibemaker/e2e.cjs` — Multi-context (Teacher + Student A + Student B) API + Playwright Chromium E2E test suite

## 2. Mandatory Rules for Creating or Modifying Lessons
1. **Always read `LESSON_DEV_GUIDE.md` first.**
2. Include full K-12 curriculum metadata in `game.json` (`gradeLevel`, `gradeLabel`, `subject`, `learningObjective`, `estimatedMinutes`).
3. Load `/ui/eduvibe-sdk.js` and wire `EduVibe.mountTopBar()`, `EduVibe.reportResult()` (including `wrongItems`), and `EduVibe.renderShareWidget()`.
4. Keep every lesson **100% self-contained (zero external CDN links)** so it works behind school firewalls.
5. Keep `score <= maxScore` exact and design for Chromebook/tablet touch (`>= 44px` targets, responsive `>= 360px`).

## 3. Security & Privacy Invariants (Never Violate)
- **Password Hashing:** Always hash student passwords and teacher PINs with `crypto.scryptSync` + per-user random salt + `crypto.timingSafeEqual`. Never store or log plaintext secrets.
- **Private Teacher Memo Isolation:** `teacherFeedback.privateMemo` MUST NEVER be returned to unauthenticated or student-only endpoints (`/api/student/me`, non-teacher `/api/classroom/results`, or public CSV).
- **XSS & CSV Safety:** Render all user-generated text (`displayName`, `notice`, `message`, `comments`, `teacherFeedback`) via `textContent` (never raw `innerHTML`), and neutralize Excel formula prefixes (`=`, `+`, `-`, `@`) in CSV exports.
- **Local-First Runtime Data:** Keep runtime data under `data/` (git-ignored) and never commit test data or secrets.

## 4. Verification Command
Before finishing any platform or lesson change, always run the full automated + real-browser E2E suite:
```powershell
node tests/eduvibemaker/e2e.cjs
```
All 8 lifecycle checks must pass with **0 browser console/page errors**.
