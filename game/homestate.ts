// homestate.ts — keeps the home exactly as it was left while the sim is out at a community lot.
//
// Fires, dirty dishes, purchases and switched-on TVs are keyed to one map's placed objects. When
// the sim leaves, `leaveHome()` snapshots those systems and resets them for the lot; `returnHome()`
// puts them back. The save system is handed wrapped versions, so a save made at the coffee shop
// still stores the home (loading it wakes the sim up there).

import type { MapData } from './data';
import type { Saveable } from './save';

export interface HomeBound { saveable: Saveable; reset(): void }
export interface HomeSnapshot<Placed> { map: MapData; placedObjects: Placed; payloads: Record<string, unknown> }

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class HomeStateKeeper<Placed> {
  private snapshot: HomeSnapshot<Placed> | null = null;

  constructor(private systems: Record<string, HomeBound>) {}

  get isAway(): boolean { return this.snapshot !== null; }
  /** The home map + furniture while away (rent and hydro are still billed for it). */
  get home(): Readonly<HomeSnapshot<Placed>> | null { return this.snapshot; }

  /** Lot → lot trips keep the first snapshot: it is still the home. */
  leaveHome(map: MapData, placedObjects: Placed): void {
    if (!this.snapshot) {
      const payloads = Object.fromEntries(Object.entries(this.systems).map(([id, s]) => [id, clone(s.saveable.serialize())]));
      this.snapshot = { map: clone(map), placedObjects: clone(placedObjects), payloads };
    }
    for (const system of Object.values(this.systems)) system.reset();
  }
  /** Call once the home world has been rebuilt. */
  returnHome(): void {
    const snapshot = this.snapshot;
    this.snapshot = null;
    if (!snapshot) return;
    for (const [id, system] of Object.entries(this.systems)) system.saveable.restore(snapshot.payloads[id]);
  }
  /** Forget the stored home (loading a save, or moving house). */
  discard(): void { this.snapshot = null; }

  /** Save-system view of one system: the home's copy while away, the live one otherwise. */
  saveable(id: string): Saveable {
    const system = this.systems[id];
    return {
      serialize: () => (this.snapshot ? clone(this.snapshot.payloads[id]) : system.saveable.serialize()),
      restore: (payload) => system.saveable.restore(payload),
    };
  }
}
