# EduVibeMaker — Universal AI Agent Guide (`AGENTS.md`)

**EduVibeMaker** is a self-hosted, zero-dependency K-12 AI Vibe-Coding Classroom Studio (`server.js`, pure Node.js).

## Quick Orientation for AI Agents
- **Creating/editing K-12 lessons (`titles/<id>/`):** Follow [`LESSON_DEV_GUIDE.md`](LESSON_DEV_GUIDE.md) and [`LICENSING_POLICY.md`](LICENSING_POLICY.md).
- **Platform architecture, APIs & security invariants:** Follow [`CLAUDE.md`](CLAUDE.md).
- **MCP remote workflow (`/mcp`):** Follow [`docs/MCP_GUIDE.md`](docs/MCP_GUIDE.md).

## Core Contracts to Preserve
1. **Routes:** `/` (Hub), `/teacher` (Teacher Studio), `/community` (Class Showcase), `/admin` (MCP Admin), `/api/lessons`, `/api/games`, `/api/classes`, `/api/student/*`, `/api/teacher/*`, `/api/classroom/*`, `/api/community/*`, `/ui/eduvibe-sdk.js`, `/mcp`, `/healthz`.
2. **Every Lesson Module Must:**
   - Provide `game.json` with `gradeLevel`, `gradeLabel`, `subject`, `learningObjective`, `estimatedMinutes`.
   - Load `/ui/eduvibe-sdk.js` and invoke `EduVibe.mountTopBar()`, `EduVibe.reportResult()`, and `EduVibe.renderShareWidget()`.
   - Have zero external CDN dependencies and pass `arcade_validate_project` (including `CREDITS.txt` + `RIGHTS_MANIFEST.json` for MCP publishing).
3. **Security:** `scrypt` password hashing, `textContent` XSS defense, Excel formula neutralization in CSV export, strict isolation of `teacherFeedback.privateMemo` from student views.
4. **Testing:** Run `node tests/eduvibemaker/e2e.cjs` and confirm 8/8 PASS with 0 browser errors.
