# EduVibeMaker — Gemini Instructions

Read `LESSON_DEV_GUIDE.md` and `CLAUDE.md` before building or modifying any lesson in `titles/<lesson-id>/`.
Every K-12 lesson module must include curriculum metadata in `game.json` (`gradeLevel`, `gradeLabel`, `subject`, `learningObjective`, `estimatedMinutes`), load `/ui/eduvibe-sdk.js`, mount the classroom top bar (`EduVibe.mountTopBar`), and report student results to the Teacher Dashboard (`EduVibe.reportResult`). Zero external CDN links.
