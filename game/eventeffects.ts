// eventeffects.ts — the ONE place an authored event touches the world.
//
// Extracted from main.ts. events.ts decides IF an event fires and WHICH effects apply; this module
// maps each effect onto the subsystem that already implements it. Dilemma cards (events with
// `choices`) go through the same path: every answer is just another list of effects.

import * as THREE from 'three';
import type { AccidentRisk, AssetDef, EventChoice, EventDef, EventEffect } from './data';
import type { Runtime } from './runtime';
import type { SimStats } from './stats';
import type { QuestRunner } from './quests';
import type { AccidentsController } from './accidents';
import type { AssetStateRegistry } from './assetstate';
import type { SocialRuntime } from './socialruntime';
import { EventFiringRegistry, MAX_EVENT_DEPTH, canFireAtDepth, findEvent, pickEvent, resolveEvent } from './events';
import { LIFE_COUNTERS, type LifeStats } from './lifestats';

export interface EventSource { object?: THREE.Object3D; assetDef?: AssetDef; npcId?: string }

export interface EventEffectsDeps {
  sim: THREE.Group;
  stats: SimStats;
  quests: QuestRunner;
  accidents: AccidentsController;
  assetStates: AssetStateRegistry;
  social: SocialRuntime;
  life: LifeStats;
  firing: EventFiringRegistry;
  notify(eventId: string, title: string, body?: string): void;
  playSound(path: string): void;
  /** NPC the event is about when nothing more specific is known. */
  currentNpcId(): string | undefined;
  onFundsChanged(): void;
  onSkillsChanged(): void;
  onAssetStatesChanged(def: AssetDef | undefined): void;
  onEnding(endingId: string): void;
  onLoseJob(): void;
  /** Shows the card; `pick` must be called with the chosen index exactly once. */
  showDilemma(def: EventDef, pick: (index: number) => void): void;
}

export type EventEffects = ReturnType<typeof createEventEffects>;

export function createEventEffects(rt: Runtime, deps: EventEffectsDeps) {
  const { sim, stats, quests, accidents, assetStates, social, life } = deps;

  const applyAll = (eventId: string, effects: readonly EventEffect[], source: EventSource | undefined, depth: number): void => {
    let fundsTouched = false;
    let statesTouched = false;
    const relate = (npcId: string | undefined, amount: number) => {
      if (npcId) social.relationships.set(npcId, social.relationships.get(npcId) + amount);
    };
    for (const effect of effects) {
      switch (effect.type) {
        case 'notification':
          deps.notify(effect.event, effect.title, effect.body);
          break;
        case 'funds': // QuestRunner is the single runtime economy owner
          fundsTouched = true;
          quests.applyReward(effect);
          break;
        case 'setVar':
        case 'unlockAsset':
        case 'grantVisa':
        case 'grantContact':
          quests.applyReward(effect);
          break;
        case 'needDelta':
          if (!stats.needs.has(effect.need)) console.warn(`[events] "${eventId}" targets unknown need "${effect.need}"`);
          stats.addNeed(effect.need, effect.amount);
          break;
        case 'skillDelta':
          if (stats.addSkill(effect.skill, effect.amount)) deps.onSkillsChanged();
          else console.warn(`[events] "${eventId}" targets unknown skill "${effect.skill}"`);
          break;
        case 'relationshipDelta':
          relate(effect.npc?.trim() || source?.npcId || deps.currentNpcId(), effect.amount);
          break;
        case 'counter':
          life.add(effect.counter, effect.amount);
          break;
        case 'spawnTransient': {
          const at = effect.at === 'sim' || !source?.object ? sim.position : source.object.position;
          accidents.spawnTransient(effect.asset, [at.x, at.z], THREE.MathUtils.radToDeg(sim.rotation.y), rt.simClockSeconds);
          break;
        }
        case 'assetState': {
          const key = source?.object?.userData?.assetStateKey as string | undefined;
          if (key && source?.assetDef && assetStates.setState(key, effect.state)) statesTouched = true;
          break;
        }
        case 'sound':
          if (effect.sound) deps.playSound(effect.sound);
          break;
        case 'fireEvent':
          fire(pickEvent(effect), source, depth + 1);
          break;
        case 'loseJob':
          deps.onLoseJob();
          break;
        case 'ending':
          deps.onEnding(effect.ending);
          break;
      }
    }
    if (fundsTouched) deps.onFundsChanged();
    if (statesTouched) deps.onAssetStatesChanged(source?.assetDef);
  };

  const answer = (def: EventDef, choice: EventChoice, source: EventSource | undefined, depth: number): void => {
    const chance = choice.chancePercent;
    const lucky = chance === undefined || Math.random() * 100 < chance;
    const effects = lucky ? choice.effects : choice.failEffects ?? [];
    const result = lucky ? choice.result : choice.failResult;
    applyAll(def.id, effects ?? [], source, depth);
    if (result) deps.notify('eventResult', def.title ?? def.name ?? 'Life', result);
  };

  /** Fires an event by id. False = unknown, throttled, unlucky or conditions unmet. */
  const fire = (eventId: string, source?: EventSource, depth = 0): boolean => {
    if (!canFireAtDepth(depth)) {
      console.warn(`[events] "${eventId}" exceeded the ${MAX_EVENT_DEPTH}-deep composition cap — check for an event firing itself.`);
      return false;
    }
    const def = findEvent(rt.data.events, eventId);
    if (!def || !deps.firing.canFire(def, rt.simClockSeconds)) return false;
    const resolution = resolveEvent(rt.data.events, eventId, { eval: rt.evalContext() });
    if (!resolution.fired) return false;
    deps.firing.markFired(def, rt.simClockSeconds);
    life.add(LIFE_COUNTERS.event(def.id));
    applyAll(eventId, resolution.effects.map((entry) => entry.effect), source, depth);
    const choices = def.choices ?? [];
    if (choices.length) deps.showDilemma(def, (index) => { if (choices[index]) answer(def, choices[index], source, depth); });
    return true;
  };

  return {
    fire,
    /** An accident that just spawned may carry its own event (a plumbing leak). */
    fireForAccidents(risks: readonly AccidentRisk[], object: THREE.Object3D, assetDef: AssetDef): void {
      for (const risk of risks) if (risk.emitsEvent?.trim()) fire(risk.emitsEvent.trim(), { object, assetDef });
    },
  };
}
