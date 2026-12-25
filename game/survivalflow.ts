// survivalflow.ts — the involuntary events: fire panic, bladder failure, exhaustion, starvation.
//
// Extracted from main.ts. The decisions stay in the pure modules (bladder.ts, survival.ts); this
// file owns interruption, animation and the sim-time timers. Every event preempts free will by
// putting autonomy on cooldown for as long as it lasts.

import * as THREE from 'three';
import type { Runtime } from './runtime';
import type { SimAgent } from './sim';
import type { SimStats } from './stats';
import type { AccidentsController } from './accidents';
import { initBladderFailureState, checkBladderFailure, rearmBladderFailure } from './bladder';
import { initEnergyCollapseState, StarvationTracker, tickEnergyCollapse } from './survival';
import { isDurationComplete } from './duration';

export interface SurvivalFlowDeps {
  sim: THREE.Group;
  agent: SimAgent;
  stats: SimStats;
  accidents: AccidentsController;
  /** Cancels the current action, any carry leg and a pending door transit. */
  interrupt(): void;
  forceCooldown(seconds: number): void;
  notify(eventId: string, title: string, body?: string): void;
  onStarved(message: string): void;
}

export type SurvivalFlow = ReturnType<typeof createSurvivalFlow>;

interface TimedReaction { elapsed: number; totalSeconds: number; finish(): void }

export function createSurvivalFlow(rt: Runtime, deps: SurvivalFlowDeps) {
  const { sim, agent, stats, accidents } = deps;
  const bladderState = initBladderFailureState();
  const energyState = initEnergyCollapseState();
  const starvation = new StarvationTracker();
  let reactions: TimedReaction[] = [];

  /** True while exhaustion or starvation controls the body — no orders, no idle animation resets. */
  const active = () => energyState.phase !== 'ready' || starvation.state.phase === 'collapse';
  const starvationRunning = () => starvation.state.phase === 'collapse' || starvation.state.phase === 'gameOver';

  const react = (animation: string, totalSeconds: number, finish: () => void = () => {}) => {
    deps.forceCooldown(totalSeconds);
    rt.anim?.play(animation);
    reactions.push({ elapsed: 0, totalSeconds, finish });
  };

  /** Any fire (first spark or spread) drops everything and makes the sim scream for a moment — unless
   *  they are already putting one out. */
  const panic = () => {
    if (rt.asset('fire')?.clearedBy?.includes(agent.pendingActionId ?? '')) return;
    deps.interrupt();
    react('panic', rt.data.tuning.fire?.panicSeconds ?? 3);
  };

  const failBladder = () => {
    const cfg = rt.data.tuning.bladderFailure;
    deps.interrupt();
    accidents.spawnTransient('pee_puddle', [sim.position.x, sim.position.z], THREE.MathUtils.radToDeg(sim.rotation.y), rt.simClockSeconds);
    react('pee', cfg?.durationSeconds ?? 4, () => {
      stats.refillNeed('bladder', cfg?.reliefAmount ?? 30);
      stats.refillNeed('hygiene', cfg?.hygieneAfter ?? 0);
      rearmBladderFailure(bladderState); // only a completed event may arm the next one
    });
  };

  const energyConfig = () => ({
    collapseSeconds: rt.data.tuning.energyCollapse?.collapseSeconds ?? 2,
    sleepSeconds: rt.data.tuning.energyCollapse?.sleepSeconds ?? 20,
  });
  const tickEnergy = (sdt: number) => {
    if (starvationRunning()) return;
    const cfg = energyConfig();
    const event = tickEnergyCollapse(energyState, sdt, stats.needs.get('energy') ?? 100, cfg);
    if (event === 'collapse') {
      deps.interrupt();
      deps.forceCooldown(cfg.collapseSeconds + cfg.sleepSeconds);
      rt.anim?.play('collapse');
    } else if (event === 'sleep') {
      agent.setGroundLie(true);
      rt.anim?.play('lie_sleep');
    } else if (event === 'complete') {
      agent.setGroundLie(false);
      stats.refillNeed('energy', rt.data.tuning.energyCollapse?.energyAfter ?? 40);
      rt.anim?.play('idle');
    }
  };

  const tickStarvation = (sdt: number) => {
    const cfg = rt.data.tuning.starvation;
    const event = starvation.tick(sdt, stats.needs.get('hunger') ?? 100, {
      countdownSeconds: cfg?.countdownSeconds ?? 120,
      collapseSeconds: cfg?.collapseSeconds ?? 4,
      recoveryThreshold: cfg?.recoveryThreshold ?? 0,
    });
    if (event === 'warning') {
      deps.notify('starvationWarning', 'Starving! Eat before the countdown expires.');
    } else if (event === 'collapse') {
      // Starvation is terminal and takes precedence if its countdown expires during energy sleep.
      energyState.phase = 'ready'; energyState.elapsed = 0; energyState.armed = true;
      deps.interrupt();
      agent.setGroundLie(true);
      deps.forceCooldown(cfg?.collapseSeconds ?? 4);
      rt.anim?.play('starve');
    } else if (event === 'gameOver') {
      deps.onStarved(cfg?.message ?? 'Your Sim starved after going too long without food.');
    }
  };

  return {
    active,
    panic,
    /** Needs-decay tick: zero crossings are caught here, before free will picks its next action. */
    onNeedsDecayed() {
      tickEnergy(0);
      const bladder = stats.needs.get('bladder');
      if (!active() && bladder !== undefined && checkBladderFailure(bladderState, bladder)) failBladder();
    },
    /** Reaction timers; run every frame so a panic also finishes while the sim is away. */
    tickReactions(sdt: number) {
      if (!reactions.length) return;
      const running = reactions;
      reactions = [];
      for (const reaction of running) {
        reaction.elapsed += sdt;
        if (!isDurationComplete(reaction.elapsed, reaction.totalSeconds)) { reactions.push(reaction); continue; }
        reaction.finish();
        if (!active() && !agent.current && !agent.isMoving) rt.anim?.play('idle'); // an order given meanwhile goes on
      }
    },
    tickBody(sdt: number) { tickEnergy(sdt); tickStarvation(sdt); },
    reset() { reactions = []; },
  };
}
