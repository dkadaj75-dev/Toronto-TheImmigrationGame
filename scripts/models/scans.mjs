// scans.mjs [names…] — real furniture for the game: photographed products (Amazon Berkeley Objects,
// CC BY 4.0), CC0 scans from Poly Haven, household scans from Google Research, and the designer's
// own originals. Each line says where a model comes from and which pieces must be able to move.
// Sources are fetched once into CONDO_CACHE (default scripts/models/.cache). Credits: CREDITS.md.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { read, normalise, bounds, apply, mat, split, addBox, finish } from './scan.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const cache = process.env.CONDO_CACHE ?? path.join(here, '.cache');
const outDir = process.env.CONDO_OUT ?? path.join(root, 'public/models/kit');
const rawDir = process.env.CONDO_RAW ?? path.join(cache, 'raw');

/** [source, options]. `yaw` turns the front to +z; `parts` become separate nodes; `raw` = material for the Blender models. */
export const SCANS = {
  sofa: ['abo:B07BWL4C41', { tris: 7000 }],
  sofa_leather: ['abo:B07BKKLFDK', { tris: 7000 }],
  futon: ['abo:B07R3CYQ4Q', { tris: 7500 }],
  armchair: ['abo:B073G947W3', { tris: 5000 }],
  armchair_leather: ['abo:B075X2X4XS', { tris: 6500 }],
  recliner: ['abo:B07N2Z2WQV', { tris: 6500 }],
  beanbag: ['abo:B078J9MF2W', { tris: 4000 }],
  gaming_chair: ['abo:B07MMPT7C9', { tris: 7000 }],
  bed: ['abo:B07B4W81YX', { tris: 7000, tex: 1024 }],
  bed_metal: ['abo:B07B4W7X1Y', { tris: 7500 }],
  rug: ['abo:B071SHHZVZ', { tris: 1500, tex: 1024 }],
  nightstand: ['abo:B07QD6TXWS', { tris: 4000, parts: [{ node: 'drawer', pivot: [0, 0.54, 0.17], box: [[-0.27, 0.4825, 0.16], [0.27, 0.6, 0.22]] }],
    boxes: [['drawer', [-0.25, 0.492, -0.15], [0.25, 0.575, 0.169], '#e8dcc4', { open: '+y' }]] }],
  dresser: ['abo:B07HSHYZKN', { tris: 4000,
    parts: [['drawer_1', 0.223, 0.399], ['drawer_2', 0.424, 0.602], ['drawer_3', 0.624, 0.801]].map(([node, y0, y1]) => ({ node, pivot: [0, (y0 + y1) / 2, 0.2], box: [[-0.48, y0 - 0.004, 0.187], [0.48, y1 + 0.004, 0.24]] })),
    boxes: [['drawer_1', 0.24, 0.37], ['drawer_2', 0.44, 0.57], ['drawer_3', 0.64, 0.77]].map(([n, y0, y1]) => [n, [-0.44, y0, -0.18], [0.44, y1, 0.192], '#cfae7d', { open: '+y' }]) }],
  mirror: ['abo:B084DQ4YVX', { tris: 4000 }],
  tv_stand: ['abo:B07HSG5DGP', { tris: 4500 }],
  study_desk: ['abo:B07HSCRFTN', { tris: 4500, raw: true }],
  desk: ['abo:B07XL85YDN', { tris: 4500, raw: true }],
  stool: ['abo:B07CZ6P7QP', { tris: 4500 }],
  wall_lamp: ['abo:B0825CX68C', { tris: 3500 }],
  tripod_lamp: ['abo:B0742F7GT8', { tris: 4000 }],
  pineapple_neon: ['abo:B07HK3PNSK', { tris: 4000 }],
  heater: ['abo:B07V6M4MSN', { tris: 6000 }],
  portable_ac: ['abo:B07N6Q9JB1', { tris: 6000 }],
  wall_clock: ['abo:B07B8PXTVL', { tris: 2500 }],
  deer_head: ['abo:B07B8PXMTK', { tris: 4000, tex: 256 }],
  corkboard: ['abo:B075NHVPPN', { tris: 2500, raw: true }],
  bar_cart: ['abo:B07K12WN6V', { tris: 5000, raw: true }],
  kitchen_cart: ['abo:B07L492JD2', { tris: 5000 }],
  wardrobe: ['abo:B07GFRKNR1', { tris: 5000, raw: true }],
  turntable_stand: ['abo:B07HFVKDG7', { tris: 3500, raw: true }],
  bench_flat: ['abo:B072Z1WN4S', { tris: 4000, raw: true }],
  dumbbell: ['abo:B074DZHYS6', { tris: 700, tex: 256, raw: true, error: 0.05 }],

  plant: ['ph:plant.floor-02', { tris: 7000 }],
  potted_palm: ['ph:plant.floor-tall', { tris: 9000 }],
  succulent: ['ph:plant.table', { tris: 4500 }],
  cafe_table: ['ph:table.cafe-round', { tris: 4000 }],
  school_chair: ['ph:chair.shell-stacking', { tris: 2600, yaw: 180, raw: true, error: 0.03 }],
  side_table: ['ph:table.side-tall', { tris: 2500, raw: true }],
  frame_landscape: ['ph:art.frame-landscape', { tris: 1200, yaw: 180, raw: true }],
  frame_portrait: ['ph:art.frame-portrait', { tris: 1200, yaw: 180, raw: true }],

  coffee_machine: ['gso:Black_Decker_CM2035B_12Cup_Thermal_Coffeemaker', { tris: 4500, error: 0.02 }],
  toaster: ['gso:Black_Decker_Stainless_Steel_Toaster_4_Slice', { tris: 4000, error: 0.02 }],
  plate_scan: ['gso:Threshold_Bistro_Ceramic_Dinner_Plate_Ruby_Ring', { tris: 900, tex: 256, raw: true, error: 0.02 }],
  mug_scan: ['gso:Cole_Hardware_Mug_Classic_Blue', { tris: 1800, tex: 256, raw: true, error: 0.02 }],
  bowl_scan: ['gso:Room_Essentials_Bowl_Turquiose', { tris: 1200, tex: 256, raw: true, error: 0.02 }],
  laptop_scan: ['gso:Travel_Mate_P_series_Notebook', { tris: 3500, raw: true }],
  backpack_scan: ['gso:Jansport_School_Backpack_Blue_Streak', { tris: 3500, raw: true, error: 0.03 }],
  drainer_scan: ['gso:Room_Essentials_Dish_Drainer_Collapsible_White', { tris: 3000, tex: 256, raw: true, error: 0.04 }],
  raccoon_scan: ['gso:Racoon', { tris: 9000, tex: 1024, raw: true, error: 0.04 }],
  raccoon_full: ['gso:Racoon', { tris: 80000, tex: 1024, raw: true }],
  squirrel: ['gso:Squirrel', { tris: 4500, error: 0.04 }],

  sink: ['own:sink', { tris: 5000 }],
  fridge_shell: ['own:fridge', { tris: 7000, yaw: -90, raw: true }],
  stove_shell: ['own:stove', { tris: 9000, raw: true }],
  shower_shell: ['own:shower', { tris: 7000, raw: true }],
  toilet_shell: ['own:toilet', { tris: 3900, raw: true }],
  stinky_shell: ['own:stinkyfridge', { tris: 9000, tex: 1024, raw: true }],
  oldstove_shell: ['own:oldstove', { tris: 9000, tex: 1024, raw: true }],
  cup_shell: ['own:cup', { tris: 900, raw: true }],
};

const get = (url, file) => { if (!fs.existsSync(file)) { fs.mkdirSync(path.dirname(file), { recursive: true }); execFileSync('curl', ['-sSf', '-m', '280', '--retry', '3', '-o', file, url]); } return file; };
export async function fetchSource(ref) {
  const [kind, id] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
  if (kind === 'own') return path.join(root, 'public/models', id + '.glb');
  if (kind === 'abo') return get(`https://amazon-berkeley-objects.s3.amazonaws.com/3dmodels/original/${id.at(-1)}/${id}.glb`, path.join(cache, 'abo', id + '.glb'));
  if (kind === 'gso') {
    const dir = path.join(cache, 'gso', id);
    if (!fs.existsSync(path.join(dir, 'visual_geometry.obj'))) { const tar = get(`https://storage.googleapis.com/kubric-public/assets/GSO/${id}.tar.gz`, path.join(cache, 'gso', id + '.tgz')); fs.mkdirSync(dir, { recursive: true }); execFileSync('tar', ['xzf', tar, '-C', dir]); }
    return dir;
  }
  const dir = path.join(cache, 'fitout');
  if (!fs.existsSync(path.join(dir, 'package'))) { const tar = get('https://registry.npmjs.org/fitout-assets/-/fitout-assets-1.0.0.tgz', path.join(cache, 'fitout.tgz')); fs.mkdirSync(dir, { recursive: true }); execFileSync('tar', ['xzf', tar, '-C', dir]); }
  return path.join(dir, 'package/models', id + '.js');
}

export async function buildScan(name) {
  const [ref, o] = SCANS[name]; const doc = await read(await fetchSource(ref)); const scene = await normalise(doc);
  if (o.yaw) apply(scene, mat.yaw(o.yaw));
  const b = bounds(scene); apply(scene, mat.move(-(b.lo[0] + b.hi[0]) / 2, -b.lo[1], -(b.lo[2] + b.hi[2]) / 2));
  if (o.parts) split(doc, scene, o.parts);
  for (const args of o.boxes ?? []) addBox(doc, scene, ...args);
  const file = path.join(o.raw ? rawDir : outDir, name + '.glb'); fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = await finish(doc, file, { ...o, tex: o.raw ? Math.max(o.tex ?? 512, 512) : o.tex });
  console.log(`${o.raw ? 'raw  ' : 'model'} ${name.padEnd(18)} ${b.size.map((v) => v.toFixed(2)).join('×')} m  ${r.tris} tris  ${r.kb} KB`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const want = process.argv.slice(2);
  for (const name of Object.keys(SCANS)) if (!want.length || want.includes(name)) try { await buildScan(name); } catch (e) { console.error('FAILED', name, e.message); }
}
