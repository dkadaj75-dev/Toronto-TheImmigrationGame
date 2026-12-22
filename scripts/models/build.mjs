// npm run models [-- id …] — writes public/models/kit/<id>.glb for every recipe (or just those named).

import { mkdirSync, writeFileSync } from 'node:fs';
import { toGlb } from './kit.mjs';
import * as home from './home.mjs';
import * as food from './food.mjs';
import * as town from './town.mjs';

const recipes = { ...home.models, ...food.models, ...town.models };
const wanted = process.argv.slice(2);
const out = new URL('../../public/models/kit/', import.meta.url);
mkdirSync(out, { recursive: true });

let total = 0;
for (const [id, recipe] of Object.entries(recipes)) {
  if (wanted.length && !wanted.includes(id)) continue;
  const root = recipe().build();
  const glb = await toGlb(root);
  writeFileSync(new URL(`${id}.glb`, out), glb);
  total += glb.length;
  const { x, y, z } = root.userData.size;
  console.log(`${id.padEnd(20)} ${[x, y, z].map((v) => v.toFixed(2)).join(' x ')}  ${(glb.length / 1024).toFixed(0)} KB  parts: ${root.children.map((c) => c.name).join(', ')}`);
}
console.log(`${(total / 1024 / 1024).toFixed(2)} MB`);
