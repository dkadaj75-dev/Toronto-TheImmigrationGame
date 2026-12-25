// prepare.mjs — fetches what the Blender recipes paint with: real surface photos (Poly Haven, CC0, as packed
// by the npm package fitout-assets) and sign fonts (@fontsource, OFL). Everything lands in scripts/models/.cache.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { read } from './scan.mjs';
import { fetchSource } from './scans.mjs';

const cache = process.env.CONDO_CACHE ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '.cache');
const FONTS = { anton: [400], 'bebas-neue': [400], caveat: [400, 700], 'great-vibes': [400], 'kaushan-script': [400], lobster: [400], oswald: [400, 700], pacifico: [400], 'permanent-marker': [400], 'playfair-display': [400, 700], 'press-start-2p': [400], 'roboto-condensed': [400, 700], vt323: [400], yellowtail: [400] };
const VERSION = '5.3.1';

const tex = path.join(cache, 'tex');
fs.mkdirSync(tex, { recursive: true });
const models = path.dirname(await fetchSource('ph:wall.oak'));
for (const file of fs.readdirSync(models).filter((name) => /^(fabric|floor|timber|wall)\./.test(name) && !name.includes('-lite'))) {
  const material = (await read(path.join(models, file))).getRoot().listMaterials()[0];
  const maps = { base: material.getBaseColorTexture(), normal: material.getNormalTexture(), orm: material.getMetallicRoughnessTexture() };
  for (const [kind, map] of Object.entries(maps)) {
    if (map) await sharp(Buffer.from(map.getImage())).png().toFile(path.join(tex, `${file.replace('.js', '').replace('.', '_')}_${kind}.png`));
  }
}

// Blender reads TTF, the packages ship WOFF2: Python's fontTools unpacks them.
const fonts = path.join(cache, 'fonts');
fs.mkdirSync(fonts, { recursive: true });
for (const [name, weights] of Object.entries(FONTS)) {
  for (const weight of weights) {
    const out = path.join(fonts, `${name}-${weight}.ttf`);
    if (fs.existsSync(out)) continue;
    const file = `${name}-latin-${weight}-normal.woff2`;
    const dir = path.join(cache, 'fontsource', name);
    if (!fs.existsSync(path.join(dir, 'package/files', file))) {
      fs.mkdirSync(dir, { recursive: true });
      execFileSync('curl', ['-sSf', '-m', '120', '--retry', '3', '-o', path.join(dir, 'font.tgz'), `https://registry.npmjs.org/@fontsource/${name}/-/${name}-${VERSION}.tgz`]);
      execFileSync('tar', ['xzf', 'font.tgz'], { cwd: dir });
    }
    execFileSync(process.env.PYTHON ?? 'python3', ['-I', '-c', 'import sys;from fontTools.ttLib import TTFont;t=TTFont(sys.argv[1]);t.flavor=None;t.save(sys.argv[2])', path.join(dir, 'package/files', file), out]);
  }
}
console.log('ready:', fs.readdirSync(tex).length, 'surface maps,', fs.readdirSync(fonts).length, 'fonts');
