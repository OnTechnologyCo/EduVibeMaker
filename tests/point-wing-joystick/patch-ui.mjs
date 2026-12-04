import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const root='<repo-root>/titles/point-wing/';
async function patch(file,pairs){let s=await fs.readFile(root+file,'utf8');for(const [from,to,count=1] of pairs){assert.equal(s.split(from).length-1,count,file+' missing/ambiguous: '+from);s=s.split(from).join(to);}await fs.writeFile(root+file,s);}
await patch('app.mjs',[
 ["import {Controls} from './input.mjs';","import {Controls} from './input.mjs?v=1.0.1';"],
 ["function showDialog(title,body,kind){closeDialog();","function showDialog(title,body,kind){controls.reset();closeDialog();"],
 ["function menu(){if(engine&&engine.phase!=='ended'){engine.pause();save();}countdown=0;transitionAt=0;controls.reset();","function menu(){controls.reset();if(engine&&engine.phase!=='ended'){engine.pause();save();}countdown=0;transitionAt=0;"],
 ["if(e.type==='bossDown'&&engine.phase==='upgrade'){save();","if(e.type==='bossDown'&&engine.phase==='upgrade'){controls.reset();save();"],
 ['<b>포인트 이동</b><span>마우스로 원하는 위치를 클릭하세요.<br>누른 채 드래그하면 연속으로 따라갑니다.</span><b>모바일</b><span>터치하거나 손가락을 드래그하세요.<br>기체는 손가락보다 조금 위에 위치합니다.</span>','<b>터치 조이스틱</b><span>처음 누른 곳이 조이스틱 중심이 됩니다.<br>기체는 손가락 위치로 이동하지 않습니다.</span><b>방향과 속도</b><span>누른 채 원하는 방향으로 살짝 밀면 기체가 그 방향으로 움직입니다. 더 밀면 빨라지고, 손을 떼거나 중심으로 돌아오면 멈춥니다.</span><b>편한 위치</b><span>기체를 가리지 않는 아래쪽이나 옆 여백을 누르세요. 손을 뗀 뒤 다시 누르면 그곳에 새 조이스틱이 생깁니다. 마우스 드래그도 동일합니다.</span>'],
 ['포인트 윙 · 스톰 에이스 v1.0.0','포인트 윙 · 스톰 에이스 v1.0.1']
]);
await patch('index.html',[
 ['작전 버전 1.0.0','작전 버전 1.0.1'],['원클릭 비행 · 자동 사격','터치 조이스틱 · 자동 사격'],['<span>포인트 이동</span>','<span>터치 조이스틱</span>'],
 ['비행 전투 화면. 클릭·드래그로 이동, 자동 사격. 방향키도 지원합니다.','비행 전투 화면. 누른 곳을 중심으로 조이스틱 조작, 손을 떼면 정지. 자동 사격과 방향키 지원.'],
 ['클릭한 곳으로 비행합니다.<br>사격은 자동으로 계속됩니다.','누른 곳이 조이스틱 중심입니다.<br>원하는 방향으로 밀어 조종하세요.'],
 ['클릭·드래그 이동 / WASD·방향키 이동','누른 곳이 조이스틱 / 손 떼면 정지 / WASD·방향키 이동'],
 ['href="./style.css"','href="./style.css?v=1.0.1"'],["import('./app.mjs')","import('./app.mjs?v=1.0.1')"]
]);
const meta=JSON.parse(await fs.readFile(root+'game.json','utf8'));assert.equal(meta.version,'1.0.0');meta.version='1.0.1';meta.description='누른 곳이 조이스틱! 자동 사격·유도미사일·노바 폭발로 돌파하는 2D 슈팅.';await fs.writeFile(root+'game.json',JSON.stringify(meta,null,2)+'\n');
await patch('CREDITS.txt',[['포인트 윙 · 스톰 에이스 v1.0.0','포인트 윙 · 스톰 에이스 v1.0.1']]);
await fs.appendFile(root+'CREDITS.txt','\n1.0.1 조작 개선\n- 클릭 지점 추적 대신 눌렀을 때의 위치를 중심으로 하는 상대 조이스틱을 독립 작성했습니다.\n- 방향·기울기 기반 속도, 중립 영역, 손 떼기/취소/화면 회전 시 정지, 반투명 조작 표시를 추가했습니다.\n- 기존 저장 형식, 기체, 전투 규칙, 이미지 및 합성 오디오를 유지합니다.\n');
console.log('JOYSTICK UI PATCH PASS');
