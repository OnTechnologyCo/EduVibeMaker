import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, resample, textureCompress, meshopt, weld, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const [,, inp, outp] = process.argv;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inp);
const root = doc.getRoot();
// drop eye normal map
for (const m of root.listMaterials()) { if (m.getName() === 'Eyes') m.setNormalTexture(null); }
await doc.transform(dedup(), prune(), resample({ tolerance: 0.0005 }));
// per-slot sizes
const size = { Skin: [1024, 1024], Cloth: [1024], Hair: [512, 512], Brows: [512, 512], Eyes: [128] };
await doc.transform(
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86, slots: /baseColor/, resize: [1024, 1024] }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 90, slots: /normal/, resize: [1024, 1024] }),
);
// shrink small-material textures further
for (const t of root.listTextures()) {
  const users = t.listParents().filter(p => p.propertyType === 'Material').map(m => m.getName());
  if (users.every(n => n === 'Hair' || n === 'Brows') || users.every(n => n === 'Eyes')) {
    const s = users[0] === 'Eyes' ? 128 : 512;
    const buf = await sharp(Buffer.from(t.getImage())).resize(s, s).webp({ quality: 86 }).toBuffer();
    t.setImage(new Uint8Array(buf));
  }
  console.log('tex', users.join('/'), t.getMimeType(), (t.getImage().byteLength / 1024).toFixed(0) + 'KB');
}
await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(outp, doc);
console.log('anims', root.listAnimations().length);
