# 외부 제작 에이전트의 자료·데이터 예제

## 조사 기록 (DEVELOPMENT.md)

```json
{"automation":"수동 수정 또는 예약명","production_date_kst":"2026-10-27","phase":"research","next_action":"대표 캐릭터 생성","research":[{"url":"공식 확인 URL","checked_at":"2026-10-27","kind":"idea-reference","observed":"실제로 본 화면과 조작","principle":"즉시 피드백","implementation":"js/input.mjs","verification":"탭 후 프레임 관찰"}]}
```

kind는 idea-reference(아이디어 참고), reused-file(게임에 실제 재사용), generation-reference(생성 입력 참조)로 구분한다. 업로드 이미지는 asset_id/role/path/sha256/tool/prompt_record/source/terms/notices를 기록한다. 비밀번호·토큰·만료 서명 URL은 넣지 않는다. list_projects의 query는 game_id/title/DEVELOPMENT.md 검색이며 offset/limit으로 페이지 이동한다. 별도 진행 메타데이터 API는 추가하지 않았다. 등록 후 installed는 get_project로 읽고 상태 기록만을 위해 게임 revision을 올리지 않는다.

## 스프라이트

```json
{"image":"assets/hero.png","frames":[{"x":0,"y":0,"w":128,"h":128,"pivot":[0.5,1],"duration_ms":140}],"animations":{"idle":[0]}}
```

```js
const image = new Image(); image.src = atlas.image; await image.decode();
for (const f of atlas.frames) {
  if (f.x < 0 || f.y < 0 || f.w <= 0 || f.h <= 0 ||
      f.x + f.w > image.naturalWidth || f.y + f.h > image.naturalHeight || f.duration_ms <= 0)
    throw new Error('SPRITE_FRAME_OUT_OF_BOUNDS');
}
for (const sequence of Object.values(atlas.animations))
  if (sequence.some(i => !Number.isInteger(i) || !atlas.frames[i])) throw new Error('SPRITE_FRAME_MISSING');
// 프레임 표시/이동은 drawImage로 한다. 직접 캐릭터를 그리는 대체가 아니다.
```

배경, 투명 캐릭터, 아이콘, 발동/피격 효과, 장비, 스프라이트 시트, 800×480 썸네일 모두 같은 래스터 반입 경로를 사용한다. 썸네일은 assets/cover.png에 두고 HTML/메타데이터에서 상대 참조한다.

## 캠페인·경제 무결성

```js
const chapterRules = ['route', 'wind', 'switch', 'combined'];
const campaign = chapterRules.map((rule, chapter) => ({
  id: `ch${chapter+1}`, rule,
  missions: Array.from({length:5}, (_, i) => ({id:`c${chapter+1}s${i+1}`, rule,
    goal: '게임별 실제 목표를 작성', guaranteedCoins:20, firstTickets:i===4?3:1,
    randomPool:'clear', unlock:i===4?`ch${chapter+2}`:null}))
}));
const rates={common:0.60,rare:0.30,epic:0.09,legendary:0.01};
const tickets=3+campaign.flatMap(c=>c.missions).reduce((n,m)=>n+m.firstTickets,0); // 31
if (Math.abs(Object.values(rates).reduce((a,b)=>a+b,0)-1)>1e-9 || tickets<30) throw Error('ECONOMY_INVALID');
const ids=campaign.flatMap(c=>c.missions.map(m=>m.id));
if(new Set(ids).size!==ids.length) throw Error('DUPLICATE_STAGE_ID');
// 아이템/장착/스킬/지역 ID 참조, 각 등급의 해금된 풀, 확정 필수 능력 경로도 검사한다.
// 이 배열은 분량/재미/달성 가능성 검증이 아니다. 목표·맵·적·선택은 실제 규칙으로 작성/플레이한다.
```

장비 스탯과 표시 수치는 동일 데이터에서 계산한다. 한영 문구는 `{ko:{start:'시작'},en:{start:'Start'}}`처럼 키를 공유하고 모든 언어의 키 집합을 비교한다. 시스템 글꼴을 사용하며 합성 WebAudio는 사용자 pointerdown/click 뒤 AudioContext.resume()하고 소리 설정을 확인한다.

## 원자적 저장

`docs/examples/reward-store.mjs`는 readwrite 트랜잭션 안에서 최신 상태·request_id 확인·경제 변경을 처리하고 oncomplete 뒤 UI에 결과를 준다. 게임별 DB 이름을 사용한다. 뽑기 비용·순차 10회 결과·천장·획득 이력·중복 조각은 같은 mutate 안에서 계산한다. 클리어 키는 run_id+stage_id, 최초 추가 보상 키는 stage_id이며 새 정상 도전은 새 run_id를 발급한다. 요청 이력을 무작정 지우면 중복 지급 방지가 깨진다. 최대 저장 크기/장기 압축 정책은 각 게임에서 설계해야 한다.

미리보기 저장 불가는 메모리 폴백으로 성공 처리하지 않는다. 터널 주소 변경은 origin 변경이므로 저장이 자동 공유되지 않는다. 기기 간 동기화/내보내기·가져오기는 별도 범위다.


## 3D 작업 순서 (MCP 2.2)

`status → game/rights/assets/examples 가이드 → inspect_game 및 3d_resources list/read → 기존 update 작업 조회/재사용 → 키트 리소스 복사 또는 정식 GLB 반입 → 대표 이동/전투/저장/보상 → 전체 캠페인 → 실제 브라우저 → 최신 revision validate/publish → installed와 실제 화면` 순서다. 구체적 JSON은 MCP_3D.md에 있다. 지오메트리 환경과 실제 리깅 캐릭터를 구분한다. 스타터의 4개 훈련은 구름 수리공의 4장×5임무/엔딩4도전 완료 증거가 아니다.
