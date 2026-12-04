import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const game='<repo-root>/titles/point-wing/';
for(const [file,count] of [['app.mjs',2],['index.html',3]]){const s=await fs.readFile(game+file,'utf8');assert.equal(s.split('1.0.1').length-1,count,file);await fs.writeFile(game+file,s.replaceAll('1.0.1','1.0.2'));}
const meta=JSON.parse(await fs.readFile(game+'game.json','utf8'));assert.equal(meta.version,'1.0.1');meta.version='1.0.2';meta.hidden=true;await fs.writeFile(game+'game.json',JSON.stringify(meta,null,2)+'\n');
let credits=await fs.readFile(game+'CREDITS.txt','utf8');assert.ok(credits.startsWith('포인트 윙 · 스톰 에이스 v1.0.1'));credits=credits.replace('포인트 윙 · 스톰 에이스 v1.0.1','포인트 윙 · 스톰 에이스 v1.0.2');credits+='\n1.0.2 이동 속도 조정\n- 조이스틱과 키보드 기체 이동 속도를 기존의 50%로 낮췄습니다.\n- 손가락 기울기에 따른 비례 속도, 기체별 상대 속도, 손을 떼면 즉시 정지하는 동작을 유지합니다.\n- 입력 계층에서만 배율을 적용하므로 기존 저장 형식, 적 탄속, 사격 속도, 전투 효과는 변경하지 않습니다.\n- AI 보조로 기존 프로젝트 코드를 수정했으며 외부 자료를 반입하지 않았습니다.\n';await fs.writeFile(game+'CREDITS.txt',credits);
console.log('VERSION 1.0.2: input-only speed reduction; development hidden until verified');
