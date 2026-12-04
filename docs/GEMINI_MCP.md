# Gemini 웹에서 억만 아케이드 연결

2026-11-16. PhonePilot의 `docs/GEMINI-MCP-OAUTH-HANDOFF.md`, `GEMINI.md`, `VALIDATION-1.0.34.md`와 [Google OAuth 안내](https://developers.google.com/connected-apps/mcp/oauth)를 검토해 억만 아케이드의 Node.js MCP 서버에 적용했다. PhonePilot 앱 자체를 수정하는 작업은 아니다.

## 연결 방법

1. 아케이드 관리자 화면에서 게임용·회원 로그인용 공개 HTTPS 주소가 모두 준비됐는지 확인하고 MCP 주소를 복사한다.
2. Gemini 웹 Settings → Connected Apps → Custom apps → Add a custom app에서 `https://<게임 주소>/mcp`를 입력한다.
3. OAuth 자동 등록(Dynamic Client Registration)을 선택한다. API 키나 수동 client ID/secret 입력은 필요하지 않다.
4. 별도 회원 HTTPS 주소의 아케이드 승인 화면에서 돌아갈 주소를 확인하고 아케이드 관리자 비밀번호로 승인한다.
5. Gemini 대화에서 `@`로 앱을 선택해 아케이드 상태를 요청한다. `arcade_status`가 인증된 결과를 반환하는지 확인한다.

“이 서버에 자동으로 등록하지 못했습니다”와 OAuth 클라이언트 ID·비밀번호 입력란은 관리자 로그인 전 등록 단계의 실패다. 관리자 비밀번호를 그 칸에 넣지 않는다. 관리자 → MCP 연결 → **OAuth 연결 진단**에서 `client_registration` 결과를 확인한다. `callback_invalid`는 콜백 목록 오류, `auth_method_unsupported`는 인증 방식 오류, `storage_unavailable`은 인증 파일 저장 실패다. 진단 기록이 없으면 서버까지 요청이 도착했는지 먼저 확인한다. HTTP 파서나 프록시에서 거부된 요청은 앱 진단에 없을 수 있다.

Google의 [Gemini Developer Mode](https://developers.google.com/connected-apps/mcp/dev-mode/usage) Authentication 및 Event Log에서 실패한 단계를 비교할 수 있다. 실제 client ID/secret, code, state, token, 비밀번호를 채팅이나 공개 로그에 붙이지 않는다.

[공식 도움말](https://support.google.com/gemini/answer/17209137?hl=en-45)의 현재 조건은 미국·만 18세 이상 개인 계정·영어·Keep Activity 켜짐이다. 메뉴 제공 조건은 Google 정책에 따르며 서버 업데이트로 활성화되지 않는다.

## 구현 범위

- 기존 서버도 6개 콜백 동시 등록과 약 1,400자 state를 허용했다. PhonePilot의 과거 단일 콜백 제한이 이 서버에도 있었다고 판단하지 않았다.
- 공식 Google 호스트 3개의 HTTPS `/r/<id>`, `/a/<id>` 구체적 콜백을 1~6개 등록한다. ID는 영문·숫자·밑줄·하이픈이다. 중복, 다른 서비스와 혼합, 추가 포트, 사용자 정보, query/fragment, 인코딩·역슬래시·공백 우회, 와일드카드는 거부한다. 등록 URI와 승인 URI, 코드 발급 URI와 교환 URI는 각각 완전히 일치해야 한다.
- 다른 공급자의 HTTPS/loopback 등록 정책은 유지한다. Google을 닮은 별도 HTTPS 도메인은 일반 클라이언트로만 취급하며 Google의 토큰 유지 정책을 적용하지 않는다. Google 공유 콜백 호스트 자체가 앱 신원 확인을 대신하지 않는다.
- state는 UTF-8 8KiB까지 원문 그대로 왕복한다. 기존 2,048자 제한을 확장하고 빈 값·상한 초과를 거부한다. URL 인코딩 후 커질 수 있어 포털 HTTP 헤더·요청 URL 상한을 32KiB로 설정했다. 앞단 터널·프록시 상한은 별도다.
- `client_secret_post`, `client_secret_basic`으로 인증하며 모든 콜백이 위 Google 목록에 맞는 연결만 refresh token을 유지한다. 갱신마다 access token을 새로 발급하고 refresh token은 마지막 정상 갱신부터 90일로 연장한다. 공개 Google 클라이언트, ChatGPT, Claude, 일반·로컬 클라이언트는 30일 갱신 토큰 교체·기존 토큰 재사용 거부를 유지한다.
- 관리자 승인, 동일 출처 폼, CSRF, S256 PKCE, resource/scope 검사, 작업 소유권, 해제·관리자 비밀번호 변경에 따른 토큰 무효화를 유지한다. 헤더·본문 중복 클라이언트 인증을 거부한다.
- 등록·코드 교환·갱신 저장이 실패하면 등록 항목·토큰 테이블을 되돌리고 코드를 소비하지 않는다. 토큰·secret 원문은 저장하지 않는다. 응답 유실 시 Google refresh 재요청은 같은 refresh token으로 가능하다. 일반 클라이언트의 응답 유실 복구 방식을 새로 추가한 것은 아니다.
- 관리자 진단은 메모리 최대 40건이다. 승인 대기·코드도 기존처럼 메모리 전용이어서 재시작 후에는 새 승인이 필요하다. 발급 완료 토큰의 재시작 후 복구와는 별도다.
- 기존 CORS·MCP 전송·도구 목록을 유지하며 CIMD나 새로운 인증 방식은 추가하지 않았다.

## 도구별 readOnlyHint 설정

서버 PC의 **관리자 · MCP 연결 → Gemini 커넥터 설정 → readOnlyHint 설정**에서 도구별 기본값/true/false를 저장할 수 있다. 실제 인증된 Google 콜백 연결의 목록에만 반영하며 실행 권한이나 동작은 바꾸지 않는다. 저장 후 Gemini **Tool schemas → Sync schema**로 다시 읽고 **Customize → Connectors → 해당 앱 → App actions**에서 Always allow 선택과 유지 여부를 확인한다. Google의 확인 정책을 강제로 변경하는 기능은 아니다. 기본값 복원·적용 범위·테스트·실제 계정 미검증 사항은 [상세 사용 안내](GEMINI_READONLY_HINTS.md)를 읽는다.

## 검증 명령

2026-11-17부터 대화에서 `arcade_get_gemini_settings`, `arcade_set_gemini_settings`를 호출할 수 있다. 서버를 업데이트한 다음 첫 Sync schema로 두 도구를 발견하고, `arcade_status`의 target_id·deployment 확인 → 설정 조회/저장 → 두 번째 Sync schema 순서로 진행한다. 상세 입력과 요청 영수증 확인은 [설정 안내](GEMINI_READONLY_HINTS.md)를 따른다.

```powershell
node --test tests/mcp/gemini-oauth.cjs
node --test tests/mcp/gemini-settings.cjs tests/mcp/gemini-settings-browser.cjs
node --test tests/mcp/gemini-settings-tools.cjs
node tests/mcp/integration.cjs
node tests/mcp/oauth-browser.cjs
node tests/mcp/ui.cjs
```

테스트는 임시 서버·가상 관리자 계정과 Google 형식의 예제 콜백으로 수행한다. 실제 Google 주소로 요청을 보내거나 실사용 계정을 등록하지 않는다. 검증 결과와 배포 상태는 [검증 기록](VALIDATION_GEMINI_2026-11-16.md)을 확인한다. 실제 Gemini에서 최초 연결 → 인증된 상태 조회 → 만료 후 갱신은 별도로 확인해야 한다.
