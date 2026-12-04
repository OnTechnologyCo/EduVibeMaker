# MCP 2.2: 실제 3D 모델 반입과 로컬 스타터

2026-11-02. 이 기능은 플랫폼의 공식 개발 경로다. 구름 수리공의 3D 완성·기존 저장 이관·실제 게임 업데이트 등록과는 다른 완료 상태다.

## 지원 범위

| 영역 | 실제 지원 | 한계 |
|---|---|---|
| 실행 | 브라우저 WebGL/WebGL2에서 로컬 three.js r170 | 실제 기기에서 canvas.getContext로 확인. 서버가 기기 GPU 지원을 보장하지 않음 |
| 엔진/로더 | action-rpg-v1에 Three.js r170·GLTFLoader·로컬 meshoptimizer 0.18 포함 | 엔진 MIT와 모델 권리는 별개 |
| 신규 반입 | assets/*.glb, MIME model/gltf-binary, self-contained GLB 2.0 | glTF JSON+.bin 묶음은 미지원. 부분 묶음 커밋도 제공하지 않음 |
| 확장 | EXT_meshopt_compression, EXT_texture_webp, KHR_mesh_quantization, KHR_materials_unlit | Draco, KTX2/Basis, 기타 확장은 로딩 전에 UNSUPPORTED_EXTENSION |
| 검증 | 컨테이너/UTF-8/참조/메모리 한도 → meshopt·내장 이미지 실제 디코딩 → Khronos gltf-validator 2.0.0-dev.3.10 | 조작·시각·애니메이션 실제 재생·게임 완성도는 별도 브라우저 검사 |
| 재사용 | 개별 출처/조건/해시를 고정한 공식 키트 | 설치 게임 전체나 미확인 자산을 자동 승인하지 않음 |
| 미리보기 | 기존 opaque sandbox, 로컬 모델/모듈/CORS·내장 텍스처 blob 읽기 및 WASM 디코더 | IndexedDB/localStorage 검증 불가. 동일 출처 허용이나 임의 외부 네트워크를 추가하지 않음 |

## 작은 LLM용 작업 순서

1. arcade_status와 arcade_read_guide의 game/rights/assets/examples를 읽는다.
2. arcade_inspect_game으로 기존 게임의 파일 목록과 고지를 읽고, arcade_3d_resources(action:list)로 검토된 키트를 확인한다. 조회만을 위해 update 사본을 만들지 않는다.
3. 이미 만든 작업은 arcade_get_project로 이어간다. 새 수정은 arcade_open_project(mode:update). 구름 수리공 ID는 cloud-mender-20261102를 유지한다.
4. 기존 게임에는 키트 리소스만 복사하거나, 실제 새 GLB 바이트를 공식 업로드한다. 코드·이미지 JSON에 바이너리를 숨기지 않는다.
5. 실제 이동/조준/공격/피격/회피/스킬/장착/보스/결과를 대표 구역에서 플레이하고 저장·보상을 검증한다. 다음에 전체 캠페인을 실제로 확인한다.
6. 최신 revision에서 validate하고 별도 실제 브라우저 검사를 기록한다. 승인된 업데이트만 publish(reviewed:true)한다.
7. get_project의 publication:installed와 실제 설치 화면을 확인한다. queued 또는 단순 ZIP 생성은 완료가 아니다.

## 공식 키트

```json
{"action":"list"}
{"action":"read","kit_id":"action-rpg-v1","path":"core.mjs","offset":0,"limit":40000}
{"action":"apply","project_id":"실제 UUID","expected_revision":0,"kit_id":"action-rpg-v1","request_id":"engine-v1","include_starter":false}
```

위 JSON은 arcade_3d_resources에 전달한다. include_starter:false는 엔진·모델·원문 고지만 새 상대경로에 넣는다. 기존 파일 경로와 충돌하면 전체를 거부한다. 기존 파일을 덮어쓰지 않으므로 별도의 버전 경로 또는 새 키트 버전을 사용한다. include_starter:true는 빈 신규 프로젝트에만 index/style/main/core/store와 기본 메타데이터를 함께 제공한다. 기존 게임 코드를 스타터로 교체하는 옵션이 아니다.

키트 복사는 모든 파일 해시 확인과 예산 검사 후 프로젝트 한 번 저장으로 확정한다. 실패 때 연결되지 않은 blob은 노출하지 않는다. 같은 project/request_id/내용의 재시도는 같은 revision/영수증을 반환한다. 키트에는 CDN·외부 백엔드·유료 모델 API 호출이 없다. catalog.json은 파일별 크기·해시·권리·요구 클립을 노출한다. 썸네일이 없으면 null로 표시하며 임의 이미지를 검토 완료로 간주하지 않는다.

스타터는 별도 DB arcade-action-rpg-starter-v1에 저장한다. 거리/방패 방향/보호/장치 순서+수호자 네 가지 훈련, 세 장비 역할, 실제 리깅 캐릭터·공격 클립, 예고/판정/회복, 고유 공격당 단일 피해, 회피 무적/비용, PC·동시 터치, 카메라 추적/벽 가림, 일시정지/언어/소리/효과/품질 설정, 체크포인트 및 원자적 run_id 보상을 포함한다. 테스트 브리지는 브라우저 테스트가 사전 주입한 함수가 있을 때만 연결한다. 운영 저장에 대한 테스트 API는 노출하지 않는다.

## 모델 begin → chunk → status → commit/abort

모델 begin은 이미지 begin 필드에 최신 expected_revision과 구조화 rights_json을 더한다. rights_json은 다음 객체를 JSON 문자열로 직렬화한다.

```json
{
  "method":"실제 제작/변환 방법과 프롬프트 기록 위치",
  "author":"실제 저작자",
  "source_url":"개별 원배포 URL",
  "version":"실제 버전 또는 날짜",
  "acquired_at":"2026-11-02",
  "license":"실제로 확인한 조건",
  "license_files":["ASSET_NOTICES/my-model.txt"],
  "commercial_use":true,
  "modification":true,
  "redistribution":true,
  "changes":"실제 변경 내용 또는 변경 없음",
  "credits":"게임에 보존할 정확한 고지"
}
```

생성 모델은 generated:{tool,prompt,references,terms}에 실제 값도 기록한다. source_url은 직접 제작 시 그 사실과 로컬 제작 기록을 쓴다. true 필드는 클라이언트의 검토 선언이다. 서비스가 상업 이용이나 소유권을 보증하지 않는다. 조건이 불확실하거나 권리가 없으면 전송하지 않는다.

새 원문은 먼저 arcade_record_rights로 추가한다.

```json
{"project_id":"실제 UUID","expected_revision":3,"request_id":"model-notice-v1","notices_json":"[{\"path\":\"ASSET_NOTICES/my-model.txt\",\"content\":\"실제 LICENSE/NOTICE 원문\"}]"}
```

notices_json: 새 ASSET_NOTICES/name.txt 최대20개, 각64KiB. 기존/원본 경로는 교체 불가. entries_json을 추가하면 이미 만든 신규 파일의 권리 객체를 path와 함께 기록할 수 있다. 기존 원본 권리 항목은 재작성하지 않는다. 추가 기록/원문 합계400KB, 전체 패키지 예산에도 포함한다. 같은 request_id는 동일 영수증으로 재개하며 내용 변경은 REQUEST_CONFLICT다.

```json
{"action":"begin","project_id":"실제 UUID","expected_revision":4,"path":"assets/hero-v2.glb","mime_type":"model/gltf-binary","size_bytes":123456,"sha256":"실제 바이트의 64자리 소문자 SHA-256","request_id":"hero-model-v2","provenance":"실제 모델 출처/제작 기록","rights_json":"위 권리 객체를 JSON 문자열로 직렬화한 실제 값"}
```

arcade_upload_asset의 chunk/status/commit/abort는 기존 이미지와 같다. 196608바이트씩 나누고 마지막만 짧게 보낸다. status의 missing_chunks로 재개한다. commit에는 현재 프로젝트 expected_revision을 보낸다. 모델 바이트·정적 검사 결과·권리 기록·프로젝트 연결·재시도 영수증은 동일 원자 교체에서 확정된다. 충돌/손상/중단은 revision을 올리지 않는다. 같은 request_id의 begin 및 같은 upload_id의 commit 재전송은 revision을 추가하지 않는다.

## 한도

| 항목 | 상한 |
|---|---:|
| GLB 한 파일 | 8MiB |
| 전체 게임(기존+텍스트+모델+이미지+고지+등록 기록) | 64MiB / 2000파일 |
| 노드 / 메시 / primitive | 512 / 128 / 512 |
| 스킨 / 스킨당 관절 | 32 / 128 |
| 애니메이션 / 총 채널 | 64 / 8192 |
| accessor / bufferView | 각각8192 |
| accessor count | 1000000 |
| 정점 / 삼각형 | 각각500000 |
| 내장 이미지 / 텍스처 한 변 | 32 / 4096px |
| 디코딩 bufferView+추정 RGBA mip 텍스처 | 96MiB |
| 검사 프로세스 | JS heap256MiB / 전체15초 |

96MiB는 파서 계산 한도이며 프로세스 RSS나 실제 GPU 메모리 보장이 아니다. 이미지 디코딩은 고정 자식 코덱의 기존 픽셀/메모리 한도도 적용한다. 디코더는 임의 명령이나 URL을 받지 않는다. 동기 모델 commit의 검사 시간 동안 같은 서버 이벤트 루프가 대기할 수 있다. 동시 업로드·보존 기간·임시 용량은 기존 이미지 정책과 동일하다.

외부/절대/상위 경로 URI뿐 아니라 이 버전에서는 모든 URI를 거부한다. 정상 GLB의 BIN bufferView 내장 텍스처는 허용한다. glTF 묶음은 capabilities.gltf_bundle:false다. 손상 모델은 INVALID_MODEL, 한도는 MODEL_LIMIT, 확장은 UNSUPPORTED_EXTENSION, 외부 리소스는 EXTERNAL_RESOURCE다. 기타 HASH_MISMATCH/REVISION_CONFLICT/CHUNK_CONFLICT/PATH_EXISTS/UPLOAD_EXPIRED/UPLOAD_ABORTED는 기존 규칙을 따른다.

## 검증과 재현

```text
npm ci --prefix lib/image-codecs --ignore-scripts
npm ci --prefix lib/model-codecs --ignore-scripts
node tests/mcp/integration.cjs
node tests/mcp/assets.cjs
node tests/mcp/models.cjs
node tests/mcp/models-browser.cjs
```

브라우저 검사는 tests의 puppeteer-core와 CHROME_EXE를 사용한다. 운영 게임·계정·저장소와 분리된 임시 root/HTTP origin/Chrome 프로필에서 OAuth→공식 키트→GLB 업로드→미리보기→ZIP→설치 사본→실제 입력을 검사한다. 모바일 크기와 동시 터치는 Chrome 에뮬레이션이며 실기기 검사가 아니다. SwiftShader의 시간은 모바일 하드웨어 FPS로 해석하지 않는다. 브라우저/하드웨어·draw calls·삼각형·텍스처·프레임·JS 시간은 tests/mcp/shots/3d/results.json에 남긴다.

## 구름 수리공 작업 재개 경계

게임 ID cloud-mender-20261102, DB cloud-mender-20261102-v1 / state / main과 기존 root version1, cm_best를 유지한다. 기존 coins/tickets/shards, inventory/equipped/gearLevels/acquired, training, completed/unlocked/firstClears/ending/certificates, pity, requests/clears/pending/history, settings/stats/currentRun을 지우지 않는다. RPG는 명시적 버전의 하위 영역으로 추가하고 구 2D 도전과 구분한다. 이 플랫폼 변경과 스타터는 해당 마이그레이션을 실행하지 않는다.

실제 게임 전환 작업은 기존 수정 사본 f57c6135-ab1c-449e-81db-06cb1b8ea0a0를 get_project로 다시 읽은 뒤 진행한다. 20임무+4도전, 장비12종, 기존 보장·획득 이력·영수증, 여러 탭·10회 묶음 롤백과 v1 fixture 보존 검사는 별도 완료 증거가 필요하다. 스타터 4훈련을 그 증거로 보고하지 않는다.
