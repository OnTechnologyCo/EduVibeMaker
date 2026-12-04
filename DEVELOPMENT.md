# 억만 아케이드 개발 안내 (소스 저장소)

이 폴더 `<repo-root>`가 **원본(소스)** 이다. 프로그램을 수정하거나 추가할 때는 항상 여기서 작업한다.
설치 폴더(`%LOCALAPPDATA%\BillionArcade`)는 **실행용**이다. 바뀐 내용은 `deploy.ps1`로 반영한다.

```
소스 <repo-root>  ──deploy.ps1──▶  설치 폴더(실행 중인 서버)
                                   ◀─pull-game.ps1──  (설치 폴더에서 AI가 만든 게임)
          │
          └─installer\build.ps1──▶  dist\BillionArcade-Setup.exe (다른 PC용 설치 파일)
```

## 폴더

| 경로 | 내용 |
|---|---|
| `server.js`, `hub\`, `tray\` | 포털 서버, 메인 페이지, 트레이 프로그램 |
| `admin\`, `account\`, `lib\` | 운영자 AI 제작실, 방문자 회원·테스트 상점, 서버 모듈 |
| `titles\<id>\` | 게임 1개 = 폴더 1개 (규격은 GAME_DEV_GUIDE.md) |
| `installer\` | 설치 파일 빌드 (`Setup.cs`, `build.ps1`) |
| `MANUAL.html`, `manual\` | 사용자 설명서 (설치 파일에 포함) |
| `GAME_DEV_GUIDE.md`, `AGENTS.md`, `CLAUDE.md` | AI·개발자용 게임 제작 규칙 (설치 파일에 포함) |
| `deploy.ps1` | 소스 → 설치 폴더 반영 |
| `pull-game.ps1` | 설치 폴더의 게임 → 소스로 가져오기 |
| `tests\` | 게임별 자동 테스트 스크립트 (puppeteer) |
| `tools\` | 에셋 파이프라인 (시티 러너 캐릭터 빌드, 에셋 최적화) |
| `config.example.json` | 설정 예시 (실제 `config.json`은 PC마다 다르므로 저장소에 넣지 않음) |

`runtime\node.exe`, `logs\`, `import\`, `_backup\`, `_trash\`, `dist\`는 저장소에 넣지 않는다(.gitignore).

회원 서비스는 기본 게임 포트+3(18191), `ACCOUNT_PORT`/`accountPort`로 변경한다. `data/platform.sqlite`와 설정/대화는 비공개 데이터로 설치·배포 수집 대상에서 제외한다. 기능·PG 확장 범위는 `PLATFORM_GUIDE.md`를 따른다. 회원 서비스 런타임은 Node.js 24.14.0의 내장 `node:sqlite`로 검증했으며 빌드에서 지원 여부를 검사한다. API/브라우저 회귀 검사는 `tests/studio/platform.cjs`, LLM 상태 표시는 `tests/studio/progress.cjs`를 사용한다.

## 일반적인 작업 흐름

### 1) 수정하고 로컬에서 확인
소스 폴더에서 개발 서버를 따로 띄워 실행 중인 서비스(18188)와 겹치지 않게 테스트한다.

```powershell
cd <repo-root>
$env:PORT = 18190; node server.js        # http://127.0.0.1:18190
```

### 2) 실행 중인 서비스에 반영
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File deploy.ps1 -DryRun     # 무엇이 바뀌는지 미리보기
powershell -NoProfile -ExecutionPolicy Bypass -File deploy.ps1             # 반영
powershell -NoProfile -ExecutionPolicy Bypass -File deploy.ps1 -Games runner
```
- 게임은 숨김 이름으로 복사한 뒤 한 번에 교체하고, 옛 버전은 설치 폴더 `_backup\`에 남는다. 실패하면 자동으로 되돌린다.
- `server.js`나 `tray\`가 바뀌면 트레이를 다시 시작한다(서버가 몇 초 끊김).
- 소스에 없는 게임은 건드리지 않는다.

### 3) 커밋
```powershell
git add -A; git commit -m "변경 내용"
```

### 4) 다른 PC용 설치 파일
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File installer\build.ps1
```
결과: `dist\BillionArcade-Setup-<버전>.exe`, `dist\BillionArcade-Setup.exe`. `installer/default-games.json`에 지정한 공개 게임 3종만 들어간다. Node.js는 소스 런타임, 기존 설치본, PATH, Program Files 순으로 찾는다. 별도 실행파일은 `-NodeExe`로 지정한다.

기본 설치 게임은 `installer/default-games.json`의 3종(루도·마작 솔리테어·블록 퍼즐)이며, `powershell -NoProfile -ExecutionPolicy Bypass -File installeruild.ps1`로 설치 파일을 빌드한다.

## AI로 게임을 만들 때 (개발자용)
- **소스에서 만들기 (권장):** AI의 작업 폴더를 이 폴더로 지정하고 `GAME_DEV_GUIDE.md`대로 `titles\<id>`에 만들게 한다. 테스트는 개발 서버(18190)에서 하고, 끝나면 `deploy.ps1 -Games <id>`로 반영한다.
- **설치 폴더에서 만든 경우:** `pull-game.ps1 -Games <id>`로 소스에 가져와 커밋한다.

## 테스트 스크립트
`tests\` 아래 스크립트는 제작 당시의 자동 테스트다. 일부는 당시 임시 폴더 경로와 포트(18188)가 적혀 있어서 다시 쓰려면 경로를 고쳐야 한다.
```powershell
cd tests; npm install        # puppeteer-core
node .\arrow-escape\e2e.js    # 예시 (스크립트 안의 URL·경로 확인)
```
공통 점검 스크립트: `tests\portal\btn_scan.js`(모든 게임의 버튼이 다른 요소에 가려지지 않았는지), `tests\portal\ae_draw.js`(화살표 탈출 애니메이션 전 프레임 검사).

## 알아둘 점
- `.ps1` 파일은 **UTF-8(BOM)** 으로 저장한다(Windows PowerShell 5.1 한글 깨짐 방지). `.cs`도 BOM.
- 서비스 중인 게임 폴더를 이름 바꾸기로 교체하면 서버가 파일을 보내는 중이라 잠겨서 실패할 수 있다. 직접 옮기지 말고 `deploy.ps1`(재시도·되돌리기 포함)을 쓴다.
- 옛 버전 보관: 설치 폴더 `_backup\` (예: `idle-hero-2d-…`, `idle-hero-3d-…`, `runner-v1`).

## 권리 검토 및 선택 배포 (2026-09-26 보완)
- 신규 게임 제작 전 `LICENSING_POLICY.md`를 읽고, 파일별 제작/출처 기록과 `CREDITS.txt`, `RIGHTS_MANIFEST.json`을 작성한다.
- 신규 게임의 검증은 기존 게임 전체의 권리 검증을 의미하지 않는다. 전체 설치 파일 배포 전에는 포함 자료 전체를 별도 검토한다.
- 새 게임만 반영할 때는 `deploy.ps1 -Games <id> -GamesOnly -DryRun` 후 같은 명령에서 `-DryRun`을 빼서 실행한다. `-Games`만 쓰면 포털 파일도 반영될 수 있다.
- 정책/안내 문서는 설치본과 다음 설치 패키지에도 유지한다. `DEVELOPMENT.md`는 소스 저장소 전용이므로 설치본에 복사하지 않는다.
- 2026-09-26 설치본에만 있던 `brick-breaker`, `neon-pinball`을 원본 그대로 소스에 가져왔다. 두 게임의 권리 상태를 새로 검증하거나 승인한 것은 아니다.

## 2026-10-24 MCP 전환
내장 제작실의 LLM 호출/CLI/API 키/대화 UI를 제거했습니다. 새 구조와 사용법은 `PORTAL_DEV_GUIDE.md`, `docs/MCP_GUIDE.md`를 읽으세요. 핵심 회귀 검사는 `node tests/mcp/integration.cjs`입니다. 관리자 비밀번호·개인 설정·게임은 보존합니다. 기존 tests/studio의 LLM 전용 검사는 과거 구현을 대상으로 합니다.

## 직접 HTTPS 변경 검증

`installer/build-https.ps1`로 해시가 고정된 Caddy 런타임과 원문 라이선스를 준비한 뒤 `node tests/https/integration.cjs`를 실행합니다. 테스트는 임시 CA와 별도 194xx 포트를 사용합니다. 설치본의 인증서/키나 운영체제 신뢰 저장소를 변경하지 않습니다. Setup은 새 설치에서 내부용 HTTPS를 켜고 기존 `data/https`를 보존합니다. 공인 인증서 발급은 DNS·외부 TCP 80 연결이 필요하므로 단순 구성 검증과 실제 발급 성공을 구분해 기록합니다.
