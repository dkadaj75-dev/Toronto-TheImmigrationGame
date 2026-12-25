// clips.mjs — the clips of the reference character on their own: bones and turns, no body, no pictures.
// Everybody without clips of their own borrows them (tuning.character.sharedClips, game/sharedclips.ts).
//   node scripts/models/people/clips.mjs public/models/Natalia.glb public/models/people/clips.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample } from '@gltf-transform/functions';

const [source, target] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(source), root = doc.getRoot();
root.listScenes()[0].setExtras({ height: +standingHeight().toFixed(4) }); // the body these clips were made for
for (const node of root.listNodes()) { node.setMesh(null); node.setSkin(null); }
for (const list of [root.listMeshes(), root.listSkins(), root.listMaterials(), root.listTextures()]) for (const item of list) item.dispose();
for (const clip of root.listAnimations()) for (const channel of clip.listChannels()) {
  // Bone lengths belong to the body; only the hips travel.
  if (channel.getTargetPath() === 'rotation' || (channel.getTargetPath() === 'translation' && /Hips$/.test(channel.getTargetNode()?.getName() ?? ''))) continue;
  const sampler = channel.getSampler(); channel.dispose(); sampler?.dispose();
}
await doc.transform(resample({ tolerance: 1e-3 }), dedup());
for (const clip of root.listAnimations()) for (const channel of clip.listChannels()) {
  if (channel.getTargetPath() !== 'rotation') continue;
  const output = channel.getSampler().getOutput(); // a sixteenth of a millimetre at arm's length
  if (output.getComponentType() === 5126) output.setArray(Int16Array.from(output.getArray(), (value) => Math.round(value * 32767))).setNormalized(true);
}
await doc.transform(prune({ keepLeaves: true, keepAttributes: false }));
await io.write(target, doc);
console.log(root.listAnimations().map((clip) => `${clip.getName()} ${Math.max(...clip.listSamplers().map((s) => s.getInput().getMax([])[0])).toFixed(1)}s`).join(', '));

/** Height of the reference body in its rest pose: every vertex, carried by the bone that holds it most. */
function standingHeight() {
  let low = Infinity, high = -Infinity;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(), skin = node.getSkin();
    if (!mesh || !skin) continue;
    const inverse = skin.getInverseBindMatrices(), worlds = skin.listJoints().map((joint) => joint.getWorldMatrix());
    const ups = worlds.map((world, i) => { // the row of world × inverse bind that gives a vertex its height
      const bind = inverse.getElement(i, []);
      return [0, 1, 2, 3].map((c) => world[1] * bind[c * 4] + world[5] * bind[c * 4 + 1] + world[9] * bind[c * 4 + 2] + world[13] * bind[c * 4 + 3]);
    });
    for (const primitive of mesh.listPrimitives()) {
      const at = primitive.getAttribute('POSITION'), joints = primitive.getAttribute('JOINTS_0'), weights = primitive.getAttribute('WEIGHTS_0');
      for (let i = 0; i < at.getCount(); i++) {
        const w = weights.getElement(i, []), [x, y, z] = at.getElement(i, []), up = ups[joints.getElement(i, [])[w.indexOf(Math.max(...w))]];
        const height = up[0] * x + up[1] * y + up[2] * z + up[3];
        low = Math.min(low, height); high = Math.max(high, height);
      }
    }
  }
  return high - low;
}
