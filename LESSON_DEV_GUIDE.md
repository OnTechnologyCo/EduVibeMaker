# EduVibeMaker — AI 에이전트 수업 활동 제작 기준서 (`LESSON_DEV_GUIDE.md`)

> **대상:** EduVibeMaker 교실 포털에 초·중·고 인터랙티브 교육 활동(수업용 게임·시뮬레이션·퀴즈·실습 랩)을 제작·배포하는 모든 AI 에이전트(Claude · ChatGPT · Gemini · Codex · 로컬 코딩 에이전트) 및 개발자.
>
> 새 수업 활동을 만들거나 기존 활동을 수정하기 전에 **이 문서와 [LICENSING_POLICY.md](LICENSING_POLICY.md)를 반드시 먼저 읽고**, 마지막 체크리스트를 모두 통과한 뒤 등록하세요.

---

## 1. 플랫폼 핵심 철학 (게임이 아니라 ‘재미있는 수업’)

EduVibeMaker는 단순 오락 게임 포털이 아니라 **선생님이 수업 목표에 맞춰 직접 만들고, 학생은 게임처럼 몰입해 배우며, 완료 성과를 교실 커뮤니티에서 자랑하고, 선생님이 성취도 리포트와 피드백을 관리하는 K-12 교실 스튜디오**입니다.

모든 수업 활동은 아래 **5가지 교육 설계 요소**를 반드시 포함해야 합니다:
1. **명확한 성취기준 / 학습 목표:** 학생이 무엇을 배우는지 한눈에 이해할 수 있어야 합니다.
2. **능동적 상호작용:** 단순 객관식 나열보다 직접 자르기·조절하기·조합하기·배치하기·문맥 추론하기 등 **개념을 몸으로 익히는 조작**을 우선 설계합니다.
3. **단계적 힌트 & 즉각적 개념 해설:** 오답 시 단순히 "틀렸습니다"가 아니라 **왜 틀렸는지와 핵심 원리**를 친절하게 설명합니다.
4. **교사 대시보드 자동 연동:** 활동 완료 시 `EduVibe.reportResult()`로 점수·정답률·소요시간·**`wrongItems`(오답 개념 목록)** 를 전송해 교사 스튜디오(`/teacher`)의 *자주 틀린 개념 Top 8* 및 *개별 학습 리포트*에 반영되도록 합니다.
5. **학생 동기부여 & 자랑하기:** 완료 화면에 `EduVibe.renderShareWidget()`을 장착해 학생이 원클릭으로 **우리 반 자랑 게시판(`/community`)** 에 성과를 공유하고 친구·선생님의 응원을 받을 수 있게 합니다.

---

## 2. 학교급별 권장 설계 기준

| 학교급 (`gradeLevel`) | 권장 UI/난이도 설계 | 권장 문항/단계 수 |
|---|---|---|
| `elementary` (초등 1~6학년) | 밝고 친근한 색감, 직관적 시각 조작(SVG/도형/카드), 큰 버튼(48px+), 쉬운 어휘와 따뜻한 격려 문구 | 6~8단계 (약 5~8분) |
| `middle` (중등 1~3학년) | 원리 탐구 시뮬레이션(좌표평면·실험·조합·연표), 보조선/힌트 토글, 콤보·도전 요소 | 8단계 (약 8~10분) |
| `high` (고등 1~3학년) | 문맥 추론·개념 적용·어원/공식 해설, 활동 종료 후 **개인별 자동 오답 노트** 제공 | 8~12문항 (약 8~12분) |
| `all` (전 학년 공통) | 교사가 문제/단어를 직접 입력(CSV/텍스트 붙여넣기)하거나 난이도 덱을 고를 수 있는 커스텀 빌더형 | 5~10문항 (약 10분) |

---

## 3. 폴더 및 필수 파일 규격 (`titles/<lesson-id>/`)

- `<lesson-id>` 규칙: 영문 소문자·숫자·하이픈만 허용 (`^[a-z0-9][a-z0-9-]{0,59}$`).
- 예약어 사용 금지: `admin`, `api`, `healthz`, `hub`, `preview`, `studio`, `account`, `manual`, `mcp`, `oauth`, `ui`, `teacher`, `community`, `pages`.

```text
titles/<lesson-id>/
├── index.html             # 필수. 자급자족 HTML/CSS/JS/SVG/Canvas (외부 CDN 금지)
├── game.json              # 필수. 교육과정 메타데이터
├── cover.svg              # 권장. 16:9 (800x450) 벡터 썸네일 (좌상단·우상단 배지 공간 비우기!)
├── CREDITS.txt            # MCP 신규 등록 필수 (외부 자산 미사용 시 자체 제작 명시)
└── RIGHTS_MANIFEST.json   # MCP 신규 등록 필수 (자기 자신 제외 모든 파일 path + method 기록)
```

> **주의 (썸네일 `cover.svg` 레이아웃):** 교실 홈 카드가 좌상단(`학교급 배지`), 우상단(`예상 시간`), 좌하단(`★ 선생님 배포 과제`)에 HTML 배지를 겹쳐 표시하므로, `cover.svg` 내부 텍스트는 `y >= 110`부터 배치하고 좌상단 영역을 비워두세요.

---

## 4. `game.json` 필수 교육과정 스키마

```json
{
  "id": "element-molecule-lab",
  "title": "원소기호 분자 조합 랩",
  "description": "원소 카드를 조합해 물(H2O), 이산화탄소(CO2) 등 핵심 분자식을 완성하는 중등 과학 실험 활동입니다.",
  "category": "과학",
  "subject": "과학",
  "gradeLevel": "middle",
  "gradeLabel": "중등 2학년",
  "learningObjective": "주요 원소기호와 원자의 결합 개수를 이해하고 분자식으로 표현한다.",
  "estimatedMinutes": 8,
  "tags": ["중등 과학", "원소기호", "분자식 실험"],
  "color": "#059669",
  "added": "2026-12-04",
  "order": 50,
  "progress": {
    "key": "ev_molecule_best",
    "label": "최고 {v}점"
  },
  "hidden": false,
  "i18n": {
    "en": {
      "title": "Element & Molecule Builder Lab",
      "description": "Combine element atoms to assemble molecules like H2O and CO2 with instant chemistry explanations.",
      "tags": ["Middle Science", "Chemistry", "Lab"]
    }
  }
}
```

- `gradeLevel`: `"elementary"` | `"middle"` | `"high"` | `"all"`
- `subject` / `category`: `"수학"` | `"영어"` | `"과학"` | `"국어"` | `"사회"` | `"정보·코딩"` | `"퀴즈·협동"` | `"공통"`
- `maxScore` 주의: 콤보 보너스가 있다면 실제 최대 획득 가능 점수와 `maxScore`가 일치하도록 정확히 계산하세요.

---

## 5. 교실 SDK 연동 템플릿 (`/ui/eduvibe-sdk.js`) — 필수

모든 `index.html`의 `<head>`에 아래 스크립트를 반드시 포함합니다:

```html
<script src="/ui/eduvibe-sdk.js"></script>
```

### 필수 연동 코드 패턴

```html
<script>
// 1) 상단 교실 바 장착 (← 교실 홈, 🏆 우리 반 자랑, 로그인 학생 정보 자동 표시)
EduVibe.mountTopBar(null, '원소기호 분자 조합 랩 (중등 과학)');

// 2) Web Audio API 내장 효과음 (외부 MP3 불필요)
// 정답: EduVibe.sfxCorrect();
// 오답: EduVibe.sfxWrong();
// 완료: EduVibe.sfxWin();

// 3) 활동 완료 시 교사 대시보드 전송 + 우리 반 자랑하기 위젯 렌더링
async function finishLesson({ score, maxScore, accuracy, durationSec, wrongTopics }) {
  EduVibe.sfxWin();
  const rep = await EduVibe.reportResult({
    lessonId: 'element-molecule-lab',
    lessonTitle: '원소기호 분자 조합 랩',
    gradeLevel: 'middle',        // elementary | middle | high | all
    subject: '과학',
    score,
    maxScore,
    accuracy,                    // 0 ~ 100 정수
    durationSec,
    wrongItems: wrongTopics,     // 예: ['이산화탄소(CO2)', '암모니아(NH3)']
    bestKey: 'ev_molecule_best'
  });

  // 완료 화면 컨테이너 내부에 <div id="shareSlot"></div> 배치 후 호출
  EduVibe.renderShareWidget(document.getElementById('shareSlot'), {
    lessonId: 'element-molecule-lab',
    lessonTitle: '원소기호 분자 조합 랩',
    resultId: rep.record?.id || null,
    score,
    maxScore,
    accuracy,
    durationSec
  });
}
</script>
```

---

## 6. `CREDITS.txt` 및 `RIGHTS_MANIFEST.json` 형식 (MCP 검증 통과 필수)

신규 수업 활동을 MCP로 등록할 때 `arcade_validate_project`는 아래 2개 파일을 필수 검사합니다:

- **`CREDITS.txt` 예시:**
  ```text
  Original educational activity created for EduVibeMaker with AI assistance.
  All HTML/CSS/JS/SVG graphics and Web Audio sound effects are self-contained with zero third-party copyrighted assets.
  ```
- **`RIGHTS_MANIFEST.json` 예시 (자기 자신을 제외한 모든 파일 나열):**
  ```json
  {
    "files": [
      { "path": "index.html", "method": "original-authored-with-ai" },
      { "path": "game.json", "method": "original-authored-with-ai" },
      { "path": "cover.svg", "method": "original-svg-authored-with-ai" },
      { "path": "CREDITS.txt", "method": "original-authored" }
    ]
  }
  ```

---

## 7. 외부 AI 채팅(MCP) 표준 제작 절차 (6단계)

1. **가이드 확인:** `arcade_read_guide(document="lesson")` 및 `arcade_read_guide(document="rights")` 호출.
2. **초안 열기:** `arcade_open_project(game_id="<lesson-id>", mode="new", title="<수업 제목>")` (기존 수정은 `mode="update"`).
3. **파일 저장:** `arcade_write_files`로 `index.html`, `game.json`, `cover.svg`, `CREDITS.txt`, `RIGHTS_MANIFEST.json` 저장 (항상 최신 `expected_revision` 전달).
4. **자동 검증:** `arcade_validate_project(project_id)` 호출 → `valid: true` 및 오류 0건 확인.
5. **미리보기 점검:** 반환된 `preview_host_url`을 선생님께 안내하거나 동작·문법·교육적 정확성을 재검토.
6. **배포 등록:** `arcade_publish_project(project_id, expected_revision, reviewed=true)` 호출 후 `arcade_get_project`로 `publication.status`가 `queued`인지 `installed`인지 정확히 구분해 보고.

---

## 8. 최종 품질·보안 체크리스트

- [ ] 외부 CDN(`unpkg`, `jsdelivr`, Google Fonts 등) 0개 — 학교 방화벽/오프라인 Wi-Fi 완벽 동작
- [ ] 사용자 입력·문제 텍스트는 `textContent` 사용 (XSS 차단)
- [ ] 모바일·태블릿·크롬북(`360px`~`1440px`) 반응형 및 터치 버튼 최소 `44px`
- [ ] `game.json`에 `gradeLevel`, `gradeLabel`, `subject`, `learningObjective`, `estimatedMinutes` 포함
- [ ] `EduVibe.mountTopBar()`, `EduVibe.reportResult()`(`wrongItems` 포함), `EduVibe.renderShareWidget()` 정상 연동
- [ ] `score <= maxScore` 정합성 확인 및 콘솔 오류 0건
- [ ] `CREDITS.txt`, `RIGHTS_MANIFEST.json` 누락 없음
