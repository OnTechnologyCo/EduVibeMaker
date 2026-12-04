'use strict';
// Independently implemented for the web portal; CLI discovery follows LLM Tools' design.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { validateEffort } = require('./models');
const { failure, classifyError, createEvents, jsonLines } = require('./provider-events');

const PROVIDERS = {
  claude: { label: 'Claude Code CLI', command: 'claude', npm: 'node_modules/@anthropic-ai/claude-code/cli.js' },
  codex: { label: 'Codex (GPT) CLI', command: 'codex', npm: 'node_modules/@openai/codex/bin/codex.js' },
  antigravity: { label: 'Antigravity (Gemini) CLI', command: 'agy' },
  openai: { label: 'OpenAI API' },
};
const PERMISSION_MODES = [
  { id: 'restricted', label: '기본 제한 · 승인 질문 없음' },
  { id: 'bypass', label: 'Bypass · CLI 승인 생략' },
];
function permissionMode(id, config = {}) {
  if (id === 'openai') {
    if (config.permissionMode !== undefined) throw new Error('OpenAI API에는 CLI 권한 모드를 설정할 수 없습니다.');
    return undefined;
  }
  const mode = config.permissionMode === undefined ? 'restricted' : config.permissionMode;
  if (typeof mode !== 'string' || !PERMISSION_MODES.some(option => option.id === mode)) throw new Error('CLI 권한 모드는 기본 제한 또는 Bypass를 선택하세요.');
  return mode;
}
function locate(id, custom = '') {
  const provider = PROVIDERS[id];
  if (!provider || id === 'openai') return null;
  const home = os.homedir(), local = process.env.LOCALAPPDATA || '', roaming = process.env.APPDATA || '';
  const dirs = [...(process.env.PATH || '').split(path.delimiter), path.join(roaming, 'npm'), path.join(home, '.local', 'bin'),
    path.join(local, 'agy', 'bin'), path.join(local, 'Programs', 'OpenAI', 'Codex', 'bin'),
    path.join(home, '.codex', 'packages', 'standalone', 'current', 'bin'), path.join(local, 'Programs', 'claude')];
  const names = process.platform === 'win32' ? [provider.command + '.exe', provider.command + '.cmd'] : [provider.command];
  const candidates = custom ? [custom] : dirs.filter(Boolean).flatMap(d => names.map(f => path.join(d.replace(/^"|"$/g, ''), f)));
  for (const candidate of candidates) {
    if (!path.isAbsolute(candidate) || !fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
    if (/\.(cmd|ps1|bat)$/i.test(candidate)) {
      const native = id === 'claude' && path.join(path.dirname(candidate), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
      if (native && fs.existsSync(native)) return { executable: native, prefix: [], path: candidate };
      // Run npm's JS entry directly: no cmd.exe and no shell interpolation of user text.
      const entry = provider.npm && path.join(path.dirname(candidate), provider.npm);
      if (entry && fs.existsSync(entry)) return { executable: process.execPath, prefix: [entry], path: candidate };
      if (custom) throw new Error('사용자 래퍼 대신 실제 .exe 또는 npm CLI 실행 경로를 지정하세요.');
      continue;
    }
    return { executable: candidate, prefix: [], path: candidate };
  }
  return null;
}
function killTree(child) {
  if (!child.pid || child.exitCode !== null) return Promise.resolve();
  if (process.platform === 'win32') {
    return new Promise(resolve => {
      const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.on('error', () => child.kill());
      killer.on('close', code => { if (code && child.exitCode === null) child.kill(); resolve(); });
    });
  }
  child.kill('SIGKILL'); return Promise.resolve();
}
function runProcess(command, args, { input = '', cwd, signal, timeout = 0, env = {}, onProgress = () => {}, onStatus = () => {}, onLifecycle = () => {}, onRecord, onDiagnostic = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const abortError = () => signal?.reason?.name === 'TimeoutError' ? failure('PROCESS_TIMEOUT', '요청에 지정된 제한 시간을 초과했습니다.') : failure('USER_CANCELLED', '사용자가 작업을 중지했습니다.');
    if (signal?.aborted) return reject(abortError());
    const child = spawn(command, args, { cwd, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env } });
    let stdout = '', stderr = '', total = 0, responseBytes = 0, settled = false, stopError = null, termination = Promise.resolve();
    const lines = onRecord ? jsonLines(onRecord) : null;
    const finish = (err, value) => { if (settled) return; settled = true; clearTimeout(timer); clearInterval(heartbeat); signal?.removeEventListener('abort', abort); err ? reject(err) : resolve(value); };
    // Do not resolve until close: on Windows the process tree still owns cwd after taskkill starts.
    const stop = error => { if (stopError || settled) return; stopError = error; clearTimeout(timer); termination = killTree(child); };
    const abort = () => stop(abortError());
    const timer = timeout > 0 ? setTimeout(() => stop(failure('PROCESS_TIMEOUT', '요청에 지정된 제한 시간을 초과했습니다.')), timeout) : null;
    const heartbeat = setInterval(() => {
      let alive = false; try { if (child.pid && child.exitCode === null) { process.kill(child.pid, 0); alive = true; } } catch {}
      onLifecycle({ processAlive: alive, processCheckedAt: new Date().toISOString() });
    }, 2000);
    heartbeat.unref();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    for (const [stream, isError] of [[child.stdout, false], [child.stderr, true]]) {
      stream.setEncoding('utf8');
      stream.on('data', text => {
        total += Buffer.byteLength(text);
        if (stopError) return;
        if (total > 8 * 1024 * 1024) return stop(failure('OUTPUT_LIMIT', 'CLI 출력이 허용 크기를 초과했습니다.'));
        if (isError) stderr = (stderr + text).slice(-8000); else { stdout += text; responseBytes += Buffer.byteLength(text); }
        onProgress(responseBytes, { channel: isError ? 'stderr' : 'stdout' });
        try { if (isError) onDiagnostic(text); else lines?.push(text); } catch (error) { stop(error); }
      });
    }
    child.on('spawn', () => { onStatus('working'); onLifecycle({ processAlive: true, processCheckedAt: new Date().toISOString() }); if (stopError) termination = Promise.all([termination, killTree(child)]); });
    child.on('error', err => { stopError ||= failure('PROCESS_START', 'CLI 실행 실패: ' + err.message); });
    child.on('close', async (code, exitSignal) => {
      await termination;
      onLifecycle({ processAlive: false, processCheckedAt: new Date().toISOString(), exitCode: code, exitSignal });
      if (!stopError) { try { lines?.end(); } catch (error) { stopError = error; } }
      const detail = stderr.slice(-1800) || '로그인·설정과 공급자 오류를 확인하세요.';
      finish(stopError || (code === 0 ? null : Object.assign(failure(classifyError(detail), `CLI 종료 코드 ${code}: ${detail}`), { exitCode: code })), stdout);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
function unwrap(id, output) {
  const records = output.split(/\r?\n/).flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
  if (id === 'codex') {
    if (!records.some(r => r?.type)) return output.trim(); // Older callers may supply plain final text.
    const failed = records.find(r => r.type === 'turn.failed');
    if (failed) { const message = failed.error?.message || 'Codex 작업이 실패했습니다.'; throw failure(classifyError(message), message); }
    if (!records.some(r => r.type === 'turn.completed')) throw failure('INCOMPLETE_RESPONSE', 'Codex 완료 이벤트 없이 연결이 종료됐습니다. 기존 초안을 유지했습니다.');
    const reply = records.filter(r => r.type === 'item.completed' && r.item?.type === 'agent_message').at(-1)?.item.text;
    if (typeof reply !== 'string' || !reply.trim()) throw failure('INCOMPLETE_RESPONSE', 'Codex 최종 답변이 없습니다.');
    return reply;
  }
  if (id === 'antigravity') {
    const last = records.filter(r => r.event === 'result').at(-1)?.result;
    if (!last || last.status !== 'SUCCESS') { const message = last?.error || 'Antigravity 응답을 읽을 수 없습니다. CLI를 업데이트하세요.'; throw failure(classifyError(message), message); }
    return last.structured_output ? JSON.stringify(last.structured_output) : last.response;
  }
  let result;
  try { result = records.findLast(r => r.type === 'result') || JSON.parse(output); } catch { throw new Error('CLI가 JSON 응답을 반환하지 않았습니다. 로그인과 CLI 버전을 확인하세요.'); }
  if (result.is_error || result.error) { const message = String(result.result || result.error?.message || result.error || result.errors?.join('; ')); throw failure(classifyError(message), message); }
  return result.structured_output ? JSON.stringify(result.structured_output) : (result.result || result.response || '');
}
async function runProvider(id, config, prompt, options = {}) {
  if (!Object.hasOwn(PROVIDERS, id)) throw new Error('지원하지 않는 LLM입니다.');
  validateEffort(id, config);
  const permission = permissionMode(id, config);
  if (id === 'openai') {
    const apiKey = config.apiKey || process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error('설정에서 OpenAI API 키를 입력하세요.');
    if (!config.model) throw new Error('OpenAI API 모델 ID를 설정하세요.');
    const signal = options.signal;
    options.onStatus?.('working');
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: config.model, input: prompt, store: false, stream: true, max_output_tokens: 24000, ...(config.effort ? { reasoning: { effort: config.effort } } : {}) }),
    });
    const data = response.ok && response.headers?.get('content-type')?.includes('text/event-stream') ? await readResponseStream(response, options) : await response.json();
    if (!response.ok) throw failure([401, 403].includes(response.status) ? 'AUTH_REQUIRED' : 'PROVIDER_ERROR', `OpenAI API ${response.status}: ${data.error?.message || '요청 실패'}`);
    if (data.status !== 'completed') { const message = `OpenAI 응답 미완료 (${data.error?.message || data.incomplete_details?.reason || data.status}). 기존 초안을 유지했습니다.`; throw failure(data.status === 'failed' ? classifyError(message) : 'INCOMPLETE_RESPONSE', message); }
    const text = (data.output || []).flatMap(x => x.content || []).filter(x => x.type === 'output_text').map(x => x.text).join('\n');
    if (!text) throw new Error('OpenAI가 텍스트를 반환하지 않았습니다.');
    options.onProgress?.(Buffer.byteLength(text), { channel: 'stdout' });
    return text;
  }
  const cli = locate(id, config.path);
  if (!cli) throw new Error(`${PROVIDERS[id].label}를 찾지 못했습니다. 서버 PC에 설치·로그인한 뒤 경로를 설정하세요.`);
  let args, input = prompt;
  if (id === 'claude') args = ['--print', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', permission === 'bypass' ? 'bypassPermissions' : 'dontAsk', '--tools', '', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--setting-sources', '', '--settings', '{"disableAllHooks":true}', '--disable-slash-commands', '--no-session-persistence'];
  if (id === 'codex') args = [...(permission === 'bypass' ? ['exec', '--dangerously-bypass-approvals-and-sandbox'] : ['-a', 'never', 'exec', '--sandbox', 'read-only']), '--json', '--ignore-user-config', '--skip-git-repo-check', '--ephemeral', '-c', 'features.shell_tool=false', '--color', 'never', '-'];
  if (id === 'antigravity') {
    args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--mode', 'plan', '--print-timeout', '0', '--disable-slash-commands'];
    if (permission === 'bypass') args.push('--dangerously-skip-permissions');
    input = JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n';
  }
  if (config.model) args.push('--model', config.model);
  if (config.effort && ['claude', 'antigravity'].includes(id)) args.push('--effort', config.effort);
  if (config.effort && id === 'codex') args.push('-c', `model_reasoning_effort="${config.effort}"`);
  const gitBin = [path.join(process.env.ProgramFiles || '', 'Git', 'bin'), path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'bin')].find(d => fs.existsSync(path.join(d, 'bash.exe')));
  const env = { NO_COLOR: '1', ...(gitBin ? { PATH: gitBin + path.delimiter + process.env.PATH } : {}) };
  let responseBytes = 0;
  const tracked = createEvents(id, event => { responseBytes = event.responseBytes; options.onEvent?.(event); });
  const result = await runProcess(cli.executable, [...cli.prefix, ...args], { ...options, input, env,
    onRecord: tracked.record, onDiagnostic: tracked.diagnostic,
    onProgress: (_bytes, info) => options.onProgress?.(responseBytes, info),
  });
  return unwrap(id, result);
}
async function readResponseStream(response, options) {
  const events = createEvents('openai', options.onEvent), decoder = new TextDecoder();
  let buffer = '', data = null, total = 0, bytes = 0;
  const consume = block => {
    const payload = block.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
    if (!payload || payload === '[DONE]') return;
    const event = JSON.parse(payload); events.record(event);
    if (event.type === 'response.output_text.delta') bytes += Buffer.byteLength(event.delta || '');
    options.onProgress?.(bytes, { channel: 'stdout' });
    if (['response.completed', 'response.failed', 'response.incomplete'].includes(event.type)) data = event.response;
    if (event.type === 'error') throw failure(classifyError(event.message || ''), event.message || 'OpenAI 스트림 오류');
  };
  for await (const chunk of response.body) {
    total += chunk.byteLength;
    if (total > 16 * 1024 * 1024) throw failure('OUTPUT_LIMIT', 'API 출력이 허용 크기를 초과했습니다.');
    buffer += decoder.decode(chunk, { stream: true }); buffer = buffer.replace(/\r\n/g, '\n');
    let at; while ((at = buffer.indexOf('\n\n')) >= 0) { consume(buffer.slice(0, at)); buffer = buffer.slice(at + 2); }
  }
  buffer += decoder.decode(); if (buffer.trim()) consume(buffer);
  if (!data) throw failure('INCOMPLETE_RESPONSE', 'OpenAI 완료 이벤트 없이 연결이 종료됐습니다. 기존 초안을 유지했습니다.');
  return data;
}
module.exports = { PROVIDERS, PERMISSION_MODES, permissionMode, locate, runProvider, runProcess, unwrap };
