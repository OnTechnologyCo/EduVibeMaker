# 미니 카트: 드리프트 컵 1.0.0 검증 기록

검증일: 2026-09-26 / 환경: HomePC, Windows, Node v24.14.0, 설치된 Chrome headless + puppeteer-core.
소스: `<repo-root>\titles\mini-kart`
설치: `C:\Users\<user>\AppData\Local\BillionArcade\titles\mini-kart`

## 구현 범위
3개 코스, 차량 3종, 컴퓨터 3대와 3랩 대전/1인 기록 도전, 자동 가속, 선택형 조향 보조, 드리프트·부스터, 코스 복귀, 차량 해금, 기기 내 저장.
Canvas 기반 2D/입체감 연출이며 대규모 3D 엔진, 온라인 대전, 광고, 유료 결제, APK는 포함하지 않는다.

## 확인한 테스트
- `core-results.json`: 8개 검사 그룹. 코스 3 × 차량 3 × 모드 2 = 18회 실제 물리 시뮬레이션 완주.
- 체크포인트 생략, 역주행, 일시정지, 부스터 중복, 저장 스키마, 무작위 입력 36,000스텝, 시간 표시 올림 경계 검증.
- `browser-results.json`: 13개 검사 그룹. CDP 다중 터치, 키보드/마우스, 화면 이동, 결과·보상, 해금·차감, 저장/새로고침, 저장소 차단·손상 데이터 복구.
- 390×844 / 360×640 / 1280×800 / 844×390에서 7개 화면, 총 28개 레이아웃의 document 넘침과 버튼 중심 가림 검사 통과.
- 테스트 중 콘솔/페이지 오류 0, 게임의 외부 네트워크 요청 0. Canvas DPR 2 검증.
- 브라우저 흐름 테스트의 반복 완주는 동일 물리 로직의 테스트용 시간 전진을 사용한다. 실제 프레임 완주 결과는 `production-results.json`으로 구분한다.
- 실제 Android/iOS 단말에서 실행한 결과는 아니다. Chrome 모바일 뷰포트/터치 에뮬레이션이며 기기별 성능을 보장하지 않는다.
- metrics의 meanMs/p95Ms는 JS 프레임 작업 시간이며 실제 화면 FPS나 GPU 전체 비용이 아니다.

## 발견 후 수정한 항목
가로 화면 차고/설정/결과의 하단 버튼 가림, 차고 이벤트 객체의 문구 유입, 시간 표시의 초→분 올림 경계, 커버 캔버스의 확대 흐림.
수정 후 전체 브라우저 및 주행 회귀 테스트를 재실행했다. 최종 이미지와 테스트 결과는 같은 폴더 및 `screenshots/`에 보관한다.

## 권리 검토 범위
외부 게임 코드·이미지·음원·폰트 파일을 반입하지 않았다. 자체 절차 그래픽/합성 음원, 시스템 글꼴, 독립 작성 코드만 사용했다.
`rights-audit.json`은 파일 인벤토리·해시·외부 URL 검사의 결과이지 법률 판단이 아니다. 명칭 상표 검색·특허·배포 법률 및 기존 게임 전체는 별도 검토 대상이다.
상위 `LICENSING_POLICY.md`, 게임 `CREDITS.txt`, `RIGHTS_MANIFEST.json`에 제작 방식·한계를 기록했다.

## 운영 서버 실시간 검증 / 배포 결과
- `production-results.json`: 2026-09-26 운영 서버 18188에서 시간 가속 없이 실제 Chrome 프레임과 키보드로 3랩 완주. 54.68초, 1위, 100코인 지급 확인.
- 일반 접속에서 테스트용 시간 전진 함수 비활성화 확인. 일시정지/재개, 게임 파일 10개 HTTP 200, 포털 카드 등록 및 healthz=ok 확인.
- 운영 테스트의 페이지/콘솔 오류 0, 외부 네트워크 요청 0. 사용자 Chrome 프로필과 실제 저장 데이터에는 접근하지 않았다.
- `deploy.ps1 -Games mini-kart -GamesOnly`로 새 게임만 배포했다. 포털 서버 재시작 및 기존 게임 파일 변경은 하지 않았다.
- 게임 소스와 설치본의 전체 파일 SHA-256 일치 확인. 신규 정책 및 수정한 에이전트/게임 가이드를 설치본에도 복사했다.
- 신규 게임 단독 패키지: `<repo-root>\dist\mini-kart-1.0.0-20260926.zip`.
- 기존 전체 Setup.exe는 재빌드하지 않았다. 다음 빌드에 신규 정책 문서가 포함되도록 소스/설치본 build.ps1의 문서 목록은 수정했다.
- 작업 전 문서 백업: `<repo-root>\_backup\mini-kart-before-20260926-222331`.

## 재현 명령 (소스 루트에서)
```powershell
$env:PORT=18190; node server.js
# 별도 PowerShell에서 실행
node tests/mini-kart/core-test.mjs
node tests/mini-kart/browser-test.mjs
node tests/mini-kart/rights-audit.mjs
node tests/mini-kart/production-test.mjs
```
브라우저 테스트는 커버 이미지를 다시 생성한다. 승인한 변경 후에는 `rights-audit.mjs --refresh`로 제작 기록 해시를 갱신하고 선택 재배포한다. 해시 갱신 자체는 새 자료의 법적 사용 허가를 검증하지 않는다.
