'use strict';
(()=>{
 const $=id=>document.getElementById(id);let revision='',busy=false,local=false;
 const msg=t=>{$('message').textContent=t;};
 const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
 async function api(url,data){const r=await fetch(url,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json','X-Arcade-Request':'1'},...(data===undefined?{}:{body:JSON.stringify(data)})});const v=await r.json();if(!r.ok)throw Error(v.error||'요청 실패');return v;}
 function help(){$('modeHelp').textContent=$('mode').value==='local'?'인증서를 이 PC에서 자동 생성합니다. 외부 AI 웹채팅에서는 내부 인증서를 신뢰하지 않습니다.':'공인 IP·도메인의 소유 확인에 성공하면 공인 인증서를 발급하고 만료 전에 자동 갱신합니다. 내부 IP에는 발급할 수 없습니다.';}
 function render(s,fill=false){
  $('badge').textContent=!s.enabled?'사용 안 함':s.ready?'인증서 준비됨':s.running?'발급·연결 확인 중':'연결 확인 필요';$('statusText').textContent=s.error||s.message;
  if(fill){revision=s.revision;for(const k of ['mode','httpsPort','loginPort','challengePort','email'])$(k).value=s[k];$('enabled').checked=s.enabled;$('hosts').value=s.hosts.join('\n');for(const e of $('settingsForm').elements)e.disabled=!local;help();}
  $('localIPs').textContent='현재 PC 내부 IP: '+s.localIPs.join(', ');$('ca').hidden=!s.caAvailable||!local;
  $('addresses').replaceChildren(...s.addresses.map(p=>{const row=node('div','');row.className='https-address';row.append(node('small',p.mode==='local'?'내부용 인증서':'공인 인증서 설정'));const input=node('input','');input.readOnly=true;input.value=p.game+'/mcp';input.setAttribute('aria-label','MCP 주소');const copy=node('button','주소 복사');copy.onclick=async()=>{try{await navigator.clipboard.writeText(input.value);msg('MCP 주소를 복사했습니다.');}catch{input.select();document.execCommand('copy');}};row.append(input,copy);return row;}));
  $('certificates').replaceChildren(...s.certificates.map(c=>node('li',c.host+' · '+(c.valid?'유효 · 만료 '+new Date(c.expires).toLocaleString():c.issued?'만료 또는 갱신 필요':'발급 대기'))));
 }
 async function refresh(){const s=await api('/api/status');local=s.local;$('login').hidden=s.authenticated;$('content').hidden=!s.authenticated;if(s.setupRequired){msg('관리자 홈에서 최초 비밀번호를 설정하세요.');return;}if(s.authenticated)render(await api('/api/https'),true);}
 async function act(fn){if(busy)return;busy=true;try{await fn();}catch(e){msg(e.message);}finally{busy=false;}}
 $('loginForm').onsubmit=e=>{e.preventDefault();act(async()=>{await api('/api/login',{password:$('password').value});$('password').value='';msg('');await refresh();});};
 $('mode').onchange=help;
 $('settingsForm').onsubmit=e=>{e.preventDefault();act(async()=>{const data={revision,enabled:$('enabled').checked,mode:$('mode').value,hosts:$('hosts').value.split(/[\n,]+/).map(v=>v.trim()).filter(Boolean),email:$('email').value.trim()};for(const k of ['httpsPort','loginPort','challengePort'])data[k]=Number($(k).value);render(await api('/api/https/settings',data),true);msg('설정을 저장했습니다. 인증서 발급 상태가 자동으로 갱신됩니다.');});};
 $('restart').onclick=()=>act(async()=>{render(await api('/api/https/restart',{}));msg('HTTPS 연결을 다시 시작했습니다.');});
 setInterval(()=>{if(!busy&&!document.hidden&&!$('content').hidden)api('/api/https').then(s=>render(s)).catch(e=>msg(e.message));},5000);
 refresh().catch(e=>msg(e.message));
})();
