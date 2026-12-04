import fs from 'node:fs';
import path from 'node:path';
const root='<repo-root>/titles/mini-kart';
function edit(name,callback){const file=path.join(root,name),old=fs.readFileSync(file,'utf8');fs.writeFileSync(file,callback(old),'utf8');}
function replace(src,old,part){if(!src.includes(old))throw Error('Patch anchor not found: '+old.slice(0,70));return src.replace(old,part);}
edit('core.mjs',s=>{
 s=replace(s,"name:'초록빛 순환로',tag:'잔디와 연못 사이 · 입문'","name:'선셋 코스트',tag:'석양의 해안 순환로 · 입문'");
 s=replace(s,"name:'모래빛 굽이길',tag:'긴 직선과 S자 코너 · 보통'","name:'레드락 캐니언',tag:'붉은 협곡과 S자 코너 · 보통'");
 s=replace(s,"name:'별빛 부두길',tag:'밤의 항구와 연속 코너 · 도전'","name:'미드나이트 포트',tag:'네온 항구의 연속 코너 · 도전'");
 s=replace(s,"if(c.drifting)max*=.96;","if(c.drifting)max*=.96;\n  if(c.id===0&&input.brake)max*=.22;");
 s=replace(s,"if(c.drifting){c.driftTime+=dt;",`// 3D 가드레일 안쪽에서 차체 반폭을 고려해 밀어낸다.
  const wall=tr.nearest(c.x,c.y),limit=tr.width*.73-10;
  if(wall.distance>limit&&wall.distance<tr.width*2){const ratio=limit/wall.distance;c.x=wall.x+(c.x-wall.x)*ratio;c.y=wall.y+(c.y-wall.y)*ratio;
    if(c.id===0&&this.collisionCooldown<=0){c.speed*=.72;c.collisions++;this.collisionCooldown=.35;this.event('bump');}}
  if(c.drifting){c.driftTime+=dt;`);
 s=replace(s,"sound:true,assist:true,records:{}","sound:true,assist:true,quality:'auto',camera:'chase',records:{}");
 s=replace(s,' return s;\n}'," s.quality=['auto','high','medium','low'].includes(value.quality)?value.quality:'auto';\n s.camera=['chase','close','hood'].includes(value.camera)?value.camera:'chase';\n return s;\n}");return s;
});
edit('game.mjs',s=>{
 s=replace(s,"const renderer=new Renderer($('world'));","const renderer=new Renderer($('world'));\nrenderer.setQuality(save.quality);renderer.setCamera(save.camera);");
 s=replace(s,"return {steer:clamp(steer,-1,1),drift,boost};","return {steer:clamp(steer,-1,1),drift,boost,brake:keys.has('ArrowDown')||keys.has('KeyS')||[...pointers.values()].includes('brake')};");
 s=s.replaceAll("['leftBtn','rightBtn','driftBtn','boostBtn']","['leftBtn','rightBtn','brakeBtn','driftBtn','boostBtn']");
 s=replace(s,'작은 트랙, 짜릿한 추월','<span class="edition">3D EDITION</span> 정교한 주행, 짜릿한 추월');
 s=replace(s,'<h1>미니 카트<br><em>드리프트 컵</em></h1>','<h1>미니 카트 <span class="title3d">3D</span><br><em>드리프트 컵</em></h1>');
 s=replace(s,'좌우 조향 + 드리프트로 충전 → 부스터로 추월','좌우 조향 · S 브레이크 · Shift 드리프트 · Space 부스터');
 s=replace(s,'<button id="creditsBtn" class="secondary">',`<label class="setting-row"><span>그래픽 품질<small>자동: 프레임이 느리면 단계적으로 낮춥니다.</small></span><select id="qualitySelect" aria-label="그래픽 품질"><option value="auto">자동</option><option value="high">높음</option><option value="medium">중간</option><option value="low">낮음</option></select></label><label class="setting-row"><span>카메라<small>주행 중 C 키로도 바꿀 수 있습니다.</small></span><select id="cameraSelect" aria-label="카메라"><option value="chase">추적</option><option value="close">근접</option><option value="hood">보닛</option></select></label><button id="creditsBtn" class="secondary">`);
 s=replace(s,"const back=()=>from==='paused'?pauseScreen():menu();",`$('qualitySelect').value=save.quality;$('cameraSelect').value=save.camera;
 $('qualitySelect').addEventListener('change',e=>{save.quality=e.target.value;renderer.setQuality(save.quality);persist();});
 $('cameraSelect').addEventListener('change',e=>{save.camera=e.target.value;renderer.setCamera(save.camera);persist();});
 const back=()=>from==='paused'?pauseScreen():menu();`);
 s=s.replaceAll('미니 카트: 드리프트 컵 1.0.0','미니 카트 3D: 드리프트 컵 2.0.0');
 s=replace(s,'Canvas 도형으로 그린 추상적인 차량, 코스와 배경','독립 제작한 곡면 차량 메시, 3D 트랙, 하늘과 지형 · 금속 도장, 동적 그림자, 고화질 Bloom');
 s=replace(s,'외부 라이브러리와 외부 통신 없음','three.js r170 (Three.js Authors, MIT) · 라이브러리를 로컬에 포함하며 외부 런타임 통신 없음');
 s=replace(s,'게임 폴더의 CREDITS.txt, RIGHTS_MANIFEST.json에','<a href="./lib/three.LICENSE.txt" target="_blank" rel="noopener">Three.js MIT 라이선스 원문</a><br>게임 폴더의 CREDITS.txt, RIGHTS_MANIFEST.json에');
 s=replace(s,'PC: 방향키 또는 A·D로 조향<br>Shift: 드리프트 / Space: 부스터<br>R: 코스 복귀 / Esc 또는 P: 일시정지','PC: A·D 또는 ←·→ 조향 / S 또는 ↓ 브레이크<br>Shift 드리프트 · Space 부스터 · C 카메라<br>R 복귀 · Esc 또는 P 일시정지');
 s=replace(s,"const s=race.snapshot(),p=race.cars[0];$('rank')","const s=race.snapshot(),p=race.cars[0];document.body.classList.toggle('boosting',p.boostTime>0);$('rank')");
 s=replace(s,"function showView(next){clearInput();view=next;","function showView(next){clearInput();document.body.classList.remove('boosting');view=next;document.body.dataset.view=next;");
 s=replace(s,"['rightBtn','right'],['driftBtn','drift']","['rightBtn','right'],['brakeBtn','brake'],['driftBtn','drift']");
 s=replace(s,"if(view!=='race')return;if(['ArrowLeft'","if(view!=='race')return;if(e.code==='KeyC'&&!e.repeat){e.preventDefault();changeCamera();return;}if(['ArrowDown','KeyS','ArrowLeft'");
 s=replace(s,"bind('pauseBtn',pauseGame);",`bind('pauseBtn',pauseGame);
function changeCamera(){save.camera=renderer.cycleCamera();persist();toast('카메라 · '+({chase:'추적',close:'근접',hood:'보닛'}[save.camera]));}
bind('cameraBtn',changeCamera);
bind('fullscreenBtn',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else toast('이 브라우저는 전체화면 버튼을 지원하지 않습니다.');}catch{toast('전체화면 전환을 허용하지 않은 환경입니다.');}});`);
 s=replace(s,'metrics:()=>({frames:','metrics:()=>({...renderer.metrics(),frames:');return s;
});
edit('index.html',s=>{
 s=replace(s,'미니 카트: 드리프트 컵 · 억만 아케이드','미니 카트 3D: 드리프트 컵 · 억만 아케이드');
 s=replace(s,'aria-label="레이싱 코스"','aria-label="3D 레이싱 코스"');
 s=replace(s,'<button id="pauseBtn"','<button id="cameraBtn" class="icon" aria-label="카메라 변경">▣</button><button id="fullscreenBtn" class="icon" aria-label="전체화면">⛶</button><button id="pauseBtn"');
 s=replace(s,'</button><button id="rightBtn"','</button><button id="brakeBtn" class="drive brake" aria-label="브레이크"><small>제동</small></button><button id="rightBtn"');
 s=replace(s,'방향키 / A·D 조향 · Shift 드리프트 · Space 부스터 · R 복귀 · Esc 일시정지','A·D 조향 · S 제동 · Shift 드리프트 · Space 부스터 · C 카메라 · R 복귀 · Esc 일시정지');
 s=replace(s,'<script type="module" src="./game.mjs"></script>','<div id="loading" role="status"><span>미니 카트 <b>3D</b></span><small>차량과 코스를 준비하고 있습니다</small><i></i></div>\n<script type="module" src="./boot.mjs"></script>');return s;
});
for(const f of ['car3d.mjs','world3d.mjs'])edit(f,s=>s.replace('フロント +Z:','차량 앞쪽 +Z:').replace('遠景의','원경의').replace('ピット: 主車線から離した整備棟と観覧席。','피트: 주행선과 떨어진 정비동과 관람석.'));
edit('game.json',s=>{const j=JSON.parse(s);j.title='미니 카트 3D: 드리프트 컵';j.description='석양 해안·붉은 협곡·네온 항구에서 펼치는 3D 레이싱. 드리프트와 부스터로 추월하세요.';j.tags=['3D','드리프트','레이싱'];j.version='2.0.0';j.hidden=true;return JSON.stringify(j,null,2)+'\n';});
console.log('UI / save compatibility / camera / quality / brake patches applied');