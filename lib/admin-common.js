'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {execFileSync}=require('child_process');
const hash = text => crypto.createHash('sha256').update(text).digest('hex');
const token = () => crypto.randomBytes(32).toString('hex');
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
function atomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(temp, value, { mode: 0o600 });
  fs.renameSync(temp, file);
}
function passwordHash(password, salt) { return crypto.scryptSync(password, salt, 64).toString('hex'); }
function equal(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function protect(value, decrypt = false) {
  if (!value) return '';
  const code = '$ProgressPreference="SilentlyContinue"; Add-Type -AssemblyName System.Security; $v=[Console]::In.ReadToEnd(); ' +
    (decrypt ? '$b=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($v),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Text.Encoding]::UTF8.GetString($b))' : '$b=[Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($v),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Convert]::ToBase64String($b))');
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')], { input: value, encoding: 'utf8', windowsHide: true, timeout: 15000 }).trim();
}
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json; charset=utf-8','.txt':'text/plain; charset=utf-8','.md':'text/plain; charset=utf-8'};
function validatePath(name) {
  if (typeof name !== 'string' || name.length > 150 || name.includes('\\') || name.includes(':') || name.startsWith('/') || !Object.hasOwn(MIME, path.extname(name).toLowerCase())) throw new Error('허용하지 않는 파일 경로입니다.');
  if (name.split('/').some(p => !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(p) || /[. ]$/.test(p) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p))) throw new Error('잘못된 파일 이름입니다.');
  return name;
}
function send(res, code, value, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', ...headers });
  res.end(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value));
}
async function body(req,max=100000) {
  if (!(req.headers['content-type'] || '').startsWith('application/json') || req.headers['x-arcade-request'] !== '1') throw Object.assign(new Error('JSON 요청이 필요합니다.'), { status: 415 });
  let bytes = 0, chunks = [];
  for await (const chunk of req.iterator({destroyOnReturn:false})) { bytes += chunk.length; if (bytes > max) { req.resume(); throw Object.assign(new Error('요청이 너무 큽니다.'), { status: 413 }); } chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Error('잘못된 JSON입니다.'); }
}


module.exports={atomic,passwordHash,equal,protect,validatePath,send,body,hash,token,readJSON,MIME};
