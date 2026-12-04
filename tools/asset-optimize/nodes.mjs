import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
const r = doc.getRoot();
function walk(n, d) { const m = n.getMesh(); const s = n.getSkin(); console.log(' '.repeat(d*2) + n.getName() + (m ? ' [mesh ' + m.getName() + ' prims=' + m.listPrimitives().length + ' v=' + m.listPrimitives().map(p=>p.getAttribute('POSITION').getCount()).join('+') + ']' : '') + (s ? ' {skin}' : '') + ' t=' + n.getTranslation().map(v=>v.toFixed(2)) + ' s=' + n.getScale().map(v=>v.toFixed(2))); if (d < 12) n.listChildren().forEach(c => walk(c, d+1)); }
for (const sc of r.listScenes()) sc.listChildren().forEach(n => walk(n, 0));
console.log('anims', r.listAnimations().map(a => a.getName()).join(', '));
console.log('tex', r.listTextures().map(t => t.getName()+':'+t.getMimeType()+':'+(t.getSize()||[]).join('x')).join(', '));
