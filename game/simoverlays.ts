// simoverlays.ts — cosmetic layers that follow the sim: action/skill bars, censor pixels, floating
// "+C$" text, and the drunk screen. Nothing here changes game state.

import * as THREE from 'three';
import type { Runtime } from './runtime';
import type { Hud } from './ui';
import type { SimAgent } from './sim';
import type { ActionDef } from './data';
import { primarySkillGain, skillPointProgress, type SimStats } from './stats';
import { createCensorInstance } from './censor';
import { createProgressBarInstance, createSkillBarInstance, resolveSkillBarConfig } from './progressbar';
import { drunkFxFrame, drunkFilterCss, drunkTransformCss } from './drunkfx';

const DEFAULT_SIM_HEIGHT = 1.55;

export interface SimOverlayDeps {
  scene: THREE.Scene;
  sim: THREE.Group;
  agent: SimAgent;
  stats: SimStats;
  hud: Hud;
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  camera: THREE.Camera;
}

export function createSimOverlays(rt: Runtime, deps: SimOverlayDeps) {
  const { scene, sim, agent, stats, hud, canvas } = deps;
  const censor = createCensorInstance(scene);
  const progressBar = createProgressBarInstance(scene);
  const skillBar = createSkillBarInstance(scene);
  const anchor = new THREE.Vector3();

  // One gradient over the canvas and under the HUD; only its opacity changes.
  const vignette = document.createElement('div');
  vignette.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;opacity:0;transition:opacity 0.4s;'
    + 'background:radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(30,5,40,0.85) 100%);';
  deps.container.appendChild(vignette);
  let drunkClock = 0;

  const skillView = (action: ActionDef | undefined): { fraction: number; label: string } | null => {
    const gain = action ? primarySkillGain(action.skillGains) : null;
    const def = gain && stats.skillDefs.find((entry) => entry.id === gain.id);
    if (!def) return null;
    const level = stats.skills.get(def.id) ?? def.default;
    const max = def.max ?? 100;
    const progress = skillPointProgress(level, max);
    return progress.atMax ? null : { fraction: progress.fraction, label: `${def.name} ${Math.round(level)}/${max}:` };
  };

  return {
    /** Real time: the sway keeps drifting while paused. `steady` keeps buy-mode taps pixel-exact. */
    updateDrunk(dt: number, steady: boolean): void {
      drunkClock += dt;
      const config = rt.data.tuning.drunkFx;
      const frame = drunkFxFrame(stats.needs.get(config?.needId ?? 'sobriety') ?? 100, drunkClock, config);
      const filter = drunkFilterCss(frame);
      const transform = steady ? '' : drunkTransformCss(frame);
      const opacity = frame.vignetteOpacity.toFixed(3);
      if (canvas.style.filter !== filter) canvas.style.filter = filter;
      if (canvas.style.transform !== transform) canvas.style.transform = transform;
      if (vignette.style.opacity !== opacity) vignette.style.opacity = opacity;
    },
    update(dt: number, sdt: number, timing: boolean, progress: number): void {
      const height = rt.data.tuning.character?.heightMeters ?? DEFAULT_SIM_HEIGHT;
      const action = agent.current?.action;
      progressBar.update(sim, timing, progress, height);
      const skill = skillView(action);
      skillBar.update(sim, !!skill, skill?.fraction ?? 0, skill?.label ?? '', height, resolveSkillBarConfig(rt.data.tuning.feedback?.skillBar));
      censor.update(dt, sim, !!action?.censor, height);

      const feedback = rt.data.tuning.feedback;
      anchor.set(sim.position.x, sim.position.y + height + (feedback?.yOffsetMeters ?? 0.25), sim.position.z).project(deps.camera);
      const rect = canvas.getBoundingClientRect();
      hud.updateFloatingFeedback(
        sdt,
        rect.left + ((anchor.x + 1) * rect.width) / 2,
        rect.top + ((1 - anchor.y) * rect.height) / 2,
        feedback?.durationSeconds ?? 1.6,
        feedback?.risePixels ?? 48,
      );
    },
  };
}
