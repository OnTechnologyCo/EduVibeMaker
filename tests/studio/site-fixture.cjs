'use strict';
function context(prompt) { return JSON.parse(prompt.split('\n현재 사이트 전체 자료:\n')[1].split('\n최근 대화:\n')[0]); }
function messages(prompt) { return JSON.parse(prompt.split('\n최근 대화:\n')[1].split('\n')[0]); }
function analysis(prompt) { const c = context(prompt); return JSON.stringify({ reply: '기존 메인 소스와 회원 계약을 확인했습니다. 기존 함수를 보존하고 요청한 부분만 변경합니다.', findings: [{ feature: '현재 화면 문서 구조 유지', evidence: c.files[c.sourceFile].slice(0, 100) }] }); }
module.exports = { context, messages, analysis, isAnalysis: prompt => prompt.includes('이번 단계는 수정 전 분석 전용이다.') };
