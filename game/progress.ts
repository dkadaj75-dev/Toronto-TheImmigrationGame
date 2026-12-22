// progress.ts — achievements and endings: the game's definition of success (pure).
//
// data/progress.json (tools/progress.html) lists achievements, each a condition in the shared quest
// namespace, and endings: named win/lose cards. An `ending` event effect shows a winning card; the
// engine shows the losing ones (deported, starved, repossessed) by their fixed ids.

import type { Condition } from './data';
import { evaluate, resolveVar, type EvalContext } from './quests';

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  icon?: string;
  /** Hidden achievements show as "???" until earned. */
  hidden?: boolean;
  condition: Condition;
}
export interface EndingDef {
  id: string;
  kind: 'win' | 'lose';
  title: string;
  text: string;
  image?: string;
  /** Winning endings may let the player carry on living afterwards. */
  allowContinue?: boolean;
}
export interface ProgressData { achievements: AchievementDef[]; endings: EndingDef[] }

/** Ending ids the engine itself triggers. */
export const ENGINE_ENDINGS = { expired: 'deported', grace: 'overstayed', starved: 'starved', debt: 'repossessed' } as const;

export function findEnding(data: ProgressData | undefined, id: string): EndingDef | undefined {
  return data?.endings?.find((ending) => ending.id === id);
}

/** 0..1 completion of a condition tree; numeric gte leaves contribute partial progress. */
export function conditionProgress(condition: Condition, ctx: EvalContext): number {
  if ('all' in condition) {
    if (!condition.all.length) return 1;
    return condition.all.reduce((sum, entry) => sum + conditionProgress(entry, ctx), 0) / condition.all.length;
  }
  if ('any' in condition) return condition.any.reduce((best, entry) => Math.max(best, conditionProgress(entry, ctx)), 0);
  if (evaluate(condition, ctx)) return 1;
  if (condition.gte !== undefined && condition.gte > 0) {
    const value = resolveVar(condition.var, ctx);
    if (typeof value === 'number') return Math.min(0.99, Math.max(0, value / condition.gte));
  }
  return 0;
}

export interface AchievementView {
  id: string; name: string; description: string; icon?: string; earned: boolean; progress: number;
}
export interface ProgressSaveState { earned: string[]; endingsSeen: string[] }

export class ProgressTracker {
  private earned = new Set<string>();
  private endingsSeen = new Set<string>();
  onEarned: ((def: AchievementDef) => void) | null = null;

  constructor(private data: ProgressData | undefined) {}
  retune(data: ProgressData | undefined): void { this.data = data; }

  tick(ctx: EvalContext): void {
    for (const def of this.data?.achievements ?? []) {
      if (this.earned.has(def.id) || !evaluate(def.condition, ctx)) continue;
      this.earned.add(def.id);
      this.onEarned?.(def);
    }
  }
  markEnding(id: string): void { this.endingsSeen.add(id); }
  hasEarned(id: string): boolean { return this.earned.has(id); }
  get earnedCount(): number { return (this.data?.achievements ?? []).filter((def) => this.earned.has(def.id)).length; }
  get total(): number { return this.data?.achievements?.length ?? 0; }

  views(ctx: EvalContext): AchievementView[] {
    return (this.data?.achievements ?? []).map((def) => {
      const earned = this.earned.has(def.id);
      const masked = def.hidden === true && !earned;
      return {
        id: def.id,
        name: masked ? '???' : def.name,
        description: masked ? 'You will know it when it happens to you.' : def.description,
        icon: masked ? undefined : def.icon,
        earned,
        progress: earned ? 1 : masked ? 0 : conditionProgress(def.condition, ctx),
      };
    });
  }

  serialize(): ProgressSaveState { return { earned: [...this.earned], endingsSeen: [...this.endingsSeen] }; }
  restore(state: ProgressSaveState | undefined): void {
    this.earned = new Set(state?.earned ?? []);
    this.endingsSeen = new Set(state?.endingsSeen ?? []);
  }
}
