// carrypose.ts — how a person holds something while walking with it.
//
// The walk and idle clips swing both arms, so a plate parented to a hand flies around with it. Here
// the item rides upright in front of the chest instead, and both arms are bent onto it after the
// animation has run: a two-bone solve per arm (shoulder → elbow → hand), blended in and out.

import * as THREE from 'three';
import { normalizeCarryBoneName, type Vec3 } from './carry';

/** Elbow position that lets an arm of the given lengths reach from shoulder to hand. `pole` is the
 *  direction the elbow should point; an out-of-reach hand simply gets a straight arm. */
export function elbowFor(shoulder: Vec3, hand: Vec3, upper: number, lower: number, pole: Vec3): Vec3 {
  const to = hand.map((v, i) => v - shoulder[i]) as Vec3;
  const reach = Math.hypot(...to) || 1e-6;
  const dir = to.map((v) => v / reach) as Vec3;
  const distance = Math.min(Math.max(reach, Math.abs(upper - lower) + 1e-4), upper + lower - 1e-4);
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const dot = pole[0] * dir[0] + pole[1] * dir[1] + pole[2] * dir[2];
  const side = pole.map((v, i) => v - dir[i] * dot) as Vec3;
  const length = Math.hypot(...side) || 1;
  return shoulder.map((v, i) => v + dir[i] * along + (side[i] / length) * out) as Vec3;
}

export interface HoldSpec {
  /** metres above the holder's feet and in front of them */
  height: number;
  forward: number;
  /** width of the thing; anything at least `twoHandsFrom` wide is carried with both hands */
  width: number;
  twoHandsFrom: number;
  blendSeconds: number;
  /** Which hands hold it; absent = by width. The free hand is left to the running gesture. */
  hands?: Hands;
}
type Hands = 'both' | 'right' | 'left';

export const DEFAULT_CARRY_TUNING = {
  height: 0.92, forward: 0.3, twoHandsFrom: 0.16, blendSeconds: 0.18,
  /** a plate in the lap: height and distance in front of a seated person */
  lap: [0.6, 0.34] as [number, number],
};

interface Arm { upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; side: 1 | -1 }

const v = () => new THREE.Vector3();
const q = () => new THREE.Quaternion();

/** The arms of one rig. Works for any skeleton with Mixamo-style arm names. */
export class ArmSolver {
  private arms: Arm[] = [];

  constructor(private root: THREE.Object3D) { this.refresh(); }

  /** Re-reads the bones, e.g. once the character's model has streamed in. */
  refresh(): void {
    const bones = new Map<string, THREE.Object3D>();
    this.root.traverse((o) => { const key = normalizeCarryBoneName(o.name); if (key && !bones.has(key)) bones.set(key, o); });
    this.arms = ([['right', -1], ['left', 1]] as const).flatMap(([name, side]) => {
      const [upper, fore, hand] = ['arm', 'forearm', 'hand'].map((part) => bones.get(name + part));
      return upper && fore && hand ? [{ upper, fore, hand, side }] : [];
    });
  }
  get ready(): boolean { return this.arms.length > 0; }

  /** Bends one arm so its hand reaches a point given in the holder's own space. */
  reach(side: 1 | -1, target: Vec3, weight: number): void {
    const arm = this.arms.find((entry) => entry.side === side);
    if (!arm || weight <= 0) return;
    this.root.updateWorldMatrix(true, false);
    arm.upper.updateWorldMatrix(true, true);
    const shoulder = arm.upper.getWorldPosition(v());
    const elbow = arm.fore.getWorldPosition(v());
    const wrist = arm.hand.getWorldPosition(v());
    const goal = this.root.localToWorld(v().fromArray(target));
    const pole = v().set(0.45 * side, -1, -0.35).applyQuaternion(this.root.getWorldQuaternion(q()));
    const bend = v().fromArray(elbowFor(
      shoulder.toArray() as Vec3, goal.toArray() as Vec3, shoulder.distanceTo(elbow), elbow.distanceTo(wrist), pole.toArray() as Vec3,
    ));
    this.aim(arm.upper, arm.fore, bend, weight);
    this.aim(arm.fore, arm.hand, goal, weight);
  }

  /** Rotates `bone` so its child points at `goal`, keeping the bone's own twist. */
  private aim(bone: THREE.Object3D, child: THREE.Object3D, goal: THREE.Vector3, weight: number): void {
    const at = bone.getWorldPosition(v());
    const from = child.getWorldPosition(v()).sub(at).normalize();
    const to = goal.clone().sub(at).normalize();
    const world = q().setFromUnitVectors(from, to).multiply(bone.getWorldQuaternion(q()));
    const local = bone.parent!.getWorldQuaternion(q()).invert().multiply(world);
    bone.quaternion.slerp(local, Math.min(1, weight));
    bone.updateWorldMatrix(false, true);
  }
}

/** Owns the one thing a person carries in front of them. */
export class CarryPose {
  private held: { group: THREE.Object3D; spec: HoldSpec } | null = null;
  private weight = 0;
  private last: HoldSpec | null = null;
  private arms: ArmSolver;

  constructor(private holder: THREE.Object3D) { this.arms = new ArmSolver(holder); }

  get item(): THREE.Object3D | null { return this.held?.group ?? null; }
  /** Call when the holder's model was replaced or finished loading. */
  refresh(): void { this.arms.refresh(); }

  hold(group: THREE.Object3D, spec: HoldSpec): void {
    this.held = { group, spec };
    this.last = spec;
    this.holder.add(group);
    group.position.set({ both: 0, right: -0.12, left: 0.08 }[this.handsFor(spec)], spec.height, spec.forward);
    group.rotation.set(0, 0, 0);
    group.scale.setScalar(1);
    group.visible = true;
  }
  /** Lets go. The item stays parented to the holder until its new owner takes it. */
  release(group?: THREE.Object3D): void { if (!group || this.held?.group === group) this.held = null; }

  /** Run after the animation mixer. */
  update(dt: number): void {
    if (this.held && this.held.group.parent !== this.holder) this.held = null;
    const spec = this.held?.spec ?? this.last;
    if (!spec) return;
    const step = dt / Math.max(0.01, spec.blendSeconds);
    this.weight = Math.min(1, Math.max(0, this.weight + (this.held ? step : -step)));
    if (this.weight <= 0) return;
    if (!this.arms.ready) this.arms.refresh();
    const hands = this.handsFor(spec);
    const x = spec.width / 2 + 0.01;
    if (hands === 'both') this.arms.reach(-1, [-x, spec.height, spec.forward - 0.02], this.weight);
    if (hands === 'right') this.arms.reach(-1, [-0.13 - x, spec.height + 0.05, spec.forward - 0.03], this.weight);
    if (hands !== 'right') this.arms.reach(1, [(hands === 'left' ? 0.08 : 0) + x, spec.height, spec.forward - 0.02], this.weight);
  }

  private handsFor(spec: HoldSpec): Hands { return spec.hands ?? (spec.width >= spec.twoHandsFrom ? 'both' : 'right'); }
}
