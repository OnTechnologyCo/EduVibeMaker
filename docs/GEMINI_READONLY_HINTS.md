# Gemini 커넥터 readOnlyHint 설정

2026-11-17. PhonePilot의 `GEMINI-READONLYHINT-AGENT-CHANGE-REQUEST.md`에 따라 기존 UI에 원격 MCP 조회·저장 도구를 연결했다. 대상은 Gemini 웹 Custom MCP이다. 검수·등록 앱의 스키마 배포나 Gemini Enterprise·CLI의 권한 정책을 동일하게 취급하지 않는다. PhonePilot의 앱·인증정보·서명키는 변경하거나 복사하지 않았다.

## 사용 방법

1. 서버 PC의 트레이 → **관리자 · MCP 연결**에 로그인한다.
2. **Gemini 커넥터 설정 → readOnlyHint 설정**을 펼친다. 서버의 실제 16개 도구 목록과 각 기본값·저장 선택값·적용값, 대상 ID·배포 버전·revision을 표시한다. 저장 도구 `arcade_set_gemini_settings`는 false 고정이며 변경할 수 없다.
3. 필요한 도구만 **기본값 / true / false** 중 선택하고 **저장**한다. **취소**는 마지막으로 읽거나 저장한 값으로 돌아간다. **모두 기본값으로**는 선택만 바꾸며, 저장해야 복원이 확정된다.
4. Gemini Developer Mode의 **Tool schemas → Sync schema**로 다시 읽고 Raw schema에서 해당 도구의 `annotations.readOnlyHint`를 확인한다. 이 기능이 없는 화면에서는 커넥터를 재연결한다. 익명으로 목록을 읽는 클라이언트에는 기본값이 보이므로 인증된 연결의 스키마인지도 확인한다.
5. Gemini **Customize → Connectors → 해당 앱 → App actions**에서 원하는 액션의 **Always allow**를 선택한다. 화면을 다시 열어 유지되는지 확인하고 새 대화에서도 대표 액션을 실행한다. 예약 실행은 별도로 확인한다.

`readOnlyHint`는 조회 여부에 대한 메타데이터이다. true로 바꿔도 파일 쓰기·업로드·게임 등록이 조회 전용으로 바뀌지 않는다. 기본값과 다르면 설정 화면과 도구 설명에 실제 동작·부작용·권한·필수 확인은 그대로라는 안내가 표시된다. Gemini의 Always allow는 Google이 관리한다. 이 서버는 해당 선택을 저장하거나 강제하지 않으며, 메뉴 활성화·Ask로 돌아가는 현상·예약 확인창 생략을 보장하지 않는다.

메뉴 명칭과 제공 여부는 계정·제품에 따라 다르다. 설정 화면을 여는 것만으로 MCP나 외부 접속이 켜지지 않는다. 설정 API를 읽을 수 없으면 서버 실행 상태 확인과 페이지 새로고침 안내를 표시한다. 관리자 HTTP API의 변경은 로컬 화면으로 제한하고, 원격 변경은 아래 관리자 OAuth MCP 도구를 사용한다.

## Gemini 대화에서 조회·저장

1. 서버를 새 버전으로 업데이트하고 Gemini **Tool schemas → Sync schema**를 실행한다. 인증된 목록에 `arcade_get_gemini_settings`, `arcade_set_gemini_settings`가 모두 있는지 확인한다. MCP `initialize.serverInfo.version`은 `2.3.0`이다.
2. `arcade_status`의 `target_id`, `deployment.version`, MCP URL로 의도한 서버인지 확인한다. 대상 ID는 서버 시작 때 이 설치본에 생성해 영속 보관한다. 저장소 문제로 준비하지 못하면 설정 조회 때 다시 시도하고 실패를 알린다. GitHub의 릴리스 버전만으로 실행 중 버전을 판단하지 않는다.
3. 조회·수정 예시의 `TARGET_ID_FROM_STATUS`를 실제 ID로 바꾸어 호출한다. 예시 request_id는 새 의도마다 새로운 값으로 바꾼다.

```json
{"name":"arcade_get_gemini_settings","arguments":{"expected_target_id":"TARGET_ID_FROM_STATUS"}}
```

```json
{"name":"arcade_set_gemini_settings","arguments":{"expected_target_id":"TARGET_ID_FROM_STATUS","request_id":"gemini-save-001","mode":"patch","read_only_hints":{"arcade_status":false}}}
```

```json
{"name":"arcade_set_gemini_settings","arguments":{"expected_target_id":"TARGET_ID_FROM_STATUS","request_id":"gemini-reset-one-001","mode":"patch","reset_tools":["arcade_status"]}}
```

```json
{"name":"arcade_set_gemini_settings","arguments":{"expected_target_id":"TARGET_ID_FROM_STATUS","request_id":"gemini-reset-all-001","mode":"reset_all"}}
```

4. 성공 결과의 `saved:true`, `schema_refresh_required:true`, `gemini_permission_updated:false`, `applied_revision`과 `read_only_hints`를 확인한다. 조회 결과의 각 tools 항목에는 name, defaultReadOnlyHint, override(null/boolean), overridden, editable, effectiveReadOnlyHint, 유효 annotations가 있다.
5. 다시 **Sync schema**를 실행하고 Raw schema의 힌트를 확인한다. 그다음 Gemini의 앱 작업 권한을 별도로 설정·확인한다.

응답을 잃었으면 같은 OAuth 연결에서 조회 도구에 해당 `request_id`를 넣어 `request.status`를 확인하거나 **같은 인자와 같은 ID로** 저장을 재호출한다. 저장 영수증은 재시작 후에도 유지되고 재실행하지 않는다. 동일 ID의 다른 내용은 `REQUEST_CONFLICT`이다. 재시도 결과에서 `applied_revision`/`applied_read_only_hints`는 원래 저장 결과이고 `revision`/`read_only_hints`는 현재 결과이므로, 그 사이 다른 변경이 있었으면 다를 수 있다. 다른 OAuth client의 영수증은 조회되지 않는다.

MCP patch는 현재 값에 합쳐서 다른 도구 변경을 보존한다. 선택적으로 `expected_revision`을 보내면 그 조회 이후 변경이 있을 때 `REVISION_CONFLICT`로 거부한다. UI 전체 저장에는 revision이 필수이다. 오래 열린 UI 저장이 충돌하면 작성 내용은 남기고 **최신 설정 다시 읽기**로 현재 값을 읽은 후 다시 편집한다. 응답 유실 시 UI의 저장 재시도도 동일 요청 ID를 사용한다.

## 적용 범위와 저장

- 유효한 OAuth access token의 client ID와 서버에 저장된 등록 정보를 함께 확인한다. 등록된 URI 전체가 기존의 엄격한 Google 콜백 집합에 맞는 공개·비밀값 기반 클라이언트에만 적용한다. Google 콜백은 여러 제품이 공유할 수 있으므로 Gemini 제품 자체의 신원 증명은 아니다.
- Origin, User-Agent, client_name, initialize.clientInfo로 적용 대상을 정하지 않는다. ChatGPT·Claude·일반 HTTPS·로컬 콜백과 익명 bootstrap 목록은 기존 기본값이다. Authorization이 있으면 검증하며 잘못되거나 만료된 토큰은 401이다. 익명 도구 실행은 계속 차단한다.
- 기존 `data/mcp-settings.json`의 `geminiReadOnlyHints`에 명시적으로 선택한 도구 이름과 JSON boolean만 저장한다. 필드가 없거나 맵에 키가 없으면 기본값이며 false도 보존한다. 모든 기본값 복원은 빈 맵이다. 재시작 후 복원한다.
- 관리자 세션, 동일 출처, 기존 JSON/X-Arcade-Request 검사를 거친다. 저장 요청 상한은 16KiB이다. 알 수 없는 이름·잘못된 타입·추가 최상위 필드는 요청 전체를 거부한다. 파일을 원자 교체한 뒤 메모리에 적용하므로 저장 실패 시 기존 실행 값이 유지된다.
- 과거 설정의 삭제된 도구 이름·잘못된 값·보호된 저장 도구의 값은 조회 시 무시하고 다음 정상 저장에서 제거한다. 다른 설정 필드는 보존한다. 로컬 감사 로그에는 사용자 지정 개수만 기록한다. 설정 저장 후 이 부가 로그만 실패하면 저장 성공과 감사 실패를 구분해 표시한다.
- UI와 MCP는 같은 검증·파일 잠금·원자 저장 경로를 사용한다. `geminiTargetId`, `geminiRevision`, `geminiReceipts`도 동일 파일에 저장한다. 영수증에는 연결+요청 ID의 해시, 요청 지문의 해시, 적용 revision·도구 boolean 맵·시각만 저장하며 자격 증명은 저장하지 않는다. 설정과 영수증을 한 번에 커밋한다.
- 요청 전체 16KiB, 변경·복원 각각 최대 64개이다. patch는 비어 있을 수 없으며 변경/복원 중복, 복원 배열 중복, reset_all과 변경 필드 혼합을 거부한다. 저장 도구 자신은 false 지정·선택 복원도 거부한다. 전체 복원은 가능하며 저장 도구는 원래 false를 유지한다.
- 성공 영수증은 최대 1,024건을 유지하고 자동 만료/제거하지 않는다. 한도에서는 새 저장을 `REQUEST_LIMIT`로 거부하며 기존 영수증 재조회·재시도는 가능하다. 운영자가 삭제하면 중복 방지 이력이 사라지므로 일반 사용 중 삭제하지 않는다. 다른 프로세스의 저장 잠금은 `SETTINGS_BUSY`로 거부한다. 비정상 종료 후 잠금이 남으면 해당 설치본의 모든 서버 프로세스가 중지됐는지 확인한 후 `data/mcp-settings.json.lock`만 점검·해제한다.
- `UNKNOWN_TOOL`, `PROTECTED_TOOL`, `TARGET_MISMATCH`, `INVALID_REQUEST`, `TOO_LARGE`, `REVISION_CONFLICT`, `REQUEST_CONFLICT`, `REQUEST_LIMIT`, `SETTINGS_BUSY`, `SETTINGS_STORAGE_FAILED`를 구분한다. MCP 인증 실패는 기존 OAuth 로그인 challenge, MCP 사용 중지는 HTTP 503이다. 영속 저장 전 실패하면 실행 값과 성공 영수증을 바꾸지 않는다.
- 기본 카탈로그를 복제한 응답에만 값을 적용한다. `inputSchema`, 다른 세 어노테이션, OAuth security schemes, 기존 실행 필드는 유지한다. `_meta`에 `billion-arcade/defaultReadOnlyHint`와 `billion-arcade/readOnlyHintOverride`를 추가한다. 이 키는 표준 권한 필드가 아니며 Gemini가 이를 해석한다고 가정하지 않는다.
- `listChanged:false`를 유지한다. 실시간 목록 변경 알림을 새로 구현한 것은 아니므로 수동 스키마 새로고침이 필요하다.

관리자 API: `GET /api/mcp/gemini`, 로컬 관리자 전용 `POST /api/mcp/gemini`. 저장 본문 예:

```json
{"geminiReadOnlyHints":{"arcade_status":false},"expected_target_id":"TARGET_ID_FROM_STATUS","expected_revision":0,"request_id":"ui-save-001"}
```

이 서버는 단일 소유자 관리자 모델이다. 관리자가 OAuth 승인한 `arcade:manage` 연결은 설정을 조회·변경할 수 있고, 변경 효과는 이 서버의 모든 인증된 Google 콜백 연결에 적용된다. 클라이언트별 개인 설정이나 일반 회원 권한이 아니다. Google 이외의 관리자 OAuth 연결도 설정 관리 도구를 사용할 수 있지만 그 연결의 카탈로그에는 기본 힌트를 적용한다. 기존 OAuth·PKCE·토큰 해제·권한 확인·중복 업로드 처리·권리 검토·등록 확인은 그대로이다. 프로젝트는 기존처럼 관리자 연결이 공유하고 업로드 세션은 OAuth client 소유권을 검사한다. 명령 큐·화면 깨우기·접근성 의존성은 추가하지 않았다.

## 변경 전 기본 카탈로그

이미 14개 도구 모두 네 어노테이션을 가지고 있었다. 필드 누락이 원인이라고 판단하지 않았으며 원래 분류를 변경하지 않았다. 아래는 작업 시작 시 실제 서버 카탈로그에서 읽은 값이다. UI는 이 표를 사용하지 않고 실행 중 서버 목록을 사용한다.

| 도구 | readOnlyHint | destructiveHint | idempotentHint | openWorldHint |
|---|---|---|---|---|
| `arcade_3d_resources` | false | false | false | false |
| `arcade_record_rights` | false | false | false | false |
| `arcade_inspect_game` | true | false | true | false |
| `arcade_upload_asset` | false | false | false | false |
| `arcade_status` | true | false | true | false |
| `arcade_read_guide` | true | false | true | false |
| `arcade_list_games` | true | false | true | false |
| `arcade_list_projects` | true | false | true | false |
| `arcade_open_project` | false | false | false | false |
| `arcade_get_project` | true | false | true | false |
| `arcade_read_file` | true | false | true | false |
| `arcade_write_files` | false | false | false | false |
| `arcade_validate_project` | true | false | true | false |
| `arcade_publish_project` | false | true | true | false |

새 관리 도구의 기본값은 `arcade_get_gemini_settings` = true/false/true/false, `arcade_set_gemini_settings` = false/false/true/false이다(위 표 열 순서). 저장 도구의 readOnlyHint만 보호하며 나머지 기존 도구 분류는 유지한다.

## 검증 기록

Node.js 24.14.0, Windows, 임시 HTTP 서버·가상 관리자·예제 Google 콜백으로 다음 검사를 통과했다. 실제 Google 계정에 요청을 보내거나 실사용 승인 정보를 쓰지 않았다.

```powershell
node --test tests/mcp/gemini-oauth.cjs tests/mcp/gemini-settings.cjs
node --test tests/mcp/gemini-settings-tools.cjs
node --test tests/mcp/gemini-settings-browser.cjs
node tests/mcp/integration.cjs
node tests/mcp/oauth-browser.cjs
node tests/mcp/ui.cjs
```

- OAuth 회귀 13건, 설정/API 10건: 실제 인증 HTTP 목록의 true/false·공개/비밀값 클라이언트·스키마 보존·재시작·기본값 복원·위장 연결·만료/익명 실행·타입/16KiB 상한·로컬 관리자 제한·원자 저장 실패·과거 키 복구·동시 저장/조회·실제 쓰기와 업로드 소유권·등록 확인 유지.
- 신규 Chrome UI 1건: 실제 관리자 API와 연결해 저장·취소·기본값 복원·저장 실패·한영 전환·작성 중 선택 보존, 360/390/1280px 가로 넘침 없음, page error 없음.
- 기존 MCP 통합 89건, OAuth 브라우저 9건 및 관리자 UI 360/390/1280px 검사 통과.
- 기본 게임 3종 권리 기록/해시 및 도움말 12문서·5이미지 검사 통과. 게임 콘텐츠·외부 의존성·라이선스를 새로 도입하거나 변경하지 않았다. 기존 포함 자료의 전 세계 권리 정리를 의미하지 않는다.

설치 파일은 기존 제품 이름·설치 경로·라이선스 검증 체계를 유지한다. 빌드별 SHA-256과 내장 payload/소스 일치 검사는 배포 산출물에 기록한다. 기존 Windows 설치 파일은 Authenticode 미서명이며 새 인증서로 서명했다고 보고하지 않는다. 개인 data/config/license.key와 서명키·실제 토큰은 패키지에서 제외한다.

**실제 Gemini의 스키마 반영, Always allow 저장·재접속 후 유지, 실제 호출·예약 실행은 미검증이다.** 로컬 서버·브라우저 검사와 설치 파일 빌드 성공으로 대신 판정하지 않는다. 실패 재현 시 도구 스키마·오류/이벤트 로그·실행 결과를 비교하되 자격 증명과 개인 화면은 제외한다.

## 공식 근거

- [MCP ToolAnnotations](https://modelcontextprotocol.io/specification/2025-11-25/schema#toolannotations)
- [Google MCP 통합 지침](https://developers.google.com/connected-apps/mcp/server-optimization)
- [Gemini Developer Mode와 Sync schema](https://developers.google.com/connected-apps/mcp/dev-mode/usage)
- [Gemini App actions 권한](https://support.google.com/gemini/answer/18766567?hl=en)

2026-11-17에 공식 안내를 다시 확인했다. 이후 계정별 메뉴·제공 조건이 달라질 수 있다. 이번 원격 도구의 검증 결과는 [2026-11-17 기록](VALIDATION_GEMINI_TOOLS_2026-11-17.md)에 구분해 기록했다.
