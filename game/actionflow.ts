// actionflow.ts — what starting, timing and finishing an action does to the world.
//
// SimAgent reports arrivals and stops; this file turns them into animation, sound, cost, accidents,
// state changes, events and cleanup. The rule everywhere: side effects land only on COMPLETION —
// a cancelled action leaves the world as it was.

import * as THREE from 'three';
import type { ActionDef, AssetDef } from './data';
import type { Runtime } from './runtime';
import type { Hud } from './ui';
import type { ActiveAction, SimAgent } from './sim';
import type { SimStats } from './stats';
import type { AudioManager } from './audio';
import type { QuestRunner } from './quests';
import type { GarbageController } from './garbage';
import type { BuyModeController } from './buymode';
import type { ItemFlow } from './itemflow';
import type { SocialStage } from './socialstage';
import type { SleepNoise } from './sleepnoise';
import type { AwayFlow } from './awayflow';
import type { EventEffects } from './eventeffects';
import type { MovingPartsController } from './movingparts';
import { loopSoundFor } from './audio';
import { canAffordActionCost } from './actioncost';
import { computeDurationSeconds, isDurationComplete } from './duration';
import { AccidentsController, shouldRemovePlacedOnCleanup } from './accidents';
import { AssetStateRegistry, hasCustomStates, isStatefulAsset, powerStateForAction, stateAfterAction, stateDef } from './assetstate';
import { LIFE_COUNTERS, type LifeStats } from './lifestats';

export interface ActionFlowDeps {
  sim: THREE.Group;
  agent: SimAgent;
  hud: Hud;
  stats: SimStats;
  audio: AudioManager;
  quests: QuestRunner;
  garbage: GarbageController;
  accidents: AccidentsController;
  assetStates: AssetStateRegistry;
  buyMode: BuyModeController;
  items: ItemFlow;
  stage: SocialStage;
  sleepNoise: SleepNoise;
  away: AwayFlow;
  events: EventEffects;
  life: LifeStats;
  parts: MovingPartsController;
  notify(eventId: string, title: string, body?: string): void;
  openPhone(): void;
  finishPhoneContact(completed: boolean): void;
  isPhoneContact(action: ActionDef): boolean;
  onFundsChanged(): void;
  /** A placed instance changed state: re-sync lights/sounds/environment, re-bake nav if needed. */
  onAssetStatesChanged(def: AssetDef | undefined): void;
  /** Furniture or mess was removed. */
  onObjectsRemoved(navChanged: boolean): void;
}

export type ActionFlow = ReturnType<typeof createActionFlow>;

/** `groundSit` = a seated action with no free seat in range. */
export const animationFor = (a: ActiveAction): string => (a.groundSit ? 'sit_ground' : a.action.animation || 'idle');

export function createActionFlow(rt: Runtime, deps: ActionFlowDeps) {
  const { sim, agent, hud, stats, audio, quests, garbage, accidents, assetStates, buyMode, items, stage, notify } = deps;

  // Skill and need modifiers are read once at the start: "how long THIS attempt takes".
  let timer: { action: ActiveAction; totalSeconds: number; elapsed: number } | null = null;
  const startTimer = (a: ActiveAction) => {
    const totalSeconds = computeDurationSeconds(
      a.action.duration, Object.fromEntries(stats.skills), rt.data.stats.skills, Object.fromEntries(stats.needs),
    );
    timer = totalSeconds !== null ? { action: a, totalSeconds, elapsed: 0 } : null;
  };
  const timerProgress = () => (timer ? (timer.totalSeconds > 0 ? Math.min(1, timer.elapsed / timer.totalSeconds) : 1) : 0);

  const stateKeyOf = (object: THREE.Object3D) => object.userData?.assetStateKey as string | undefined;

  // --- start -------------------------------------------------------------------------------------
  const applyPower = (a: ActiveAction, def: AssetDef | undefined) => {
    const key = stateKeyOf(a.target);
    const power = powerStateForAction(a.action.id, a.action);
    if (key && def && isStatefulAsset(def) && power !== null && assetStates.setOn(key, power)) deps.onAssetStatesChanged(def);
  };
  const startLoop = (a: ActiveAction, def: AssetDef | undefined) => {
    const path = loopSoundFor(a.action, def);
    if (path) audio.startLoop(def?.sound ? `asset:${a.target.uuid}` : `action:${a.action.id}`, path);
  };
  const stopLoops = (a: ActiveAction) => {
    audio.stopLoop(`asset:${a.target.uuid}`);
    audio.stopLoop(`action:${a.action.id}`);
  };
  const rollAccidents = (a: ActiveAction, def: AssetDef) => {
    const spawned = accidents.rollFor(a.target, def, rt.evalContext(), rt.simClockSeconds);
    if (spawned.length) deps.life.add(LIFE_COUNTERS.accidents, spawned.length);
    deps.events.fireForAccidents(spawned, a.target, def);
  };

  const onStart = (a: ActiveAction): void => {
    deps.parts.use(a.target, items.legActionId(a) ?? a.action.id);
    if (items.handleArrival(a)) return;
    const social = stage.onArrival(a);
    if (social === 'gone') { agent.stopAction(false); return; }
    if (social === 'waiting') { // the shared timer starts once both people are in place
      hud.showActivity(a.action.name);
      rt.anim?.play('idle');
      timer = null;
      return;
    }
    if (!canAffordActionCost(quests.funds, a.action.cost)) {
      notify('insufficientFunds', 'Not enough funds for that action');
      agent.stopAction();
      return;
    }
    if (a.action.discardsFood && !garbage.hasNonFullCan()) {
      notify('garbageUnavailable', 'No empty garbage can available');
      agent.stopAction(false);
      return;
    }
    // Deposits pick their object up only after the source phase completes.
    if (!a.action.containerTransfer || a.action.containerTransfer.mode === 'empty') items.carriedProps.start(a);
    hud.showActivity(a.action.name);
    startTimer(a);
    if (a.action.consumesFood && !items.beginEating(a)) { agent.stopAction(false); return; }
    rt.anim?.play(animationFor(a), items.contactFor(a));
    const def = rt.assetOf(a.target);
    applyPower(a, def);
    startLoop(a, def);
    // Timed actions roll at the start, so the stove can catch fire WHILE cooking. Everything else
    // rolls on completion.
    if (a.action.duration && def) rollAccidents(a, def);
    if (a.action.id === 'use_phone') deps.openPhone();
    items.spawnArrivalProduct(a);
  };

  // --- finish ------------------------------------------------------------------------------------
  const applyStateChange = (a: ActiveAction, def: AssetDef | undefined) => {
    const key = stateKeyOf(a.target);
    if (!key || !def || !hasCustomStates(def)) return;
    const next = stateAfterAction(def, a.action.id, a.action);
    if (!next || !assetStates.setState(key, next)) return;
    deps.onAssetStatesChanged(def);
    const onEnter = stateDef(def, next)?.onEnter?.trim();
    if (onEnter) deps.events.fire(onEnter, { object: a.target, assetDef: def });
  };

  /** One mop stroke clears every matching mess within reach, runtime-spawned or designer-placed. */
  const cleanupAround = (a: ActiveAction) => {
    const radius = rt.data.tuning.cleanup?.radiusMeters ?? 0;
    if (radius <= 0) return;
    const center: [number, number] = [sim.position.x, sim.position.z];
    let removed = accidents.cleanupWithinRadius(center, radius, a.action.id, a.target);
    for (const object of [...rt.world.children]) {
      if (object === a.target || !object.visible) continue;
      const def = rt.assetOf(object);
      if (def?.category !== 'transient' || !shouldRemovePlacedOnCleanup(true, a.action.id, def.clearedBy)) continue;
      if (Math.hypot(object.position.x - center[0], object.position.z - center[1]) > radius) continue;
      const instance = buyMode.instanceForObject(object);
      if (instance) { buyMode.destroyInstance(instance); removed += 1; }
    }
    if (removed > 0) deps.onObjectsRemoved(true);
  };
  const cleanTarget = (a: ActiveAction, def: AssetDef) => {
    // A designer-placed puddle is not in the accident registry; hide it through the buy overlay.
    if (!accidents.maybeCleanup(a.target, a.action.id) && shouldRemovePlacedOnCleanup(true, a.action.id, def.clearedBy)) {
      const instance = buyMode.instanceForObject(a.target);
      if (instance) { buyMode.destroyInstance(instance); deps.onObjectsRemoved(def.blocksNav !== false); }
    }
    cleanupAround(a);
  };

  const finishCompleted = (a: ActiveAction): void => {
    const def = rt.assetOf(a.target);
    deps.life.add(LIFE_COUNTERS.action(a.action.id));
    if (a.action.emitsEvent) deps.events.fire(a.action.emitsEvent, { object: a.target, assetDef: def });
    applyStateChange(a, def);
    if (deps.sleepNoise.afterCompleted(a) || deps.away.handleCompleted(a)) return;
    if (a.action.containerTransfer) {
      if (def?.category === 'transient' && !def.food) cleanupAround(a);
      if (items.beginContainerTransfer(a)) return;
    }
    if (def && (def.category === 'transient' || shouldRemovePlacedOnCleanup(true, a.action.id, def.clearedBy))) cleanTarget(a, def);
    else if (def && !a.action.duration) rollAccidents(a, def);
    if (a.action.producesWaste) items.handleProducedWaste(a.action.producesWaste);
  };

  const onStop = (a: ActiveAction, completed: boolean): void => {
    if (items.handleInternalStop(a, completed)) return;
    const social = stage.isSocialAction(a.action);
    const phoneContact = deps.isPhoneContact(a.action);
    items.releaseCarriedProps(a, completed);
    hud.hideActivity();
    rt.anim?.play('idle');
    const progress = timerProgress();
    timer = null;
    stopLoops(a);
    const cost = a.action.cost ?? 0;
    // Affordability was checked at the start; the charge itself lands on completion only.
    if (completed && cost > 0) {
      if (!quests.spend(cost)) { notify('insufficientFunds', 'Not enough funds to finish that action'); if (!social) return; }
      deps.onFundsChanged();
    }
    if (social) { stage.finish(completed); return; }
    if (phoneContact) { deps.finishPhoneContact(completed); return; }
    if (a.action.consumesFood) items.finishEating(a, completed, progress); // frees the table for the dirty plate
    if (completed) items.spawnCompletionProduct(a);
    if (a.action.id === 'use_phone') hud.closePhone();
    if (a.action.consumesFood) {
      if (!completed) return;
      deps.life.add(LIFE_COUNTERS.action(a.action.id));
      if (a.action.emitsEvent) deps.events.fire(a.action.emitsEvent, { object: a.target, assetDef: rt.assetOf(a.target) });
      return;
    }
    if (!completed) return;
    if (a.action.discardsFood) { items.finishDiscarding(a); return; }
    finishCompleted(a);
  };

  return {
    onStart, onStop,
    get timing() { return !!timer; },
    get progress() { return timerProgress(); },
    /** Timed actions complete on sim time; two-person actions start their clock at the rendezvous. */
    tick(sdt: number): void {
      const together = stage.tickRendezvous();
      if (together) {
        startTimer(together);
        if (together.action.sound) audio.startLoop(`action:${together.action.id}`, together.action.sound);
      }
      if (!timer || agent.current !== timer.action) return;
      timer.elapsed += sdt;
      if (isDurationComplete(timer.elapsed, timer.totalSeconds)) agent.stopAction(true);
    },
    reset(): void { timer = null; },
  };
}
