# MCP 2.2 이미지·GLB 반입과 검증 (2026-11-02)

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

- 정적 PNG/JPEG/WebP. 알파 보존. APNG/animated WebP/GIF/SVG/음향/폰트 신규 업로드는 지원하지 않는다. self-contained GLB 지원은 아래 절차를 따른다.
- 파일 8MiB, 가로·세로 각 4096, 총 16,000,000픽셀. 원본 재인코딩/메타데이터 제거 없음.
- 텍스트 기존 한도: 파일 800,000바이트, JSON 직렬화 초안 2MiB/200개, 호출 80개.
- 신규 이미지 예산 64MiB, **기존 파일+새 이미지+텍스트+등록 기록을 포함한 패키지도 64MiB/2000개**. 기존 사본 한도를 그대로 유지한다. 한도를 넘으면 거부하며 파일을 자동 삭제하지 않는다.
- 192KiB 청크의 base64는 256KiB로 현재 3MiB HTTP 파서 안에 들어간다. 동시 진행: OAuth client당 4개/전체 16개, 예약 임시 용량 128MiB. 24시간 뒤 미완료 업로드는 다음 업로드 작업에서 정리한다. 재시작 뒤에도 청크/영수증을 읽는다.
- 디코더는 고정 자식 프로세스, JS heap 256MiB, JPEG 내부 192MiB, 실행 15초. 요청의 경로/명령은 실행하지 않는다. 이미지 한 건을 동기 커밋하므로 최대 디코딩 시간 동안 요청이 대기할 수 있다.
- `INVALID_PATH`, `INVALID_IMAGE`, `TOO_LARGE`, `INVALID_BASE64`, `INCOMPLETE_UPLOAD`, `HASH_MISMATCH`, `CHUNK_CONFLICT`, `REQUEST_CONFLICT`, `REVISION_CONFLICT`, `PATH_EXISTS`, `UPLOAD_LIMIT`, `UPLOAD_EXPIRED`, `UPLOAD_ABORTED`.
- 실패 결과는 `isError:true`, `structuredContent.error.code/message`. REVISION_CONFLICT는 get_project 뒤 최신 내용을 확인해 재시도한다. INVALID_IMAGE는 새 request_id로 수정 이미지를 전송한다.
- 기존 이미지 교체·삭제는 미지원. 버전이 붙은 새 assets 경로를 만들고 참조를 변경한다.

## 원자성·권리·패키지

프로젝트별 content-addressed blob + 프로젝트 JSON의 assets/영수증을 사용한다. JSON 원자 교체가 커밋 지점이다. 실패 때 연결되지 않은 blob은 미리보기/ZIP/목록에 보이지 않는다. 프로세스 중단 후 고아 blob은 자동 삭제하지 않는다(수동 운영 점검 대상). 텍스트/업로드/검증/등록은 root별 파일 잠금으로 직렬화하며 살아 있는 다른 서버 잠금은 `WORKSPACE_BUSY`로 거부한다. 실패/충돌은 revision을 올리지 않고 성공한 리소스 커밋만 한 번 올린다.

같은 청크는 재전송 가능하지만 바이트가 다르면 충돌한다. 같은 upload_id commit은 저장한 영수증을 반환하며 재등록·revision 증가가 없다. 동일 request_id는 OAuth client+project 범위이며 내용 변경은 충돌이다. 커밋 영수증은 프로젝트 수명 동안 보존한다. 중간 청크는 파일 목록/preview/ZIP에 포함되지 않는다.

`provenance`는 검토 승인 필드가 아니다. 새 게임은 `RIGHTS_MANIFEST.json.files`에 이미지의 path/method를 추가하고 CREDITS.txt에 고지한다. publish는 실제 해시·크기 및 업로드 provenance를 연결한다. 수정 게임은 원본 고지와 manifest를 보존하고 새 이미지 기록을 추가한다. AI 생성이라는 사실은 무침해/소유권 보증이 아니다.

파일 읽기 분할 중에는 각 결과의 revision/sha256이 같은지 확인한다. 다르면 이전 조각을 버리고 처음부터 다시 읽는다. write_files는 전체 요청을 검증한 뒤 프로젝트 JSON 한 번으로 반영하므로 부분 저장하지 않는다.

## 검증과 미리보기

`arcade_validate_project`: JSON/일반 JS/ES module 문법, HTML/CSS/모듈의 정적인 상대경로, 이미지 해시·용량·권리 목록, 원본 fingerprint. 문자열로 조합한 경로/동적 import/실제 DOM 동작/캠페인 재미는 브라우저 검증 대상이다. 오류는 파일명을 포함한 diagnostics를 반환한다. last_validation은 revision과 별도로 기록하고 수정 시 needs_validation=true이다. import/done ZIP만으로 installed라 판단하지 않고 설치 game.json의 studioId+studioRevision이 제출과 일치해야 한다.

미리보기는 opaque origin sandbox(allow-scripts/forms/pointer-lock/modals)이며 allow-same-origin 없음. IndexedDB/localStorage 저장 검증은 불가능하다. CSP는 자체 이미지/스크립트/스타일만 허용한다. 이 격리를 풀지 않는다. 실제 저장 테스트는 `tests/mcp/browser-assets.cjs`의 임시 HTTP origin/새 브라우저 프로필을 사용한다. 테스트 설치본은 개인 운영 저장과 분리한다. 모듈의 외부 하위 리소스는 CORS가 있는 동일 preview 상대경로를 쓴다.

설치본 홈은 `href="/"`이며 플레이 HUD에서는 일시정지 후 이동을 확인한다. 일반 preview 안에서는 sandbox 정책상 새 창이 차단된다. `arcade_get_project.preview_host_url`의 신뢰 호스트 화면을 사용하고 상단 “아케이드 홈 열기” 링크를 명시적으로 클릭한다. 이 링크는 서버의 고정 home_url만 새 창으로 열며 게임 메시지·URL 인자를 받지 않는다. 게임 안에서는 상단 링크 사용 안내를 표시한다. raw preview_url은 기존 호환용이며 외부 링크 동작을 보장하지 않는다. allow-popups/same-origin/top-navigation을 추가하거나 iframe 최상위를 강제 이동하지 않는다.

## 빌드와 의존성

`npm ci --prefix lib/image-codecs --ignore-scripts` 후 테스트한다. 고정 package-lock의 pngjs 7.0.0(MIT), jpeg-js 0.4.4(BSD-3-Clause/내부 Apache 고지), @jsquash/webp 1.5.0(Apache-2.0 및 codec BSD 고지), wasm-feature-detect(MIT). 원문 LICENSE/README/codec/LICENSE.codec.md를 node_modules와 함께 lib 아래 배포한다. 설치 빌드는 의존성 존재를 확인한다. 기존 게임 브라우저에는 이 서버용 코덱을 포함하지 않는다. 디코더는 보안 업데이트 점검 대상이며 npm audit의 성공만으로 이미지 파서 안전성을 보증하지 않는다.

## 가이드 직접 조회와 카드 썸네일

`arcade_read_guide(document:"assets")`로 이 문서를, `document:"examples"`로 게임 데이터/스프라이트/저장 예제를 읽는다. 메인 카드도 assets/cover.png 또는 jpg/jpeg/webp를 자동 탐색한다. 기존 루트 cover 파일이 있으면 기존 이미지를 우선해 호환성을 유지한다.


## GLB (MCP 2.2)

상세 공식 예제는 arcade_read_guide(document:"3d") / docs/MCP_3D.md에 있다. 모델은 같은 arcade_upload_asset에 mime_type:"model/gltf-binary", assets/*.glb, 실제 bytes/hash, provenance와 rights_json을 보내며 모델 begin/commit 모두 최신 expected_revision을 요구한다. self-contained GLB만 지원하고 glTF/.bin 묶음은 미지원이다. EXT_meshopt_compression/EXT_texture_webp/KHR_mesh_quantization/KHR_materials_unlit을 검사하며 Draco/KTX2는 거부한다. 8MiB·전체64MiB/2000파일, 디코딩 버퍼+추정 mip 텍스처96MiB 제한. 모델 검사는 실제 브라우저 재생을 의미하지 않는다.

rights_json에는 method/author/source_url/version/acquired_at/license/license_files/commercial_use/modification/redistribution/changes/credits가 필요하다. 생성 모델은 generated.tool/prompt/references/terms도 기록한다. 새 원문은 arcade_record_rights의 notices_json:[{path:"ASSET_NOTICES/name.txt",content:"실제 원문"}]를 JSON 문자열로 보내 먼저 추가한다. 모델 바이트와 권리 연결은 commit에서 함께 확정한다. 원본 manifest/CREDITS는 보존하고 publish 때 신규 항목/해시/고지가 추가된다. 이 필드는 자동 권리 승인이 아니다.

arcade_inspect_game은 사본 없이 설치 목록/문서를 조회하며 arcade_3d_resources(action:"list"/"read"/"apply")는 개별 검토된 로컬 엔진/모델 키트를 제공한다. include_starter:true는 빈 신규 프로젝트만 허용한다. 기존 수정본에는 include_starter:false로 리소스만 반입한다. 같은 project/request_id의 재시도는 같은 영수증이며 파일 충돌은 전체를 거부한다.
