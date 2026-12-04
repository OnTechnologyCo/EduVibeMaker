'use strict';
(()=>{
 const $=id=>document.getElementById(id);let state,platformHash,busy=false;
 const message=text=>{$('message').textContent=text;};
 async function api(url,data){const r=await fetch(url,{method:data===undefined?'GET':'POST',credentials:'same-origin',headers:data===undefined?{}:{'Content-Type':'application/json','X-Arcade-Request':'1'},...(data===undefined?{}:{body:JSON.stringify(data)})});const v=await r.json();if(!r.ok)throw Object.assign(Error(v.error||v.error_description||'요청 실패'),{code:v.code,status:r.status});return v;}
 async function action(fn){if(busy)return;busy=true;try{await fn();}catch(e){message(e.message);}finally{busy=false;}}
 function node(tag,text){const e=document.createElement(tag);e.textContent=text;return e;}
 const gemini=window.createGeminiEditor({api,node,local:()=>!!state?.local});
 function renderMcp(m){if(m.oauthDiagnostics)renderDiagnostics(m.oauthDiagnostics);$('mcpEnabled').checked=m.enabled;$('mcpEnabled').disabled=!state.local;$('mcpForm').querySelector('button').disabled=!state.local;$('mcpUrl').value=m.url;$('mcpMessage').textContent=m.message;$('mcpBadge').textContent=!m.enabled?'사용 안 함':m.publicReady?'외부 연결 준비됨':'로컬 준비됨';$('clients').replaceChildren(...m.clients.map(c=>node('li',c.name)));if(!m.clients.length)$('clients').append(node('li','등록된 연결이 없습니다.'));}
 function renderDiagnostics(entries){const list=$('oauthDiagnostics');list.replaceChildren(...entries.slice().reverse().map(e=>node('li',`${e.time} · ${e.stage} · HTTP ${e.status} · ${e.reason}`)));if(!entries.length)list.append(node('li','아직 인증 요청 기록이 없습니다.'));}
 async function refresh(){
  state=await api('/api/status');$('auth').hidden=state.authenticated;$('content').hidden=!state.authenticated;$('logout').hidden=!state.authenticated;
  $('authTitle').textContent=state.setupRequired?'최초 관리자 설정':'관리자 로그인';$('setupHelp').hidden=!state.setupRequired;$('codeLabel').hidden=!state.setupRequired;$('password').autocomplete=state.setupRequired?'new-password':'current-password';
  if(!state.authenticated)return;
  const results=await Promise.allSettled([api('/api/mcp'),api('/api/settings'),api('/api/games'),api('/api/mcp/gemini')]);
  if(results[3].status==='fulfilled')gemini.render(results[3].value);else gemini.error(results[3].reason);
  if(results[0].status==='fulfilled')renderMcp(results[0].value);else message(results[0].reason.message);
  if(results[1].status==='fulfilled'){const s=results[1].value;for(const k of ['directUrl','publicUrl'])$(k).value=s[k];for(const k of ['directEnabled','remoteEnabled'])$(k).checked=s[k];for(const e of $('accessForm').elements)e.disabled=!state.local;const portalBase=state.portalUrl||('http://127.0.0.1:'+s.portalPort);$('serverInfo').replaceChildren(node('dt','교실 포트 / 관리자 포트'),node('dd',s.portalPort+' / '+s.port),node('dt','교실 포털 주소'),node('dd',state.portalUrl||'로컬 실행 중 ('+portalBase+')'));if($('openTeacherStudio'))$('openTeacherStudio').href=portalBase+'/teacher';if($('openClassroomHub'))$('openClassroomHub').href=portalBase+'/';if($('openCommunityBoard'))$('openCommunityBoard').href=portalBase+'/community';}
  if(results[2].status==='fulfilled'){const games=results[2].value;$('gameCount').textContent=games.length+'개 수업 활동';$('games').replaceChildren(...games.map(g=>{const d=node('div',g.title);d.append(node('small',g.hidden?'숨김':'공개'));return d;}));}
 }
 $('showPassword').onchange=()=>{$('password').type=$('showPassword').checked?'text':'password';};
 $('loginForm').onsubmit=e=>{e.preventDefault();if(e.isComposing)return;action(async()=>{await api(state.setupRequired?'/api/setup':'/api/login',{password:$('password').value,code:$('code').value});$('password').value='';$('code').value='';message('');await refresh();});};
 $('logout').onclick=()=>action(async()=>{await api('/api/logout',{});await refresh();});
 $('mcpForm').onsubmit=e=>{e.preventDefault();action(async()=>{renderMcp(await api('/api/mcp/settings',{enabled:$('mcpEnabled').checked}));message('MCP 설정을 저장했습니다.');});};
 $('copyMcp').onclick=()=>action(async()=>{try{await navigator.clipboard.writeText($('mcpUrl').value);}catch{$('mcpUrl').select();if(!document.execCommand('copy'))throw Error('주소를 선택하여 복사하세요.');}message('MCP 주소를 복사했습니다.');});
 $('revoke').onclick=()=>{if(confirm('연결된 모든 AI 채팅의 접근 권한을 해제할까요?'))action(async()=>{renderMcp(await api('/api/mcp/revoke',{}));message('연결 권한을 해제했습니다. 다시 사용할 때 로그인해야 합니다.');});};
 $('accessForm').onsubmit=e=>{e.preventDefault();action(async()=>{await api('/api/settings',{directEnabled:$('directEnabled').checked,directUrl:$('directUrl').value,remoteEnabled:$('remoteEnabled').checked,publicUrl:$('publicUrl').value});message('접속 설정을 저장했습니다. 수신 IP 변경 시 서버를 재시작하세요.');});};
 $('passwordForm').onsubmit=e=>{e.preventDefault();action(async()=>{await api('/api/password',Object.fromEntries(new FormData(e.target)));e.target.reset();await refresh();message('비밀번호를 변경하고 기존 MCP 연결 권한을 해제했습니다.');});};
 refresh().catch(e=>message(e.message));
 setInterval(()=>{if(state?.authenticated&&!busy&&!document.hidden)api('/api/mcp').then(renderMcp).catch(()=>{});},10000);
})();
