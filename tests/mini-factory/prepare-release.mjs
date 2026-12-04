import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const testDir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(testDir,'../..'),gameDir=path.join(root,'titles/mini-factory');
const expected=['CREDITS.txt','cover.svg','engine.mjs','game.json','game.mjs','index.html','style.css'];
const engineReport=JSON.parse(execFileSync(process.execPath,[path.join(testDir,'engine-test.mjs')],{encoding:'utf8'}));
fs.writeFileSync(path.join(testDir,'engine-report.json'),JSON.stringify(engineReport,null,2));
const e2e=JSON.parse(fs.readFileSync(path.join(testDir,'e2e-report.json'),'utf8'));
const finalQA=JSON.parse(fs.readFileSync(path.join(testDir,'final-qa-report.json'),'utf8'));
assert.ok(engineReport.ok&&e2e.ok&&finalQA.ok);assert.equal(e2e.errors.length,0);assert.equal(e2e.external.length,0);
assert.deepEqual(fs.readdirSync(gameDir).filter(n=>n!=='RIGHTS_MANIFEST.json').sort(),expected.sort());
for(const f of ['engine.mjs','game.mjs'])execFileSync(process.execPath,['--check',path.join(gameDir,f)]);
const metaPath=path.join(gameDir,'game.json'),meta=JSON.parse(fs.readFileSync(metaPath,'utf8'));meta.hidden=false;
fs.writeFileSync(metaPath,JSON.stringify(meta,null,2)+'\n');
const methods={
 'CREDITS.txt':'이 게임의 제작 방식, 외부 자료 반입 여부와 검토 한계를 직접 서술',
 'cover.svg':'코드로 기계·컨베이어·공장 바닥을 새로 그린 SVG',
 'engine.mjs':'고정 시간 간격 생산·이동·주문·해금·저장 검증 로직을 독립 작성',
 'game.json':'억만 아케이드 규격의 신규 게임 메타데이터 직접 작성',
 'game.mjs':'조작·Canvas 도형·Web Audio 합성 효과음·저장 및 UI를 독립 작성',
 'index.html':'게임의 한국어 화면 구조와 문구 직접 작성',
 'style.css':'게임 UI 및 반응형 스타일을 독립 작성'
};
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const manifest={
 schemaVersion:1,gameId:'mini-factory',version:'1.0.0',reviewedAt:new Date().toISOString(),
 reviewScope:'신규 mini-factory 배포 파일의 제작 이력, 파일 목록, 외부 자료 반입 및 런타임 요청 여부',
 aiAssisted:true,externalAssetsIncluded:false,thirdPartyRuntimeDependencies:[],
 ownershipNote:'공개 라이선스를 임의 부여하지 않음. AI 보조 결과물의 배타적 소유권 또는 저작권 성립을 단정하지 않음.',
 limits:['기존 게임 전체의 권리 상태는 이번 검토에 포함하지 않음','전 세계 상표·특허·유사성 및 서비스 법률 요건의 검증은 포함하지 않음','법적 무침해 보증이 아님'],
 references:[{url:'https://shapez.io/',purpose:'제작 전 장르 소개 확인',materialCopied:false}],
 files:expected.map(file=>({path:file,sha256:sha(fs.readFileSync(path.join(gameDir,file))),bytes:fs.statSync(path.join(gameDir,file)).size,
  provenance:'이 프로젝트 요청에 따른 AI 보조 독립 작성',method:methods[file],aiAssisted:true,externalOriginalUsed:false,thirdPartyLicense:null}))
};
fs.writeFileSync(path.join(gameDir,'RIGHTS_MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');
const perf=finalQA.fullFactoryPerformance;
const report=`# 미니 팩토리 1.0.0 검증 기록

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
- HomePC headless Chrome, 기계/컨베이어 ${perf.objects}개, 프레임당 JS 평균 ${perf.averageMs.toFixed(3)}ms, 최대 ${perf.maxMs.toFixed(3)}ms, 측정 ${perf.frames}프레임.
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
`;
fs.writeFileSync(path.join(testDir,'VERIFICATION.md'),report);
console.log(JSON.stringify({ready:true,files:manifest.files.length+1,bytes:fs.readdirSync(gameDir).reduce((s,f)=>s+fs.statSync(path.join(gameDir,f)).size,0),performance:perf},null,2));
