# Gemini 원격 설정 도구 검증 기록

2026-11-17, 억만 아케이드 `<repo-root>`, `OnTechnologyCo/BillionArcade` main. 작업 전 소스 커밋은 `7eb73a7`, 설치본은 `2026.11.16.2316`이었다. 미커밋 변경은 없었다. 대상은 Gemini 웹 Custom MCP이며 PhonePilot 파일은 요청 명세로만 읽었다.

## 변경과 권한

기존 14개 게임 도구에 `arcade_get_gemini_settings`, `arcade_set_gemini_settings`를 더해 총 16개를 노출한다. MCP 버전은 2.3.0이다. 단일 소유자의 관리자 OAuth `arcade:manage` 권한이 필요하며 서버 ID를 대조한다. 저장 도구의 readOnlyHint는 항상 false이다. UI·MCP가 동일한 파일 잠금/원자 저장 함수를 사용한다. 설정 맵·revision·요청 영수증을 한 번에 저장하고, 오래된 UI는 충돌을 알린다. 다른 사용자의 권한 모델을 새로 만든 것이 아니며 기존 프로젝트 공유·업로드 client 소유권·OAuth 정책을 유지한다.

## 실행한 소스 검사

Node.js 24.14.0/Windows, 가상 관리자와 임시 HTTP 서버에서 실행했다. 실제 Google로 요청을 보내거나 운영 인증정보를 테스트에 복사하지 않았다.

| 명령 | 확인 결과 |
|---|---|
| `node --test tests/mcp/gemini-settings-tools.cjs` | 9건 통과. 인증된 목록/실제 호출, UI와 일치, patch·선택/전체 복원, 보호 도구, 입력/크기/개수 검증, 잘못된 대상, 중복/충돌, 재시작, 영수증 소유권, scope/만료/해제/사용 중지, 실패/잠금, 별도 Node 프로세스 동시 저장, 기록 한도 |
| `node --test tests/mcp/gemini-settings.cjs tests/mcp/gemini-oauth.cjs` | 23건 통과. 기존 OAuth 13건과 메타데이터/UI API 10건, 카탈로그 보존·Google 범위 격리·기존 쓰기/업로드/등록 확인 유지 |
| `node --test tests/mcp/gemini-settings-browser.cjs` | 실제 Chrome 1건 통과. 저장·취소·복원·실패, 원격 변경 후 UI 충돌/최신값 읽기, 실제 저장 응답 유실 후 동일 ID 재시도, 보호된 선택란, 한영 번역·선택 유지 |
| `node tests/mcp/integration.cjs` | 93개 확인 통과. 새 두 도구의 미인증 실행 거부 포함 |
| `node tests/mcp/oauth-browser.cjs` | 브라우저 OAuth 9개 확인 통과 |

Chrome 360/390/1280px에서 가로 넘침과 page error가 없었다. 설정 영역 스크린샷으로 기본값·적용값·보호 안내·버튼 배치를 검토했다. 저장 응답 유실 테스트는 실제 HTTP 저장을 완료한 뒤 브라우저 fetch 응답만 유실시키며, 재시도 후 revision이 다시 증가하지 않는지 확인했다. 별도 Node 프로세스 두 개가 24개 변경을 저장한 후 두 도구의 false 값과 영수증 24개가 모두 보존됐다.

## 배포 검증의 구분

설치 파일은 공식 `installer/build.ps1`, 설치본 반영은 `deploy.ps1 -PortalOnly -PortalPaths ...`를 사용한다. 빌드 시 기존 제품/설치 identity, 라이선스 검증 체계를 유지한다. 기존 설치 파일은 Authenticode 미서명이다. 기본 게임 3종과 기존 라이브러리 고지를 유지하며 새로운 게임·외부 의존성을 추가하지 않았다. 개인 data/config/license.key·토큰·서명키는 패키지에서 제외한다.

이 문서는 소스 검사 기록이다. 해당 커밋의 실제 빌드 버전·SHA-256·payload/소스 해시 비교·업로드된 자산·운영 설치본 확인은 [GitHub 릴리스](https://github.com/OnTechnologyCo/BillionArcade/releases)의 릴리스 노트와 첨부 `release-verification-<version>.json`에 기록한다. GitHub CI는 해당 커밋의 완료 결과로 별도 판정한다.

## 미검증 범위

실제 Gemini 계정에서 새 도구 노출, Sync schema 반영, Always allow 저장·재접속 후 유지, 실제 호출·예약 실행은 미검증이다. 설치 파일 압축 해제/운영 소스 배포와 전체 Setup GUI 실행은 구분한다. 권리 기록/해시 검사는 전 세계 법적 권리 정리의 보증이 아니다. 사용자는 실제 대상의 `arcade_status`를 확인하고 [설정 안내](GEMINI_READONLY_HINTS.md)의 첫 동기화 → 저장 → 두 번째 동기화 → 앱 작업 권한 확인 절차를 따른다.
