import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(process.argv[2]); const r = doc.getRoot();
let anim = 0, mesh = 0, img = 0, keys = 0;
for (const a of r.listAnimations()) { let s = 0; for (const sm of a.listSamplers()) { s += sm.getInput().getByteLength() + sm.getOutput().getByteLength(); keys += sm.getInput().getCount(); } anim += s; console.log('anim', a.getName(), (s/1024).toFixed(0)+'KB', 'ch', a.listChannels().length, 'frames', a.listSamplers()[0].getInput().getCount()); }
for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { for (const at of p.listAttributes()) mesh += at.getByteLength(); if (p.getIndices()) mesh += p.getIndices().getByteLength(); }
for (const t of r.listTextures()) img += t.getImage().byteLength;
console.log('raw anim', (anim/1024).toFixed(0), 'KB mesh', (mesh/1024).toFixed(0), 'KB img', (img/1024).toFixed(0), 'KB');
