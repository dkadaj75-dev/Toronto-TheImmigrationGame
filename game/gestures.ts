// gestures.ts — what the hands do while somebody uses a thing.
//
// A clip gives the body a posture; it cannot know how high this stove is or where this plate stands.
// A gesture moves the hands there on top of any clip, bends the back and tilts the head: a loop of key
// positions per hand, measured from the point of contact. All of it is data
// (tuning.character.gestures, by animation state), so player and visitors share it.

import * as THREE from 'three';
import type { AssetDef } from './data';
import type { ActiveAction } from './sim';
import { ArmSolver } from './carrypose';
import { normalizeCarryBoneName, type Vec3 } from './carry';
import { reachToEdge } from './facing';

/** [moment 0..1 in the loop, metres outwards from the body's centre line, up, forwards], or the hand
 *  at the person's own mouth or ear. */
export type HandKey = [number, number, number, number] | [number, 'mouth' | 'ear'];

export interface Gesture {
  /** one loop */
  seconds: number;
  right?: HandKey[];
  left?: HandKey[];
  /** degrees the back leans forward and the head looks down */
  leanDeg?: number;
  nodDeg?: number;
  /** Contact point when the object has no say: metres above the floor and in front of the body. */
  height?: number;
  forward?: number;
  /** `chest`: measured from the person's own chest (dumbbells, a book) instead of the object. */
  from?: 'object' | 'chest';
}

/** Where the used thing is, seen from the person: to their left (+) or right (−), up, forward. */
export interface Contact { side?: number; height?: number; forward?: number }

export interface HandAnchors { contact: Vec3; mouth: Vec3; ear: { [side: number]: Vec3 } }

const LOW = 0.82; // hands below this make people bend down
const MAX_REACH = 0.46;
/** Where the wrist goes so that the fingers end at the lips: up and ahead along the face, then towards
 *  the hand's own side, down and away. Metres. */
const LIPS = { up: 0.035, ahead: 0.12, wrist: [0.075, -0.09, 0.055] as Vec3 };

/** The right wrist while the hand is at the mouth. `up` is where the top of the head points, so it
 *  still finds the lips of somebody bent over a plate. Pure. */
export function mouthAt(head: Vec3, up: Vec3): Vec3 {
  const length = Math.hypot(...up) || 1;
  const [, uy, uz] = up.map((value) => value / length);
  return [
    head[0] - LIPS.wrist[0],
    head[1] + uy * LIPS.up - uz * LIPS.ahead + LIPS.wrist[1],
    head[2] + uz * LIPS.up + uy * LIPS.ahead + LIPS.wrist[2],
  ];
}

/** Hand position (holder space, +x = the person's left) at a moment of the loop. Pure. */
export function handAt(keys: readonly HandKey[], phase: number, side: 1 | -1, anchors: HandAnchors): Vec3 {
  const place = (key: HandKey): Vec3 => {
    if (key[1] === 'mouth') return anchors.mouth;
    if (key[1] === 'ear') return anchors.ear[side];
    const [, out, up, forward] = key as [number, number, number, number];
    return [anchors.contact[0] + side * out, anchors.contact[1] + up, anchors.contact[2] + forward];
  };
  if (keys.length === 1) return place(keys[0]);
  const t = ((phase % 1) + 1) % 1;
  let index = keys.length - 1; // before the first key: still on the way from the last one
  for (let i = 0; i < keys.length; i++) if (keys[i][0] <= t) index = i;
  const from = keys[index], to = keys[(index + 1) % keys.length];
  const span = ((to[0] - from[0]) % 1 + 1) % 1 || 1;
  const k = Math.min(1, (((t - from[0]) % 1 + 1) % 1) / span);
  const ease = k * k * (3 - 2 * k);
  const a = place(from), b = place(to);
  return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * ease) as Vec3;
}

/** Degrees the back bends for something at this height: a washing machine is not a bar. Pure. */
export function leanFor(gesture: Gesture, contactHeight: number): number {
  const bend = gesture.from === 'chest' ? 0 : Math.min(62, Math.max(0, LOW - contactHeight) * 95);
  return (gesture.leanDeg ?? 0) + bend;
}

/** Point of contact for a running action, from where the person ended up standing or sitting. */
export function contactOf(holder: THREE.Object3D, active: ActiveAction, def: AssetDef | undefined, item?: THREE.Object3D | null): Contact {
  if (item) {
    const p = holder.worldToLocal(item.getWorldPosition(new THREE.Vector3()));
    return { side: p.x, height: p.y + holder.position.y, forward: p.z };
  }
  if (!def) return {};
  const { target } = active;
  // Measured from the thing's own base, so a coffee machine on a counter just works.
  const height = def.useHeight !== undefined ? target.position.y + def.useHeight
    : def.category === 'transient' || target.position.y > 0.3 ? target.position.y + 0.05 : undefined;
  if (active.seat || active.groundSit || holder.position.y > 0.05) return { height };
  const edge = reachToEdge([holder.position.x, holder.position.z], {
    pos: [target.position.x, target.position.z], rotDeg: THREE.MathUtils.radToDeg(target.rotation.y),
  }, def);
  return { height, forward: Math.min(MAX_REACH, Math.max(0.2, edge + 0.12)) };
}

interface Hand { side: 1 | -1; at: THREE.Vector3; weight: number }

/** Plays one gesture at a time on a rig, blending hands, back and head in and out. */
export class GesturePlayer {
  private gesture: Gesture | null = null;
  private contact: Contact = {};
  private time = 0;
  private lean = 0;
  private nod = 0;
  private hands: Hand[] = ([-1, 1] as const).map((side) => ({ side, at: new THREE.Vector3(), weight: 0 }));
  private arms: ArmSolver | null = null;
  private bones: Partial<Record<'spine' | 'spine1' | 'spine2' | 'head' | 'headtopend', THREE.Object3D>> = {};

  constructor(private rig: THREE.Object3D) {}

  play(gesture: Gesture | null | undefined, contact: Contact = {}, phase = 0): void {
    if (this.gesture !== (gesture ?? null)) this.time = phase * (gesture?.seconds ?? 0);
    this.gesture = gesture ?? null;
    this.contact = contact;
  }

  /** Run after the animation mixer. */
  update(dt: number): void {
    const { gesture } = this;
    if (!gesture && this.lean < 0.1 && this.nod < 0.1 && this.hands.every((hand) => hand.weight < 0.01)) return;
    const holder = this.rig.parent ?? this.rig;
    if (!this.arms) this.bind(holder);
    this.time += dt;
    const height = this.contact.height ?? gesture?.height ?? 0.95;
    const blend = 1 - Math.exp(-dt * 9);
    this.lean += ((gesture ? leanFor(gesture, height) : 0) - this.lean) * blend;
    this.nod += ((gesture?.nodDeg ?? 0) - this.nod) * blend;
    holder.updateWorldMatrix(true, true);
    const right = new THREE.Vector3(1, 0, 0).transformDirection(holder.matrixWorld);
    this.tilt(this.bones.spine, right, this.lean * 0.55);
    this.tilt(this.bones.spine1, right, this.lean * 0.45);
    this.tilt(this.bones.head, right, this.nod);

    const local = (bone: THREE.Object3D | undefined, fallback: Vec3) => (bone
      ? holder.worldToLocal(bone.getWorldPosition(new THREE.Vector3())).toArray() as Vec3 : fallback);
    const head = local(this.bones.head, [0, 1.4, 0]);
    const crown = local(this.bones.headtopend, [head[0], head[1] + 0.2, head[2]]);
    const chest = local(this.bones.spine2, [0, 1.1, 0]);
    const anchors: HandAnchors = {
      contact: gesture?.from === 'chest' ? chest
        : [this.contact.side ?? 0, height - holder.position.y, this.contact.forward ?? gesture?.forward ?? 0.4],
      mouth: mouthAt(head, [crown[0] - head[0], crown[1] - head[1], crown[2] - head[2]]),
      ear: { [-1]: [head[0] - 0.12, head[1] + 0.03, head[2] + 0.04], 1: [head[0] + 0.12, head[1] + 0.03, head[2] + 0.04] },
    };
    for (const hand of this.hands) {
      const keys = hand.side < 0 ? gesture?.right : gesture?.left;
      if (keys?.length) {
        const goal = new THREE.Vector3().fromArray(handAt(keys, this.time / Math.max(0.1, gesture!.seconds), hand.side, anchors));
        if (hand.weight < 0.02) hand.at.copy(goal); else hand.at.lerp(goal, 1 - Math.exp(-dt * 16));
      }
      hand.weight += ((keys?.length ? 1 : 0) - hand.weight) * blend;
      this.arms!.reach(hand.side, hand.at.toArray() as Vec3, hand.weight);
    }
  }

  private bind(holder: THREE.Object3D): void {
    this.arms = new ArmSolver(holder);
    this.rig.traverse((object) => {
      const key = normalizeCarryBoneName(object.name) as keyof typeof this.bones;
      if ((key === 'spine' || key === 'spine1' || key === 'spine2' || key === 'head' || key === 'headtopend') && !this.bones[key]) this.bones[key] = object;
    });
  }

  private tilt(bone: THREE.Object3D | undefined, axis: THREE.Vector3, degrees: number): void {
    if (!bone || Math.abs(degrees) < 0.05) return;
    const world = new THREE.Quaternion().setFromAxisAngle(axis, THREE.MathUtils.degToRad(degrees))
      .multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    bone.updateWorldMatrix(false, true);
  }
}
