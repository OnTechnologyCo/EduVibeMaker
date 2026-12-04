'use strict';
// Protocol metadata only: never expose thinking, prompts, commands or tool arguments as progress.
const LABELS = {
  started: 'LLM 요청 시작', working: 'LLM 처리 중', thinking: '응답 준비 중',
  responding: '답변 작성 중', tool: '도구 처리 이벤트 수신', completed: 'LLM 응답 완료',
  retrying: '공급자 재연결 중', diagnostic: 'CLI 진단 출력 수신',
  provider_error: '공급자 오류 이벤트 수신',
  permission: 'CLI 권한 제한 감지', input: 'CLI 입력 요청 감지',
};
function failure(code, message) { return Object.assign(new Error(message), { code }); }
function classifyError(message) {
  if (/permission|approval|not allowed|denied|권한|승인/i.test(message)) return 'PERMISSION_REQUIRED';
  if (/authentication|unauthorized|not logged|log.?in|sign.?in|api.?key|인증|로그인/i.test(message)) return 'AUTH_REQUIRED';
  return 'PROVIDER_ERROR';
}
function diagnostic(message) {
  if (/permission (?:denied|required)|approval (?:required|needed)|requires? (?:permission|approval)|soft.denied|not allowed|requiresPermission|권한.*거부/i.test(message)) return 'permission';
  if (/reconnect|retrying|retry attempt/i.test(message)) return 'retrying';
  return 'diagnostic';
}
function createEvents(provider, onEvent = () => {}) {
  let bytes = 0, warning = null;
  const emit = (activity, extra = {}) => onEvent({ activity, label: LABELS[activity], responseBytes: bytes, ...extra });
  const text = value => { if (typeof value === 'string') bytes += Buffer.byteLength(value); };
  function record(r) {
    // These are protocol requests, not keywords found inside generated game code.
    if (r.type === 'control_request' || /\/requestApproval$|\/requestUserInput$|elicitation\/request$/.test(r.method || '')) {
      const permission = r.request?.subtype === 'can_use_tool' || /Approval$/.test(r.method || '');
      emit(permission ? 'permission' : 'input');
      throw failure(permission ? 'PERMISSION_REQUIRED' : 'INPUT_REQUIRED', permission
        ? 'CLI가 별도 실행 승인을 요청했습니다. 현재 응답 생성 연결은 터미널 승인을 전달하지 않습니다. 요청을 자동 승인하지 않았으며 기존 초안은 유지했습니다. 도구 실행 없이 제공된 소스를 수정하도록 다시 요청하세요.'
        : 'CLI가 추가 입력을 요청했습니다. 현재 연결은 터미널 질문에 응답할 수 없습니다. 서버 PC에서 CLI 로그인·설정을 확인한 뒤 다시 요청하세요. 일반 작업 질문은 대화 답변으로 요청할 수 있습니다.');
    }
    if (provider === 'codex') {
      if (['thread.started', 'turn.started'].includes(r.type)) emit('started');
      else if (r.type === 'turn.completed') emit('completed');
      else if (r.type === 'turn.failed') { const message = r.error?.message || 'Codex 작업이 실패했습니다.'; throw failure(classifyError(message), message); }
      else if (r.type === 'error') emit(/reconnect|retry/i.test(r.message || '') ? 'retrying' : 'provider_error'); // Only turn.failed is terminal.
      else if (r.type?.startsWith('item.')) {
        if (r.item?.type === 'agent_message') { if (r.type === 'item.completed') text(r.item.text); emit('responding'); }
        else emit(r.item?.type === 'reasoning' ? 'thinking' : 'tool');
      }
    } else if (provider === 'claude') {
      if (r.type === 'system') emit(r.subtype === 'init' ? 'started' : 'working');
      else if (r.type === 'stream_event') {
        const e = r.event;
        if (e?.delta?.type === 'text_delta') { text(e.delta.text); emit('responding'); }
        else emit(e?.delta?.type === 'thinking_delta' || e?.content_block?.type === 'thinking' ? 'thinking' : 'working');
      } else if (r.type === 'assistant') emit('responding');
      else if (r.type === 'result') {
        if (r.is_error) { const message = r.result || r.errors?.join('; ') || 'Claude 작업이 실패했습니다.'; throw failure(classifyError(message), message); }
        if (r.permission_denials?.length) { warning = 'CLI가 도구 실행 권한을 거부했습니다. 답변과 실제 변경 내용을 확인하세요.'; emit('permission', { warning }); }
        emit('completed');
      }
    } else if (provider === 'antigravity') {
      if (r.event === 'init') emit('started');
      else if (r.event === 'step_update') {
        const step = r.step_update || {};
        if (step.step_type === 'agent_response') { text(step.text_delta); emit('responding'); }
        else if (step.step_type === 'tool') {
          if (step.tool_info?.error && classifyError(JSON.stringify(step.tool_info.error)) === 'PERMISSION_REQUIRED') {
            warning = 'CLI가 도구 실행 권한을 거부했습니다. 답변과 실제 변경 내용을 확인하세요.'; emit('permission', { warning });
          } else emit('tool');
        } else emit('working');
      } else if (r.event === 'result') {
        if (r.result?.status !== 'SUCCESS') { const message = r.result?.error || 'Antigravity 작업이 실패했습니다.'; throw failure(classifyError(message), message); }
        emit('completed');
      }
    } else if (provider === 'openai') {
      if (r.type === 'response.output_text.delta') { text(r.delta); emit('responding'); }
      else if (r.type === 'response.completed') emit('completed');
      else emit('working');
    }
  }
  return { record, diagnostic(message) { const activity = diagnostic(message); if (activity === 'permission') warning = 'CLI 권한 제한 안내가 수신됐습니다. 답변과 실제 변경 내용을 확인하세요.'; emit(activity, { ...(warning ? { warning } : {}) }); } };
}
function jsonLines(onRecord) {
  let buffer = '';
  const line = value => { let record; try { record = JSON.parse(value); } catch { return; } if (record && typeof record === 'object') onRecord(record); };
  return { push(chunk) { buffer += chunk; let at; while ((at = buffer.indexOf('\n')) >= 0) { line(buffer.slice(0, at)); buffer = buffer.slice(at + 1); } }, end() { if (buffer.trim()) line(buffer); buffer = ''; } };
}
module.exports = { LABELS, failure, classifyError, createEvents, jsonLines };
