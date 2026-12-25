// post.mjs in.glb… --out=dir : packs what Blender exported (smaller vertices, textures of the asked size).
import path from 'node:path';
import { io, finish, bounds } from './scan.mjs';
// Carried things are small on screen and can be many; furniture gets the default.
const SMALL = { tris: 5000, tex: 256 };
// 512 px is plenty at this camera distance; things with something to read keep more.
const READ = ['menu_board', 'blackboard', 'cafe_counter', 'service_desk', 'hotdog_cart', 'poster_canada', 'poster_raccoon', 'dj_booth', 'corkboard', 'neon_rumba', 'now_serving', 'bookshelf'];
const LIMITS = Object.fromEntries(['snack', 'meal', 'rotten_food', 'dirty_dishes', 'donut', 'empty_bottle', 'coffee', 'beer', 'wine', 'hotdog', 'shot', 'double_double', 'book', 'frying_pan', 'wooden_spoon', 'kitchen_knife', 'rag', 'tongs', 'extinguisher', 'pen', 'hand_brush'].map((n) => [n, SMALL]));
const args = process.argv.slice(2); const out = args.find((a) => a.startsWith('--out='))?.slice(6) ?? 'public/models/kit'; const tex = +(args.find((a) => a.startsWith('--tex='))?.slice(6) ?? 512);
for (const f of args.filter((a) => !a.startsWith('--'))) {
  const doc = await io.read(f); const b = bounds(doc.getRoot().listScenes()[0]); const r = await finish(doc, path.join(out, path.basename(f)), { tris: 9000, tex: READ.includes(path.basename(f, '.glb')) ? 1024 : tex, ...LIMITS[path.basename(f, '.glb')] });
  // `wrist`: AssetDef.carryHandle of a thing drawn in the axes of the hand (blender/handy.py, held)
  const mats = doc.getRoot().listMaterials().length;
  console.log(`${path.basename(f, '.glb').padEnd(18)} ${b.size.map((v) => v.toFixed(2)).join('×')} m  floor ${b.lo[1].toFixed(3)}  wrist ${[0, 1, 2].map((i) => (-b.lo[i] - (i === 1 ? 0 : b.size[i] / 2)).toFixed(3)).join(' ')}  ${r.tris} tris  ${mats} mat  ${r.kb} KB  [${doc.getRoot().listNodes().map((n) => n.getName()).filter((n) => n && n !== 'body').join(' ')}]`);
}
