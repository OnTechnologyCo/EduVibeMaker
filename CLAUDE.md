# EduVibeMaker — AI Assistant Instructions

This repository is **EduVibeMaker**, a free open-source (MIT) K-12 AI Vibe-Coding Classroom Platform where teachers create interactive, gamified educational lessons via Claude, ChatGPT, or Gemini MCP and students play/learn instantly on Chromebooks, tablets, or phones.

## Key Rules for AI Assistants
1. **Always read `LESSON_DEV_GUIDE.md` first** before creating or updating any lesson module under `titles/<lesson-id>/`.
2. **Pedagogy + Engagement:** Every lesson must teach a clear K-12 curriculum concept (`elementary`, `middle`, `high`, or `all`) with interactive manipulation or reasoning, helpful hints, clear explanations, and end-of-lesson review.
3. **Classroom SDK Integration:** Every lesson MUST load `/ui/eduvibe-sdk.js`, call `EduVibe.mountTopBar(...)`, and submit completion results via `EduVibe.reportResult(...)` so the Teacher Dashboard (`/teacher`) and Excel CSV export work automatically.
4. **School-Firewall Safe:** Zero external CDN dependencies; self-contained HTML/CSS/JS/SVG/Canvas + Web Audio API only.
5. **Preserve Core Contracts:** Keep `/api/lessons`, `/api/games`, `/api/classroom/results`, `/api/classroom/results.csv`, `/teacher`, and `/mcp` working cleanly.
