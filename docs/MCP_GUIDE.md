# EduVibeMaker MCP 연결 · 외부 AI 채팅으로 초·중·고 수업 활동 만들기

외부 AI 채팅(Claude · ChatGPT · Gemini)의 모델과 대화 기능을 활용해 **초·중·고 인터랙티브 교육 활동(수업용 게임·시뮬레이션·퀴즈)**을 제작하고 교실 포털에 즉시 배포하는 안내서입니다. 서버에는 LLM API 키나 CLI가 필요하지 않습니다.

## 연결

1. 서버 PC에서 트레이 → **관리자 · MCP 연결**에 로그인합니다. 처음이면 트레이의 최초 설정 코드로 관리자 비밀번호를 정합니다.
2. **터널 연결 설정**에서 게임용 연결과 **회원·MCP 로그인용 HTTPS 주소 연결**을 켭니다.
3. 관리자 홈에서 MCP 주소를 복사합니다. 형식은 **`https://<게임-터널-주소>/mcp`**입니다. 새 포트나 별도 MCP 터널은 만들지 않습니다.
4. AI 서비스에 사용자 지정 원격 MCP 서버를 등록합니다. 전송은 **Streamable HTTP**, 인증은 **OAuth**입니다. 자동 클라이언트 등록(Dynamic Client Registration)을 선택합니다. Claude에서 “published identity” 대신 “Register automatically”를 선택하세요. 이 버전은 URL 형태 client ID metadata document 조회를 지원하지 않습니다.
5. 열리는 아케이드 승인 화면에서 **아케이드 관리자 비밀번호**로 연결을 허용합니다. AI 서비스 계정 비밀번호나 터널 인증키를 넣는 화면이 아닙니다.
6. 대화에서 이 연결을 선택하고 게임 제작·수정을 요청합니다. AI 서비스별 도구 사용 승인과 이용 한도는 별도입니다.

로그인 승인은 게임 스크립트와 출처가 분리된 **회원용 HTTPS 주소**에서 처리합니다. 게임용 `/mcp` 주소만 AI 서비스에 등록하면 인증 주소는 자동 발견됩니다. 회원 서비스가 공개 준비 전이어도 MCP 승인 화면은 별도로 작동합니다. 회원 자체의 가입/공개 정책은 변경하지 않습니다.

## 서비스별 지원 범위

### ChatGPT 앱 등록과 패키지 연결

`mcp.json`에 MCP URL/OAuth 설정을 넣어 패키지를 업로드하는 것과 ChatGPT 웹에 계정 연결 가능한 MCP 앱을 등록하는 것은 별도 단계입니다. ChatGPT **플러그인 → + → 사용자 지정 MCP 서버 추가**에서 서버 URL과 OAuth 자동 등록(DCR)을 설정해야 합니다. 먼저 동일 URL의 기존 등록이 있는지 확인해 재사용하세요. 등록 후 생성된 `plugin_asdk_app...` 항목의 실제 앱 ID를 확인하고, 패키지의 `.app.json`에 해당 앱을 연결합니다. 다른 플러그인의 앱 ID를 복사하지 않습니다.

루트 `plugin.json`에 `extensions.com.openai`가 있으면 그 객체가 OpenAI 설정의 기준입니다. 이 객체에 `apps: "./.app.json"`을 선언하고 호환용 `.codex-plugin/plugin.json`도 같은 앱 연결을 유지합니다. `mcp.json`만 있거나 버전만 올려 재업로드한 것으로 앱 등록·계정 연결 완료를 판단하지 않습니다.

연결 승인은 ChatGPT를 사용하는 기기에서 열린 공식 아케이드 인증 화면에서 진행합니다. 서버 PC에 브라우저를 여는 방식이 아닙니다. 관리자 비밀번호나 토큰을 채팅·패키지에 저장하지 않습니다. 완료 확인은 계정 연결 항목 표시 → 인증 화면 → ChatGPT 복귀와 연결 계정 표시 → 도구 목록 → 인증된 읽기 도구 호출까지 진행합니다. 메타데이터 HTTP 200이나 미인증 HTTP 401만으로 성공을 보고하지 않습니다.

공식 등록·패키지 안내:
- https://developers.openai.com/api/docs/guides/custom-mcp-server
- https://developers.openai.com/plugins/build/plugins
- https://developers.openai.com/plugins/build/auth

### 지원 클라이언트

- **ChatGPT:** 사용자 지정 MCP/플러그인 연결 기능에서 URL과 OAuth를 설정합니다. 계정·워크스페이스의 기능 및 관리자 정책에 따라 메뉴가 다를 수 있습니다.
- **Claude:** 사용자 지정 Web connector에 URL을 입력합니다. OAuth client는 **Register automatically**를 선택합니다.
- **Gemini 일반 웹앱:** Settings → Connected Apps → Custom apps에 기존 HTTPS `/mcp` 주소를 입력하고 OAuth 자동 등록을 사용합니다. Google 콜백 6개 동시 등록, 최대 8KiB state, secret으로 인증하는 Google 연결의 refresh token 유지 처리를 지원합니다. 연결 단계와 오류 확인은 [Gemini 웹 연결 안내](GEMINI_MCP.md)를 읽으세요. 공식 도움말(2026-11-16 확인)은 **미국, 18세 이상 개인 계정, 영어, Keep Activity 켜짐** 조건을 안내합니다. 계정에 메뉴가 없으면 서버 변경만으로 활성화되지 않습니다.
- 이 구현의 검증은 로컬/터널의 프로토콜·인증·파일 처리 검사입니다. 각 공급자 계정에서의 실제 연결 성공을 의미하지 않습니다.

공식 안내:
- https://developers.openai.com/plugins/deploy/connect-chatgpt
- https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
- https://support.google.com/gemini/answer/17209137?hl=en
- https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
- https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization

## Gemini 도구 메타데이터 설정

서버 PC 관리자 화면의 **Gemini 커넥터 설정** 또는 `arcade_get_gemini_settings`/`arcade_set_gemini_settings` 도구로 `readOnlyHint`를 조회·저장·복원한다. 먼저 `arcade_status`의 target_id와 deployment로 실행 대상을 확인한다. 저장에는 expected_target_id, request_id, mode(patch/reset_all)가 필요하다. UI와 MCP는 동일한 영속 저장소를 사용하고 저장 도구 자체는 false 고정이다. 유효한 OAuth 토큰과 등록된 Google 콜백 집합으로 식별한 연결에만 힌트 변경을 적용한다. 익명 `tools/list`는 기본 목록이며 Authorization이 있으면 검증한다. 실행 권한과 다른 어노테이션은 유지한다. [입력 예시·중복/충돌 처리·Gemini Sync schema와 Always allow 안내](GEMINI_READONLY_HINTS.md)를 확인한다.

## LLM 작업 절차

1. `arcade_status`로 서버 상태를 확인하고 `arcade_read_guide`의 `document="lesson"`(구 `game` 호환), `document="rights"`를 반드시 먼저 읽습니다.
2. 새 수업 활동은 `arcade_open_project`에 `{game_id:"element-molecule-lab",mode:"new",title:"원소기호 분자 조합 랩"}`을 전달합니다.
3. 수정은 `arcade_list_games`로 ID를 확인한 다음 `mode:"update"`로 작업 사본을 만듭니다. `arcade_get_project`, `arcade_read_file`로 실제 파일을 읽습니다.
4. `arcade_write_files`에 `project_id`, 최신 `expected_revision`, `files:[{path,content}]`를 전달합니다. `index.html`에는 반드시 `/ui/eduvibe-sdk.js`를 로드해 `EduVibe.mountTopBar()`, `EduVibe.reportResult()`, `EduVibe.renderShareWidget()`을 연동하고, `game.json`에 `gradeLevel`·`gradeLabel`·`subject`·`learningObjective`·`estimatedMinutes`를 작성합니다.
5. 신규 수업 활동은 `index.html`, `game.json`, `cover.svg`, `CREDITS.txt`, `RIGHTS_MANIFEST.json`을 작성합니다. manifest의 `files` 배열에는 자기 자신을 제외한 각 파일의 `path`, `method`(제작/출처 기록)가 필요합니다.
6. `arcade_validate_project`로 기본 검사를 수행합니다. 반환되는 `preview_host_url`로 조작·화면·교육적 정확성을 별도 확인합니다.
7. 선생님이 요청한 등록/수정 범위에 맞게 `arcade_publish_project`에 최신 revision과 `reviewed:true`를 전달합니다. 서버는 ZIP을 `import/`에 넣습니다. **트레이가 실행 중이어야 설치가 진행됩니다.**
8. `arcade_get_project`의 publication을 확인합니다. `queued`는 대기, `installed`는 등록 완료, `failed`는 실패입니다. 대기 상태를 완료라고 보고하지 마세요. 완료된 작업의 추가 수정은 새 `mode:update` 작업으로 진행합니다.

작업 도구: `arcade_upload_asset`, `arcade_status`, `arcade_read_guide`, `arcade_list_games`, `arcade_list_projects`, `arcade_open_project`, `arcade_get_project`, `arcade_read_file`, `arcade_write_files`, `arcade_validate_project`, `arcade_publish_project`.

## 범위와 제한

- UTF-8 HTML/JS/MJS/CSS/JSON/SVG/TXT/MD 파일을 작성합니다. 파일당 800KB, 초안 2MB/200개, 한 호출 80개 제한입니다. 읽기는 offset/limit으로 나눌 수 있습니다.
- 기존 게임은 최대 64MB/2,000개를 작업 사본으로 보존합니다. 기존 바이너리 이미지·오디오·모델, vendor/lib, 라이선스·출처 고지는 보존합니다. 정적 PNG/JPEG/WebP 신규 반입은 `arcade_upload_asset`으로 지원합니다. 이미지와 self-contained GLB 외 신규 바이너리·삭제·서버 파일 수정·임의 명령 실행은 제공하지 않습니다.
- 실제 조작 테스트·성능 측정·법률 검토가 자동 수행되는 기능이 아닙니다. validate는 JSON/일반 JS/인라인 JS 기본 검사이며 ES module 문법과 정적 상대경로도 검사하나 실제 모듈 로딩·동적 경로·게임 완성도 검사를 대신하지 않습니다.
- 수정본은 원본 해시를 확인한 뒤 기존 트레이의 백업/교체 과정을 사용합니다. 신규 패키지가 기존 ID를 덮어쓰는 경우도 트레이에서 거부합니다.
- 기존 내장 제작실의 메인 화면 AI 수정과 대화 기능은 제거됩니다. 회원·상점 운영 설정, 터널 설정, 관리자 암호 관리, 트레이의 수동 게임 관리는 유지됩니다. MCP 도구는 게임 작업과 관리자 승인 범위의 Gemini 도구 메타데이터 설정을 제공합니다. 임의 서버 설정·비밀번호·터널 변경은 제공하지 않습니다.

## 인증과 운영

- `/mcp`의 모든 게임 도구 실행은 인증된 Bearer token을 요구합니다. 연결 등록을 위한 `initialize`, `tools/list`, 초기화 알림은 로그인 전에 사용할 수 있으며, 개인 상태·게임 목록·파일 내용은 반환하지 않습니다. OAuth discovery, DCR, authorization-code/S256 PKCE, refresh rotation을 지원합니다.
- 도구 목록에는 `securitySchemes`로 OAuth 권한을 선언합니다. 미인증/만료된 토큰의 도구 호출은 실행하지 않고 `_meta["mcp/www_authenticate"]`가 담긴 오류 결과를 반환해 ChatGPT 로그인 화면을 유도합니다. 이 challenge에는 `resource_metadata`, `scope`, `error="invalid_token"`, 비어 있지 않은 `error_description`을 포함합니다. 계정 연결 항목 자체가 없으면 우선 앱 등록·패키지 연결을 확인하고, 이미 등록된 앱의 도구 정보가 오래된 경우 상세 화면에서 새로고침합니다.
- access token은 1시간입니다. 공개 클라이언트와 일반 연결은 refresh token 30일·갱신 시 교체 정책을 유지합니다. 검증된 Google 콜백만 등록하고 `client_secret_post` 또는 `client_secret_basic`으로 인증하는 연결은 같은 refresh token을 반환하고 정상 갱신마다 90일로 유효기간을 연장합니다. 해시만 `data/mcp-auth.json`에 저장하며 서버 재시작 후에도 유지합니다. 관리자 화면에서 모든 권한 해제 또는 암호 변경 시 무효화합니다.
- OAuth redirect URI는 등록값과 정확히 일치해야 합니다. HTTPS와 로컬 loopback callback만 등록할 수 있습니다. code는 2분/1회, 승인 요청은 10분입니다.
- OAuth state는 비어 있지 않은 UTF-8 최대 8KiB 값입니다. URL 인코딩을 고려해 게임 서버의 HTTP 요청 헤더·URL 상한은 32KiB로 제한합니다. 프록시 자체의 상한도 적용됩니다. 진행 중인 승인 요청과 미교환 코드는 기존처럼 메모리에만 있으며 서버 재시작 시 채팅에서 새 연결을 시작해야 합니다.
- 관리자 MCP 연결의 **OAuth 연결 진단**은 최근 40건의 시간·단계·HTTP 상태·고정 사유 코드만 표시합니다. 요청 본문, callback, client ID/secret, state, code, token, Cookie, 비밀번호를 기록하지 않습니다. 관리자 인증 후 조회할 수 있으며 서버 재시작 시 초기화됩니다.
- 승인 HTML 페이지는 `Referrer-Policy: strict-origin`을 사용합니다. `no-referrer`를 적용하면 브라우저의 일반 폼 POST가 `Origin: null`을 보내 정상 로그인도 `승인 Origin 불일치`로 거부됩니다. Origin 일치 검사와 CSRF 검사는 유지하며, 승인 후 callback에는 계속 `no-referrer`를 적용합니다. 수정 전 승인 창은 닫고 ChatGPT에서 연결을 다시 시작하세요.
- Chrome은 폼 제출 후 303 callback 이동에도 CSP `form-action`을 적용합니다. 승인 페이지는 자기 출처와 등록·검증된 `redirect_uri`의 출처만 허용합니다. 임의 주소나 와일드카드는 허용하지 않습니다.
- 도구에는 셸/파일시스템 전체/회원 DB 접근 기능이 없습니다. API·도구 인증을 쿠키나 URL query token으로 우회하지 않습니다.
- 기본 외부 주소는 활성 터널의 현재 주소입니다. 주소가 변경되면 AI 서비스 연결을 새 주소로 갱신하고 다시 로그인합니다.
- `/mcp` GET에 인증 후 405가 나오는 것은 정상입니다. 이 서버는 POST JSON 응답을 사용하는 stateless Streamable HTTP입니다. SSE 서버 푸시는 제공하지 않습니다.
- 과거 HTTP+SSE(`/sse`) 전송은 지원하지 않습니다. Streamable HTTP를 선택하세요.
- `data/mcp-projects`, `data/mcp-auth.json`, `data/mcp-settings.json`은 개인 운영 데이터이며 설치 패키지/Git에 포함하지 않습니다.

## 검증 명령

```powershell
node tests/mcp/integration.cjs
node --test tests/mcp/gemini-oauth.cjs
node tests/mcp/oauth-browser.cjs
node tests/mcp/ui.cjs
```

임시 작업 폴더와 별도 포트를 사용하며 실제 게임·관리자 비밀번호는 변경하지 않습니다. 전체 개발 서버는 DEVELOPMENT.md에 따라 별도 포트로 실행하고 `deploy.ps1`로 반영합니다.

브라우저 검사는 `tests`의 `puppeteer-core`와 설치된 Chrome을 사용합니다(`CHROME_EXE`로 경로 지정 가능). 화면을 띄우지 않는 별도 브라우저에서 테스트용 관리자 계정으로 실제 HTML 폼 제출 → callback → PKCE 토큰 교환 → 읽기 도구 호출과 취소를 검증합니다. 수동으로 Origin 헤더를 지정하는 HTTP 검사와 함께 실행해야 브라우저 헤더 정책 오류를 잡을 수 있습니다. 이 검사는 사용자의 ChatGPT 계정 연결 완료를 뜻하지 않습니다.

## 터널과 직접 HTTPS 동시 사용

관리자 홈의 **IP · 도메인 HTTPS 설정**에서 PC IP·도메인 인증서를 자동 발급할 수 있습니다. 자세한 절차는 [HTTPS 안내](HTTPS.md)를 참고하세요. 공인 인증서가 유효하고 게임·로그인 포트 모두 인터넷에서 접근되는 주소를 AI 채팅에 등록합니다. 내부 CA 인증서는 외부 AI 연결에 사용할 수 없습니다. 기존 터널 주소는 계속 함께 사용할 수 있으며 인증 해제·MCP 끄기는 모든 주소에 적용됩니다.


## 2.1 공식 이미지 반입

상세 스키마·전송 예제·제한·오류·원자성은 [MCP_ASSETS.md](MCP_ASSETS.md), 자료/스프라이트/캠페인/저장은 [MCP_GAME_DATA_EXAMPLES.md](MCP_GAME_DATA_EXAMPLES.md)를 참조합니다. `arcade_status.capabilities`로 실제 지원 버전을 확인하세요. 이미지가 아닌 새 바이너리·임의 URL 수집은 지원하지 않습니다. ChatGPT에 새 도구가 안 보이면 기존 앱 상세의 도구 새로고침 후 확인하고, 유효한 계정은 재로그인하지 않습니다.

# MCP 2.1 이미지 반입과 검증 (2026-10-27)

외부 이미지 생성 도구의 **실제 바이트**를 클라이언트가 확보한 다음 `arcade_upload_asset`에 보낸다. 서버 경로/URL 다운로드/이미지 생성 API 키는 받지 않는다. 이 도구 역시 관리자 OAuth `arcade:manage`가 필요하다. 로컬 파일 접근 기능이 없는 채팅 클라이언트는 자동 전달이 불가능할 수 있다. 이미지가 화면에 보이는 것만으로 바이트 전달 성공은 아니다.

## 도구 스키마와 순서

도구 이름 `arcade_upload_asset`, 공통 필수 `action`: `begin|chunk|commit|status|abort`.

```json
{"action":"begin","project_id":"프로젝트 UUID","path":"assets/hero.png","mime_type":"image/png","size_bytes":123456,"sha256":"실제 64자리 소문자 SHA-256","request_id":"hero-v1","provenance":"image_gen; DEVELOPMENT.md의 프롬프트/생성일/참조 기록; 출처·이용조건·필요 고지와 검토 한계"}
```

begin은 `upload_id`, `chunk_size_bytes:196608`, `expires_at`, 수신/누락 청크를 반환한다. 아래 예시의 데이터는 자리표시자이며 실제 파일 바이트로 바꾼다.

```json
{"action":"chunk","upload_id":"반환 UUID","chunk_index":0,"data_base64":"표준 base64 청크"}
```

바이트 기준 196608씩 분할하며 마지막 청크만 짧다. `arcade_get_project`로 최신 revision을 확인한 뒤 커밋한다.

```json
{"action":"commit","upload_id":"반환 UUID","expected_revision":1}
{"action":"status","upload_id":"반환 UUID"}
{"action":"abort","upload_id":"반환 UUID"}
```

commit 결과: `status:committed`, project_id/path/revision/sha256/bytes/mime_type/width/height/alpha/provenance. `alpha`는 실제 비불투명 픽셀 존재 여부이다. 비용 없는 공식 전송 형식으로 base64를 사용하고, 서버는 디코딩한 이미지 바이트를 별도 파일에 저장한다. HTML/JSON에 이미지를 숨기는 방식이 아니다.

## 한도와 오류

- 정적 PNG/JPEG/WebP. 알파 보존. APNG/animated WebP/GIF/SVG/음향/폰트/GLB 신규 업로드는 지원하지 않는다.
- 파일 8MiB, 가로·세로 각 4096, 총 16,000,000픽셀. 원본 재인코딩/메타데이터 제거 없음.
- 텍스트 기존 한도: 파일 800,000바이트, JSON 직렬화 초안 2MiB/200개, 호출 80개.
- 신규 이미지 예산 64MiB, **기존 파일+새 이미지+텍스트+등록 기록을 포함한 패키지도 64MiB/2000개**. 기존 사본 한도를 그대로 유지한다. 한도를 넘으면 거부하며 파일을 자동 삭제하지 않는다.
- 192KiB 청크의 base64는 256KiB로 현재 3MiB HTTP 파서 안에 들어간다. 동시 진행: OAuth client당 4개/전체 16개, 예약 임시 용량 128MiB. 24시간 뒤 미완료 업로드는 다음 업로드 작업에서 정리한다. 재시작 뒤에도 청크/영수증을 읽는다.
- 디코더는 고정 자식 프로세스, JS heap 256MiB, JPEG 내부 192MiB, 실행 15초. 요청의 경로/명령은 실행하지 않는다. 이미지 한 건을 동기 커밋하므로 최대 디코딩 시간 동안 요청이 대기할 수 있다.
- `INVALID_PATH`, `INVALID_IMAGE`, `TOO_LARGE`, `INVALID_BASE64`, `INCOMPLETE_UPLOAD`, `HASH_MISMATCH`, `CHUNK_CONFLICT`, `REQUEST_CONFLICT`, `REVISION_CONFLICT`, `PATH_EXISTS`, `UPLOAD_LIMIT`, `UPLOAD_EXPIRED`, `UPLOAD_ABORTED`.
- 실패 결과는 `isError:true`, `structuredContent.error.code/message`. REVISION_CONFLICT는 get_project 뒤 최신 내용을 확인해 재시도한다. INVALID_IMAGE는 새 request_id로 수정 이미지를 전송한다.
- 기존 이미지 교체·삭제는 미지원. 버전이 붙은 새 assets 경로를 만들고 참조를 변경한다.

## 원자성·권리·패키지

프로젝트별 content-addressed blob + 프로젝트 JSON의 assets/영수증을 사용한다. JSON 원자 교체가 커밋 지점이다. 실패 때 연결되지 않은 blob은 미리보기/ZIP/목록에 보이지 않는다. 프로세스 중단 후 고아 blob은 자동 삭제하지 않는다(수동 운영 점검 대상). 텍스트/업로드/검증/등록은 root별 파일 잠금으로 직렬화하며 살아 있는 다른 서버 잠금은 `WORKSPACE_BUSY`로 거부한다. 실패/충돌은 revision을 올리지 않고 성공한 이미지 커밋만 한 번 올린다.

같은 청크는 재전송 가능하지만 바이트가 다르면 충돌한다. 같은 upload_id commit은 저장한 영수증을 반환하며 재등록·revision 증가가 없다. 동일 request_id는 OAuth client+project 범위이며 내용 변경은 충돌이다. 커밋 영수증은 프로젝트 수명 동안 보존한다. 중간 청크는 파일 목록/preview/ZIP에 포함되지 않는다.

`provenance`는 검토 승인 필드가 아니다. 새 게임은 `RIGHTS_MANIFEST.json.files`에 이미지의 path/method를 추가하고 CREDITS.txt에 고지한다. publish는 실제 해시·크기 및 업로드 provenance를 연결한다. 수정 게임은 원본 고지와 manifest를 보존하고 새 이미지 기록을 추가한다. AI 생성이라는 사실은 무침해/소유권 보증이 아니다.

파일 읽기 분할 중에는 각 결과의 revision/sha256이 같은지 확인한다. 다르면 이전 조각을 버리고 처음부터 다시 읽는다. write_files는 전체 요청을 검증한 뒤 프로젝트 JSON 한 번으로 반영하므로 부분 저장하지 않는다.

## 검증과 미리보기

`arcade_validate_project`: JSON/일반 JS/ES module 문법, HTML/CSS/모듈의 정적인 상대경로, 이미지 해시·용량·권리 목록, 원본 fingerprint. 문자열로 조합한 경로/동적 import/실제 DOM 동작/캠페인 재미는 브라우저 검증 대상이다. 오류는 파일명을 포함한 diagnostics를 반환한다. last_validation은 revision과 별도로 기록하고 수정 시 needs_validation=true이다. import/done ZIP만으로 installed라 판단하지 않고 설치 game.json의 studioId+studioRevision이 제출과 일치해야 한다.

미리보기는 opaque origin sandbox(allow-scripts/forms/pointer-lock/modals)이며 allow-same-origin 없음. IndexedDB/localStorage 저장 검증은 불가능하다. CSP는 자체 이미지/스크립트/스타일만 허용한다. 이 격리를 풀지 않는다. 실제 저장 테스트는 `tests/mcp/browser-assets.cjs`의 임시 HTTP origin/새 브라우저 프로필을 사용한다. 테스트 설치본은 개인 운영 저장과 분리한다. 모듈의 외부 하위 리소스는 CORS가 있는 동일 preview 상대경로를 쓴다.

설치본 홈은 `href="/"`이며 플레이 HUD에서는 일시정지 후 이동을 확인한다. 일반 preview 안에서는 sandbox 정책상 새 창이 차단된다. `arcade_get_project.preview_host_url`의 신뢰 호스트 화면을 사용하고 상단 “아케이드 홈 열기” 링크를 명시적으로 클릭한다. 이 링크는 서버의 고정 home_url만 새 창으로 열며 게임 메시지·URL 인자를 받지 않는다. 게임 안에서는 상단 링크 사용 안내를 표시한다. raw preview_url은 기존 호환용이며 외부 링크 동작을 보장하지 않는다. allow-popups/same-origin/top-navigation을 추가하거나 iframe 최상위를 강제 이동하지 않는다.

## 빌드와 의존성

`npm ci --prefix lib/image-codecs --ignore-scripts` 후 테스트한다. 고정 package-lock의 pngjs 7.0.0(MIT), jpeg-js 0.4.4(BSD-3-Clause/내부 Apache 고지), @jsquash/webp 1.5.0(Apache-2.0 및 codec BSD 고지), wasm-feature-detect(MIT). 원문 LICENSE/README/codec/LICENSE.codec.md를 node_modules와 함께 lib 아래 배포한다. 설치 빌드는 의존성 존재를 확인한다. 기존 게임 브라우저에는 이 서버용 코덱을 포함하지 않는다. 디코더는 보안 업데이트 점검 대상이며 npm audit의 성공만으로 이미지 파서 안전성을 보증하지 않는다.


## MCP 2.2 3D 개발 경로

실행 환경(WebGL/WebGL2), 로컬 엔진 키트, 모델 반입, 재사용 권리, 정적 검사와 브라우저 검사를 구분합니다. `arcade_status.capabilities`와 [3D 가이드](MCP_3D.md)를 확인하세요. `arcade_upload_asset`은 이제 `model/gltf-binary`도 지원합니다. 모델 begin에는 최신 expected_revision과 rights_json이 추가로 필요합니다. glTF JSON/.bin 묶음, Draco/KTX2 신규 반입은 지원하지 않습니다.

새 공식 도구: `arcade_inspect_game`(작업 사본 없이 파일 목록/문서 조회), `arcade_record_rights`(새 원문 고지와 파일별 기록 추가), `arcade_3d_resources`(검토된 해시 고정 키트 조회/읽기/원자 복사). 셸·임의 경로·다운로드 도구를 추가한 것이 아닙니다. 기존 OAuth와 미리보기 opaque sandbox를 유지합니다. 로컬 meshopt 디코더의 CSP `wasm-unsafe-eval`과 내장 텍스처 blob fetch만 허용하며 JS `unsafe-eval` 및 외부 HTTP 연결은 추가하지 않습니다.

스타터는 별도 게임 제작용 참조 구현입니다. 구름 수리공의 기존 DB 이관, 20임무+4도전, 장비12종·경제 검증과 사용자 게임 업데이트 등록을 대신하지 않습니다.
