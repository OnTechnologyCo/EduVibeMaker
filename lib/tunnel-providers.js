'use strict';
// Provider settings contain data only. Executables and local target ports are never accepted from HTTP clients.
const fs = require('node:fs'), path = require('node:path'), net = require('node:net');
const PROVIDERS = Object.freeze(['ssh', 'cloudflare-fixed', 'cloudflare-quick', 'tailscale-funnel', 'tailscale-private', 'ngrok']);
const EXTRA_DEFAULTS = Object.freeze({ provider: 'ssh', cloudflareTokenProtected: '', cloudflareGamesUrl: '', cloudflareAccountUrl: '', ngrokTokenProtected: '', ngrokGamesUrl: '', ngrokAccountUrl: '', tailscaleGamesPort: 443, tailscaleAccountPort: 8443 });
const SECRET_FIELDS = Object.freeze({ cloudflareToken: 'cloudflareTokenProtected', ngrokToken: 'ngrokTokenProtected' });
const PUBLIC_FIELDS = Object.keys(EXTRA_DEFAULTS).filter(k => !k.endsWith('Protected'));
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
function origin(value, allowPort = false) {
 try {
  if (typeof value !== 'string' || value.length > 512 || /[\s\\]/.test(value)) return '';
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password || (!allowPort && u.port) || u.pathname !== '/' || u.search || u.hash || net.isIP(u.hostname) || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(u.hostname)) return '';
  return u.origin;
 } catch { return ''; }
}
function validate(settings) {
 if (!PROVIDERS.includes(settings.provider)) fail('지원하지 않는 터널 서비스입니다.');
 for (const key of Object.values(SECRET_FIELDS)) if (typeof settings[key] !== 'string' || settings[key].length > 16384) fail('암호화된 터널 키 형식이 잘못되었습니다.');
 for (const key of ['cloudflareGamesUrl','cloudflareAccountUrl','ngrokGamesUrl','ngrokAccountUrl']) {
  if (typeof settings[key] !== 'string' || (settings[key] && origin(settings[key]) !== settings[key])) fail('공개 주소는 포트·경로 없는 HTTPS 도메인으로 입력하세요.');
 }
 for (const key of ['tailscaleGamesPort','tailscaleAccountPort']) if (![443,8443,10000].includes(settings[key])) fail('Tailscale HTTPS 포트는 443, 8443, 10000 중 선택하세요.');
 if (settings.tailscaleGamesPort === settings.tailscaleAccountPort) fail('게임과 회원의 Tailscale HTTPS 포트는 달라야 합니다.');
 for (const prefix of ['cloudflare','ngrok']) if (settings[prefix+'GamesUrl'] && settings[prefix+'GamesUrl'] === settings[prefix+'AccountUrl']) fail('게임과 회원 주소는 서로 다른 도메인이어야 합니다.');
 if (!settings.enabled) return;
 if (settings.provider === 'cloudflare-fixed' && (!settings.cloudflareTokenProtected || !settings.cloudflareGamesUrl || (settings.publishAccount && !settings.cloudflareAccountUrl))) fail('Cloudflare 고정 연결에는 터널 토큰과 게임·회원 공개 주소가 필요합니다.');
 if (settings.provider === 'ngrok' && (!settings.ngrokTokenProtected || (settings.publishAccount && (!settings.ngrokGamesUrl || !settings.ngrokAccountUrl)))) fail('ngrok Authtoken이 필요합니다. 회원 연결에는 서로 다른 게임·회원 도메인도 지정하세요.');
}
function updateProviderSettings(next, input, protect) {
 for (const key of PUBLIC_FIELDS) if (input[key] !== undefined) {
  if (key.endsWith('Port')) { if (!Number.isInteger(input[key])) fail('HTTPS 포트는 정수로 입력하세요.'); next[key] = input[key]; }
  else { if (typeof input[key] !== 'string') fail('터널 설정 형식을 확인하세요.'); next[key] = input[key].trim(); if (key.endsWith('Url') && next[key]) { next[key] = origin(next[key]); if (!next[key]) fail('HTTPS 도메인 주소를 입력하세요.'); } }
 }
 for (const [key, protectedKey] of Object.entries(SECRET_FIELDS)) {
  const clearKey = 'clear' + key[0].toUpperCase() + key.slice(1);
  if (input[clearKey] !== undefined && typeof input[clearKey] !== 'boolean') fail('키 삭제 여부는 참/거짓이어야 합니다.');
  if (input[key] !== undefined && typeof input[key] !== 'string') fail('토큰 형식을 확인하세요.');
  const value = (input[key] || '').trim();
  if (value && !/^[A-Za-z0-9_+/=.-]{10,8192}$/.test(value)) fail('발급받은 토큰을 공백 없이 입력하세요.');
  if (input[clearKey]) next[protectedKey] = '';
  if (value) { try { next[protectedKey] = protect(value, false); } catch { fail('토큰 암호화 저장에 실패했습니다. 기존 설정을 유지합니다.'); } }
 }
 validate(next);
}
function toolsFor(provider) { return provider.startsWith('cloudflare-') ? 'cloudflared' : provider.startsWith('tailscale-') ? 'tailscale' : provider === 'ngrok' ? 'ngrok' : ''; }
const WINGET_IDS = Object.freeze({ cloudflared: 'Cloudflare.cloudflared', tailscale: 'Tailscale.Tailscale', ngrok: 'ngrok.ngrok' });
function findTool(name, root, env = process.env) {
 if (!['cloudflared','tailscale','ngrok'].includes(name)) return '';
 const windows = process.platform === 'win32', file = name + (windows ? '.exe' : '');
 const folders = [path.join(root,'runtime','tunnels'), path.join(root,'dist','runtime','tunnels')];
 if (windows) {
  for (const base of [env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'Programs')].filter(Boolean)) folders.push(path.join(base, name === 'tailscale' ? 'Tailscale' : name));
  if (env.LOCALAPPDATA) {
   folders.push(path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'));
   folders.push(path.join(env.LOCALAPPDATA, name === 'tailscale' ? 'Tailscale' : name));
  }
  if (env.USERPROFILE) folders.push(path.join(env.USERPROFILE, 'scoop', 'shims'));
  if (env.ProgramData) folders.push(path.join(env.ProgramData, 'chocolatey', 'bin'));
 }
 // Do not search cwd, relative PATH entries, .cmd scripts, or a user-supplied executable path.
 folders.push(...String(env.PATH || env.Path || '').split(path.delimiter).map(p => p.replace(/^"|"$/g,'')).filter(p => path.isAbsolute(p)));
 for (const folder of folders) { const candidate = path.join(folder,file); try { if (fs.statSync(candidate).isFile()) return candidate; } catch {} }
 return '';
}
function providerURL(provider, value, settings, id) {
 const isTailscale = provider.startsWith('tailscale-'), url = origin(value, isTailscale);
 if (!url) return '';
 const u = new URL(url);
 if (provider === 'cloudflare-quick' && !/^[a-z0-9-]+\.trycloudflare\.com$/.test(u.hostname)) return '';
 if (isTailscale && (!/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(u.hostname) || Number(u.port || 443) !== settings[id === 'games' ? 'tailscaleGamesPort' : 'tailscaleAccountPort'])) return '';
 const expected = provider === 'cloudflare-fixed' ? settings[id === 'games' ? 'cloudflareGamesUrl' : 'cloudflareAccountUrl'] : provider === 'ngrok' ? settings[id === 'games' ? 'ngrokGamesUrl' : 'ngrokAccountUrl'] : '';
 return expected && expected !== url ? '' : url;
}
module.exports = { PROVIDERS, EXTRA_DEFAULTS, SECRET_FIELDS, PUBLIC_FIELDS, WINGET_IDS, origin, validate, updateProviderSettings, toolsFor, findTool, providerURL };
