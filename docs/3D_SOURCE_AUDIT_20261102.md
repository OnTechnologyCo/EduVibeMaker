# 기존 3D 구조·권리 조사 및 2.2 검증 기록

2026-11-02 KST. 조사 기준: HomePC 소스 191732136becc8b7b00a3c8f473a8808a1141d13, GitHub main 8fda27f13511cde4c5e610be41450c8571f6044d. main의 보안/빌드 수정을 3D 작업 브랜치에 병합하여 과거 로컬 사본으로 보안 수정을 되돌리지 않았다.

## 실측 구조

| 대상 | 소스에서 확인한 사실 | 재사용 판단 |
|---|---|---|
| 시티러너 | three.js r170, GLTFLoader, meshoptimizer 0.18, 로컬 lib/models/runner.glb | 엔진 MIT/원본 모델·애니메이션 CC0/프로젝트 의상 수정의 권리를 구분 |
| 시티러너 모델 | 748416바이트, SHA256 7867fc7b87c3d9bd72aab484db6b4bea1e17868d9cd771a04cb376f587d597f2 | 이 특정 파일과 기존 출처 기록을 검토. 다른 설치 자산은 자동 승인하지 않음 |
| 모델 구조 | 노드75, 메시8, 스킨8, 각 스킨65관절, 정점10607, 삼각형17773 | 실제 리깅 모델. 상자 조립 캐릭터가 아님 |
| 기존 클립 | idle/run/jumpStart/jumpLoop/jumpLand/roll/hit/knock/death/slide | 공격 클립 없음. 기존에 있다고 주장하지 않음 |
| 기존 확장 | EXT_meshopt_compression, EXT_texture_webp, KHR_mesh_quantization | 서버 자식 검사에서 실제 meshopt·WebP를 디코딩하고, 브라우저에 해당 로컬 디코더를 포함 |
| 기존 텍스처 | WebP 6개: 512² 두 개,128² 한 개,1024² 세 개 | 96MiB 해제 예산 안에서 실제 픽셀 디코딩 검사 |
| 미니 카트 3D | Three.js r170, car3d.mjs의 게임용 곡면/부품 메시, world3d.mjs의 환경 | 외부 리깅 GLB 캐릭터 공급원으로 간주하지 않음. 차량/트랙 디자인·게임 코드는 스타터에 복사하지 않음 |

Quaternius Universal Base Characters와 Universal Animation Library의 공식 개별 배포 페이지에서 CC0·상업 프로젝트 허용 표시를 확인했다. Universal Animation Library 2는 기존 파일의 개별 출처 기록을 보존했다. 기존 가공본과 원본 다운로드의 바이트 대응까지 새로 재취득하여 재현한 검토는 아니다. 원문 고지와 기존 변환 기록·정확한 입력 파일 해시를 유지하며 검토 한계를 기록한다.

- https://quaternius.com/packs/universalbasecharacters.html
- https://quaternius.com/packs/universalanimationlibrary.html
- https://quaternius.itch.io/universal-animation-library-2
- https://github.com/mrdoob/three.js/tree/r170
- https://github.com/zeux/meshoptimizer/tree/v0.18
- https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html

스타터 파생 GLB는 기존 메시·10클립을 보존하고 tools/models/build-starter-hero.mjs로 독립 작성한 공격 포즈 시퀀스를 추가했다. 실제 11클립이며 attack을 런타임 이름만 바꾼 다른 클립으로 가장하지 않는다. 결과 SHA256 48c0618db9b11187c9e719bc7888dd8fca24be04ce518a114cac677137ce0460. 원본 CC0와 기존 프로젝트 의상/새 클립의 소유자 권리를 구분하며 소유자 추가물을 공개 CC0/MIT로 재허락하지 않는다.

## 완료 증거

- tests/mcp/integration.cjs: OAuth/PKCE/인증 분리/기존 등록·수정 회귀 89개 통과.
- tests/mcp/assets.cjs: 기존 PNG/JPEG/WebP 분할 업로드 회귀 28개 통과.
- tests/mcp/models.cjs: 실제 리깅 GLB, 중단/재시작/재전송/청크 충돌/해시/권리/만료/취소/revision/손상/참조/예산 거부 및 preview→ZIP→격리 설치 사본 해시 34개 통과.
- tests/mcp/models-browser.cjs: 실제 OAuth→키트→GLB 업로드→미리보기→ZIP→격리 설치 사본과 실제 입력·전투·저장·복구 36개 통과. 키보드 이동, 실제 attack/roll/hit/death 재생, 동시 터치, 방패 앞뒤, 보호 대상, 장치 순서, 보스 결과, 보상 재전송·여러 탭·저장 롤백·체크포인트·언어 유지·컨텍스트 손실 안내를 확인.
- tests/mcp/starter-logic.cjs: 실제 입력 비용/중복·쿨다운·무적 경계/방패·공격 각도/서로 다른 지급 식별자 10개 통과.
- tests/mcp/preview-home.cjs: 신뢰 호스트의 고정 홈 링크, 자식 팝업/저장 차단, 잘못된 토큰 거부, opener 없음 확인.
- 페이지/콘솔 오류0, 외부 엔진/모델/CDN 요청0. opaque preview에서 저장 차단 유지. 내장 텍스처의 blob fetch와 고정 WASM 디코더만 CSP에 추가했다. 모델 텍스처 실패를 로딩 성공으로 표시하지 않도록 검사한다.
- 재시작 시 누적되던 clone 스켈레톤 bone texture와 임시 telegraph를 해제했다. 재시작 반복 후 renderer texture count가38로 유지됨을 확인했다. 비동기 메뉴 복귀가 새 게임 시작을 덮는 경합도 수정했다.

브라우저: Windows Chrome/156.0.8078.76, ANGLE Vulkan SwiftShader Device(Subzero), 낮음 품질. 모바일은 브라우저 터치 에뮬레이션이며 실기기 검사나 휴대폰 FPS가 아니다.

| 화면 | draw calls | 삼각형 | texture count | 프레임 ms | JS p95 ms |
|---|---:|---:|---:|---:|---:|
|390×844|38|72616|38|76.88|3.30|
|360×640|42|72664|38|66.49|3.10|
|844×390|48|72736|38|74.63|2.80|
|1280×800|48|72736|38|131.48|3.20|

추정 모델 해제 버퍼+RGBA mip 텍스처 약20.47MB. 이는 프로세스 RSS나 정확한 GPU 메모리가 아니다. 동시에 렌더하는 적은 최대4, 파티클40으로 제한한다. 숫자는 본 훈련의 대표 전투이며 복잡한 완성 게임의 최악 성능을 보증하지 않는다. 원본 측정 JSON/화면은 tests/mcp/shots/3d/에 생성된다. 키트 썸네일도 해당 실제 화면의 캡처다.

## 남은 별도 단계

이 변경은 GLB 개발 경로와 참조 스타터를 완성한다. 구름 수리공의 기존 운영 게임/DB는 수정하지 않았다. 20임무+엔딩4도전, 장비12종, 기존 v1 저장 이관·뽑기 영수증/천장/획득 이력·10회 묶음 롤백과 본편 등록은 완료하지 않았으며 스타터 검사로 대체하지 않는다. .gltf/.bin 묶음·Draco·KTX2는 미지원으로 명시한다. 물리 휴대폰·하드웨어 GPU 측정과 완성 게임의 최악 부하 검사는 남아 있다.

재개: 기존 수정 사본 f57c6135-ab1c-449e-81db-06cb1b8ea0a0를 get_project로 확인한 뒤 MCP_3D.md의 공식 리소스 복사/모델 반입 절차를 사용한다. 본편 업데이트는 별도의 실제 캠페인·저장 fixture 검사를 거쳐 최신 revision으로 제출하고 installed 및 실제 화면을 확인해야 한다.
