# 관리자 · MCP 개발 안내

내장 LLM 제작실은 제거되었습니다. 게임 개발·등록·수정은 외부 AI 채팅이 `/mcp` 도구를 호출하는 방식입니다. 연결·프로토콜·제한·작업 순서는 [docs/MCP_GUIDE.md](docs/MCP_GUIDE.md)를 읽으세요. 소스 저장소는 [DEVELOPMENT.md](DEVELOPMENT.md)의 개발 서버 테스트 후 deploy.ps1 절차를 따릅니다.

## 구성

- `server.js`: 게임 포트(기본 18188)에 `/mcp`, OAuth discovery/token/register, 제한된 초안 미리보기를 연결합니다.
- `lib/mcp.js`: stateless Streamable HTTP, OAuth/PKCE, 토큰 갱신·철회, 요청 출처/호스트 검사를 담당합니다.
- `lib/mcp-workspace.js`: 게임 작업 사본·파일 읽기/쓰기·검증·ZIP 등록을 담당합니다. 기존 게임은 `lib/game-workspace.js`의 보존/해시 검사를 사용합니다.
- `lib/studio.js`, `admin/`: 기존 관리자 인증(기본 18189)을 유지한 운영 설정 화면입니다. LLM 호출·CLI 실행·API 키 입력·대화 API는 제공하지 않습니다. 옛 API는 인증 후 HTTP 410입니다.
- `lib/platform.js`: 회원 서버(기본 18191)의 `/mcp-authorize`에서 관리자 암호/연결 승인을 처리합니다. 회원 출처와 게임 출처는 계속 분리합니다.
- `lib/admin-common.js`: 기존 암호 해시·DPAPI(터널 키)·원자적 저장을 공유합니다. 라이선스 검사를 제거하거나 우회하지 않습니다.
- `tray/GameManager.ps1`: MCP 신규 등록 충돌과 업데이트 원본 해시를 복사 전/교체 직전에 확인합니다. 기존 백업/롤백 절차를 유지합니다.

## 보존 데이터

`data/admin.json`의 기존 salt/password를 그대로 사용합니다. 이전 providers 설정·대화·소스 사본은 개인 데이터로 보존하지만 더는 실행/호출하지 않습니다. 회원 DB·설정·터널 식별키를 덮어쓰거나 패키징하지 않습니다. 저장된 사용자 메인 화면(`data/hub/index.html`)은 유지합니다. 서버 코드를 바꾸면 기존 트레이 사용자 세션에서 서버를 재시작합니다.

## 인증 분리

게임 코드와 관리자 암호 입력은 같은 출처를 사용하면 안 됩니다. 게임 터널 `/mcp`에는 토큰 인증만 적용하고, 비밀번호는 기존 회원용 HTTPS 터널의 `/mcp-authorize`에서만 입력합니다. 프록시는 Host를 유지하고 X-Forwarded-Proto를 덮어써야 하며 로컬 루프백에서 전달되어야 합니다. 사용자 지정 관리자 HTTPS 주소도 게임 주소와 분리해야 합니다.

## 검증

`node tests/mcp/integration.cjs`는 임시 폴더의 OAuth·MCP·작업 사본·원본 변경·토큰 철회를 검사합니다. `tests/studio/`의 내장 LLM 제작실 테스트는 과거 기능의 기록이며 새로운 MCP 회귀 검사는 `tests/mcp/`에 있습니다. 기존 회원/터널 기능은 해당 기능 테스트와 실제 개발 서버에서 확인합니다. 원격 AI 서비스의 계정별 연결은 해당 서비스에서 추가 확인해야 합니다.

## HTTPS 연결 관리

직접 IP·도메인 HTTPS는 `lib/https-manager.js`와 고정 버전 Caddy가 담당합니다. 내부 CA 및 Let’s Encrypt 자동 발급·갱신, 터널과의 동시 사용, 별도 로그인 포트를 지원합니다. 설정과 운영 조건은 [docs/HTTPS.md](docs/HTTPS.md)를 참고하세요. 관리자 API는 기존 로그인 및 로컬 설정 권한을 유지합니다.

## 외부 터널 서비스

SSHTunnel 외에 Cloudflare 고정/Quick, Tailscale Funnel/사설 HTTPS, ngrok을 지원합니다. 설정·설치 조건·검증 범위는 [docs/TUNNEL_PROVIDERS.md](docs/TUNNEL_PROVIDERS.md)를 읽으세요. `lib/tunnel-providers.js`는 설정 검증과 실행 파일 탐색, `lib/tunnel-provider-worker.js`는 외부 프로세스 및 readiness를 담당합니다. 개인 `data/tunnel/`은 그대로 보존합니다.
