// puffs.ts — steam, smoke, spray and the smell of a fridge: soft puffs that leave a thing, grow and fade.
//
// Authored per asset as `puffs` (Asset Editor → Steam, smoke, smell). Where every puff is follows from
// the time alone, so there is nothing to keep, save or reset.

import * as THREE from 'three';
import type { Puffs } from './data';
import type { Vec3 } from './carry';

export interface Puff { at: Vec3; size: number; opacity: number }

/** The same number for the same puff, 0..1. */
const chance = (puff: number, axis: number): number => {
  const x = Math.sin(puff * 127.1 + axis * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const lasts = (puffs: Puffs): number => puffs.seconds || 2;
export const puffCount = (puffs: Puffs): number => Math.max(1, Math.round((puffs.perSecond ?? 4) * lasts(puffs)));

/** Every puff in the air at `now`; only those that left between `since` and `until` exist. Pure. */
export function puffsAt(puffs: Puffs, now: number, since = -Infinity, until = Infinity): (Puff | null)[] {
  const { at = [0, 0, 0], spread = 0, push = [0, 0.2, 0], size = [0.08, 0.3], opacity = 0.3 } = puffs;
  const count = puffCount(puffs), seconds = lasts(puffs);
  return Array.from({ length: count }, (_, index) => {
    const turns = now / seconds - index / count, cycle = Math.floor(turns), t = turns - cycle;
    const born = (cycle + index / count) * seconds;
    if (born < since || born > until) return null;
    const id = cycle * count + index, width = size[0] + (size[1] - size[0]) * t;
    const drift = (axis: number) => (chance(id, axis) - 0.5) * width * 1.4 * Math.sqrt(t);
    const turn = chance(id, 4) * Math.PI * 2, out = spread * Math.sqrt(chance(id, 5));
    const way = seconds * t * (1 - 0.35 * t); // slows down on the way
    return {
      at: [at[0] + out * Math.cos(turn) + push[0] * way + drift(0), at[1] + push[1] * way + drift(1) * 0.5, at[2] + out * Math.sin(turn) + push[2] * way + drift(2)],
      size: width * (0.8 + chance(id, 3) * 0.4),
      opacity: opacity * Math.min(1, t * 6) * (1 - t),
    };
  });
}

let blob: THREE.Texture | null = null;
/** One soft, slightly uneven blob for all of them. */
function blobTexture(): THREE.Texture | null {
  if (blob || typeof document === 'undefined') return blob;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  for (const [x, y, r] of [[32, 32, 30], [24, 27, 19], [41, 29, 17], [30, 41, 18]]) {
    const shade = pen.createRadialGradient(x, y, 0, x, y, r);
    shade.addColorStop(0, 'rgba(255,255,255,0.7)');
    shade.addColorStop(0.5, 'rgba(255,255,255,0.32)');
    shade.addColorStop(1, 'rgba(255,255,255,0)');
    pen.fillStyle = shade;
    pen.fillRect(0, 0, 64, 64);
  }
  return blob = new THREE.CanvasTexture(canvas);
}

/** The puffs of one thing, in its own axes. Lives next to its model and survives a model swap. */
export class PuffView extends THREE.Group {
  private now = 0;
  private since = -Infinity;
  private until: number;

  constructor(readonly puffs: Puffs) {
    super();
    this.name = 'puffs';
    this.userData.assetPersistent = true;
    this.userData.spriteUpdate = (dt: number) => this.update(dt);
    this.until = this.always ? Infinity : -Infinity;
  }

  /** Not tied to what somebody does with it. */
  get always(): boolean { return !this.puffs.actions?.length && !this.puffs.states?.length; }

  /** Puffs that are already in the air stay until they fade. */
  turn(on: boolean): void {
    if (on === (this.until === Infinity)) return;
    if (on) { this.since = this.now; this.until = Infinity; } else this.until = this.now;
  }

  update(dt: number): void {
    this.now += dt;
    if (this.until < this.now - lasts(this.puffs)) { this.visible = false; return; }
    this.visible = true;
    puffsAt(this.puffs, this.now, this.since, this.until).forEach((puff, index) => {
      const sprite = (this.children[index] ?? this.addSprite()) as THREE.Sprite;
      sprite.visible = !!puff;
      if (!puff) return;
      sprite.position.fromArray(puff.at);
      sprite.scale.setScalar(puff.size);
      sprite.material.opacity = puff.opacity;
    });
  }

  private addSprite(): THREE.Sprite {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: blobTexture(), color: this.puffs.color ?? '#ffffff', transparent: true, depthWrite: false, rotation: Math.random() * Math.PI * 2,
    }));
    sprite.userData.air = true; // not part of the thing: neither clicked nor measured (picking.ts)
    sprite.raycast = () => {};
    this.add(sprite);
    return sprite;
  }
}
