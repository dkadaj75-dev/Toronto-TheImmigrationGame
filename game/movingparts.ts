// movingparts.ts — fridge doors, oven doors, toilet lids, washer drums: named nodes of a placed
// model that move while somebody uses the asset.
//
// Authored per asset as `movingParts` (Asset Editor → Moving parts). `PartMotion` is the pure
// sim-time open/close state; MovingPartsController applies it to the live scene.

import * as THREE from 'three';
import type { AssetDef, MovingPart } from './data';
import { PuffView } from './puffs';

const DEFAULT_OPEN_SECONDS = 0.45;

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Openness of one part. A tap that starts and ends an action in the same frame still opens fully. */
export class PartMotion {
  private linear = 0;
  private latched = false;
  private heldSeconds = 0;
  spinTurns = 0;

  constructor(private part: MovingPart) {}

  /** Eased 0 (closed) .. 1 (open). */
  get openness(): number { return smooth(this.linear); }
  trigger(): void { this.latched = true; this.heldSeconds = 0; }

  /** Returns true while anything moved, so idle furniture costs nothing. */
  update(sdt: number, inUse: boolean): boolean {
    if (sdt <= 0) return false;
    const { openSeconds = DEFAULT_OPEN_SECONDS, holdSeconds, spin } = this.part;
    if (inUse) this.heldSeconds += sdt; else if (!this.latched) this.heldSeconds = 0;
    const expired = holdSeconds !== undefined && this.heldSeconds > holdSeconds + openSeconds;
    const wantOpen = this.latched || (inUse && !expired);
    const before = this.linear;
    const seconds = Math.max(0.01, wantOpen ? openSeconds : this.part.closeSeconds ?? openSeconds);
    this.linear = Math.min(1, Math.max(0, this.linear + (wantOpen ? sdt : -sdt) / seconds));
    if (this.linear >= 1) this.latched = false;
    if (spin && inUse) { this.spinTurns = (this.spinTurns + spin * sdt) % 1; return true; }
    return this.linear !== before;
  }
}

/** Is the part driven by this action on its asset? No `actions` list = any use of the asset. */
type UsedBy = Pick<MovingPart, 'actions' | 'states'>;
export function partUsesAction(part: UsedBy, actionId: string): boolean {
  return part.actions?.length ? part.actions.includes(actionId) : !part.states?.length;
}
export function partUsesState(part: UsedBy, stateId: string | undefined): boolean {
  return !!stateId && !!part.states?.includes(stateId);
}

interface LivePart {
  part: MovingPart; node: THREE.Object3D; motion: PartMotion;
  basePosition: THREE.Vector3; baseQuaternion: THREE.Quaternion;
  /** `inHands` parts: where the hands were last, in the part's own parent. */
  held?: THREE.Vector3;
}

const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const turn = new THREE.Quaternion();

export class MovingPartsController {
  private live = new WeakMap<THREE.Object3D, { def: AssetDef; parts: LivePart[] }>();

  constructor(
    private assetOf: (object: THREE.Object3D) => AssetDef | undefined,
    private stateOf: (object: THREE.Object3D, def: AssetDef) => string | undefined,
  ) {}

  /** Meshes stream in after the world is built, so parts are resolved once their nodes exist. */
  private partsOf(object: THREE.Object3D): LivePart[] | null {
    const def = this.assetOf(object);
    if (!def?.movingParts?.length) return null;
    const known = this.live.get(object);
    if (known?.def === def) return known.parts;
    // Edited in the Asset Editor while open: close first, or the open pose would become the resting one.
    for (const { node, basePosition, baseQuaternion } of known?.parts ?? []) { node.position.copy(basePosition); node.quaternion.copy(baseQuaternion); }
    const parts = def.movingParts.flatMap((part) => {
      const node = object.getObjectByName(part.node);
      return node ? [{ part, node, motion: new PartMotion(part), basePosition: node.position.clone(), baseQuaternion: node.quaternion.clone() }] : [];
    });
    if (parts.length) this.live.set(object, { def, parts });
    return parts;
  }

  /** Call when somebody starts an action on the object. */
  use(object: THREE.Object3D, actionId: string): void {
    for (const live of this.partsOf(object) ?? []) if (partUsesAction(live.part, actionId)) live.motion.trigger();
  }

  /** `handsOn` = the point between the hands of whoever uses an object. */
  update(sdt: number, objects: readonly THREE.Object3D[], activeActions: ReadonlyMap<THREE.Object3D, readonly string[]>,
    handsOn: (object: THREE.Object3D) => THREE.Vector3 | null = () => null): void {
    if (sdt <= 0) return;
    for (const object of objects) {
      this.turnPuffs(object, activeActions.get(object) ?? []);
      const parts = this.partsOf(object);
      if (!parts?.length) continue;
      const def = this.live.get(object)!.def;
      const actions = activeActions.get(object) ?? [];
      const state = this.stateOf(object, def);
      for (const live of parts) {
        const inUse = actions.some((id) => partUsesAction(live.part, id)) || partUsesState(live.part, state);
        const moved = live.motion.update(sdt, inUse);
        if (live.part.inHands && inUse) { const at = handsOn(object); if (at) live.held = live.node.parent!.worldToLocal(at); }
        if (moved || (live.held && live.motion.openness > 0)) this.apply(live);
      }
    }
  }

  /** Steam and smoke that belong to an action or a state start and stop with it. */
  private turnPuffs(object: THREE.Object3D, actions: readonly string[]): void {
    for (const child of object.children) {
      if (!(child instanceof PuffView) || child.always) continue;
      const def = this.assetOf(object);
      child.turn(actions.some((id) => partUsesAction(child.puffs, id)) || (!!def && partUsesState(child.puffs, this.stateOf(object, def))));
    }
  }

  private apply({ part, node, motion, basePosition, baseQuaternion, held }: LivePart): void {
    const degrees = (part.angleDeg ?? 0) * motion.openness + motion.spinTurns * 360;
    turn.setFromAxisAngle(AXES[part.axis ?? 'y'], THREE.MathUtils.degToRad(degrees));
    node.quaternion.copy(baseQuaternion).multiply(turn);
    node.position.copy(basePosition);
    if (part.slide) node.position.addScaledVector(new THREE.Vector3(...part.slide), motion.openness);
    if (held) node.position.lerp(held, motion.openness);
  }
}
