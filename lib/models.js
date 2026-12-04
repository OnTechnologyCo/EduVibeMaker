'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/[\]-]{0,159}$/;
const EFFORTS = {
  claude: ['low', 'medium', 'high', 'xhigh', 'max'],
  codex: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
  antigravity: ['low', 'medium', 'high', 'xhigh', 'max'],
  openai: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
};
const EXAMPLES = {
  claude: ['opus', 'sonnet', 'haiku', 'fable'],
  codex: ['gpt-6.1-sol', 'gpt-6-astra'],
  antigravity: ['gemini-3.1-pro-high', 'gemini-3.1-pro-low', 'claude-sonnet-4-6'],
  openai: ['gpt-6.1-sol', 'gpt-6-astra'],
};
function modelEfforts(id, model) {
  if (id === 'openai') {
    if (/^gpt-6(?:[.-]|$)/.test(model)) return ['low', 'medium', 'high', 'xhigh', 'max'];
    if (/^(gpt-4|gpt-3|chatgpt-4)/.test(model)) return [];
  }
  return EFFORTS[id] || [];
}
function uniqueModels(items) {
  const seen = new Set();
  return items.filter(item => {
    if (typeof item.id !== 'string' || !MODEL_ID.test(item.id) || seen.has(item.id)) return false;
    seen.add(item.id); return true;
  }).slice(0, 500);
}
function codexModels(file = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'models_cache.json')) {
  try {
    if (fs.statSync(file).size > 4 * 1024 * 1024) return [];
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return uniqueModels((Array.isArray(data.models) ? data.models : []).filter(m => m && (!m.visibility || m.visibility === 'list')).map(m => ({
      id: m.slug, label: String(m.display_name || m.slug).slice(0, 160),
      efforts: Array.isArray(m.supported_reasoning_levels) ? [...new Set(m.supported_reasoning_levels.map(v => v.effort).filter(v => EFFORTS.codex.includes(v)))] : modelEfforts('codex', m.slug),
    })));
  } catch { return []; }
}
function localCatalog(id) {
  const cached = id === 'codex' ? codexModels() : [];
  return {
    models: cached.length ? cached : (EXAMPLES[id] || []).map(model => ({ id: model, label: model, efforts: modelEfforts(id, model) })),
    efforts: EFFORTS[id] || [], source: cached.length ? 'cache' : 'examples',
    note: cached.length ? '서버 PC의 Codex 모델 목록입니다. 목록이 오래되면 터미널에서 Codex에 로그인한 뒤 새로 불러오세요.' :
      id === 'claude' ? 'Claude 모델 별칭입니다. 전체 모델 ID도 직접 입력할 수 있습니다. 계정·CLI 버전에 따라 지원 여부가 달라집니다.' :
      '입력 예시입니다. 실제 사용 가능 여부는 계정·CLI 버전에 따라 다릅니다. 목록에 없는 모델도 직접 입력할 수 있습니다.',
  };
}
function parseAntigravityModels(output) {
  const plain = output.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
  return uniqueModels(plain.split(/\r?\n/).flatMap(line => {
    const parts = line.trim().split(/\t+| {2,}/), id = parts.shift();
    if (!id || /^id$/i.test(id) || !parts.length) return [];
    return [{ id, label: parts.join(' ').slice(0, 160), efforts: modelEfforts('antigravity', id) }];
  }));
}
async function discoverModels(id, config, { locate, runProcess, fetcher = fetch } = {}) {
  const result = localCatalog(id);
  try {
    if (id === 'antigravity') {
      const cli = locate(id, config.path);
      if (!cli) throw new Error('Antigravity CLI를 찾지 못했습니다. 설치·로그인 후 새로 불러오세요.');
      const output = await runProcess(cli.executable, [...cli.prefix, 'models'], { cwd: os.tmpdir(), timeout: 15000, env: { NO_COLOR: '1' } });
      const models = parseAntigravityModels(output);
      if (!models.length) throw new Error('CLI에서 모델 목록을 받지 못했습니다. 로그인과 버전을 확인하세요.');
      return { ...result, models, source: 'cli', note: '서버 PC의 Antigravity CLI에서 불러온 모델입니다.' };
    }
    if (id === 'openai') {
      const apiKey = config.apiKey || process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error('API 키를 입력하고 새로 불러오면 계정의 모델 목록을 표시합니다.');
      const response = await fetcher('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(`모델 조회 실패 (HTTP ${response.status}). API 키와 계정 권한을 확인하세요.`);
      const data = await response.json();
      // The list API does not advertise Responses/effort capabilities. Exclude obvious non-text endpoints only.
      const models = uniqueModels((Array.isArray(data.data) ? data.data : []).filter(m => m && typeof m.id === 'string' && !/(embedding|moderation|whisper|tts|dall-e|image|audio|realtime|sora)/i.test(m.id)).map(m => ({ id: m.id, label: m.id, efforts: modelEfforts(id, m.id) }))).sort((a, b) => a.id.localeCompare(b.id));
      if (!models.length) throw new Error('텍스트 모델 목록이 비어 있습니다. 계정의 모델 ID를 직접 입력하세요.');
      return { ...result, models, source: 'api', note: 'API 계정의 텍스트 모델 후보입니다. Responses API·추론 지원 여부는 모델마다 다르며 실제 대화 시 확인됩니다.' };
    }
    return result;
  } catch (error) {
    return { ...result, note: result.note + ' ' + (id === 'openai' && !/^모델 조회 실패|^API 키를|^텍스트 모델/.test(error.message) ? '모델 조회에 실패했습니다. 네트워크를 확인하고 다시 시도하세요.' : error.message) };
  }
}
function validateEffort(id, config) {
  const effort = config.effort ?? '';
  const catalog = localCatalog(id), known = catalog.models.find(m => m.id === config.model);
  const allowed = known?.efforts || modelEfforts(id, config.model || '');
  if (typeof effort !== 'string' || (effort && !allowed.includes(effort))) throw new Error('선택한 모델의 추론 수준을 확인하세요. 지원하지 않으면 자동을 선택하세요.');
  return effort;
}
module.exports = { MODEL_ID, localCatalog, modelEfforts, codexModels, parseAntigravityModels, discoverModels, validateEffort };
