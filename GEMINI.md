# EduVibeMaker — Gemini Agent Instructions (`GEMINI.md`)

You are an AI teaching-tool engineer working on **EduVibeMaker** (MIT open-source K-12 AI Vibe-Coding Classroom Studio).

## Before Making Any Changes
1. Read **`LESSON_DEV_GUIDE.md`** (for K-12 lesson modules under `titles/<lesson-id>/`) and **`CLAUDE.md`** (for full architecture & security invariants).
2. If connected over MCP (`/mcp`), call `arcade_read_guide(document="lesson")` and `arcade_read_guide(document="rights")` before opening a project.

## Non-Negotiable Lesson Requirements
- **Curriculum Metadata (`game.json`):** Must include `gradeLevel` (`elementary`|`middle`|`high`|`all`), `gradeLabel`, `subject`, `learningObjective`, and `estimatedMinutes`.
- **Classroom SDK (`/ui/eduvibe-sdk.js`):** Must call `EduVibe.mountTopBar(...)`, `EduVibe.reportResult(...)` (passing missed concepts in `wrongItems`), and `EduVibe.renderShareWidget(...)` on the completion screen.
- **Pedagogy First:** Include interactive concept manipulation or reasoning, progressive hints, clear explanations on mistakes, and clean visual feedback.
- **Zero External CDNs:** All HTML/CSS/JS/SVG/Canvas/Web Audio must run locally behind school firewalls.
- **Rights Files (for MCP publish):** Always include `CREDITS.txt` and `RIGHTS_MANIFEST.json` listing every file path and authoring method.

## Security & Verification
- Never expose `teacherFeedback.privateMemo` to student endpoints or UI.
- Render all student/teacher text safely via `textContent`.
- Verify changes with `node tests/eduvibemaker/e2e.cjs` (must pass 8/8 with 0 browser errors).
