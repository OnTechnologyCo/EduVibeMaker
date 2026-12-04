import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
// Avoid libvips retaining fixture file handles on Windows.
sharp.cache(false);
const require = createRequire(import.meta.url);
const { glob } = require('glob');
const tool = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(tool, 'node_modules/@gltf-transform/cli/bin/cli.js');

test('image/model pipeline, CLI override and invalid inputs', async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'arcade-assets-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const pixels = Buffer.from(Array.from({ length: 32 * 32 * 3 }, (_, i) => (i * 31) % 256));
  const png = await sharp(pixels, { raw: { width: 32, height: 32, channels: 3 } }).png().toBuffer();
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0,0,0, 1,0,0, 0,1,0])).setBuffer(buffer);
  const uv = doc.createAccessor().setType('VEC2').setArray(new Float32Array([0,0, 1,0, 0,1])).setBuffer(buffer);
  const texture = doc.createTexture().setImage(png).setMimeType('image/png');
  const material = doc.createMaterial('Cloth').setBaseColorTexture(texture);
  const primitive = doc.createPrimitive().setAttribute('POSITION', positions).setAttribute('TEXCOORD_0', uv).setMaterial(material);
  const node = doc.createNode('Triangle').setMesh(doc.createMesh().addPrimitive(primitive));
  doc.createScene().addChild(node);
  const input = path.join(tmp, 'input.glb'), output = path.join(tmp, 'output.glb');
  await new NodeIO().write(input, doc);
  await t.test('normal model optimizes and decodes with material/texture preserved', async () => {
    const result = spawnSync(process.execPath, [path.join(tool, 'optimize.mjs'), input, output], { encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, 0, result.stderr);
    await MeshoptDecoder.ready;
    const decoded = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(output);
    const mesh = decoded.getRoot().listMeshes()[0];
    assert.equal(mesh.listPrimitives()[0].getAttribute('POSITION').getCount(), 3);
    assert.equal(decoded.getRoot().listMaterials()[0].getName(), 'Cloth');
    const image = decoded.getRoot().listTextures()[0];
    assert.equal(image.getMimeType(), 'image/webp');
    assert.equal((await sharp(image.getImage()).metadata()).format, 'webp');
  });
  await t.test('bounded SVG rasterizes to a valid image', async () => {
    const svg = path.join(tmp, 'input.svg');
    await fs.writeFile(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#4678bf"/></svg>');
    const target = path.join(tmp, 'svg.webp');
    await sharp(svg).webp().toFile(target);
    const meta = await sharp(target).metadata();
    assert.equal(meta.width, 16); assert.equal(meta.height, 16); assert.equal(meta.format, 'webp');
  });
  await t.test('malformed image rejects', async () => {
    await assert.rejects(sharp(Buffer.from('<svg>broken')).png().toBuffer());
  });
  await t.test('malformed model fails without creating output', async () => {
    const bad = path.join(tmp, 'bad.glb'), target = path.join(tmp, 'bad-output.glb');
    await fs.writeFile(bad, 'not a model');
    const result = spawnSync(process.execPath, [path.join(tool, 'optimize.mjs'), bad, target], { encoding: 'utf8', timeout: 30000 });
    assert.notEqual(result.status, 0); await assert.rejects(fs.stat(target), { code: 'ENOENT' });
  });
  await t.test('CLI inspect remains functional with patched glob', () => {
    const result = spawnSync(process.execPath, [cli, 'inspect', input], { encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /Cloth/);
  });
  await t.test('glob matches files and rejects pre-cancelled traversal', async () => {
    assert.deepEqual((await glob('*.glb', { cwd: tmp })).sort(), ['bad.glb', 'input.glb', 'output.glb']);
    const control = new AbortController(); control.abort(new Error('test cancellation'));
    await assert.rejects(glob('**/*', { cwd: tmp, signal: control.signal }), /test cancellation/);
  });
});
