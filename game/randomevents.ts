// randomevents.ts — decides WHEN life happens to the sim, and which event it is (pure).
//
// An EventDef opts in with `random: { weight, places, lots? }`. The scheduler waits a random number
// of in-game hours between `schedule.minHours` and `maxHours`, then draws one eligible event by
// weight. If nothing is eligible it retries an hour later instead of losing the slot.

import type { EventDef, EventPlace, EventsData, EventScheduleConfig } from './data';
import { evaluate, type EvalContext } from './quests';

export const DEFAULT_EVENT_SCHEDULE: EventScheduleConfig = { minHours: 8, maxHours: 18, graceHours: 10 };
const RETRY_HOURS = 1;

export interface RandomEventContext {
  place: EventPlace;
  mapId: string;
  eval: EvalContext;
  canFire(def: EventDef): boolean;
}

export function eligibleRandomEvents(data: EventsData | undefined, ctx: RandomEventContext): EventDef[] {
  return (data?.events ?? []).filter((def) => {
    const random = def.random;
    if (!random || !(random.weight > 0) || !random.places?.includes(ctx.place)) return false;
    if (ctx.place === 'lot' && random.lots?.length && !random.lots.includes(ctx.mapId)) return false;
    return ctx.canFire(def) && (!def.conditions || evaluate(def.conditions, ctx.eval));
  });
}

export function pickWeighted(events: readonly EventDef[], rng: () => number = Math.random): EventDef | null {
  const total = events.reduce((sum, def) => sum + (def.random?.weight ?? 0), 0);
  if (!(total > 0)) return null;
  let roll = Math.min(0.999999999, Math.max(0, rng())) * total;
  for (const def of events) {
    roll -= def.random?.weight ?? 0;
    if (roll < 0) return def;
  }
  return events[events.length - 1] ?? null;
}

export interface RandomEventSaveState { nextHour: number | null }

export class RandomEventScheduler {
  private nextHour: number | null = null;

  constructor(private getData: () => EventsData | undefined, private rng: () => number = Math.random) {}

  private get config(): EventScheduleConfig { return { ...DEFAULT_EVENT_SCHEDULE, ...(this.getData()?.schedule ?? {}) }; }

  /** Returns the event that strikes now, or null. Call as often as you like; time is absolute. */
  tick(nowHour: number, context: () => RandomEventContext): EventDef | null {
    const { minHours, maxHours, graceHours } = this.config;
    if (this.nextHour === null) { this.nextHour = nowHour + Math.max(0, graceHours); return null; }
    if (nowHour < this.nextHour) return null;
    const picked = pickWeighted(eligibleRandomEvents(this.getData(), context()), this.rng);
    const span = Math.max(0, maxHours - minHours);
    this.nextHour = nowHour + (picked ? Math.max(RETRY_HOURS, minHours + this.rng() * span) : RETRY_HOURS);
    return picked;
  }

  serialize(): RandomEventSaveState { return { nextHour: this.nextHour }; }
  restore(state: RandomEventSaveState | undefined): void {
    const next = state?.nextHour;
    this.nextHour = typeof next === 'number' && Number.isFinite(next) ? next : null;
  }
}
