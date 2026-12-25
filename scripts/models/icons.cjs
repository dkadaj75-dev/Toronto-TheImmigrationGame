// npm run icons [-- id …] — renders catalog icons (transparent PNG) for every asset whose icon lives
// in icons/kit/, and phone portraits (npcs/<id>.png) for everyone in data/npcs.json. Needs the dev server on :5173 and Playwright's Chromium (`npm i -D playwright`).

const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const root = join(__dirname, '../..');
const only = new Set(process.argv.slice(2));
const assets = JSON.parse(readFileSync(join(root, 'data/assets.json'), 'utf8')).assets
  .filter((asset) => asset.icon?.startsWith('icons/kit/') && asset.mesh && (!only.size || only.has(asset.id)));

const people = JSON.parse(readFileSync(join(root, 'data/npcs.json'), 'utf8')).npcs
  .filter((npc) => npc.portrait && npc.mesh && (!only.size || only.has(npc.id)));

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error.message));
  await page.route('**/__icons', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('http://localhost:5173/__icons');
  // The game's own modules, served by the dev server: same loader, same light, same size rules as in play.
  const images = await page.evaluate(async (list) => {
    const world = await (await fetch('/game/world.ts')).text();
    const THREE = await import(world.match(/from "([^"]*deps\/three\.js[^"]*)"/)[1]);
    const { attachMesh } = await import('/game/world.ts');
    const { prepareRenderer, makeReflections } = await import('/game/lighting.ts');
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(384, 384); prepareRenderer(renderer, { exposure: 1.05 });
    const reflections = makeReflections(renderer);
    const result = {};
    for (const def of list) {
      try {
        const model = new THREE.Group(); await attachMesh(model, { ...def, meshFit: { ...def.meshFit, yOffset: 0, zOffset: 0 } });
        model.traverse((node) => { if (node.name === 'floor-shade') node.visible = false; });
        const scene = new THREE.Scene(); scene.environment = reflections; scene.environmentIntensity = 0.75;
        model.updateMatrixWorld(true);
        const box = new THREE.Box3(); model.traverse((node) => { if (node.isMesh && node.visible) box.expandByObject(node); });
        const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
        const sun = new THREE.DirectionalLight(0xfff3e2, 2.6); sun.position.copy(centre).add(new THREE.Vector3(1.4, 2.2, 1.8).multiplyScalar(size)); sun.target.position.copy(centre);
        sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.01, far: size * 8 }); sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = size * 0.012;
        scene.add(model, sun, sun.target, new THREE.HemisphereLight(0xe6eefb, 0xa98f78, 0.8));
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 50);
        camera.position.copy(centre).add(def.wallMounted ? new THREE.Vector3(0.25, 0.12, 1) : new THREE.Vector3(0.62, 0.55, 1)); camera.lookAt(centre); camera.updateMatrixWorld();
        let reach = 0;
        const { min, max } = box;
        for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) { const at = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse); reach = Math.max(reach, Math.abs(at.x), Math.abs(at.y)); }
        reach *= 1.06; Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach }); camera.updateProjectionMatrix();
        renderer.render(scene, camera);
        const small = document.createElement('canvas'); small.width = small.height = 128;
        const ctx = small.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(renderer.domElement, 0, 0, 128, 128);
        result[def.icon] = small.toDataURL('image/png').split(',')[1];
      } catch (error) { console.error(def.icon, error.message); }
    }
    return result;
  }, assets);
  mkdirSync(join(root, 'public/icons/kit'), { recursive: true });
  for (const [icon, png] of Object.entries(images)) writeFileSync(join(root, 'public', icon), Buffer.from(png, 'base64'));
  console.log(`${Object.keys(images).length} icons`);

  // Portraits use the game's own rig loader and wardrobe, so a face in the phone matches the street.
  // The page is served by the game's dev server, which compiles the modules on request.
  await page.goto('http://localhost:5173/__icons');
  await page.addScriptTag({ type: 'module', content: `
    import * as THREE from '/node_modules/.vite/deps/three.js';
    import { loadRiggedCharacter } from '/game/world.ts';
    import { applyLook } from '/game/npclook.ts';
    window.portrait = async (npc, tuning) => {
      const { model } = await loadRiggedCharacter({ ...tuning, meshPath: npc.mesh });
      applyLook(model, npc.look);
      await new Promise((done) => setTimeout(done, 400));
      // Models rest in a T-pose: swing the upper arms down to the sides.
      model.updateMatrixWorld(true);
      const bones = []; model.traverse((node) => { if (node.isBone && /upper_?arm|(left|right)arm$/i.test(node.name) && !/twist/i.test(node.name) && !/upper_?arm|(left|right)arm$/i.test(node.parent?.name ?? '')) bones.push(node); });
      for (const bone of bones) {
        const from = bone.getWorldPosition(new THREE.Vector3()), side = Math.sign(from.x - model.position.x) || 1;
        const next = bone.children.find((child) => child.isBone); if (!next) continue;
        const along = next.getWorldPosition(new THREE.Vector3()).sub(from).normalize();
        const swing = new THREE.Quaternion().setFromUnitVectors(along, new THREE.Vector3(side * 0.22, -1, 0.05).normalize());
        const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
        bone.quaternion.premultiply(parent.clone().invert().multiply(swing).multiply(parent));
        bone.updateMatrixWorld(true);
      }
      const scene = new THREE.Scene(); scene.background = new THREE.Color(npc.look?.colors?.top ?? '#33405c').lerp(new THREE.Color('#1c2436'), 0.55);
      const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(1.5, 3, 4);
      scene.add(model, new THREE.AmbientLight(0xffffff, 1.6), sun); scene.updateMatrixWorld(true);
      const height = tuning.heightMeters * (npc.look?.heightScale ?? 1);
      const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 20); camera.position.set(0.35, height * 0.98, 1.75); camera.lookAt(0, height * 0.9, 0);
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setSize(192, 192); renderer.render(scene, camera);
      const png = renderer.domElement.toDataURL('image/png').split(',')[1]; renderer.dispose(); return png;
    };` });
  await page.waitForFunction(() => window.portrait);
  const tuning = JSON.parse(readFileSync(join(root, 'data/tuning.json'), 'utf8')).character;
  mkdirSync(join(root, 'public/npcs'), { recursive: true });
  for (const npc of people) writeFileSync(join(root, 'public', npc.portrait), Buffer.from(await page.evaluate(([n, t]) => window.portrait(n, t), [npc, tuning]), 'base64'));
  console.log(`${people.length} portraits`);
  await browser.close();
})();
