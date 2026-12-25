// input.ts — tap detection on the game canvas.
// Coexists with TouchCamera: the camera consumes drags; a "tap" is a pointerdown→pointerup
// pair that stayed within a small slop radius and a short time. Works identically for
// mouse and touch (Pointer Events). What a pointer means is decided in picking.ts.

import * as THREE from 'three';
import { choose, DEFAULT_PICKING, gather, tappables, type PickTuning } from './picking';

export interface TapResult {
  /** world-space point on the ground plane (y = 0) */
  ground: THREE.Vector3 | null;
  /** the thing meant (world.ts sets userData.assetId on placed objects), if any */
  object: THREE.Object3D | null;
  /** the thing whose actual shape is under the pointer, for putting something down on it */
  surface?: THREE.Object3D | null;
  /** screen-space tap point in CSS pixels; optional for older/tests' synthetic results */
  screen?: { x: number; y: number };
}

const TAP_SLOP_PX = 8;        // moved less than this → tap, not drag
const TAP_MAX_MS = 400;       // held longer → drag/hold, not tap

export class TapInput {
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private down: { id: number; x: number; y: number; t: number } | null = null;
  private hovered: THREE.Object3D | null = null;
  private hoverQueued = false;
  /** fires when the pointer moves onto / off a tappable object (null = none), and while it moves over one. */
  onHover: ((obj: THREE.Object3D | null, x: number, y: number) => void) | null = null;

  constructor(
    private el: HTMLElement,
    private camera: THREE.Camera,
    private getWorld: () => THREE.Group,
    private onTap: (hit: TapResult) => void,
    /** Optional top-level tappables outside the rebuilt furniture world (e.g. a visiting Sim). */
    private getAdditionalObjects: () => readonly THREE.Object3D[] = () => [],
    private getTuning: () => PickTuning | undefined = () => undefined,
  ) {
    el.addEventListener('pointerdown', (e) => {
      // right (and other non-left) buttons drive camera rotation (camera.ts), never a tap
      if (e.button !== 0) return;
      // only track the first pointer — a second finger means pinch, never tap
      if (this.down === null) this.down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
      else this.down = { id: -1, x: 0, y: 0, t: 0 }; // poisoned: multi-touch
    });
    el.addEventListener('pointerup', (e) => {
      const d = this.down;
      this.down = null;
      if (!d || d.id !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      const held = e.timeStamp - d.t; // the finger's own time: a slow frame in between must not turn a tap into a drag
      if (moved > TAP_SLOP_PX || held > TAP_MAX_MS) return; // it was a camera drag
      this.onTap({ ...this.resolveAt(e.clientX, e.clientY, e.pointerType === 'touch'), screen: { x: e.clientX, y: e.clientY } });
    });
    el.addEventListener('pointercancel', () => { this.down = null; });
    // After a finger lifts, browsers replay the tap as a mouse click on whatever is there by then. That
    // would be the button of the menu this very tap has opened: it closed again at once, and something
    // had been picked. Nobody listens for clicks on the canvas, so the replay is called off.
    el.addEventListener('touchend', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    el.addEventListener('pointermove', (e) => {
      // Dragging is the camera's business, and a finger does not hover. Once per frame is plenty.
      if (this.down || !this.onHover || e.pointerType === 'touch' || this.hoverQueued) return;
      this.hoverQueued = true;
      requestAnimationFrame(() => {
        this.hoverQueued = false;
        if (this.down) return;
        const { object } = this.resolveAt(e.clientX, e.clientY);
        if (object || this.hovered) this.onHover?.(object, e.clientX, e.clientY);
        this.hovered = object;
      });
    });
    el.addEventListener('pointerleave', () => {
      if (this.hovered) { this.hovered = null; this.onHover?.(null, 0, 0); }
    });
  }

  /** What the pointer means at a point of the screen. One implementation for taps, hovering and the
   *  buy-mode drags (buydrag.ts, buymodewiring.ts). */
  resolveAt(clientX: number, clientY: number, touch = false): TapResult {
    const view = this.el.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(
      ((clientX - view.left) / view.width) * 2 - 1,
      -((clientY - view.top) / view.height) * 2 + 1,
    ), this.camera);
    const world = this.getWorld();
    const size = { ...DEFAULT_PICKING, ...this.getTuning() };
    const found = gather([...tappables(world), ...this.getAdditionalObjects().filter((object) => object.visible)], this.camera, this.raycaster, view);
    const walls = world.children.filter((child) => child.visible && child.userData.assetId === undefined);
    const wall = this.raycaster.intersectObjects(walls, true).find(({ object, point }) => point.y > 0.05 && !isTappable(object))?.distance;
    const nearest = found.filter(({ shape }) => shape !== null && shape < (wall ?? Infinity) + 0.05).sort((a, b) => a.shape! - b.shape!)[0];
    const ground = new THREE.Vector3();
    return {
      object: choose(found, clientX, clientY, {
        least: touch ? size.touchPx : size.mousePx, margin: touch ? size.touchMarginPx : size.mouseMarginPx, takesFrom: size.marginTakesFrom,
      }, wall),
      surface: nearest?.item ?? null,
      ground: this.raycaster.ray.intersectPlane(this.groundPlane, ground) ? ground : null,
    };
  }
}

function isTappable(object: THREE.Object3D | null): boolean {
  for (let node = object; node; node = node.parent) if (node.userData.assetId !== undefined || node.userData.npcId !== undefined) return true;
  return false;
}
