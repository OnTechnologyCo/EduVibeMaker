// 용사 키우기 3D 에셋 빌드: KayKit(CC0) + Quaternius Ultimate Monsters(CC0) -> meshopt GLB
import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, meshopt, mergeDocuments, textureCompress, quantize, unpartition } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const IH = '../ih3d';
const ADV = IH + '/KayKit-Character-Pack-Adventures-1.0-main/addons/kaykit_character_pack_adventures';
const SKL = IH + '/KayKit-Character-Pack-Skeletons-1.0-main/addons/kaykit_character_pack_skeletons';
const DUN = IH + '/KayKit-Dungeon-Remastered-1.0-main/addons/kaykit_dungeon_remastered/Assets/gltf';
const FOR = IH + '/kforest/KayKit_Forest_Nature_Pack_1.0_FREE/Assets/gltf';
const UM = IH + '/um';
const OUT = process.argv[2] || '../../../../../../../Local/BillionArcade/titles/idle-hero-next/assets';
const only = process.argv[3] ? new RegExp(process.argv[3]) : null;
fs.mkdirSync(OUT + '/m', { recursive: true });

async function finish(doc, out, texSize, fmt) {
  const root = doc.getRoot();
  await doc.transform(unpartition(), dedup(), prune({ keepAttributes: false }), resample({ tolerance: 0.0008 }));
  if (texSize) {
    for (const t of root.listTextures()) {
      const img = t.getImage(); if (!img) continue;
      let s = sharp(Buffer.from(img)).resize(texSize, texSize, { kernel: texSize <= 64 ? 'nearest' : 'lanczos3' });
      const buf = fmt === 'webp' ? await s.webp({ quality: 90 }).toBuffer() : await s.png({ compressionLevel: 9 }).toBuffer();
      t.setImage(new Uint8Array(buf)); t.setMimeType(fmt === 'webp' ? 'image/webp' : 'image/png');
      if (t.getURI()) t.setURI(t.getURI().replace(/\.\w+$/, fmt === 'webp' ? '.webp' : '.png'));
    }
  }
  await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(out, doc);
  const st = fs.statSync(out).size;
  console.log(path.basename(out), (st / 1024).toFixed(1) + 'KB', 'anims=' + root.listAnimations().map(a => a.getName()).join(','));
  return st;
}
function keepAnims(doc, map) {
  for (const a of doc.getRoot().listAnimations()) {
    const n = a.getName();
    if (map[n]) a.setName(map[n]); else killAnim(a);
  }
}
function killAnim(a) { for (const sm of a.listSamplers()) { const i = sm.getInput(), o = sm.getOutput(); sm.dispose(); } for (const c of a.listChannels()) c.dispose(); a.dispose(); }
function dropAnims(doc) { for (const a of doc.getRoot().listAnimations()) killAnim(a); }

let total = 0;
// ------------------------------------------------------------------ 용사 + 장비
if (!only || only.test('hero')) {
  const doc = await io.read(ADV + '/Characters/gltf/Knight.glb');
  keepAnims(doc, {
    Idle: 'idle', '2H_Melee_Idle': 'idle2', Running_A: 'run',
    '1H_Melee_Attack_Slice_Diagonal': 'atk1', '1H_Melee_Attack_Chop': 'atk1b',
    '2H_Melee_Attack_Slice': 'atk2', '2H_Melee_Attack_Chop': 'atk2b', '2H_Melee_Attack_Spinning': 'spin',
    Spellcast_Shoot: 'cast', Spellcast_Raise: 'raise', Hit_A: 'hit', Death_A: 'death', Cheer: 'cheer',
  });
  const scene = doc.getRoot().listScenes()[0];
  const gear = doc.createNode('Gear');
  scene.addChild(gear);
  const extra = [
    [ADV + '/Characters/gltf/Barbarian.glb', ['Barbarian_Hat', '2H_Axe', 'Barbarian_Round_Shield']],
    [ADV + '/Characters/gltf/Mage.glb', ['Mage_Hat']],
    [ADV + '/Characters/gltf/Rogue.glb', ['Knife']],
    [SKL + '/Characters/gltf/Skeleton_Warrior.glb', ['Skeleton_Warrior_Helmet']],
    [ADV + '/Assets/gltf/sword_1handed.gltf', ['sword_1handed']],
    [ADV + '/Assets/gltf/sword_2handed_color.gltf', ['sword_2handed_color']],
    [ADV + '/Assets/gltf/shield_round_color.gltf', ['shield_round_color']],
    [ADV + '/Assets/gltf/shield_spikes_color.gltf', ['shield_spikes_color']],
    [ADV + '/Assets/gltf/shield_square_color.gltf', ['shield_square_color']],
    [SKL + '/Assets/gltf/Skeleton_Blade.gltf', ['Skeleton_Blade']],
    [SKL + '/Assets/gltf/Skeleton_Shield_Small_A.gltf', ['Skeleton_Shield_Small_A']],
    [DUN + '/chest_gold.glb', ['chest_gold']],
    [DUN + '/coin.gltf.glb', ['coin']],
  ];
  for (const [file, names] of extra) {
    const src = await io.read(file);
    dropAnims(src);
    mergeDocuments(doc, src);
    const scs = doc.getRoot().listScenes();
    const sc = scs[scs.length - 1];
    const found = [];
    const walk = n => { if (names.includes(n.getName())) found.push(n); n.listChildren().forEach(walk); };
    sc.listChildren().forEach(walk);
    for (const n of found) {
      const p = n.getParentNode(); if (p) p.removeChild(n); else sc.removeChild(n);
      n.setSkin(null);
      gear.addChild(n);
    }
    if (found.length !== names.length) console.warn('missing', file, names, found.map(n => n.getName()));
    sc.dispose();
  }
  // 빈 스킨/노드는 prune이 정리
  total += await finish(doc, OUT + '/hero.glb', 256, 'png');
}

// ------------------------------------------------------------------ 몬스터
const BLOB = { Idle: 'idle', Walk: 'move', Bite_Front: 'attack', HitRecieve: 'hit', Death: 'death' };
const BIG = { Idle: 'idle', Run: 'move', Punch: 'attack', HitReact: 'hit', Death: 'death' };
const FLY = { Flying_Idle: 'idle', Fast_Flying: 'move', Headbutt: 'attack', HitReact: 'hit', Death: 'death' };
const SKEL = { Idle: 'idle', Walking_D_Skeletons: 'move', '1H_Melee_Attack_Chop': 'attack', Hit_A: 'hit', Death_C_Skeletons: 'death' };
const MONS = {
  greenblob: [UM + '/Blob/GreenBlob.gltf', BLOB], frog: [UM + '/Big/Frog.gltf', BIG], mushnub: [UM + '/Blob/Mushnub.gltf', BLOB],
  mushnub2: [UM + '/Blob/Mushnub_Evolved.gltf', BLOB], spikyblob: [UM + '/Blob/GreenSpikyBlob.gltf', BLOB],
  glub: [UM + '/Flying/Glub.gltf', FLY], goleling: [UM + '/Flying/Goleling.gltf', FLY], hywirl: [UM + '/Flying/Hywirl.gltf', FLY],
  alien: [UM + '/Blob/Alien.gltf', BLOB], alienbig: [UM + '/Big/Alien.gltf', BIG],
  cactoro: [UM + '/Blob/Cactoro.gltf', BLOB], tribal: [UM + '/Flying/Tribal.gltf', FLY], dino: [UM + '/Big/Dino.gltf', BIG],
  monkroose: [UM + '/Big/Monkroose.gltf', BIG], cactorobig: [UM + '/Big/Cactoro.gltf', BIG],
  yeti: [UM + '/Blob/Yeti.gltf', BLOB], birb: [UM + '/Big/Birb.gltf', BIG], ghost: [UM + '/Flying/Ghost.gltf', FLY],
  pigeon: [UM + '/Flying/Pigeon.gltf', FLY], yetibig: [UM + '/Big/Yeti.gltf', BIG],
  squidle: [UM + '/Flying/Squidle.gltf', FLY], dragon: [UM + '/Flying/Dragon.gltf', FLY], orc: [UM + '/Blob/Orc.gltf', BLOB],
  orcbig: [UM + '/Big/Orc.gltf', BIG], dragonboss: [UM + '/Flying/Dragon_Evolved.gltf', FLY],
  skminion: [SKL + '/Characters/gltf/Skeleton_Minion.glb', SKEL], skwarrior: [SKL + '/Characters/gltf/Skeleton_Warrior.glb', SKEL],
  skrogue: [SKL + '/Characters/gltf/Skeleton_Rogue.glb', SKEL], skmage: [SKL + '/Characters/gltf/Skeleton_Mage.glb', { ...SKEL, '1H_Melee_Attack_Chop': undefined, Spellcast_Shoot: 'attack' }],
  ghostskull: [UM + '/Flying/Ghost_Skull.gltf', FLY], demonbig: [UM + '/Big/Demon.gltf', BIG],
};
for (const [id, [file, map]] of Object.entries(MONS)) {
  if (only && !only.test(id)) continue;
  const doc = await io.read(file);
  const m = {}; for (const k of Object.keys(map)) if (map[k]) m[k] = map[k];
  keepAnims(doc, m);
  if (id.startsWith('sk')) {
    // 해골 무기: 전사=도끼, 졸개=칼, 도적=칼 (Assets에서 병합)
    const weap = { skminion: 'Skeleton_Blade', skwarrior: 'Skeleton_Axe', skrogue: 'Skeleton_Blade', skmage: 'Skeleton_Staff' }[id];
    const src = await io.read(SKL + '/Assets/gltf/' + weap + '.gltf');
    dropAnims(src);
    mergeDocuments(doc, src);
    const scs = doc.getRoot().listScenes(); const sc = scs[scs.length - 1];
    const n = sc.listChildren()[0]; sc.removeChild(n); n.setName('Weapon');
    let slot = null; const walk = x => { if (x.getName() === 'handslot.r') slot = x; x.listChildren().forEach(walk); };
    doc.getRoot().listScenes()[0].listChildren().forEach(walk);
    slot.addChild(n); sc.dispose();
  }
  total += await finish(doc, OUT + '/m/' + id + '.glb', id.startsWith('sk') ? 256 : 32, 'png');
}

// ------------------------------------------------------------------ 배경 소품
if (!only || only.test('env')) {
  const doc = new (await import('@gltf-transform/core')).Document();
  doc.createBuffer();
  doc.createScene('env');
  const items = [
    ...['Tree_1_A', 'Tree_2_A', 'Tree_2_C', 'Tree_3_A', 'Tree_4_A', 'Tree_4_B', 'Tree_Bare_1_A', 'Tree_Bare_2_A', 'Bush_1_A', 'Bush_2_A', 'Bush_4_A', 'Rock_1_A', 'Rock_1_E', 'Rock_2_A', 'Rock_3_A', 'Rock_3_E', 'Rock_3_J', 'Grass_1_A', 'Grass_2_A'].map(n => [FOR + '/' + n + '_Color1.gltf', n]),
    ...['pillar', 'pillar_decorated', 'wall', 'wall_arched', 'wall_window_open', 'torch_mounted', 'banner_patternA_red', 'banner_shield_red', 'barrel_large', 'crates_stacked', 'column', 'candle_triple', 'rubble_large', 'floor_tile_large'].map(n => [DUN + '/' + n + '.gltf.glb', n]),
  ];
  for (const [file, name] of items) {
    const src = await io.read(file);
    dropAnims(src);
    mergeDocuments(doc, src);
    const scs = doc.getRoot().listScenes(); const sc = scs[scs.length - 1];
    const ns = sc.listChildren();
    let n = ns[0];
    if (ns.length > 1) { n = doc.createNode(name); ns.forEach(c => { sc.removeChild(c); n.addChild(c); }); }
    else sc.removeChild(n);
    n.setName(name);
    doc.getRoot().listScenes()[0].addChild(n);
    sc.dispose();
  }
  total += await finish(doc, OUT + '/env.glb', 256, 'png');
}
console.log('TOTAL', (total / 1024 / 1024).toFixed(2) + 'MB');
