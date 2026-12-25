// carrypose.test.ts — holding things in front of the chest (PROJECT_CONTEXT.md §7.83).
// Run: npx tsx test/carrypose.test.ts
import * as THREE from 'three';
import { ArmSolver, CarryPose, DEFAULT_CARRY_TUNING, elbowFor } from '../game/carrypose';
import type { Vec3 } from '../game/carry';

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) console.log(`  ok  ${name}`);
  else { failures++; console.error(`FAIL  ${name} ${detail}`); }
}
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

console.log('carrypose.test — elbowFor');
{
  const shoulder: Vec3 = [0, 1.2, 0];
  const hand: Vec3 = [0.05, 0.95, 0.3];
  const elbow = elbowFor(shoulder, hand, 0.25, 0.24, [0, -1, 0]);
  check('upper arm keeps its length', Math.abs(dist(shoulder, elbow) - 0.25) < 1e-6);
  check('forearm keeps its length', Math.abs(dist(elbow, hand) - 0.24) < 1e-6);
  check('elbow points along the pole (down)', elbow[1] < (shoulder[1] + hand[1]) / 2);
  const far = elbowFor(shoulder, [0, 1.2, 5], 0.25, 0.24, [0, -1, 0]);
  check('an out-of-reach hand gives a straight arm, not NaN', far.every(Number.isFinite) && Math.abs(far[1] - 1.2) < 0.02, far.join());
}

console.log('carrypose.test — a rig holds a plate');
{
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b;
  };
  const sim = new THREE.Group();
  const spine = bone('mixamorigSpine', sim, 0, 1.15);
  for (const [name, side] of [['Right', -1], ['Left', 1]] as const) {
    const arm = bone(`mixamorig${name}Arm`, spine, 0.16 * side, 0);
    const fore = bone(`mixamorig${name}ForeArm`, arm, 0, -0.25);
    bone(`mixamorig${name}Hand`, fore, 0, -0.24);
  }
  check('the solver finds both arms by Mixamo names', new ArmSolver(sim).ready);
  const carry = new CarryPose(sim);
  const plate = new THREE.Group();
  sim.position.set(3, 0, -2);
  sim.rotation.y = 1.1;
  carry.hold(plate, { ...DEFAULT_CARRY_TUNING, width: 0.25 });
  for (let i = 0; i < 20; i++) carry.update(0.05);
  sim.updateMatrixWorld(true);
  const at = (name: string) => sim.worldToLocal(sim.getObjectByName(name)!.getWorldPosition(new THREE.Vector3()));
  const [right, left] = [at('mixamorigRightHand'), at('mixamorigLeftHand')];
  check('a wide item is carried with both hands, one on each side', right.x < -0.08 && left.x > 0.08, `${right.x} ${left.x}`);
  check('the hands are in front, at carrying height', right.z > 0.2 && Math.abs(right.y - DEFAULT_CARRY_TUNING.height) < 0.05, `${right.z} ${right.y}`);
  check('the plate stays level', Math.abs(plate.rotation.x) + Math.abs(plate.rotation.z) < 1e-6);
  check('the plate rides with the sim', plate.parent === sim && carry.item === plate);

  const world = new THREE.Group();
  world.add(plate);
  carry.update(0.05);
  check('an item somebody else took is let go of', carry.item === null);

  const cup = new THREE.Group();
  carry.hold(cup, { ...DEFAULT_CARRY_TUNING, width: 0.08 });
  check('a small item sits on the right-hand side', cup.position.x < 0);
  carry.release(plate);
  check('releasing something else changes nothing', carry.item === cup);
  carry.release(cup);
  check('releasing lets go', carry.item === null);
}

if (failures) process.exit(1);
console.log('\nall carrypose tests passed');
