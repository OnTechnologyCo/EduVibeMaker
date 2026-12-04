# EduVibeMaker — AI 바이브코딩 수업 활동 제작 가이드 (`LESSON_DEV_GUIDE.md`)

> 이 문서는 **Claude · ChatGPT · Gemini**가 선생님의 자연어 요청만으로 초·중·고 인터랙티브 교육 활동(수업 모듈)을 제작해 **EduVibeMaker** 교실 포털에 즉시 배포할 때 따르는 공식 설계 규칙입니다.

---

## 1. 폴더 구조 (`titles/<lesson-id>/`)
`<lesson-id>`는 영문 소문자·숫자·하이픈만 사용합니다 (예: `fraction-pizza-lab`, `element-molecule-lab`).

```text
titles/<lesson-id>/
├── game.json      # 수업 메타데이터 (학교급 · 과목 · 학습 목표 · 예상 시간)
├── index.html     # 독립 실행 가능한 인터랙티브 수업 활동 (크롬북/태블릿/모바일 대응)
└── cover.svg      # 16:9 (800x450) 수업 대표 카드 이미지
```

---

## 2. `game.json` 필수 교육과정 스키마

```json
{
  "title": "분수 피자 팩토리",
  "description": "손님의 분수 주문에 맞춰 피자를 똑같이 자르고 토핑을 올려 서빙하는 초등 수학 실습입니다.",
  "category": "수학",
  "subject": "수학",
  "gradeLevel": "elementary",
  "gradeLabel": "초등 3~5학년",
  "learningObjective": "단위분수·진분수와 크기가 같은 분수를 시각적으로 이해한다.",
  "estimatedMinutes": 8,
  "tags": ["초등 수학", "분수", "시각화 실습"],
  "color": "#ea580c",
  "added": "2026-12-04",
  "order": 10,
  "progress": {
    "key": "ev_fraction_best",
    "label": "최고 {v}점"
  },
  "hidden": false
}
```

- `gradeLevel`: `"elementary"` (초등) | `"middle"` (중등) | `"high"` (고등) | `"all"` (전 학년 공통)
- `subject`: `"수학"` | `"영어"` | `"과학"` | `"국어"` | `"사회"` | `"정보·코딩"` | `"퀴즈·협동"` | `"공통"`

---

## 3. 교실 SDK 연동 규칙 (`/ui/eduvibe-sdk.js`) — 필수!

모든 수업 활동의 `<head>`에 아래 한 줄을 포함하세요:
```html
<script src="/ui/eduvibe-sdk.js"></script>
```

1. **교실 상단바 자동 장착** (학생 이름·학급 코드 표시 및 `← 교실 홈` 버튼):
   ```js
   EduVibe.mountTopBar(null, '수업 활동 이름 (학년 · 과목)');
   ```
2. **웹 오디오 효과음** (외부 MP3 없이 학교 방화벽·오프라인 환경 100% 동작):
   ```js
   EduVibe.sfxCorrect(); // 정답
   EduVibe.sfxWrong();   // 오답
   EduVibe.sfxWin();     // 활동 완료
   ```
3. **교사 성취도 대시보드 자동 전송 & 우리 반 자랑하기 위젯** (활동 완료 시 호출):
   ```js
   const rep = await EduVibe.reportResult({
     lessonId: 'fraction-pizza-lab',
     lessonTitle: '분수 피자 팩토리',
     gradeLevel: 'elementary',   // elementary | middle | high | all
     subject: '수학',
     score: 840,
     maxScore: 1000,
     accuracy: 88,               // 0~100 (%)
     durationSec: 95,
     wrongItems: ['크기가 같은 분수 (2/3 = 4/6)'], // 교사 대시보드 "자주 틀린 개념 Top 8" 집계용
     bestKey: 'ev_fraction_best'
   });
   // 학생이 원클릭으로 "우리 반 자랑 게시판(/community)"에 성과를 공유할 수 있는 위젯 삽입
   EduVibe.renderShareWidget(document.getElementById('shareSlot'), {
     lessonId: 'fraction-pizza-lab',
     lessonTitle: '분수 피자 팩토리',
     resultId: rep.record?.id,
     score: 840, maxScore: 1000, accuracy: 88, durationSec: 95
   });
   ```

---

## 4. 학교 교실 품질 체크리스트
1. **외부 CDN 금지:** 학교 방화벽·내부 Wi-Fi 환경에서도 100% 동작하도록 외부 폰트/스크립트 CDN 없이 자급자족 HTML/CSS/JS/SVG/Canvas로 작성합니다.
2. **교육적 완성도 우선:** 단순 클릭 게임이 아니라 **① 명확한 성취기준/학습 목표 ② 시각적 조작 또는 문맥 추론 ③ 단계적 힌트 ④ 오답 시 즉각적인 개념 해설 ⑤ 활동 종료 후 복습/오답 요약**을 반드시 포함합니다.
3. **크롬북·태블릿·스마트폰 터치 대응:** 버튼 터치 영역 최소 `44px`, 가로폭 `360px` 이상에서 레이아웃 깨짐이 없어야 합니다.
4. **개인정보 최소화:** 학생은 회원가입 없이 학급 코드와 이름(또는 별명)만으로 참여하며, 모든 성취도 데이터는 교사 PC의 `data/classroom/results.jsonl`에만 로컬 저장됩니다.
