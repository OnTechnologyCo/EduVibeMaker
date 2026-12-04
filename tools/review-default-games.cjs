// Re-run only after reviewing the actual changed files; this records hashes, not legal clearance.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.resolve(__dirname, '..');
const ids = JSON.parse(fs.readFileSync(path.join(root, 'installer/default-games.json'), 'utf8'));
const evidence = { ludo: 'tests/ludo/make-cover.js; tests/ludo/engine.test.js', mahjong: 'tests/mahjong/cover.js; tests/mahjong/model200.js', 'block-puzzle': 'tests/block-puzzle/cover-gen.js; tests/block-puzzle/test.js' };
for (const id of ids) {
  const dir = path.join(root, 'titles', id), meta = JSON.parse(fs.readFileSync(path.join(dir, 'game.json'), 'utf8'));
  const credits = `${meta.title} — 기본 설치 게임 검토 기록\n\n출처: 억만 아케이드 기존 저장소, 초기 커밋 965bd41. 기존 저작자 고지 없음.\n검토 대상: index.html, game.json, cover.svg와 이번 제작 기록.\n보드/패/블록 그림은 HTML 안의 SVG·캔버스 도형과 프로젝트의 표지 생성 코드로 구성됩니다.\n표지 생성 근거: ${evidence[id]}\n효과음은 WebAudio 합성입니다. 외부 이미지·음원·폰트 파일·라이브러리는 포함하지 않습니다.\n이번 변경: 외부 Google Fonts 로딩 제거, 시스템 글꼴 사용, 파일별 SHA-256 기록. AI 보조 사용.\n기존 소스의 전체 제작 과정을 독립적으로 증명한 것은 아닙니다. 파일 구성·저장소 이력·생성 스크립트를 확인했습니다.\n별도의 공개 라이선스를 부여하거나 소유자의 권리를 포기하지 않습니다.\n상표·특허·지역별 규제·전 세계 법적 무침해를 보증하지 않습니다. 다른 게임은 이 검토에 포함되지 않습니다.\n`;
  fs.writeFileSync(path.join(dir, 'CREDITS.txt'), credits);
  const files = fs.readdirSync(dir).filter(f => f !== 'RIGHTS_MANIFEST.json').sort().map(name => ({
    path: name,
    sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex'),
    source: name === 'CREDITS.txt' ? 'Current AI-assisted package review' : `Repository commit 965bd41; titles/${id}/${name}`,
    method: name === 'cover.svg' ? `Procedural SVG; generation evidence: ${evidence[id]}` : name === 'index.html' ? 'Existing repository game code with inline procedural graphics and synthesized sound; external fonts removed in this change' : 'Project metadata / review documentation',
    aiAssisted: name === 'CREDITS.txt' || name === 'index.html',
    thirdPartyAssetsObserved: false,
    license: 'No additional open-source license granted; existing owner rights retained',
  }));
  fs.writeFileSync(path.join(dir, 'RIGHTS_MANIFEST.json'), JSON.stringify({ schemaVersion: 1, gameId: id, reviewedAt: new Date().toISOString(), review: 'Repository file inventory, procedural graphics generators, network/asset references and bundled file hashes checked. External Google Fonts loading removed.', limitations: 'Review does not establish the entire historical authorship chain, worldwide legal clearance, trademark or patent clearance, or clearance of other games.', files }, null, 2) + '\n');
}
console.log('Recorded provenance and hashes for: ' + ids.join(', '));
