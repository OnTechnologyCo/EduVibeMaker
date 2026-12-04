# EduVibeMaker — K-12 AI Vibe-Coding Classroom Studio

> **Live Interactive Demo (Open Agentic Web MVP 0.3):** [**https://ontechnologyco.github.io/EduVibeMaker/**](https://ontechnologyco.github.io/EduVibeMaker/)
> **Korean guide:** [README.ko.md](README.ko.md) | **AI Lesson Creation Guide:** [LESSON_DEV_GUIDE.md](LESSON_DEV_GUIDE.md) | **Agent Manifest:** [`agent-manifest.json`](https://ontechnologyco.github.io/EduVibeMaker/agent-manifest.json)

**EduVibeMaker** is a free, open-source (MIT) K-12 educational studio — available both as a **live Open Agentic Website (Worldwide Agentic Web MVP Profile 0.3)** and a **self-hosted Desktop Classroom Studio** — where **teachers create interactive, gamified classroom lessons via natural-language AI (Claude, ChatGPT, Gemini MCP, or our 5-agent browser Neuro SAN network)** and **students learn playfully on Chromebooks, tablets, or phones.**

## Key Highlights
- **4 Ready-to-Use K-12 Starter Lesson Modules:**
  - **Elementary Math (`fraction-pizza-lab`):** *Fraction Pizza Factory* — slice interactive SVG pizzas into 2–8 equal parts, explore equivalent fractions (`1/2 = 3/6`, `3/4 = 6/8`), get visual hints, and build mastery streaks.
  - **Middle School Math (`linear-laser-lab`):** *Linear Function Laser Lab* — tune slope $a$ and y-intercept $b$ of $y = ax + b$ on a coordinate grid with live $\Delta x / \Delta y$ slope triangles to fire lasers through target crystals.
  - **High School English (`vocab-context-rush`):** *CSAT Vocab Context Rush* — contextual academic vocabulary cloze questions with etymology hints (`bene-`, `contra-`, `spec-`, `trans-`) and an automatic personal Wrong-Answer Review Sheet.
  - **All Grades / Teacher Builder (`class-quiz-battle`):** *Classroom Quiz Battle Builder* — includes 3 built-in starter decks (Elementary Science, Middle History, AI Literacy) plus a 10-second teacher CSV/text custom quiz launcher.
- **Live Teacher Analytics Dashboard (`/teacher`) & Excel CSV Export:**
  - Students enter only a Class Code + Name/Nickname at the top of the Classroom Hub (`/`).
  - Every lesson reports completion score, accuracy, time spent, and missed concepts via `/ui/eduvibe-sdk.js` → `POST /api/classroom/results`.
  - Teachers monitor live class mastery, Top 8 most-missed concepts, and export UTF-8 BOM Excel-ready CSV reports (`GET /api/classroom/results.csv`).
- **Built-in Streamable HTTP + OAuth PKCE `/mcp` Server:**
  - Connect Claude, ChatGPT, or Gemini to build, preview, and publish brand-new K-12 lessons directly into your classroom portal.
- **Zero External CDN Dependencies & Local-First Privacy:**
  - Pure Node.js (`0` npm runtime dependencies), works behind school firewalls, and stores classroom results locally on the teacher's PC (`data/classroom/results.jsonl`).

## Screenshots

| Student Classroom Hub & Teacher Feedback | Class Showcase & Peer/Teacher Comments |
|---|---|
| ![Student Hub](docs/screenshots/student_hub.png) | ![Community Showcase](docs/screenshots/community_showcase.png) |

| Elementary Math · Fraction Pizza Factory | Middle Math · Linear Function Laser Lab |
|---|---|
| ![Fraction Pizza Lab](docs/screenshots/fraction_pizza_lab.png) | ![Linear Laser Lab](docs/screenshots/linear_laser_lab.png) |

### Teacher Studio · Printable Student Learning Report (Print / PDF & Excel CSV)
![Teacher Report](docs/screenshots/teacher_report.png)

## Quick Start

### Option 1 — Windows One-Click Installer (No Node.js Needed · Recommended)
Download **`EduVibeMaker-Setup-v1.0.0.exe`** from [**GitHub Releases**](https://github.com/OnTechnologyCo/EduVibeMaker/releases/latest) (bundles Node.js runtime, installs without admin UAC, and includes a system tray launcher for Student Hub, Teacher Studio, Community Showcase, and AI MCP setup).

### Option 2 — Run from Source (Node.js 18+)

```bash
node server.js
```

- **Student Classroom Hub:** `http://127.0.0.1:18188/`
- **Teacher Analytics Dashboard & CSV Export:** `http://127.0.0.1:18188/teacher`
- **Admin & AI MCP Connector Setup:** `http://127.0.0.1:18189/`

## License
MIT License. Free for schools, teachers, academies, and open-source customization.
