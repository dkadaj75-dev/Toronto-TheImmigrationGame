// input.test.ts — one tap is one tap (game/input.ts).
// Run: npx tsx test/input.test.ts
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { TapInput, type TapResult } from '../game/input';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { if (ok) console.log(`  ok  ${name}`); else { failed++; console.error(`FAIL  ${name} ${detail}`); } };

const { window } = new JSDOM('<!doctype html><body><canvas></canvas></body>');
const canvas = window.document.querySelector('canvas')!;
canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) });
const camera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 100);
camera.position.set(0, 6, 6);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
const world = new THREE.Group();
const fridge = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
fridge.userData.assetId = 'fridge';
world.add(fridge);
world.updateMatrixWorld(true);

const taps: TapResult[] = [];
new TapInput(canvas, camera, () => world, (hit) => taps.push(hit));
const send = (type: string, at: number, x = 200, y = 150, more: Record<string, unknown> = {}) => {
  const event = new window.Event(type, { bubbles: true, cancelable: true });
  Object.entries({ timeStamp: at, clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'touch', ...more })
    .forEach(([key, value]) => Object.defineProperty(event, key, { value }));
  canvas.dispatchEvent(event);
  return event;
};

send('pointerdown', 1000); send('pointerup', 1080);
check('a tap finds the thing under it', taps.length === 1 && taps[0].object === fridge);
check('the browser is told not to replay it as a click on the menu that has just opened', send('touchend', 1081).defaultPrevented);

send('pointerdown', 2000); send('pointerup', 2900);
check('holding is not tapping', taps.length === 1);
send('pointerdown', 3000); send('pointerup', 3080, 260);
check('nor is dragging', taps.length === 1);

// The browser delivers both late because a frame took long; the finger itself was quick.
send('pointerdown', 4000);
const until = performance.now() + 450; while (performance.now() < until); // eslint-disable-line no-empty
send('pointerup', 4090);
check('a slow frame does not turn a tap into a drag', taps.length === 2);

send('pointerdown', 5000, 200, 150, { button: 2 }); send('pointerup', 5050, 200, 150, { button: 2 });
check('the right button turns the camera, it does not tap', taps.length === 2);

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('input.test: all passed');
