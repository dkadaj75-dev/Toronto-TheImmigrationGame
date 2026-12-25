// anim.ts — rigged character animation controller (replaces sim.ts stand-in poses).
// Logical states ("idle", "walk", "sit", "lie", or any action's `animation` value) are
// resolved to GLB clip names through tuning.character.clipMap — design pillar: the clip
// mapping is data, so a differently-named Mixamo/Quaternius export is a JSON edit.
//
// Resolution order per state: exact clip name → case-insensitive → case-insensitive
// substring. A state with no resolvable clip falls back to the idle clip (warned once).

import * as THREE from 'three';
import type { CharacterTuning } from './data';
import { GesturePlayer, type Contact } from './gestures';
import { normalizeCarryBoneName } from './carry';
import { Glide, type Stand } from './glide';

const OVERLAY_BONES = new Set(['spine', 'spine1', 'spine2', 'head', 'rightarm', 'rightforearm', 'leftarm', 'leftforearm']);

export class AnimController {
  private mixer: THREE.AnimationMixer;
  private actionCache = new Map<THREE.AnimationClip, THREE.AnimationAction>();
  private currentAction: THREE.AnimationAction | null = null;
  private walkClip: THREE.AnimationClip | null = null;
  /** the logical state last requested (even if its clip fell back to idle) */
  state: string | null = null;
  private warned = new Set<string>();
  private gestures: GesturePlayer;
  /** Bones that gestures and carrying bend after the clip. The mixer skips tracks that did not change,
   *  so their clean pose is put back before every update. */
  private overlay: { bone: THREE.Object3D; clean: THREE.Quaternion }[] = [];
  private posed = false;
  private readonly glide: Glide;

  constructor(
    root: THREE.Object3D,
    private clips: THREE.AnimationClip[],
    private tuning: CharacterTuning,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    this.gestures = new GesturePlayer(root);
    this.glide = new Glide(root);
    root.traverse((bone) => {
      if (OVERLAY_BONES.has(normalizeCarryBoneName(bone.name))) this.overlay.push({ bone, clean: bone.quaternion.clone() });
    });
    this.walkClip = this.resolveClip('walk');
  }

  /** Data hot-reload: new clipMap / cross-fade / walk reference apply live. */
  retune(tuning: CharacterTuning) {
    this.tuning = tuning;
    this.warned.clear();
    this.walkClip = this.resolveClip('walk');
    // re-resolve the current state in case the clipMap now points elsewhere
    const s = this.state;
    if (s) { this.state = null; this.play(s); }
  }

  /** exact → case-insensitive → substring lookup of the clip mapped for a logical state. */
  resolveClip(state: string): THREE.AnimationClip | null {
    const wanted = this.tuning.clipMap[state];
    if (!wanted) return null;
    const lower = wanted.toLowerCase();
    return (
      this.clips.find((c) => c.name === wanted) ??
      this.clips.find((c) => c.name.toLowerCase() === lower) ??
      this.clips.find((c) => c.name.toLowerCase().includes(lower)) ??
      null
    );
  }

  /** Cross-fade to the clip for a logical state. Unmapped states fall back to idle. `contact` tells
   *  the state's hand gesture where the used thing is; `phase` (0..1) starts part-way through the loop,
   *  so a room full of people does not move in step. */
  play(state: string, contact?: Contact, phase = 0) {
    this.gestures.play(this.tuning.gestures?.[state], contact, phase);
    if (state === this.state) return;
    this.state = state;

    let clip = this.resolveClip(state);
    if (!clip) {
      if (!this.warned.has(state)) {
        console.warn(`No animation clip for state "${state}" (clipMap: ${JSON.stringify(this.tuning.clipMap[state] ?? null)}; available: ${this.clips.map((c) => c.name).join(', ')}) — falling back to idle.`);
        this.warned.add(state);
      }
      clip = this.resolveClip('idle');
      if (!clip) return; // nothing sensible to show; leave the last pose running
    }

    const next = this.actionFor(clip);
    if (next === this.currentAction) return; // two states mapped to the same clip
    next.reset(); // timeScale persists (setWalkSpeed owns the walk rate)
    next.time = phase * clip.duration;
    next.setEffectiveWeight(1);
    next.play();
    if (this.currentAction) this.currentAction.crossFadeTo(next, this.tuning.crossFadeSeconds, false);
    this.currentAction = next;
  }

  /**
   * Scale the walk clip so feet match the actual ground speed:
   * timeScale = worldSpeed / walkClipSpeedReference (the speed the clip was authored at).
   */
  setWalkSpeed(unitsPerSecond: number) {
    if (!this.walkClip) return;
    const ref = Math.max(this.tuning.walkClipSpeedReference, 1e-6);
    this.actionFor(this.walkClip).setEffectiveTimeScale(unitsPerSecond / ref);
  }

  /** The person has just been put on a seat, or back on their feet: the body follows. Null = they are
   *  somewhere else altogether, and bring nothing along of what they did before. */
  settle(from: Stand | null, sittingDown = true): void {
    if (from) { this.glide.start(from, this.tuning.settleSeconds ?? 0.45, sittingDown); return; }
    this.glide.stop();
    for (const action of this.actionCache.values()) if (action !== this.currentAction) action.stop();
    this.currentAction?.stopFading().setEffectiveWeight(1);
    this.posed = false; // seen at once, even when they arrive in a paused game
  }

  /** Advance the mixer. Pass simulation dt (speed-scaled) so pause freezes animation. */
  update(dt: number) {
    if (dt <= 0 && this.posed) return; // paused: keep the pose, hands included
    this.posed = true;
    for (const { bone, clean } of this.overlay) bone.quaternion.copy(clean);
    this.mixer.update(dt);
    for (const { bone, clean } of this.overlay) clean.copy(bone.quaternion);
    this.glide.update(dt);
    this.gestures.update(dt);
  }

  /** Effective blend weight of the clip mapped to a state (test/diagnostic helper). */
  weightOf(state: string): number {
    const clip = this.resolveClip(state);
    if (!clip) return 0;
    const a = this.actionCache.get(clip);
    return a?.isScheduled() ? a.getEffectiveWeight() : 0; // a stopped one still remembers its last weight
  }

  private actionFor(clip: THREE.AnimationClip): THREE.AnimationAction {
    let a = this.actionCache.get(clip);
    if (!a) {
      a = this.mixer.clipAction(clip);
      a.setLoop(THREE.LoopRepeat, Infinity);
      this.actionCache.set(clip, a);
    }
    return a;
  }
}
