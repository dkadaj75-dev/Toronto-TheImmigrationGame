// runtime.ts — the live view of the running game that extracted main.ts subsystems share.
//
// main.ts owns a handful of bindings that get REPLACED while the game runs (hot reload swaps
// `data`, a map switch swaps `world`/`grid`/`doors`, the rig swaps `anim`). A subsystem that
// captured one of those at construction would keep acting on a dead scene, so modules receive this
// object instead: every property is a getter onto the current binding.

import type * as THREE from 'three';
import type { ActionDef, AssetDef, GameData } from './data';
import type { NavGrid } from './nav';
import type { buildDoors } from './doors';
import type { AnimController } from './anim';
import type { MarkerInstance } from './marker';
import type { EvalContext } from './quests';

export type DoorSet = ReturnType<typeof buildDoors>;

export interface RuntimeBindings {
  readonly data: GameData;
  readonly world: THREE.Group;
  readonly grid: NavGrid;
  readonly doors: DoorSet;
  readonly anim: AnimController | null;
  readonly marker: MarkerInstance | null;
  readonly happiness: number;
  readonly gameDay: number;
  readonly gameSeconds: number;
  readonly simClockSeconds: number;
  /** Condition namespace for quests, menus, events and autonomy — built fresh on every call. */
  evalContext(): EvalContext;
}

export interface Runtime extends RuntimeBindings {
  /** Asset definition by id; undefined for unknown/empty ids. */
  asset(id: string | null | undefined): AssetDef | undefined;
  /** Asset definition behind a placed scene object (reads its `userData.assetId`). */
  assetOf(object: THREE.Object3D): AssetDef | undefined;
  /** Action definition by id; undefined for unknown/empty ids. */
  action(id: string | null | undefined): ActionDef | undefined;
  /** Monotonic in-game hours since day 1, 00:00. */
  hourNow(): number;
}

/** Adds the lookup helpers to a set of live bindings without copying (and so freezing) them. */
export function createRuntime(bindings: RuntimeBindings): Runtime {
  const asset = (id: string | null | undefined) =>
    id ? bindings.data.assets.assets.find((entry) => entry.id === id) : undefined;
  const helpers: Omit<Runtime, keyof RuntimeBindings> = {
    asset,
    assetOf: (object) => asset(object.userData?.assetId as string | undefined),
    action: (id) => (id ? bindings.data.interactions.actions.find((entry) => entry.id === id) : undefined),
    hourNow: () => (bindings.gameDay - 1) * 24 + bindings.gameSeconds / 3600,
  };
  return Object.assign(Object.create(bindings) as RuntimeBindings, helpers) as Runtime;
}
