// lifestats.ts — tallies of what the sim has done with their life (pure, headless-testable).
//
// One flat bag of counters, readable in every condition as `counters.<id>`. The engine writes the
// ids listed in LIFE_COUNTERS; designers can add their own with a `counter` event effect. Quests,
// achievements and the victory screen all read this one source.

export const LIFE_COUNTERS = {
  /** `action.<actionId>`: completed actions. */
  action: (id: string) => `action.${id}`,
  /** `lot.<mapId>`: visits to a community lot. */
  lot: (id: string) => `lot.${id}`,
  /** `event.<eventId>`: fired events. */
  event: (id: string) => `event.${id}`,
  /** `social.<interactionId>`: completed social interactions. */
  social: (id: string) => `social.${id}`,
  shifts: 'shifts',
  promotions: 'promotions',
  earned: 'earned',
  missedShifts: 'missedShifts',
  jobsLost: 'jobsLost',
  billsPaid: 'billsPaid',
  accidents: 'accidents',
  bladderFailures: 'bladderFailures',
  blackouts: 'blackouts',
  contacts: 'contacts',
  friends: 'friends',
  bestSkill: 'bestSkill',
  purchases: 'purchases',
  moves: 'moves',
  lotsVisited: 'lotsVisited',
  /** Times the player sent them somewhere: across the floor, or to something there is to do. */
  walks: 'walks',
} as const;

export interface LifeStatsSaveState { counters: Record<string, number> }

export class LifeStats {
  private counters: Record<string, number> = {};

  /** Live record for EvalContext; treat as read-only. */
  get all(): Readonly<Record<string, number>> { return this.counters; }
  get(id: string): number { return this.counters[id] ?? 0; }

  add(id: string, amount = 1): number {
    if (!id || !Number.isFinite(amount)) return this.get(id);
    return (this.counters[id] = this.get(id) + amount);
  }
  /** Snapshot-style counters (friend count, best skill) are assigned, not accumulated. */
  set(id: string, value: number): void {
    if (id && Number.isFinite(value)) this.counters[id] = value;
  }

  visitLot(mapId: string): void {
    if (this.add(LIFE_COUNTERS.lot(mapId)) === 1) this.add(LIFE_COUNTERS.lotsVisited);
  }

  serialize(): LifeStatsSaveState { return { counters: { ...this.counters } }; }
  restore(state: LifeStatsSaveState | undefined): void {
    this.counters = {};
    for (const [id, value] of Object.entries(state?.counters ?? {})) this.set(id, value);
  }
}
