# DEP-02 / DEP-03 수정 및 검증 기록

담당 저장소: OnTechnologyCo/BillionArcade (비공개). 작업 기준: `153d56e68118406a39032898da62d01f4e29ce13`. 확인일: 2026-10-31 KST.

## 상태

| 항목 | 결과 |
| --- | --- |
| DEP-02 | 의존성 수정 및 제한된 자산 회귀 검증 완료. npm audit 5건(High 1, Moderate 4) → 0건. |
| DEP-03 | 소스·빌드 경로 수정, Windows/Linux 실행 파일 재빌드 및 검사 완료. 전체 Setup 재생성·원본 개발 폴더 반영·운영 배포는 미완료. |
| SEC | 이번 요청에 배정된 코드 결함 없음. |
| Android | 현재 저장소 트리에 APK/AAR/Gradle/Android 생산 경로 없음. Android 빌드·테스트를 수행하거나 통과했다고 주장하지 않음. |

## 변경 및 실행 경로

`tools/asset-optimize`는 개발자가 실행하는 로컬 자산 처리 도구다. `optimize.mjs`는 명령행 입력/출력 경로를 사용하고, `build_ih.mjs`는 `../ih3d`의 외부 자료와 출력 인자를 사용한다. 서버의 요청 핸들러 취약점으로 판정하지 않았다. 기존 운영 자산은 덮어쓰지 않았다.

- sharp를 `^0.35.5`로 갱신하고 lockfile에 0.35.5를 기록했다. glTF CLI의 caporal이 요구하는 구형 glob은 해당 의존 경로에만 14.0.3 override를 적용했다. 실제 minimatch는 11.0.3이다. CLI를 다운그레이드하는 `npm audit fix --force`는 사용하지 않았다.
- 기존 최적화 코드와 CLI는 유지했다. Node 테스트는 임시 생성 PNG/SVG/GLB의 정상 변환, 출력 재파싱, 손상 입력 실패, CLI inspect 및 glob 취소 처리를 검사한다. 외부 캐릭터 자료 전체를 재생성한 결과는 아니다.
- `tunnel`과 `tunnel/sdk`의 최소 Go를 1.27.3으로 올렸다. `installer/build-tunnel.ps1`은 GOTOOLCHAIN/GOOS/GOARCH/CGO/GOWORK를 일시 고정하고 SDK·브리지 검사를 수행한다. 호출자의 환경은 성공/실패 시 복원한다.
- `installer/verify-tunnel.ps1`은 실행 파일의 `go version -m`에서 실제 Go 버전, 모듈 경로, Windows/amd64를 검사한다. 메타데이터가 있으면 SHA-256·버전·대상도 대조한다. 새 빌드, 소스 없는 설치본 재패키징, `deploy.ps1`의 터널 복사 전에 적용한다. 검사기는 설치 패키지에도 포함한다.
- 오래된 실행 파일은 메타데이터만 고쳐 재사용할 수 없다. 소스 저장소에서 다시 빌드해야 한다. 새 verifier는 Go 도구가 있어야 실행된다. 패치 버전 정책을 바꿀 때 두 go.mod, 빌드 스크립트, verifier, CI를 함께 갱신한다.
- 기존 CI는 없었다. Windows/Linux에서 자산 검사와 두 Go 모듈의 테스트·symbol scan을 수행하는 워크플로를 추가했다. CI 구성 추가와 원격 실행 성공은 구분해야 한다.

## 실제 검증

| 명령/시험 | Windows amd64 | Linux amd64 |
| --- | --- | --- |
| `npm ci` + `npm audit` (asset-optimize) | 성공, audit 0 | 성공, audit 0 |
| `npm test` (asset-optimize) | 7/7 PASS, SKIP 0 | 7/7 PASS, SKIP 0 |
| `node tests/mcp/integration.cjs` | 81/81 PASS | 81/81 PASS |
| `go test ./...` (tunnel) | PASS | PASS |
| `go test ./...` (tunnel/sdk) | PASS | PASS |
| `govulncheck -scan=symbol ./...` (각 모듈) | 호출 경로 취약점 0 | 호출 경로 취약점 0 |
| `installer/build-tunnel.ps1` | SDK test, bridge test/vet/build 성공 | 해당 없음 |
| `go build -trimpath -buildvcs=false` + `go version -m` | Go 1.27.3 확인 | Go 1.27.3 확인 |
| `tests/tunnel/build.ps1` | 5개 정상/차단 검사 PASS | 해당 없음 |
| 변경 PowerShell 4개 AST 파싱 | PASS | 미실행 |

Windows Node v24.14.0, Linux Node v24.22.1, scanner govulncheck v1.9.0을 사용했다. `internal/securefile`의 `[no test files]`는 테스트 통과 개수로 집계하지 않았다.

Windows 자산 테스트는 최초 실행에서 libvips가 시험 파일 핸들을 보관하여 정리 단계 EBUSY가 발생했다. 시험 전용 sharp 캐시 해제 및 제한된 삭제 재시도를 적용한 뒤 정상 통과했다. 제품 코드의 오류를 숨기거나 검사를 생략한 것이 아니다. Linux scanner 최초 실행은 PATH에 Go가 없어 실패했고, Go 경로를 지정한 후 위 두 모듈 검사를 각각 완료했다.

빌드 검사 5개는 새 바이너리/메타데이터 수용, 잘못된 해시 거부, 실제 Go 1.26.1로 생성한 시험 바이너리 거부, 검증된 소스 없는 설치본 재사용 및 환경 복원, 구형 바이너리 재사용 거부와 기존 출력 보존이다. 운영 서비스에 공격 요청을 보내지 않았다.

## 잔여 경고

govulncheck의 모듈 수준 결과에는 `golang.org/x/crypto/openpgp`의 **GO-2026-5932** 1건이 남는다(수정 버전 N/A). 현재 브리지·SDK는 그 패키지를 import하거나 호출하지 않는다. symbol/package 결과는 0건이며, 모듈 경고까지 0건이라고 표시하지 않는다. 표준 라이브러리 경고를 모듈별로 중복 합산하지 않았다.

## 산출물

- Windows: `C:\Users\Public\Documents\RemoteControlDeploy\arcade-security-20261031\dist\runtime\ArcadeTunnel.exe`
  - Go 1.27.3 / windows/amd64 / CGO=0
  - SHA-256: `7da31ff411679adc9a229001e48755a1510a7d7b4c6e08d14965d3d667d8edaf`
  - 같은 디렉터리에 `tunnel-build.json` 및 `tunnel-licenses` 생성.
- Linux 검증용 `ArcadeTunnel-linux`: Go 1.27.3 / linux/amd64
  - SHA-256: `891eac20d9922af04840246bd66f4cb26f143b4aa19a913fba9cba0081180335`
  - Linux는 호환성 검증용 빌드이며 현재 Windows 설치 패키지에 포함하지 않는다.

## 기존 데이터, 배포 및 미완료 범위

회원·관리자·OAuth·라이선스·터널 키 데이터의 스키마 변경은 없고 데이터 이관도 필요하지 않다. MCP 임시 환경에서 기존 암호, 구형 설정 보존, 토큰 갱신/철회, 게임과 승인 출처 분리를 확인했다. 실제 운영 데이터는 읽거나 변경하지 않았다. 운영 연결, 전체 설치/업데이트 실행, 실제 로그인 UI는 이번 실행에서 확인하지 않았다.

개발 PC `<user>`의 MCP 허용 루트는 `C:\Users\Public\Documents\RemoteControlDeploy`뿐이다. `<repo-root>`를 작업 폴더로 지정한 호출은 거부됐다. 원본 폴더 제한을 우회하지 않고 GitHub 고정 커밋의 필요한 파일만 별도 검증 사본으로 준비했다. PC 원본의 미커밋 변경 유무는 확인하지 못했다.

전체 Setup은 개인 라이선스 빌드 자료와 포함 게임의 검토가 필요하므로 재생성하지 않았다. main 병합, 운영 배포, 릴리스 업로드도 수행하지 않는다. 해당 자료와 원본 폴더에 대한 접근이 가능한 환경에서 변경을 통합한 다음 `installer/build.ps1`로 Setup을 만들고, 패키지 안의 터널 버전 및 기존 설치본 업데이트를 확인해야 DEP-03의 최종 배포 조건이 충족된다. 오래된 실행 파일을 계속 제공하는 기존 배포물은 이 PR만으로 교체되지 않는다.

`BillionArcade-release`는 문서상 별도 루트 이력의 선택 게임 스냅샷이다. 현재 루트·installer 목록에 tunnel 및 build-tunnel.ps1이 없고 해당 파일 조회도 404였다. 본 원본 저장소의 변경을 해당 저장소에 자동 병합하지 않았다. 향후 실제 터널 모듈을 포함시키는 배포 계보가 확인되면 별도로 반영해야 한다.

`tests/runner-v1` 의존성은 변경하지 않았으며 재감사하지 않았다. 외부 `../ih3d` 원본 자료와 기존 게임 전체의 변환·권리 검토도 수행하지 않았다.

## 공급자 근거

- Go 공식 배포 목록: https://go.dev/dl/?mode=json (작업 시점 1.27.3)
- https://pkg.go.dev/vuln/GO-2026-6809 (수정: 1.26.10 / 1.27.3)
- https://sharp.pixelplumbing.com/changelog/v0.35.5/
- https://github.com/advisories/GHSA-wq5f-xc86-pv6w
- https://github.com/advisories/GHSA-3g3m-2fjr-6pw4
- https://github.com/advisories/GHSA-g3hv-75wg-m249
- https://pkg.go.dev/vuln/GO-2026-5932
