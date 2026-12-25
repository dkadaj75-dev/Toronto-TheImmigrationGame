// picking.test.ts — a tap finds the thing that was meant. Run: npx tsx test/picking.test.ts
import * as THREE from 'three';
import { choose, gather, offCentre, tappables, type Candidate } from '../game/picking';

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => { console.log(`${ok ? '  ok  ' : 'FAIL  '}${name}${ok ? '' : ' ' + String(detail)}`); if (!ok) failures++; };

const mouse = { least: 28, margin: 5 }, finger = { least: 46, margin: 12 };
const thing = (item: string, rect: Candidate<string>['rect'], depth: number, more: Partial<Candidate<string>> = {}): Candidate<string> => ({ item, rect, depth, box: null, shape: null, ...more });

{
  const table = thing('table', [0, 0, 200, 120], 10, { box: 10, shape: 10.5 });
  const mug = thing('mug', [100, 50, 110, 62], 10.2);
  check('on the table, next to the mug: the mug', choose([table, mug], 114, 60, mouse) === 'mug');
  check('on the table, far from the mug: the table', choose([table, mug], 40, 60, mouse) === 'table');
  check('a finger needs less care than a mouse', choose([table, mug], 120, 66, finger) === 'mug' && choose([table, mug], 120, 66, mouse) === 'table');
  // The tour's moving boxes on a phone held sideways, 47 px wide, a floor lamp beside them.
  const boxes = thing('boxes', [100, 100, 147, 150], 10, { box: 10, shape: 10.2 }), lamp = thing('lamp', [142, 90, 166, 150], 10);
  check('right on the boxes is the boxes, whatever stands beside them', choose([boxes, lamp], 138, 125, finger) === 'boxes');
  check('off the boxes and near the lamp is the lamp', choose([{ ...boxes, box: null, shape: null }, lamp], 138, 125, finger) === 'lamp');
  const stool = thing('stool', [0, 0, 50, 50], 10, { box: 10, shape: 10 }), vase = thing('vase', [50, 20, 66, 50], 10);
  check('how much bigger a thing must be to give way can be set', choose([stool, vase], 45, 35, finger) === 'vase' && choose([stool, vase], 45, 35, { ...finger, takesFrom: 6 }) === 'stool');
  check('a mug behind the sofa stays hidden', choose([thing('sofa', [0, 0, 200, 120], 6, { box: 6, shape: 6.4 }), { ...mug, depth: 8 }], 105, 56, mouse) === 'sofa');
  check('a mug behind a wall stays hidden', choose([mug], 105, 56, mouse, 5) === null);
}
{
  const bottle = thing('bottle', [300, 300, 306, 318], 12);
  check('alone on the floor, a bottle has a full-size target', choose([bottle], 303 + 12, 309 - 8, mouse) === 'bottle' && choose([bottle], 303 + 20, 309 - 14, finger) === 'bottle');
  check('and not more than that', choose([bottle], 303 + 30, 309, mouse) === null);
  const can = thing('can', [320, 300, 326, 318], 12);
  check('between two small things, the nearer one', choose([bottle, can], 311, 309, mouse) === 'bottle' && choose([bottle, can], 316, 309, mouse) === 'can');
}
{
  const rug = thing('rug', [0, 0, 300, 200], 9, { box: 11, shape: 11, flat: true });
  const chair = thing('chair', [100, 60, 160, 150], 10, { box: 10.5 });
  check('between the legs of a chair on a rug: the chair', choose([rug, chair], 130, 120, mouse) === 'chair');
  check('beside it: the rug', choose([rug, { ...chair, box: null }], 30, 100, mouse) === 'rug');
  const puddle = thing('puddle', [40, 80, 70, 100], 10, { box: 11, flat: true });
  check('a puddle on the rug is a puddle', choose([rug, puddle], 55, 90, mouse) === 'puddle');
  check('nothing there: the floor', choose([chair], 500, 500, mouse) === null);
}
check('corners of a big box do not count', offCentre([0, 0, 100, 100], 97, 3) > 1 && offCentre([0, 0, 100, 100], 50, 2) < 1);

// --- the scene side, with a real camera
{
  const world = new THREE.Group(), room = new THREE.Group();
  const lamp = new THREE.Group(); lamp.userData.assetId = 'lamp'; lamp.position.set(1, 0, 1);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.6)); pole.position.y = 0.8;
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.25)); shade.position.y = 1.55;
  lamp.add(pole, shade);
  const hidden = new THREE.Group(); hidden.userData.assetId = 'sold'; hidden.visible = false;
  const folded = new THREE.Group(); folded.userData.assetId = 'poster'; folded.scale.setScalar(1e-4); folded.add(new THREE.Mesh(new THREE.BoxGeometry()));
  const guest = new THREE.Group(); guest.userData.npcId = 'camilo'; guest.position.set(-1, 0, 1);
  room.add(lamp, hidden); world.add(room, folded, guest);
  world.updateMatrixWorld(true);
  check('finds every visible thing, however deep', tappables(world).map((o) => o.userData.assetId ?? o.userData.npcId).join() === 'lamp,poster,camilo');

  const camera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 100); camera.position.set(0, 8, 9); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const view = { left: 0, top: 0, width: 800, height: 600 }, ray = new THREE.Raycaster();
  const aim = (x: number, y: number, z: number, dx = 0) => {
    const at = new THREE.Vector3(x, y, z).project(camera); const px = (at.x + 1) * 400 + dx, py = (1 - at.y) * 300;
    ray.setFromCamera(new THREE.Vector2(px / 400 - 1, 1 - py / 300), camera);
    return choose(gather(tappables(world), camera, ray, view), px, py, mouse)?.userData;
  };
  check('beside the thin pole still means the lamp', aim(1, 0.8, 1, 8)?.assetId === 'lamp');
  check('a person is easy to hit', aim(-1, 1, 1)?.npcId === 'camilo' && aim(-1, 1, 1, 10)?.npcId === 'camilo');
  check('a poster folded away with its wall is gone', aim(0, 0, 0) === undefined);
}

if (failures) { console.error(`${failures} failure(s)`); process.exit(1); }
console.log('picking: small, thin, hollow, flat and hidden things passed');
