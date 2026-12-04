# EduVibeMaker 수업 활동 제작 가이드 안내 (`GAME_DEV_GUIDE.md`)

> **중요:** 이 플랫폼은 **EduVibeMaker (초·중·고 AI 바이브코딩 교실 스튜디오)** 입니다.
> 과거 게임 포털용 가이드 대신, **최신 공식 교육 활동 제작 기준서인 [`LESSON_DEV_GUIDE.md`](LESSON_DEV_GUIDE.md)** 를 반드시 따르세요!

### AI 에이전트 핵심 요약 (빠른 참조)
1. **필독 문서:** [`LESSON_DEV_GUIDE.md`](LESSON_DEV_GUIDE.md) 및 [`LICENSING_POLICY.md`](LICENSING_POLICY.md)
2. **필수 메타데이터 (`titles/<id>/game.json`):** `title`, `description`, `category`, `subject`, `gradeLevel` (`elementary`|`middle`|`high`|`all`), `gradeLabel`, `learningObjective`, `estimatedMinutes`, `tags`, `color`, `progress`
3. **필수 교실 SDK (`/ui/eduvibe-sdk.js`):**
   - `EduVibe.mountTopBar(null, '활동명 (학년·과목)')`
   - `EduVibe.reportResult({ lessonId, lessonTitle, gradeLevel, subject, score, maxScore, accuracy, durationSec, wrongItems, bestKey })`
   - `EduVibe.renderShareWidget(containerEl, { lessonId, lessonTitle, resultId, score, maxScore, accuracy, durationSec })`
4. **학교 환경 안전 규칙:** 외부 CDN 금지, `textContent` 기반 XSS 방어, 터치 44px+, 신규 MCP 등록 시 `CREDITS.txt` + `RIGHTS_MANIFEST.json` 필수 포함.
