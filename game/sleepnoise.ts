// sleepnoise.ts — lights and noise around the sim: night environment score and angry wake-ups.
//
// Extracted from main.ts. ambience.ts decides what counts as a disturbance; this module walks the
// live scene, wakes the sim, sends them to switch each offender off, then puts them back to bed.

import * as THREE from 'three';
import type { ActionDef, MapData } from './data';
import type { Runtime } from './runtime';
import type { ActiveAction, SimAgent } from './sim';
import type { AssetStateRegistry } from './assetstate';
import { inspectAmbience, nightEnvironmentContribution, sleepBlockDecision, type AmbienceAssetInstance } from './ambience';
import { isDurationComplete } from './duration';

export interface SleepNoiseDeps {
  sim: THREE.Group;
  agent: SimAgent;
  assetStates: AssetStateRegistry;
  forceCooldown(seconds: number): void;
  notify(eventId: string, title: string, body?: string): void;
}

export type SleepNoise = ReturnType<typeof createSleepNoise>;

export const isSleepAction = (action: Pick<ActionDef, 'id'>) => action.id === 'sleep' || action.id === 'nap';

export function createSleepNoise(rt: Runtime, deps: SleepNoiseDeps) {
  const { sim, agent, assetStates } = deps;
  /** Seconds added after the angry reaction so free will cannot cut in before the shutdown walk. */
  const SHUTDOWN_GRACE_SECONDS = 4;

  let wake: { phase: 'sleeping' | 'mad'; elapsed: number; totalSeconds: number } | null = null;
  let shutdownActive = false;
  let resumeSleep: { action: ActionDef; target: THREE.Object3D } | null = null;

  const simPos = (): [number, number] => [sim.position.x, sim.position.z];

  /** Live placed light/sound roots; the stable assetStateKey de-duplicates nested meshes. */
  const instances = (): AmbienceAssetInstance[] => {
    const seen = new Set<string>();
    const result: AmbienceAssetInstance[] = [];
    rt.world.traverse((obj) => {
      const key = obj.userData.assetStateKey as string | undefined;
      if (!key || seen.has(key) || !obj.visible) return;
      const def = rt.assetOf(obj);
      if (!def || (!def.light && !def.sound)) return;
      seen.add(key);
      const p = obj.getWorldPosition(new THREE.Vector3());
      result.push({ key, def, position: [p.x, p.z] });
    });
    return result;
  };

  const matchesAt = (position: [number, number]) => {
    const room = {
      walls: rt.data.map.walls,
      doors: rt.data.map.doors,
      assetForDoor: (assetId: string | undefined) => rt.asset(assetId),
      // A doorway with no panel is a permanent opening; a real panel connects rooms while open.
      isDoorOpen: (door: MapData['doors'][number]) =>
        rt.doors.instances.find((instance) => instance.entry === door)?.isOpen() ?? true,
    };
    const radius = rt.data.tuning.ambience?.radiusMeters ?? 5;
    return instances().map((instance) => inspectAmbience(position, instance, assetStates, room, radius));
  };

  const decisionAt = (position: [number, number]) =>
    sleepBlockDecision(matchesAt(position), rt.data.tuning.ambience?.sleepBlockingEnabled ?? true);

  const tryResumeSleep = (): boolean => {
    const pending = resumeSleep;
    resumeSleep = null;
    if (!pending || rt.data.tuning.ambience?.resumeSleepAfterShutdown === false) return false;
    if (decisionAt([pending.target.position.x, pending.target.position.z]).blocked) return false;
    return agent.orderAction(pending.action, pending.target, null, rt.assetOf(pending.target), false);
  };

  /** Sends the sim to switch off the nearest thing that keeps people awake at this spot. */
  const quieten = (position: [number, number]): boolean => {
    const { blocker } = decisionAt(position);
    const action = rt.action('turn_off');
    if (!blocker || !action) return false;
    let target: THREE.Object3D | null = null;
    rt.world.traverse((obj) => { if (!target && obj.userData.assetStateKey === blocker.key) target = obj; });
    return !!target && agent.orderAction(action, target, null, blocker.def, false);
  };
  const orderNextShutdown = (): boolean => quieten(simPos());

  return {
    decisionAt,
    quieten,
    /** Night-time darkness/lamp share of the computed Environment need. */
    environmentContribution: () => nightEnvironmentContribution(
      rt.gameSeconds / 3600,
      rt.data.tuning.time.nightStartHour,
      rt.data.tuning.time.nightEndHour,
      matchesAt(simPos()),
      rt.data.tuning.ambience,
    ),
    /** Arms the wake-up while asleep next to a blocker; disarms it if the blocker goes quiet. */
    watch() {
      if (!agent.current || !isSleepAction(agent.current.action)) return;
      const blocked = decisionAt(simPos()).blocked;
      if (blocked && !wake) wake = { phase: 'sleeping', elapsed: 0, totalSeconds: rt.data.tuning.ambience?.angryWakeSeconds ?? 4 };
      else if (!blocked && wake?.phase === 'sleeping') wake = null;
    },
    tick(sdt: number) {
      if (!wake) return;
      wake.elapsed += sdt;
      const done = isDurationComplete(wake.elapsed, wake.totalSeconds);
      if (wake.phase === 'sleeping') {
        const current = agent.current;
        if (!current || !isSleepAction(current.action)) { wake = null; return; } // sleep ended another way
        if (!done) return;
        const reason = decisionAt(simPos()).reason;
        resumeSleep = { action: current.action, target: current.target };
        agent.stopAction(false);
        const madSeconds = rt.data.tuning.ambience?.angryReactSeconds ?? 2;
        deps.forceCooldown(madSeconds + SHUTDOWN_GRACE_SECONDS);
        rt.anim?.play('select');
        deps.notify('sleepInterrupted', reason ?? 'Woken up by the noise');
        wake = { phase: 'mad', elapsed: 0, totalSeconds: madSeconds };
      } else if (done) {
        wake = null;
        shutdownActive = orderNextShutdown();
        if (!shutdownActive && !tryResumeSleep()) rt.anim?.play('idle');
      }
    },
    /** Continues the switch-everything-off walk. True when this completed action was part of it. */
    afterCompleted(a: ActiveAction): boolean {
      if (!shutdownActive || a.action.id !== 'turn_off') return false;
      if (!orderNextShutdown()) {
        shutdownActive = false;
        deps.notify('sleepInterrupted', 'All quiet now');
        tryResumeSleep();
      }
      return true;
    },
    reset() { wake = null; shutdownActive = false; resumeSleep = null; },
  };
}
