import { NodeIO } from '@gltf-transform/core';
const doc = await new NodeIO().read(process.argv[2]);
for (const a of doc.getRoot().listAnimations()) {
  if (!process.argv.slice(3).includes(a.getName())) continue;
  const ch = a.listChannels();
  const pel = ch.filter(c => ['pelvis','root'].includes(c.getTargetNode().getName()) && c.getTargetPath()==='translation');
  for (const c of pel) { const o = c.getSampler().getOutput().getArray(); const n=o.length/3; console.log(a.getName(), c.getTargetNode().getName(), 'frames', n, 'first', [...o.slice(0,3)].map(v=>v.toFixed(3)), 'mid', [...o.slice(3*Math.floor(n/2),3*Math.floor(n/2)+3)].map(v=>v.toFixed(3)), 'last', [...o.slice(-3)].map(v=>v.toFixed(3))); }
  console.log(a.getName(), 'channels', ch.length, 'paths', [...new Set(ch.map(c=>c.getTargetPath()))], 'interp', ch[0].getSampler().getInterpolation());
}
const nodes = doc.getRoot().listNodes(); console.log(nodes.slice(0,6).map(n=>n.getName()+' t='+n.getTranslation().map(v=>v.toFixed(3))+' r='+n.getRotation().map(v=>v.toFixed(3))+' s='+n.getScale()));
