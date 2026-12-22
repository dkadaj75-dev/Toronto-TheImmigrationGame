// travel.ts — community lots: which places exist, whether they are open, and what the trip costs.
// Pure and headless-testable; main.ts owns the actual map switch (homestate.ts keeps the home).

import type { LotConfig, MapData } from './data';
import { evaluate, type EvalContext } from './quests';
import { requirementViews, type RequirementView } from './phone';

export interface LotView {
  mapId: string;
  name: string;
  tagline: string;
  icon?: string;
  fareLabel: string;
  travelMinutes: number;
  hoursLabel: string;
  isHere: boolean;
  open: boolean;
  /** Empty when travel is allowed; otherwise the reason shown on the disabled button. */
  blockedReason: string;
  requirements: RequirementView[];
}

/** Same half-open window rule as NPC availability; equal bounds or no window mean "always". */
export function isLotOpen(lot: Pick<LotConfig, 'openHours'>, hour: number): boolean {
  const hours = lot.openHours;
  if (!hours || hours.from === hours.to) return true;
  const h = ((hour % 24) + 24) % 24;
  return hours.from < hours.to ? h >= hours.from && h < hours.to : h >= hours.from || h < hours.to;
}

const clock = (hour: number) => `${String(Math.floor(hour) % 24).padStart(2, '0')}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`;

export interface LotViewContext {
  hour: number;
  funds: number;
  currencyName: string;
  currentMapId: string;
  eval: EvalContext;
  /** Set while the sim cannot leave at all (at work, moving house, …). */
  busyReason?: string;
}

export function travelBlockedReason(map: MapData, ctx: LotViewContext): string {
  const lot = map.lot;
  if (!lot) return 'Not a public place';
  if (map.id === ctx.currentMapId) return 'You are here';
  if (ctx.busyReason) return ctx.busyReason;
  if (lot.conditions && !evaluate(lot.conditions, ctx.eval)) return 'Locked';
  if (!isLotOpen(lot, ctx.hour + lot.travelMinutes / 60)) return 'Closed when you would arrive';
  if ((lot.fare ?? 0) > Math.max(0, ctx.funds)) return 'Cannot afford the fare';
  return '';
}

export function lotViews(maps: readonly MapData[], ctx: LotViewContext): LotView[] {
  return maps.filter((map) => !!map.lot).map((map) => {
    const lot = map.lot!;
    return {
      mapId: map.id,
      name: map.name || map.id,
      tagline: lot.tagline,
      icon: lot.icon,
      fareLabel: (lot.fare ?? 0) > 0 ? `${ctx.currencyName}${lot.fare!.toFixed(2)}` : 'Free',
      travelMinutes: lot.travelMinutes,
      hoursLabel: lot.openHours && lot.openHours.from !== lot.openHours.to
        ? `${clock(lot.openHours.from)}–${clock(lot.openHours.to)}` : 'Open 24 h',
      isHere: map.id === ctx.currentMapId,
      open: isLotOpen(lot, ctx.hour),
      blockedReason: travelBlockedReason(map, ctx),
      requirements: lot.conditions ? requirementViews(lot.conditions, ctx.eval) : [],
    };
  });
}

/** Deterministic pick so the same trip does not flicker between phrases. */
export function travelPhrase(phrases: readonly string[] | undefined, seed: number): string {
  if (!phrases?.length) return 'On the TTC…';
  return phrases[Math.abs(Math.floor(seed)) % phrases.length];
}
