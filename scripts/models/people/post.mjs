// post.mjs in.glb… --out=dir [--tex=768] : a person from build.py → a small game file.
// Fewer triangles (most of them stay in the face), one mesh per material, compact vertices, WebP.
import fs from 'node:fs';
import path from 'node:path';
import { dedup, joinPrimitives, prune, quantize, simplifyPrimitive, textureCompress, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { io } from '../scan.mjs';

/** Triangles each part may keep. Parts that are not named here are small already. */
const KEEP = { head: 2100, hands: 900, skin: 800, outfit: 2700, shoes: 700, hair: 1700, hat: 900, scarf: 600 };
const args = process.argv.slice(2), option = (name, value) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? value;
const out = option('out', 'public/models/people'), size = Number(option('tex', 768));
await MeshoptSimplifier.ready;

for (const file of args.filter((a) => !a.startsWith('--'))) {
  const doc = await io.read(file), root = doc.getRoot(), scene = root.listScenes()[0], groups = new Map();
  let skin = null, triangles = 0;
  for (const node of scene.listChildren()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    skin = node.getSkin();
    for (const primitive of mesh.listPrimitives()) {
      weldPrimitive(primitive);
      const have = primitive.getIndices().getCount() / 3, want = KEEP[mesh.getName()] ?? have;
      if (want < have) simplifyPrimitive(primitive, { simplifier: MeshoptSimplifier, ratio: want / have, error: 0.02, lockBorder: false });
      triangles += primitive.getIndices().getCount() / 3;
      const material = primitive.getMaterial();
      groups.set(material, [...(groups.get(material) ?? []), primitive]);
    }
    node.dispose();
  }
  const name = path.basename(file, '.glb');
  for (const [material, primitives] of groups) {
    const joined = primitives.length > 1 ? joinPrimitives(primitives) : primitives[0];
    scene.addChild(doc.createNode(material.getName()).setMesh(doc.createMesh(material.getName()).addPrimitive(joined)).setSkin(skin));
  }
  await doc.transform(
    dedup(), prune({ keepLeaves: true }),
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8, quantizeWeight: 8 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 84 }),
  );
  await io.write(path.join(out, `${name}.glb`), doc);
  console.log(`${name.padEnd(16)} ${triangles} triangles, ${(fs.statSync(path.join(out, `${name}.glb`)).size / 1024).toFixed(0)} KB`);
}
