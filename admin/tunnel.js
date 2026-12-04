'use strict';
(() => {
 const $ = id => document.getElementById(id);
 const labels = { disabled: '사용 안 함', connecting: '연결 중', connected: '연결됨', retrying: '재연결 중', error: '오류', stopped: '중지됨' };
 let latest = null;
 const providerNames = {ssh:'SSHTunnel','cloudflare-fixed':'Cloudflare 고정','cloudflare-quick':'Cloudflare Quick','tailscale-funnel':'Tailscale Funnel','tailscale-private':'Tailscale 사설 HTTPS',ngrok:'ngrok'};
 const fields = ['provider','cloudflareGamesUrl','cloudflareAccountUrl','ngrokGamesUrl','ngrokAccountUrl','tailscaleGamesPort','tailscaleAccountPort'];
 const secrets = ['accessKey','cloudflareToken','ngrokToken'];
 const clears = ['clearKey','clearCloudflareToken','clearNgrokToken'];
 function providerView() {
  const value = $('provider').value;
  for(const panel of document.querySelectorAll('[data-provider]')) panel.hidden = !panel.dataset.provider.split(' ').includes(value);
  const helps = {ssh:'기존 SSH 계정·인증키·식별키를 유지합니다.', 'cloudflare-fixed':'[실사용 추천] Cloudflare 계정의 고정 도메인과 터널 토큰을 사용합니다. 재시작해도 MCP 주소가 유지됩니다. 대시보드에서 HTTP Host Header를 변경하지 마세요.', 'cloudflare-quick':'[1분 테스트 추천] 계정 없이 임시 HTTPS 주소를 만듭니다. 재연결 시 주소가 바뀌므로 Gemini/Claude/ChatGPT에 다시 등록해야 합니다.', 'tailscale-funnel':'[도메인 없이 고정 공개 추천] 인터넷에 공개되는 고정 HTTPS 주소입니다. 게임(443)·로그인(8443) 포트로 Gemini · Claude · ChatGPT 웹 MCP를 바로 연결할 수 있습니다.', 'tailscale-private':'같은 Tailscale 네트워크의 허용된 기기에서만 접속합니다. 인터넷의 Gemini · Claude · ChatGPT 웹 MCP 연결에는 사용할 수 없습니다.',ngrok:'ngrok 계정의 Authtoken으로 연결합니다. 회원·MCP 로그인 연결 시 서로 다른 도메인 2개가 필요합니다.'};
  $('providerHelp').textContent = helps[value];
  const tool = value.startsWith('cloudflare-')?'cloudflared':value.startsWith('tailscale-')?'tailscale':value==='ngrok'?'ngrok':'';
  const urls={cloudflared:'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/',tailscale:'https://tailscale.com/download/windows',ngrok:'https://ngrok.com/download/windows'};
  const toolInfo = tool ? latest?.tools?.[tool] : latest?.tools?.ssh;
  const available = !!toolInfo?.available;
  $('toolStatus').textContent = available ? '연결 프로그램 준비됨' : '연결 프로그램 설치가 필요합니다. 설치 후 아케이드를 다시 실행하세요.';
  const cmdEl = $('toolInstallCmd');
  if (cmdEl) {
   const wg = toolInfo?.winget;
   cmdEl.hidden = available || !wg;
   if (!available && wg) cmdEl.textContent = 'Windows 빠른 설치(PowerShell): winget install ' + wg;
  }
  $('toolDownload').hidden = !tool; if(tool)$('toolDownload').href=urls[tool];
 }
 $('provider').addEventListener('change',providerView);
 let revision = '', canEdit = false, ready = false, busy = false, pollBusy = false;
 async function api(url, body) {
  const response = await fetch(url, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  let value; try { value = await response.json(); } catch { throw new Error('서버 응답을 확인할 수 없습니다.'); }
  if (!response.ok) { const error = new Error(value.error || '요청에 실패했습니다.'); error.status = response.status; throw error; }
  return value;
 }
 function errorText(e) { return e.status === 401 ? '관리자 로그인이 만료되었습니다. 관리자 설정에서 다시 로그인하세요.' : e.message; }
 function render(data, form = false) {
  latest = data; $('activeProvider').textContent = (providerNames[data.provider || 'ssh'] || data.provider) + (data.visibility === 'tailnet' ? ' · Tailscale 네트워크 전용' : ' · 인터넷 공개');
  $('cloudflareRoutes').textContent = '게임 → http://127.0.0.1:' + data.services.games.port + ' / 회원 → http://127.0.0.1:' + data.services.account.port;
  for(const [id,has] of [['cloudflare',data.hasCloudflareToken],['ngrok',data.hasNgrokToken]]) $(id+'KeyStatus').textContent = has ? '암호화된 토큰 저장됨 · 비워 두면 유지' : '저장된 토큰 없음';
  $('globalError').textContent = data.error || ''; $('globalError').hidden = !data.error;
  for (const id of ['games', 'account']) {
   const s = data.services[id]; $(id + 'State').textContent = labels[s.state] || s.state; $(id + 'State').dataset.state = s.state;
   $(id + 'Message').textContent = (s.message || '') + (s.retrySeconds ? ` · ${s.retrySeconds}초 후 재시도` : '');
   const link = $(id + 'Url'); link.hidden = !s.url; link.textContent = s.url || ''; if (s.url) link.href = s.url; else link.removeAttribute('href');
   $(id + 'Copy').disabled = !s.url;
  }
  $('reconnect').disabled = !canEdit || !data.enabled || busy;
  if ($('verify')) $('verify').disabled = !canEdit || !data.enabled || data.services.games.state !== 'connected' || busy;
  if ($('mcpBadge')) {
   const mUrl = data.mcpUrl || (data.services.games.url ? data.services.games.url + '/mcp' : '');
   $('mcpUrlText').hidden = !mUrl; $('mcpUrlText').textContent = mUrl;
   $('mcpCopy').disabled = !mUrl;
   if (data.mcpReady) {
    $('mcpBadge').textContent = '웹 MCP 준비됨'; $('mcpBadge').dataset.state = 'connected';
    $('mcpHint').textContent = 'Gemini · Claude · ChatGPT에 아래 MCP 주소를 붙여넣고 OAuth 자동 등록으로 연결하세요.';
   } else if (data.visibility === 'tailnet' && mUrl) {
    $('mcpBadge').textContent = '사설 전용'; $('mcpBadge').dataset.state = 'error';
    $('mcpHint').textContent = 'Tailscale 사설 HTTPS는 인터넷 웹 MCP(Gemini/Claude/ChatGPT)에서 접속할 수 없습니다. Tailscale Funnel 또는 Cloudflare를 선택하세요.';
   } else if (mUrl && !data.publishAccount) {
    $('mcpBadge').textContent = '로그인 주소 필요'; $('mcpBadge').dataset.state = 'error';
    $('mcpHint').textContent = 'MCP OAuth 승인을 위해 아래 "회원·MCP 로그인용 HTTPS 주소 연결"을 켜고 저장하세요.';
   } else {
    $('mcpBadge').textContent = '연결 대기'; $('mcpBadge').dataset.state = '';
    $('mcpHint').textContent = '터널을 연결하면 Gemini · Claude · ChatGPT에 바로 붙여넣을 수 있는 MCP 주소가 표시됩니다.';
   }
  }
  $('lastUpdate').textContent = '마지막 확인 ' + new Date().toLocaleTimeString('ko-KR');
  $('keyStatus').textContent = data.hasAccessKey ? '암호화된 인증키 저장됨 · 비워 두면 기존 키 유지' : '저장된 키 없음';
  if (form) {
   revision = data.revision;
   for (const key of ['server', 'user', 'fingerprint']) $(key).value = data[key] || '';
   for (const key of ['enabled', 'publishAccount']) $(key).checked = data[key];
   for(const key of fields) $(key).value = data[key] ?? (key === 'provider' ? 'ssh' : '');
   for(const key of secrets) $(key).value = ''; for(const key of clears) $(key).checked = false;
   for (const e of $('tunnelForm').elements) e.disabled = !canEdit;
  }
  providerView();
 }
 async function refresh(form = false) {
  if (pollBusy || !ready) return; pollBusy = true;
  try { render(await api('/api/tunnel'), form); }
  catch (e) { $('globalError').textContent = errorText(e); $('globalError').hidden = false; for (const id of ['games', 'account']) { $(id + 'State').textContent = '상태 확인 불가'; $(id + 'Copy').disabled = true; } }
  finally { pollBusy = false; }
 }
 $('tunnelForm').addEventListener('submit', async event => {
  event.preventDefault(); if (busy || !canEdit) return;
  busy = true; $('save').disabled = true; $('reconnect').disabled = true; $('formMessage').textContent = '설정을 적용하고 있습니다…';
  try {
   const payload = { revision, enabled: $('enabled').checked, server: $('server').value.trim(), user: $('user').value.trim(), fingerprint: $('fingerprint').value.trim(), publishAccount: $('publishAccount').checked, accessKey: $('accessKey').value.trim(), clearKey: $('clearKey').checked };
   for(const key of fields) payload[key] = key.endsWith('Port') ? Number($(key).value) : $(key).value.trim();
   for(const key of secrets) payload[key] = $(key).value.trim(); for(const key of clears) payload[key] = $(key).checked;
   const data = await api('/api/tunnel/settings', payload); for(const key of secrets) payload[key] = ''; render(data, true); $('formMessage').textContent = data.enabled ? '저장했습니다. 위 연결 상태에서 발급된 주소를 확인하세요.' : '저장했습니다. 터널을 중지했습니다.';
  } catch (e) { $('formMessage').textContent = errorText(e); }
  finally { busy = false; $('save').disabled = !canEdit; await refresh(); }
 });
 $('reconnect').addEventListener('click', async () => {
  if (busy || !canEdit) return; busy = true; $('reconnect').disabled = true;
  try { render(await api('/api/tunnel/reconnect', {})); $('formMessage').textContent = '선택한 서비스로 다시 연결합니다. Quick 주소는 바뀔 수 있습니다.'; }
  catch (e) { $('formMessage').textContent = errorText(e); }
  finally { busy = false; await refresh(); }
 });
 $('refresh').addEventListener('click', () => refresh());
 async function copyText(text, label) {
  if (!text) return;
  try {
   if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
   else { const area = document.createElement('textarea'); area.value = text; document.body.appendChild(area); area.select(); const ok = document.execCommand('copy'); area.remove(); if (!ok) throw new Error('copy'); }
   $('formMessage').textContent = label + '를 복사했습니다.';
  } catch { $('formMessage').textContent = '주소를 선택한 뒤 복사하세요.'; }
 }
 for (const id of ['games', 'account']) $(id + 'Copy').addEventListener('click', () => copyText($(id + 'Url').textContent, '주소'));
 if ($('mcpCopy')) $('mcpCopy').addEventListener('click', () => copyText($('mcpUrlText').textContent, 'MCP 주소'));
 if ($('verify')) $('verify').addEventListener('click', async () => {
  if (busy || !canEdit) return;
  busy = true; $('verify').disabled = true; $('verifyResults').hidden = false;
  $('verifyResults').textContent = '외부 HTTPS 및 Gemini · Claude · ChatGPT MCP 메타데이터를 진단하고 있습니다…';
  try {
   const res = await api('/api/tunnel/verify', {});
   $('verifyResults').replaceChildren();
   const head = document.createElement('p');
   head.className = res.ok ? 'verify-ok' : 'verify-fail';
   head.textContent = res.ok ? '✓ 모든 외부 HTTPS 및 MCP 자동 등록 점검 통과' : '⚠ 일부 항목을 확인해야 합니다 (아래 안내 참고)';
   $('verifyResults').append(head);
   for (const c of res.checks || []) {
    const row = document.createElement('div'); row.className = 'verify-item';
    const tag = document.createElement('span'); tag.className = c.ok ? 'verify-ok' : 'verify-fail'; tag.textContent = c.ok ? '[정상]' : '[확인]';
    const body = document.createElement('div');
    const title = document.createElement('strong'); title.textContent = c.label + (c.status ? ` (HTTP ${c.status}${c.latencyMs ? `, ${c.latencyMs}ms` : ''})` : '');
    const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = c.hint || '';
    body.append(title, hint); row.append(tag, body); $('verifyResults').append(row);
   }
  } catch (e) { $('verifyResults').textContent = errorText(e); }
  finally { busy = false; await refresh(); }
 });
 async function init() {
  try {
   const state = await api('/api/status');
   if (!state.authenticated) { $('authNotice').textContent = state.setupRequired ? '먼저 관리자 설정에서 최초 관리자 설정을 완료하세요. 트레이의 ‘최초 관리자 설정 코드’를 확인하고 관리자 비밀번호를 등록한 뒤 이 화면을 다시 여세요.' : '먼저 관리자 설정에서 관리자 로그인을 한 뒤 이 화면을 다시 여세요.'; return; }
   canEdit = state.local; ready = true; $('content').hidden = false; $('authNotice').hidden = canEdit;
   if (!canEdit) $('authNotice').textContent = '현재는 읽기 전용입니다. 인증키와 외부 접속 설정 변경은 서버 PC에서만 가능합니다.';
   await refresh(true);
   setInterval(() => { if (!document.hidden && !busy) refresh(); }, 3000);
  } catch (e) { $('authNotice').textContent = errorText(e); }
 }
 init();
})();
