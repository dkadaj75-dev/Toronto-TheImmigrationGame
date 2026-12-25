// guide.ts — the first steps of a new life: one small thing to do at a time (pure, headless-testable).
//
// data/guide.json (tools/guide.html) lists the steps. A step ends when its condition holds, in the
// shared quest namespace, so anything the game can count can be taught. While the guide runs, side
// quests and random events wait, and HUD parts appear only when a step needs them.

import type { Condition } from './data';
import { evaluate, type EvalContext } from './quests';

export interface GuideStep {
  id: string;
  title: string;
  /** How, in one line. `{Tap}` / `{tap}` reads "Click" on a computer. */
  text: string;
  done: Condition;
  /** Said once it is done. */
  praise?: string;
  /** What to point at: the nearest of these assets, or a HUD element id. */
  assets?: string[];
  ui?: string;
  /** The player's move: free will stays out of it unless a need runs low, so nobody finds the step
   *  done for them while they are still reading it. */
  yourMove?: boolean;
}

export interface GuideData {
  welcome: { title: string; body: string; icon?: string; startLabel: string; skipLabel: string };
  steps: GuideStep[];
  /** HUD element id → the step that reveals it ("" or an unknown step: when the guide is over). */
  reveal?: { ui: string; step?: string }[];
  /** Notification ids that stay silent while the guide runs. */
  quiet?: string[];
}

export interface GuideSaveState { over: boolean; step?: string }

export type GuidePhase = 'welcome' | 'running' | 'over';

export class GuideRunner {
  private current: string | undefined;
  private finished = false;

  constructor(private getData: () => GuideData | undefined) {
    if (!getData()?.steps.length) this.finished = true;
  }

  get phase(): GuidePhase { return this.finished ? 'over' : this.current === undefined ? 'welcome' : 'running'; }
  get steps(): readonly GuideStep[] { return this.getData()?.steps ?? []; }
  get step(): GuideStep | null { return this.phase === 'running' ? this.steps.find((step) => step.id === this.current) ?? null : null; }
  /** 1-based, for "2 of 6". */
  get number(): number { return this.steps.findIndex((step) => step.id === this.current) + 1; }

  begin(): void {
    if (this.phase !== 'welcome') return;
    this.current = this.steps[0]?.id;
    if (this.current === undefined) this.finished = true;
  }
  skip(): void { this.finished = true; }

  /** Returns the step that was just completed, if any. One per call, so each gets its moment. */
  tick(ctx: EvalContext): GuideStep | null {
    if (this.phase !== 'running') return null;
    const step = this.step;
    if (!step) { this.finished = true; return null; } // renamed or deleted while somebody was on it
    if (!evaluate(step.done, ctx)) return null;
    const next = this.steps[this.steps.indexOf(step) + 1];
    if (next) this.current = next.id; else this.finished = true;
    return step;
  }

  /** HUD parts that should not be on screen yet. */
  hiddenUi(): string[] {
    if (this.finished) return [];
    const at = this.phase === 'welcome' ? -1 : this.number - 1;
    return (this.getData()?.reveal ?? []).filter(({ step }) => {
      const from = this.steps.findIndex((entry) => entry.id === step);
      return from < 0 || from > at;
    }).map(({ ui }) => ui);
  }

  /** Should free will wait for the player right now? */
  get yourMove(): boolean { return this.phase === 'welcome' || !!this.step?.yourMove; }

  isQuiet(notificationId: string): boolean {
    return !this.finished && (this.getData()?.quiet ?? []).includes(notificationId);
  }

  serialize(): GuideSaveState { return this.finished ? { over: true } : { over: false, step: this.current }; }
  restore(state: Partial<GuideSaveState> | undefined): void {
    this.finished = state?.over !== false || !this.steps.length;
    this.current = state?.step;
  }
}

/** Fingers rather than a mouse? */
export const isTouchDevice = (): boolean => globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;

/** `{Tap}` and `{tap}` follow the device, in the tour and in quest hints. */
export function guideText(text: string, touch = isTouchDevice()): string {
  return text.replace(/\{tap\}/g, touch ? 'tap' : 'click').replace(/\{Tap\}/g, touch ? 'Tap' : 'Click')
    .replace(/\{zoom\}/g, touch ? 'pinch' : 'scroll');
}
