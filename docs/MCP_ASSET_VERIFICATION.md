# MCP 2.1 검증 기록 — 2026-10-27

## 변경

공식 arcade_upload_asset(begin/chunk/commit/status/abort), PNG/JPEG/WebP 전체 디코딩, 원본 바이트·알파 보존, 파일/픽셀/임시/전체 예산, OAuth client 소유권, 경로 검증, 영속 청크·커밋 영수증, revision 충돌과 워크스페이스 잠금, preview/ZIP/업데이트 manifest 연결. capabilities/목록 검색·페이지/ES 모듈 기본 문법·정적 리소스/validation revision/설치 revision 점검 추가. game/rights/mcp 가이드 충돌 수정 및 데이터·스프라이트·원자 저장 예제 추가.

## 실제 생성 결과

도구: image_gen. 프롬프트: “Use case: stylized-concept. Asset type: original game sprite for a technical image-upload verification fixture, not a finished game. A single friendly small brass exploration robot with a teal glass visor, rounded feet, a small backpack and warm amber status light. Three-quarter view, centered full body, generous transparent margins, clean readable silhouette, polished painted 2D game illustration, coherent shading. No lettering, numbers, logos, watermarks, UI, ground plane or background. True alpha transparent background. Output one square PNG game asset.”

결과: 실제 PNG 1254×1254, alpha=true, SHA-256 `5afa68de5cfe5ddd703f07151f8fbc5408075442ed0aadc751eb8d2e13784d58`.
현재 작업 환경에서 생성 도구가 로컬 결과 파일을 제공했고 그 바이트를 확보했다. PC의 테스트 클라이언트 입력 폴더로 전달한 후 **HTTP OAuth MCP 업로드**를 호출했다. 설치 게임 폴더에 직접 이미지를 복사하지 않았다. 일반 ChatGPT 클라이언트의 바이트 접근/도구 캐시 갱신은 별도 확인 대상이다.

## 실행 결과

- Windows `node tests/mcp/assets.cjs`: 28 assertions PASS. PNG/JPEG/WebP/alpha/손상·위장/경로/청크 재전송·충돌/소유권/실패 revision/재시작/미리보기 바이트/ZIP/설치 revision 확인.
- Windows `node tests/mcp/integration.cjs`: 83 assertions PASS. 기존 OAuth/PKCE/관리자/원본 업데이트/고지/바이너리 보존, 새 도구의 미인증 거부·OAuth securitySchemes 포함.
- `tests/mcp/browser-assets.cjs`: 생성 파일 → OAuth HTTP begin/chunk/commit → 상대경로 preview → 실제 GameManager.ps1 ZIP import → installed revision 2/해시 일치 PASS.
- 격리 테스트 project_id `5022b0fa-f362-48ea-bfbb-fcde64a9cc07`, 게임 ID generated-asset-fixture, 임시 root `C:\Windows\Temp\arcade-browser-assets-Dmefy2`. 테스트 후 임시 root 정리. 운영 게임 목록에 등록하지 않음.
- Chrome headless: 1280×800, 390×844, 360×640, 844×390. alpha 이미지/ES module/Pointer Events/한영/WebAudio/가로 넘침 PASS. PC·360px 스크린샷 직접 시각 확인. 콘솔 pageerror 0/외부 요청 0. 실제 휴대폰 검증 아님.
- sandbox preview에서 IndexedDB 차단 유지. 별도 임시 설치 origin/새 브라우저 프로필에서 두 탭 동일 request, 새 run, 저장 뒤 새로고침, transaction abort rollback PASS.
- 테스트에서 백그라운드 탭의 image.decode 완료 대기가 지연됨. reload 검증 시 탭 활성화로 재현 조건을 분리했으며 저장 실패로 보고하지 않음.
- npm audit --prefix lib/image-codecs --omit=dev: 0 vulnerabilities. 이는 이미지 파서의 안전성 보증은 아님.

## P1 점검표와 한계

|항목|상태|
|---|---|
|스프라이트/캠페인/아이템/한영/출처 예제|docs/MCP_GAME_DATA_EXAMPLES.md 제공|
|모듈/정적 리소스 오류|검사 추가; 동적 문자열·게임 규칙은 실제 플레이 필요|
|미리보기 입력/이미지/소리|격리 Chrome 4개 viewport 확인|
|저장|opaque preview 차단; 별도 테스트 origin에서 IDB 검증|
|DB 버전 이관·실제 quota/disk 고장|게임별 구현/추가 검증 필요; 여기서는 transaction abort 검증|
|목록/재개|query/offset/limit; DEVELOPMENT.md 기록 검색|
|등록 후 상태만 기록|get_project publication 사용; 별도 메타데이터 API는 추가 안 함|
|validation/installed revision|명시적 연결; 옛 설치본은 성공 판정하지 않음|
|일반 ChatGPT 새 도구 캐시/실제 사용자 기기|배포 뒤 확인; 패키지 버전만으로 확인 처리하지 않음|
|오디오/폰트/3D/임의 URL/브라우저 실행 MCP|요구 범위 밖, 추가 안 함|

## 기존 작업

중단 초안 cc1d2540-03e9-44f6-8dea-8a73217e44a2: revision 1, 4개 파일, publication null. 이 작업에서는 변경/등록하지 않았다. 게임 제작 예약 6adcade016f48191bd9eb6d3db73e6db는 disabled이며 변경하지 않았다. 재개 시 최신 get_project 및 game/rights/mcp 가이드를 읽고 원래 조사·설계부터 진행한다.

## 운영 반영 확인

- 코드 커밋 6b75abd. `deploy.ps1 -PortalOnly -PortalPaths <변경 경로 및 이미지 코덱> -NoRestart`로 선택 배포. 버전 2026.10.27.1210. 사용자 세션의 기존 트레이가 서버를 재시작하도록 처리하여 DPAPI/인증 실행 주체를 보존했다.
- 운영 HTTPS tools/list에 arcade_upload_asset 및 OAuth securitySchemes 노출(11개). 기존 ChatGPT 인증으로 arcade_status 성공, capabilities.version=2.1.0, 이미지 형식/한도 확인.
- 운영 기존 초안을 다시 읽어 revision 1/4개 파일/모든 SHA-256/publication null 보존 확인. 게임 예약 disabled 유지.
- 이 대화의 도구 레지스트리는 여전히 기존 10개만 노출. 연결 관리 API에 refresh 기능이 없고 확인용 ChatGPT 브라우저에는 로그인 세션이 없어 UI 갱신 불가. 따라서 **운영 서버에 대한 새 업로드 도구의 ChatGPT 인증 호출은 아직 미검증**. 기존 앱의 도구 목록 새로고침 뒤 arcade_upload_asset 노출을 확인하고 별도 테스트 프로젝트에서 재검증해야 한다. 재로그인·새 계정 등록·예약 재개는 수행하지 않았다.
- P0 서버 구현/배포 및 격리 환경의 생성 이미지→인증 MCP→브라우저→실제 트레이 설치는 완료. P0 전체 호스트 연동 완료 선언은 위 마지막 확인 뒤 가능하다.
- 생성 테스트 이미지는 tests/mcp/fixtures/generated-robot.png에 원본 그대로 보존한다. 브라우저 검사는 기본으로 해당 파일을 사용하며 GENERATED_IMAGE 환경변수로 별도 입력 가능.

최종 보완: game/rights/mcp에 더해 read_guide의 assets/examples 선택값으로 문서를 직접 읽게 했으며, 포털 썸네일 검색에 assets/cover.png|jpg|jpeg|webp를 추가해 공식 업로드 경로의 5:3 표지를 표시하도록 했다. 기존 루트 cover 파일 우선순위는 유지한다.
