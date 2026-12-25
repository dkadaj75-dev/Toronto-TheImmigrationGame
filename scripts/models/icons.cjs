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
    import { AnimController } from '/game/anim.ts';
    import { prepareRenderer, makeReflections } from '/game/lighting.ts';
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(576, 576); prepareRenderer(renderer, { exposure: 1.02 });
    const reflections = makeReflections(renderer);
    const WALLS = ['#6f93a8', '#93789f', '#b08a66', '#6f9a78', '#a8707a', '#7c84b4', '#a8965e', '#5f8f93'];
    window.portrait = async (npc, tuning, index) => {
      const { model, clips } = await loadRiggedCharacter({ ...tuning, meshPath: npc.mesh });
      applyLook(model, npc.look);
      await new Promise((done) => setTimeout(done, 400));
      const anim = new AnimController(model, clips, { ...tuning, clipMap: npc.clipMap ?? tuning.clipMap });
      anim.play('idle'); anim.update(0.4);
      const scene = new THREE.Scene(); scene.background = new THREE.Color(WALLS[index % WALLS.length]);
      scene.environment = reflections; scene.environmentIntensity = 0.8;
      const sun = new THREE.DirectionalLight(0xfff1e0, 2.2); sun.position.set(1.6, 3, 3.2);
      const rim = new THREE.DirectionalLight(0xcfe0ff, 1.1); rim.position.set(-2.5, 2.5, -2);
      scene.add(model, sun, rim, new THREE.HemisphereLight(0xe6eefb, 0xb09880, 0.9)); scene.updateMatrixWorld(true);
      let head = null; model.traverse((node) => { if (!head && /head$|spine\\.?006$/i.test(node.name)) head = node; });
      const at = head ? head.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, tuning.heightMeters * 0.9, 0);
      const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 20);
      camera.position.set(at.x + 0.34, at.y + 0.09, at.z + 1.32); camera.lookAt(at.x + 0.005, at.y + 0.035, at.z);
      renderer.render(scene, camera);
      const small = document.createElement('canvas'); small.width = small.height = 192;
      const ctx = small.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(renderer.domElement, 0, 0, 192, 192);
      return small.toDataURL('image/png').split(',')[1];
    };` });
  await page.waitForFunction(() => window.portrait);
  const tuning = JSON.parse(readFileSync(join(root, 'data/tuning.json'), 'utf8')).character;
  mkdirSync(join(root, 'public/npcs'), { recursive: true });
  const everyone = JSON.parse(readFileSync(join(root, 'data/npcs.json'), 'utf8')).npcs.map((npc) => npc.id);
  for (const npc of people) writeFileSync(join(root, 'public', npc.portrait), Buffer.from(await page.evaluate(([n, t, i]) => window.portrait(n, t, i), [npc, tuning, everyone.indexOf(npc.id)]), 'base64'));
  console.log(`${people.length} portraits`);
  await browser.close();
})();
