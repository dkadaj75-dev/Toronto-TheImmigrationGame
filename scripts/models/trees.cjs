// trees.cjs — grows the two street trees with ez-tree (MIT, @dgreenheck/ez-tree) inside a Chromium page.
// The leaves are drawn here: a sprig of maple leaves, a sprig of plain ones.
// usage: EZTREE=<path to ez-tree.es.js> node scripts/models/trees.cjs --out=dir   (dev server on 5173 serves three.js)
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const out = (process.argv.find((a) => a.startsWith('--out=')) ?? '--out=public/models/kit').slice(6);
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
// --seeds=1,2,3 writes one file per seed, to choose from.
const seeds = process.argv.find((a) => a.startsWith('--seeds='))?.slice(8).split(',').map(Number);

const TREES = {
  maple_tree: { preset: 'Oak Medium', seed: 44, height: 3.3, leaf: 'maple', colors: ['#d8341f', '#e4561f', '#f08a2a', '#c4231f', '#f4b13a'], leaves: { count: 7, size: 5.6, sizeVariance: .4, start: .1, angle: 48 }, children: [5, 4, 3], bark: '#a3907c' },
  green_tree: { preset: 'Ash Medium', seed: 33, height: 3.0, leaf: 'plain', colors: ['#5f9340', '#74a84c', '#4f7f35', '#93bf5c'], leaves: { count: 8, size: 5.2, sizeVariance: .4, start: .1, angle: 50 }, children: [6, 4, 3], bark: '#a3968a' },
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.route('**/__trees', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>' }));
  await page.route('**/__ez.js', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.env.EZTREE) }));
  await page.goto('http://localhost:5173/__trees');
  const jobs = Object.entries(TREES).filter(([name]) => !only.length || only.includes(name)).flatMap(([name, spec]) => (seeds ? seeds.map((seed) => [`${name}_${seed}`, { ...spec, seed }]) : [[name, spec]]));
  for (const [name, spec] of jobs) {
    const base64 = await page.evaluate(async (spec) => {
      const THREE = await import('three');
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
      const { Tree } = await import('/__ez.js');
      const tree = new Tree();
      tree.loadPreset(spec.preset);
      Object.assign(tree.options, { seed: spec.seed });
      Object.assign(tree.options.leaves, spec.leaves, { billboard: 'double' });
      [7, 5, 3, 3].forEach((value, level) => { tree.options.branch.sections[level] = Math.min(tree.options.branch.sections[level], value); });
      [8, 5, 3, 3].forEach((value, level) => { tree.options.branch.segments[level] = Math.min(tree.options.branch.segments[level], value); });
      spec.children.forEach((value, level) => { tree.options.branch.children[level] = value; });
      tree.generate();

      // ---- a sprig of leaves
      let seed = spec.seed; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }); const c = canvas.getContext('2d');
      const maple = [[100, 18], [110, 50], [130, 40], [123, 86], [148, 62], [153, 80], [182, 74], [168, 102], [182, 112], [132, 146], [138, 162], [104, 156], [103, 196], [97, 196], [96, 156], [62, 162], [68, 146], [18, 112], [32, 102], [18, 74], [47, 80], [52, 62], [77, 86], [70, 40], [90, 50]];
      const plain = Array.from({ length: 25 }, (_, i) => { const t = i / 24 * 2 - 1, s = i < 12.5 ? 1 : 1; return [100 + s * Math.sin(Math.PI * i / 24) * 46 * (1), 10 + 90 * (t + 1)]; }).concat(Array.from({ length: 25 }, (_, i) => [100 - Math.sin(Math.PI * i / 24) * 46, 190 - 180 * i / 24]));
      const leaf = (x, y, size, angle, color) => {
        c.save(); c.translate(x, y); c.rotate(angle); c.scale(size / 200, size / 200); c.translate(-100, -150);
        const g = c.createLinearGradient(20, 20, 180, 180); g.addColorStop(0, color); g.addColorStop(1, '#' + new THREE.Color(color).multiplyScalar(.62).getHexString());
        c.beginPath(); (spec.leaf === 'maple' ? maple : plain).forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.closePath(); c.fillStyle = g; c.fill();
        c.strokeStyle = 'rgba(255,235,200,.35)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(100, 180); c.lineTo(100, 40);
        for (const s of [-1, 1]) { c.moveTo(100, 140); c.lineTo(100 + s * 52, 96); if (spec.leaf !== 'maple') { c.moveTo(100, 95); c.lineTo(100 + s * 34, 62); } }
        c.stroke(); c.restore();
      };
      c.strokeStyle = '#5b4636'; c.lineWidth = 7; c.beginPath(); c.moveTo(256, 512); c.quadraticCurveTo(250, 300, 262, 90); c.stroke();
      const n = spec.leaf === 'maple' ? 13 : 19;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1), side = i % 2 ? 1 : -1;
        leaf(256 + side * (30 + 120 * rnd()) * (1 - t * .55), 430 - 340 * t + 30 * rnd(), (spec.leaf === 'maple' ? 190 : 150) * (1 - .25 * t) * (.8 + .4 * rnd()), side * (1.1 - t * .9) + (rnd() - .5) * .6, spec.colors[Math.floor(rnd() * spec.colors.length)]);
      }
      // colour bleeds under the cut-out edge, so distant leaves keep no dark rim
      const image = c.getImageData(0, 0, 512, 512); const mean = new THREE.Color(spec.colors[0]);
      for (let i = 0; i < image.data.length; i += 4) if (image.data[i + 3] < 8) { image.data[i] = mean.r * 255; image.data[i + 1] = mean.g * 255; image.data[i + 2] = mean.b * 255; }
      c.putImageData(image, 0, 0);
      const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.flipY = tree.leavesMesh.material.map?.flipY ?? true;

      const bark = tree.branchesMesh.material;
      // Its textures load from data URLs after generate() returned.
      for (let i = 0; i < 100 && ![bark.map, bark.normalMap].every((texture) => !texture || texture.image?.complete || texture.image?.width); i++) await new Promise((done) => setTimeout(done, 50));
      const group = new THREE.Group(); group.name = 'body';
      const trunk = new THREE.Mesh(tree.branchesMesh.geometry, new THREE.MeshStandardMaterial({ name: 'bark', map: bark.map, normalMap: bark.normalMap, color: spec.bark, roughness: .95 }));
      const crown = new THREE.Mesh(tree.leavesMesh.geometry, new THREE.MeshStandardMaterial({ name: 'leaves', map, alphaTest: .5, side: THREE.DoubleSide, roughness: .8 }));
      // Leaves lit as one soft crown, not as crossed cards.
      const box = new THREE.Box3().setFromBufferAttribute(crown.geometry.attributes.position), mid = box.getCenter(new THREE.Vector3());
      const p = crown.geometry.attributes.position, normal = new Float32Array(p.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(mid); v.y += 2; v.normalize(); normal.set([v.x, v.y, v.z], i * 3); }
      crown.geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
      for (const mesh of [trunk, crown]) for (const key of Object.keys(mesh.geometry.attributes)) if (!['position', 'normal', 'uv'].includes(key)) mesh.geometry.deleteAttribute(key);
      group.add(trunk, crown);
      const whole = new THREE.Box3().setFromObject(group), scale = spec.height / (whole.max.y - Math.max(0, whole.min.y));
      for (const mesh of [trunk, crown]) mesh.geometry.scale(scale, scale, scale);
      const tris = [trunk, crown].map((mesh) => (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3);
      const glb = await new GLTFExporter().parseAsync(group, { binary: true, maxTextureSize: 512 });
      const bytes = new Uint8Array(glb); let text = ''; for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return JSON.stringify({ tris, glb: btoa(text) });
    }, spec);
    const { tris, glb } = JSON.parse(base64);
    fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, `${name}.glb`), Buffer.from(glb, 'base64'));
    console.log(name, 'tris', tris.join('+'), `${Math.round(glb.length * .75 / 1024)} KB`);
  }
  await browser.close();
})();
