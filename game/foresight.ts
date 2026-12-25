// foresight.ts — what free will expects of an action, counting where it leads.
// Pure: no DOM, no three.js.
//
// Heating an arepa fills nobody; eating it does. So an action is worth its own need gains plus
// those of whatever is done next with the thing it makes. Without this a sim left alone starves
// next to a full fridge, reading.

import type { ActionDef, AssetDef, GameData } from './data';
import { cookedMealHungerGain, resolveFoodConfig } from './food';
import { effectiveNeedGain } from './stats';

/** What free will can look up about where an action leads. */
export interface Foresight {
  asset(id: string): AssetDef | undefined;
  action(id: string): ActionDef | undefined;
  /** Sim seconds between two rounds of need gains. */
  roundSeconds: number;
  /** What this cook makes of a meal; 1 = as written. */
  cooking: number;
}

export interface Expectation {
  /** Need gains per round, averaged over everything the action leads to. */
  gains: Record<string, number>;
  /** Hunger filled by the food at the end of it; 0 = no food. */
  meal: number;
}

/** Foresight over the loaded data, for somebody with this much cooking skill. */
export function foresightOver(data: Pick<GameData, 'assets' | 'interactions' | 'tuning' | 'stats'>, cookingSkill = 0): Foresight {
  const assets = new Map(data.assets.assets.map((asset) => [asset.id, asset]));
  const actions = new Map(data.interactions.actions.map((action) => [action.id, action]));
  return {
    asset: (id) => assets.get(id),
    action: (id) => actions.get(id),
    roundSeconds: data.tuning.simulation.activityGainTickSeconds,
    cooking: cookedMealHungerGain(1, cookingSkill, data.stats.skills.find(({ id }) => id === 'cooking')?.max ?? 100, data.tuning.food),
  };
}

function gainsOf(action: ActionDef, asset: AssetDef, meal: number, roundSeconds: number): Record<string, number> {
  const gains: Record<string, number> = {};
  for (const [need, gain] of Object.entries(action.needGains ?? {})) {
    gains[need] = effectiveNeedGain(need, Number.isFinite(gain) ? gain : 0, asset.needMultipliers);
  }
  if (meal) gains.hunger = (gains.hunger ?? 0) + meal / Math.max(1, (action.duration?.baseSeconds ?? 0) / roundSeconds);
  return gains;
}

export function expectationOf(action: ActionDef, asset: AssetDef, foresight?: Foresight): Expectation {
  const roundSeconds = foresight?.roundSeconds || 1;
  const eaten = foresight && action.consumesFood && asset.food ? asset.food.hungerGain : 0;
  const own = gainsOf(action, asset, eaten, roundSeconds);
  const made = action.spawnsAsset;
  const thing = made && foresight?.asset(made.assetId);
  const next = made?.actionId ? foresight?.action(made.actionId) : undefined;
  if (!foresight || !made || !thing || !next || action.consumesFood) return { gains: own, meal: eaten };

  const meal = next.consumesFood && thing.food
    ? resolveFoodConfig(thing.food, action.food).hungerGain * (made.applyCookingSkill ? foresight.cooking : 1) : 0;
  const then = gainsOf(next, thing, meal, roundSeconds);
  // Something without a duration goes on until the need is met, so that part is what counts.
  const before = action.duration?.baseSeconds ?? 0, after = next.duration?.baseSeconds;
  const share = after === undefined ? 1 : after / Math.max(before + after, Number.EPSILON);
  const gains: Record<string, number> = {};
  for (const need of new Set([...Object.keys(own), ...Object.keys(then)])) {
    gains[need] = (own[need] ?? 0) * (1 - share) + (then[need] ?? 0) * share;
  }
  return { gains, meal };
}

/** Free will starts nothing for a need that is as good as full, and makes no food there is no room for. */
export function worthStarting(action: ActionDef, { meal }: Expectation, needs: Record<string, number>, startBelow: number): boolean {
  if (action.primaryNeed && (needs[action.primaryNeed] ?? 0) >= startBelow) return false;
  return !meal || (needs.hunger ?? 0) + meal <= 100;
}
