# 미니 팩토리 1.0.0 검증 기록

작성일: 2026-09-27
게임 ID: mini-factory / 카테고리: 전략 / 저장 접두사: mf_

## 구현
- 채굴기·제련기·프레스·조립기·출하장 5종과 컨베이어, 기계 회수, 상태 확인.
- 철광석 → 철판 → 기어 → 로봇의 실제 생산·운반·출하, 정체와 재개, 건설비 전액 환급.
- 주문 20개, 단계별 기계 해금, 8×6 → 8×8 → 8×10 작업장 확장, 속도 연구 2회.
- 자유 건설 별도 저장, 자동 저장, 손상 데이터 백업, 저장소 접근 실패 처리.
- 터치·드래그·마우스·키보드, 일시정지·자동 일시정지, 효과음 설정.
- 게임 자체의 시간 제한 실패는 없으며 완료 시간으로 별을 부여한다.

## 검증 결과
- engine-test.mjs: 실제 설치·생산 API만으로 주문 20개 모두 완료, 무작위 배치 1,000개 통과.
- 경계·광맥·해금·전액 환급·제품 충돌·정체 후 재개·업그레이드·손상 상태 검증 통과.
- e2e.mjs: 390×844 / 360×640 / 1280×800 / 844×390에서 시작·플레이·설정·결과·도움말·주문·일시정지·자유 건설 검사 통과.
- 실제 CDP 터치 드래그, 터치 설치, 마우스 회수, 키보드 회전, 새로고침 유지, 자동 일시정지 통과.
- final-qa.mjs: 마지막 20번째 주문·전체 완료·완료 기록 재진입·초기화 확인 취소/확정·환급 통과.
- pageerror 및 console error 0개, 외부 런타임 요청 0건, 문법/JSON 검증 통과.
- 시작·플레이·결과·설정 화면과 최대 작업장, 360px 썸네일을 직접 확인했다.
- 초기 썸네일 전송 시 SVG가 잘못 인코딩된 문제를 수정하고 이미지 로딩 검사를 추가했다.

## 성능과 한계
- HomePC headless Chrome, 기계/컨베이어 80개, 프레임당 JS 평균 1.838ms, 최대 4.300ms, 측정 86프레임.
- 파티클 상한 32개, 캔버스 DPR 상한 2, 시뮬레이션 20Hz. 2D Canvas이므로 3D 드로우콜/삼각형 수는 해당 없음.
- 위 수치는 짧은 데스크톱 측정이며 GPU 전체 렌더링 시간이나 실제 휴대폰 60fps 보증이 아니다. 실물 Android/iOS 장기 테스트는 미실시.
- 창을 떠나면 정지하는 전략 게임으로 오프라인 생산 보상은 제공하지 않는다.
- 저장은 브라우저/기기별 localStorage이며 기기 간 동기화는 제공하지 않는다.
- 새 게임만 권리 기록을 작성했으며 기존 게임 전체의 법률·라이선스 검증을 의미하지 않는다.

## 실행과 결과 파일
- node tests/mini-factory/engine-test.mjs
- node tests/mini-factory/e2e.mjs
- node tests/mini-factory/final-qa.mjs
- 기본 테스트 URL: http://127.0.0.1:18190/mini-factory/
- 결과: engine-report.json, e2e-report.json, final-qa-report.json
- 화면: screenshots/ 아래 PNG. 주요 파일: final-menu.png, 390x844-play.png, 390x844-result.png, 360x640-settings.png, final-mission20.png, final-full-mobile.png, final-full-desktop.png, final-cover-360.png

## 선택 배포
- deploy.ps1 -Games mini-factory -GamesOnly -DryRun 확인 후 같은 명령에서 -DryRun 제거.
- 설치본의 서버·트레이 재시작 불필요. 배포 후 목록 카드·게임 진입·파일 해시 일치를 확인한다.
- 다른 PC에 옮길 때 dist/mini-factory-1.0.0-20260927.zip을 대상 PC import 폴더에 넣는다.

## 설치본 확인 완료
- mini-factory만 선택 배포 완료. 포털 및 기존 게임 변경 없음.
- 설치본 /api/games에서 총 15개 게임, 전략 카테고리의 미니 팩토리 등록 확인.
- 실제 메인 카드와 썸네일 표시 → 카드 클릭 → 게임 진입 → 첫 주문 완료 확인.
- 소스·권리 manifest·설치본의 파일 8개 SHA-256 일치 확인.
- 추가 패키지: dist/mini-factory-1.0.0-20260927.zip (27,219바이트).
- 위 확인은 HomePC의 127.0.0.1:18188에서 수행. 외부 인터넷 경로의 접속 여부는 별도 확인하지 않음.
- 상세 결과: deployment-report.json, screenshots/deployed-hub.png, screenshots/deployed-result.png.
