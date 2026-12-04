# Gemini 웹 OAuth 호환 수정 검증

검증일: 2026-11-16. 대상 소스: `<repo-root>`. Node.js 24.14.0.

## 분석과 변경

PhonePilot 문서와 Google 공식 OAuth 안내를 비교했다. 기존 아케이드 서버는 6개 콜백 DCR, 약 1,400자 state, Gemini Origin, `none`/`client_secret_post`/`client_secret_basic`을 이미 지원했다. 이번 작업에서는 8KiB UTF-8 state, Google confidential client의 refresh token 유지, Google 콜백 목록 검증, 저장 실패 복구, 관리자 전용 인증 진단을 보완했다. 상세 동작은 [Gemini 연결 안내](GEMINI_MCP.md)를 참고한다.

## 자동·브라우저 검증

- 변경 전 새 테스트 9개 중 4개 통과, 5개 실패. 긴 state, 토큰 유지, Google 콜백 목록 검증, token endpoint scope 거부, 저장 실패 후 토큰 복구에서 기존 동작과 새 요구의 차이를 재현했다.
- `node --test tests/mcp/gemini-oauth.cjs`: 13개 통과. 6개 콜백별 승인 및 코드 결합, 미등록 콜백, 8KiB 경계·한글·특수문자 왕복, secret·PKCE·resource·scope·CSRF 검증, 재시작 후 갱신, Google public/일반 클라이언트 회전, 해제, 중복 인증, 저장 실패 복구, 90일 만료 연장, 비밀값 없는 최대 40건 진단을 검사했다.
- `node tests/mcp/integration.cjs`: 기존 89항목 통과. 인증·도구 조회·작업 사본·원본 보호·등록 큐·갱신 재사용 거부·관리자 해제·개인 설정 보존을 포함한다.
- `node tests/mcp/oauth-browser.cjs`: 9항목 통과. 별도 headless Chrome과 테스트용 관리자 계정으로 실제 HTML 폼의 Origin, 6,000자 이상 state, 콜백, PKCE 교환, 인증된 읽기 도구, 취소를 확인했다.
- `node tests/mcp/ui.cjs`: 360×640, 390×844, 1280×800에서 진단을 펼친 관리자 화면 확인. 가로 넘침과 JavaScript 오류 없음. 테스트 캡처를 시각 검토했다.
- 브라우저 검증에 필요한 기존 `tests/package.json`의 puppeteer-core를 로컬 설치했다. 패키지 선언과 lock 파일은 변경하지 않았다.
- 소스 개발 서버를 별도 19300/19301/19303 포트로 기동했다. 포털·관리자 HTML 200, 미인증 관리자 API 401을 확인했다. 소스의 관리자는 미설정 상태여서 OAuth 503을 확인했고 실사용 관리자 설정을 복사하거나 변경하지 않았다. 인증 전체 흐름은 별도 임시 서버에서 검증했다.
- 변경한 JavaScript의 `node --check`와 `git diff --check` 통과. 개발 서버와 테스트 브라우저는 검증 후 종료했다.

## 배포 및 실제 서비스 범위

- `deploy.ps1 -PortalOnly -PortalPaths ... -DryRun`으로 대상 8개 파일만 확인한 뒤 같은 범위를 배포했다. 대상은 `%LOCALAPPDATA%\BillionArcade`이며 라이선스 검증 성공 후 트레이·서버를 재시작했다. 게임 파일은 배포 대상에 포함하지 않았다.
- 변경 전 설치본의 기존 6개 파일이 저장소 HEAD와 일치함을 확인했다. 반영 후 대상 8개 파일의 바이트가 소스와 일치했다.
- 배포 전후 기존 `license.key`, `config.json`, `data/admin.json`, `data/mcp-auth.json`의 SHA-256이 모두 일치했다. 개인 데이터나 키를 배포물에 복사하지 않았다.
- 설치 서버 18188의 `/healthz`는 200 `ok`, OAuth 서버·자원 메타데이터는 200으로 응답했다. 실제 설정된 공개 HTTPS 주소의 메타데이터 두 곳도 200이며 자원 이름이 `BillionArcade Games`임을 확인했다.
- 설치본의 MCP 도구 14개를 조회하고 모두 OAuth 필요 표시를 유지하는지 확인했다. 미인증 관리자 `/api/mcp`는 401이었다.

실제 Gemini 계정 연결은 수행하지 않았다. 테스트용 Google 형식 콜백은 실제 Google에 접속하지 않는다. 코드 검증·배포 성공과 사용자의 Gemini 계정 연결 완료는 별개다.

승인 대기·미교환 코드는 기존처럼 메모리 전용이므로 서버 재시작 시 다시 연결해야 한다. 이미 발급된 토큰과 클라이언트는 기존 인증 파일에서 복원한다. Google 공유 콜백 호스트는 앱 신원 증명이 아니며, 실제 승인 화면의 연결 대상을 확인해야 한다.
