// glide.ts — sitting down and getting up. The person is on the chair at once, as far as the game is
// concerned; the body one sees takes a moment to turn and get there.

import * as THREE from 'three';

export interface Stand { x: number; y: number; z: number; yaw: number }

export const standOf = (object: THREE.Object3D): Stand => ({ x: object.position.x, y: object.position.y, z: object.position.z, yaw: object.rotation.y });

/** How much of the way is still to go after `u` (0..1) of the time: down onto a seat quickly at first, so
 *  that it is reached before the knees are bent; up from it slowly at first. */
export const stillToGo = (u: number, sittingDown: boolean): number => {
  const t = Math.min(1, Math.max(0, u));
  return sittingDown ? (1 - t) ** 3 : 1 - t * t * (3 - 2 * t);
};

/** Onto something as high as a bed one throws oneself, over the footboard rather than through it. */
const HIGH = 0.15, HOP = 0.34;

const turned = (x: number, z: number, yaw: number): [number, number] => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];

export class Glide {
  private readonly offset = new THREE.Vector3();
  private turn = 0;
  private age = 0;
  private seconds = 0;
  private sittingDown = true;
  private hop = 0;
  private rest: { position: THREE.Vector3; yaw: number } | null = null;

  /** `body`: the model inside the object that has just moved. */
  constructor(private readonly body: THREE.Object3D) {}

  private get left(): number { return this.rest ? stillToGo(this.age / this.seconds, this.sittingDown) : 0; }

  /** The holder stood at `from` until a moment ago. */
  start(from: Stand, seconds: number, sittingDown: boolean): void {
    const holder = this.body.parent;
    if (!holder || !(seconds > 0)) return;
    const left = this.left; // half-way onto a chair and up again: go on from there
    const [x, z] = turned(this.offset.x * left, this.offset.z * left, from.yaw);
    const [dx, dz] = turned(from.x + x - holder.position.x, from.z + z - holder.position.z, -holder.rotation.y);
    const turn = from.yaw + this.turn * left - holder.rotation.y;
    this.offset.set(dx, from.y + this.offset.y * left - holder.position.y, dz);
    this.turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.hop = Math.abs(this.offset.y) > HIGH ? HOP : 0;
    this.rest ??= { position: this.body.position.clone(), yaw: this.body.rotation.y };
    Object.assign(this, { age: 0, seconds, sittingDown });
    this.apply();
  }

  /** Straight to where they are (a new map). */
  stop(): void {
    if (!this.rest) return;
    this.body.position.copy(this.rest.position);
    this.body.rotation.y = this.rest.yaw;
    this.rest = null;
    this.offset.set(0, 0, 0);
    this.turn = 0;
  }

  update(dt: number): void {
    if (!this.rest) return;
    this.age += dt;
    if (this.age >= this.seconds) this.stop(); else this.apply();
  }

  private apply(): void {
    if (!this.rest) return;
    const { left } = this;
    this.body.position.copy(this.rest.position).addScaledVector(this.offset, left);
    this.body.position.y += this.hop * Math.sin(Math.PI * left);
    this.body.rotation.y = this.rest.yaw + this.turn * left;
  }
}
