import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) { const doc = await io.read(f); const r = doc.getRoot();
 console.log(f.split('um/')[1], '|', r.listAnimations().map(a => { let mx = 0; a.listSamplers().forEach(s => mx = Math.max(mx, s.getInput().getMax([])[0])); return a.getName() + ':' + mx.toFixed(2); }).join(' '), '| tex', r.listTextures().map(t => (t.getSize()||[]).join('x')).join(','), '| mats', r.listMaterials().length); }
