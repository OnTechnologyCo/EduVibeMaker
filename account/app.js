'use strict';
const $ = id => document.getElementById(id);
let site, member, mode = 'register', busy = false, composing = false, order = null;
const pendingRequests = new Map();
function notify(message) { $('notice').textContent = message; $('notice').hidden = !message; }
async function api(url, data) {
  const response = await fetch(url, data === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Arcade-Request': '1' }, body: JSON.stringify(data) });
  const value = await response.json(); if (!response.ok) throw new Error(value.error || '요청에 실패했습니다.'); return value;
}
const action = fn => async event => { event?.preventDefault(); if (busy || composing) return; busy = true; const button = event?.submitter || (event?.currentTarget?.tagName === 'BUTTON' ? event.currentTarget : null); if (button) button.disabled = true; notify(''); try { await fn(); } catch (e) { notify(e.message); } finally { busy = false; if (button) button.disabled = false; } };
function node(tag, content, className, userText = false) { const e = document.createElement(tag); if (userText) e.dataset.i18nSkip = ''; e.textContent = content; if (className) e.className = className; return e; }
function switchMode(next) {
  mode = next; for (const name of ['register', 'login', 'recover']) $(name + 'Tab').setAttribute('aria-selected', String(mode === name));
  $('displayLabel').hidden = mode !== 'register'; $('displayName').required = mode === 'register';
  $('consentLabel').hidden = mode !== 'register'; $('consent').required = mode === 'register';
  $('recoveryLabel').hidden = mode !== 'recover'; $('recoveryCode').required = mode === 'recover';
  $('switchLabel').hidden = mode !== 'login' || !member?.guest; $('switchAccount').required = mode === 'login' && !!member?.guest;
  $('password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  $('passwordLabel').textContent = mode === 'recover' ? '새 비밀번호 (12자 이상)' : '비밀번호 (12자 이상)';
  $('formTitle').textContent = mode === 'register' ? (member?.guest ? '현재 게스트를 정식 회원으로 전환' : '회원 가입') : mode === 'login' ? '기존 회원 로그인' : '일회용 코드로 계정 복구';
  $('authSubmit').textContent = mode === 'register' ? '동의하고 가입하기' : mode === 'login' ? '로그인' : '암호를 변경하고 복구';
}
function renderMember() {
  $('memberName').textContent = member ? member.displayName + I18n.text(member.guest ? ' · 임시 계정' : ' 님') : I18n.text('가볍게 시작하세요');
  $('memberDetail').textContent = member ? `${I18n.text('회원 ID:')} ${member.id}\n${member.guest ? I18n.text('이 브라우저에서 이어서 이용합니다. 쿠키 삭제·만료·로그아웃 전 회원으로 전환하면 계정을 보존할 수 있습니다.') : I18n.text('로그인 이름: ') + member.username}` : I18n.text('게스트로 시작한 뒤 같은 회원 ID로 가입할 수 있습니다.');
  $('guestButton').hidden = !!member || !site.guestEnabled || !site.enabled;
  $('logoutButton').hidden = !member;
  $('authArea').hidden = !site.enabled || (!!member && !member.guest);
  $('registerTab').disabled = !site.registrationEnabled;
  if (!site.registrationEnabled && mode === 'register') mode = 'login';
  $('ordersSection').hidden = !member || !site.enabled; switchMode(mode);
}
async function refreshMember() { member = (await api('/api/me')).member; renderMember(); await loadOrders(); }
function checkout(value) { order = value; $('checkoutDescription').textContent = `${order.name}\n${order.amount.toLocaleString(I18n.language() === 'en' ? 'en-US' : 'ko-KR')} KRW\n${I18n.text('주문번호:')} ${order.id}`; if (!$('checkout').open) $('checkout').showModal(); }
async function loadOrders() {
  if (!member || !site.enabled) return;
  const data = await api('/api/orders'); $('orders').replaceChildren();
  if (!data.orders.length) $('orders').append(node('p', '아직 주문이 없습니다.'));
  const states = { test_pending: '테스트 결제 대기', test_paid: '테스트 완료 · 실제 청구 없음', test_cancelled: '테스트 주문 취소' };
  for (const o of data.orders) {
    const card = node('article', '', 'order'); card.append(node('b', o.name, '', true), node('p', `${o.amount.toLocaleString('ko-KR')}원 · ${states[o.status] || o.status}\n${o.id}`));
    if (o.status === 'test_pending') { const button = node('button', '주문 확인'); button.addEventListener('click', () => checkout(o)); card.append(button); }
    if (data.entitlements.some(e => e.orderId === o.id && e.mode === 'test')) card.append(node('small', '테스트 권한 1건 지급됨 · 실제 유료 기능은 해제되지 않습니다.'));
    $('orders').append(card);
  }
}
function renderProducts() {
  $('products').replaceChildren();
  if (!site.enabled) return;
  if (!site.products.length) $('products').append(node('p', '운영자가 상품을 준비하고 있습니다.'));
  for (const p of site.products) {
    const card = node('article', '', 'product'); card.append(node('h3', p.name, '', true), node('p', p.description, '', true), node('b', `${p.price.toLocaleString('ko-KR')}원 (KRW)`));
    const button = node('button', '테스트 주문하기'); button.disabled = !site.testPaymentsEnabled;
    button.addEventListener('click', action(async () => {
      if (!member || member.guest) throw new Error('회원 가입 또는 정식 회원 로그인 후 상품을 테스트하세요.');
      if (!pendingRequests.has(p.id)) pendingRequests.set(p.id, crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
      const value = await api('/api/orders', { productId: p.id, requestId: pendingRequests.get(p.id) }); checkout(value); await loadOrders();
    })); card.append(button); $('products').append(card);
  }
}
$('guestButton').addEventListener('click', action(async () => { await api('/api/guest', {}); await refreshMember(); }));
$('logoutButton').addEventListener('click', action(async () => { if (member?.guest && !confirm('가입하지 않은 게스트는 로그아웃하면 이 계정으로 다시 접속할 수 없습니다. 로그아웃할까요?')) return; await api('/api/logout', {}); $('recoveryValue').textContent = ''; $('recoveryBox').hidden = true; pendingRequests.clear(); await refreshMember(); }));
for (const name of ['register', 'login', 'recover']) $(name + 'Tab').addEventListener('click', () => switchMode(name));
$('authForm').addEventListener('compositionstart', () => { composing = true; }); $('authForm').addEventListener('compositionend', () => { composing = false; });
$('authForm').addEventListener('submit', action(async () => {
  const result = await api('/api/' + mode, { username: $('username').value.trim(), password: $('password').value, displayName: $('displayName').value.trim(), consent: $('consent').checked ? site.termsHash : '', recoveryCode: $('recoveryCode').value.trim(), switchAccount: $('switchAccount').checked });
  if (result.recoveryCode) { $('recoveryValue').textContent = result.recoveryCode; $('recoveryBox').hidden = false; $('recoveryBox').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  $('authForm').reset(); $('password').type = 'password'; $('eye').setAttribute('aria-pressed', 'false'); $('eye').setAttribute('aria-label', '암호 보기'); await refreshMember();
}));
$('eye').addEventListener('click', () => { const input = $('password'), start = input.selectionStart, end = input.selectionEnd; input.type = input.type === 'password' ? 'text' : 'password'; $('eye').setAttribute('aria-pressed', String(input.type === 'text')); $('eye').setAttribute('aria-label', input.type === 'text' ? '암호 숨기기' : '암호 보기'); input.focus({ preventScroll: true }); input.setSelectionRange(start, end); });
$('saveRecovery').addEventListener('click', () => { $('recoveryValue').textContent = ''; $('recoveryBox').hidden = true; });
for (const [id, route] of [['completeOrder', 'complete'], ['cancelOrder', 'cancel']]) $(id).addEventListener('click', action(async () => { await api('/api/orders/' + route, { orderId: order.id }); pendingRequests.delete(order.productId); $('checkout').close(); await loadOrders(); notify(route === 'complete' ? '테스트 주문을 완료했습니다. 실제 청구는 없습니다.' : '주문을 취소했습니다.'); }));
$('reloadOrders').addEventListener('click', action(loadOrders));
function navigateSection() {
  const section = location.hash.slice(1);
  if (['login', 'register', 'recover'].includes(section)) { switchMode(section === 'register' && !site.registrationEnabled ? 'login' : section); if (!$('authArea').hidden) $('authArea').scrollIntoView({ block: 'start' }); }
  else if (section === 'shop') $('products').scrollIntoView({ block: 'start' });
  else if (section === 'orders') { if (!$('ordersSection').hidden) $('ordersSection').scrollIntoView({ block: 'start' }); else { switchMode('login'); if (site.enabled) notify('주문 내역은 회원 로그인 후 확인할 수 있습니다.'); } }
}
window.addEventListener('hashchange', () => { if (site) navigateSection(); });
async function boot() { site = await api('/api/site'); document.title = site.siteName + ' · 회원·상점'; for (const id of ['siteName', 'introduction', 'terms', 'privacy', 'support']) $(id).textContent = site[id]; $('portalLink').href = site.portalUrl; $('siteStatus').textContent = site.enabled ? '' : '회원 서비스를 준비 중입니다. 게임 아케이드에서 게임을 즐겨 주세요.'; renderProducts(); await refreshMember(); navigateSection(); }
boot().catch(e => notify(e.message));

window.addEventListener('arcade-language-change', () => { if (site) { renderMember(); if (order && $('checkout').open) checkout(order); } });
