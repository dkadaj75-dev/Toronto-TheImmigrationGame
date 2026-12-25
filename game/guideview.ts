// guideview.ts — draws the guide: one card, one pulsing button, one bouncing arrow in the room.

import * as THREE from 'three';
import { boxOf } from './picking';
import { publicUrl } from './urls';
import { guideText, type GuideData, type GuideRunner, type GuideStep } from './guide';

const PRAISE_MS = 2600;
const ARROW_LIFT = 0.28;

const CSS = `
#guide-card { position: absolute; left: 50%; top: calc(54px + env(safe-area-inset-top, 0px)); transform: translateX(-50%); z-index: 12;
  width: min(400px, calc(100vw - 24px)); box-sizing: border-box; padding: 12px 14px 12px 16px; border-radius: 16px; pointer-events: auto;
  background: var(--theme-toast-bg, rgba(20,26,40,.94)); color: var(--theme-toast-fg, #eaf0fb); box-shadow: 0 8px 28px rgba(0,0,0,.45); border-left: 4px solid #ffd23f; }
#guide-card[hidden] { display: none; }
#guide-card.enter { animation: guide-in .35s ease-out; }
#guide-card.praise { border-left-color: #7fd98a; }
@keyframes guide-in { from { opacity: 0; transform: translate(-50%, -14px); } }
#notification-stack { margin-top: var(--guide-offset, 0px); }
#guide-card .guide-head { display: flex; align-items: baseline; gap: 8px; }
#guide-card strong { flex: 1; font-size: 16px; }
#guide-card .guide-count { font-size: 11px; color: #93a3c0; }
#guide-card p { margin: 4px 0 0; font-size: 13px; line-height: 1.4; color: #c9d5ec; }
#guide-card button { border: 0; background: none; color: #93a3c0; font: inherit; font-size: 11px; padding: 6px 0 0; cursor: pointer; text-decoration: underline; }
.guide-hidden { display: none !important; }
.guide-reveal { animation: guide-reveal .6s ease-out; }
@keyframes guide-reveal { from { opacity: 0; filter: brightness(2.2); } }
.guide-pulse { animation: guide-pulse 1.3s ease-out infinite; }
@keyframes guide-pulse { 0% { box-shadow: 0 0 0 0 rgba(255,210,63,.85); } 100% { box-shadow: 0 0 0 20px rgba(255,210,63,0); } }
#guide-welcome { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; background: rgba(8,11,18,.62); pointer-events: auto; padding: 16px; }
#guide-welcome > div { width: min(420px, 100%); box-sizing: border-box; padding: 26px 24px 20px; border-radius: 22px; text-align: center;
  background: var(--theme-notification-modal-bg, rgba(20,26,40,.97)); color: #eaf0fb; box-shadow: 0 18px 60px rgba(0,0,0,.6); }
#guide-welcome img { width: 84px; height: 84px; object-fit: contain; }
#guide-welcome h2 { margin: 8px 0 10px; font-size: 22px; }
#guide-welcome p { white-space: pre-line; margin: 0 0 18px; font-size: 14px; line-height: 1.5; color: #c9d5ec; }
#guide-welcome button { display: block; width: 100%; border: 0; border-radius: 999px; padding: 13px; font: inherit; font-size: 15px; cursor: pointer;
  background: #ffd23f; color: #221a05; font-weight: 700; }
#guide-welcome button + button { background: none; color: #93a3c0; font-size: 13px; font-weight: 400; margin-top: 6px; padding: 9px; }`;

export interface GuideViewDeps {
  hud: HTMLElement;
  guide: GuideRunner;
  /** Placed objects of these assets, on the map right now. */
  find(assetIds: readonly string[]): THREE.Object3D[];
  near(): THREE.Vector3;
  scene: THREE.Object3D;
  camera: THREE.Camera;
  /** Brings a spot into view if it is not there already. */
  show(point: THREE.Vector3): void;
  /** True while something else owns the screen (phone, shift, buy mode…). */
  isBusy(): boolean;
  onSkip(): void;
}

export class GuideView {
  private card = document.createElement('div');
  private arrow = makeArrow();
  private shown = '';
  private praiseUntil = 0;
  private time = 0;
  private offset = '';
  private readonly touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;

  constructor(private deps: GuideViewDeps) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.card.id = 'guide-card';
    this.card.setAttribute('aria-live', 'polite');
    this.card.hidden = true;
    deps.hud.appendChild(this.card);
    this.arrow.visible = false;
    deps.scene.add(this.arrow);
  }

  welcome(data: GuideData, onStart: () => void, onSkip: () => void): void {
    const layer = document.createElement('div');
    layer.id = 'guide-welcome';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    const box = document.createElement('div');
    if (data.welcome.icon) box.append(Object.assign(document.createElement('img'), { src: publicUrl(data.welcome.icon), alt: '' }));
    const button = (label: string, run: () => void) => {
      const node = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
      node.addEventListener('click', () => { layer.remove(); run(); });
      return node;
    };
    const start = button(data.welcome.startLabel, onStart);
    box.append(
      Object.assign(document.createElement('h2'), { textContent: data.welcome.title }),
      Object.assign(document.createElement('p'), { textContent: data.welcome.body }),
      start, button(data.welcome.skipLabel, onSkip),
    );
    layer.append(box);
    this.deps.hud.appendChild(layer);
    start.focus();
  }

  /** A finished step gets a word of encouragement before the next one shows. */
  completed(step: GuideStep): void {
    if (!step.praise) return;
    this.praiseUntil = performance.now() + PRAISE_MS;
    this.draw(`praise:${step.id}`, `✓ ${step.title}`, step.praise, '');
    this.card.classList.add('praise');
  }

  update(dt: number): void {
    this.time += dt;
    const { guide } = this.deps;
    const praising = performance.now() < this.praiseUntil;
    const step = praising ? null : guide.step;
    if (step) this.draw(step.id, step.title, guideText(step.text, this.touch), `${guide.number} of ${guide.steps.length}`);
    this.card.hidden = this.deps.isBusy() || (!step && !praising);
    const offset = this.card.hidden ? '0px' : `${this.card.offsetHeight + 8}px`; // notifications move down for it
    if (offset !== this.offset) this.deps.hud.style.setProperty('--guide-offset', this.offset = offset);
    this.pulse(step?.ui && !this.card.hidden ? step.ui : null);
    this.point(this.card.hidden ? null : step);
  }

  /** Shows the HUD parts this step needs. Call when the guide moved, or after the theme rebuilt the HUD. */
  syncHud(): void {
    const hidden = new Set(this.deps.guide.hiddenUi());
    const set = (node: Element, hide: boolean) => {
      if (!hide && node.classList.contains('guide-hidden')) node.classList.add('guide-reveal');
      node.classList.toggle('guide-hidden', hide);
    };
    for (const node of Array.from(document.querySelectorAll('.guide-hidden'))) if (!hidden.has(node.id)) set(node, false);
    for (const id of hidden) { const node = document.getElementById(id); if (node) set(node, true); }
    // An accordion with nothing to show goes too, header included.
    for (const wrapper of Array.from(document.querySelectorAll('.theme-accordion'))) {
      const members = Array.from(wrapper.querySelector('.theme-accordion-body')?.children ?? []);
      set(wrapper, members.length > 0 && members.every((node) => hidden.has(node.id)));
    }
  }

  private draw(key: string, title: string, text: string, count: string): void {
    if (this.shown === key) return;
    this.shown = key;
    const head = document.createElement('div');
    head.className = 'guide-head';
    head.append(
      Object.assign(document.createElement('strong'), { textContent: title }),
      Object.assign(document.createElement('span'), { className: 'guide-count', textContent: count }),
    );
    this.card.replaceChildren(head, Object.assign(document.createElement('p'), { textContent: text }));
    if (count) {
      const skip = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Skip the tour' });
      skip.addEventListener('click', () => { this.deps.onSkip(); });
      this.card.append(skip);
    }
    this.card.classList.remove('enter', 'praise');
    void this.card.offsetWidth; // restart the entrance animation
    this.card.classList.add('enter');
  }

  private pulse(id: string | null): void {
    for (const node of Array.from(document.querySelectorAll('.guide-pulse'))) if (node.id !== id) node.classList.remove('guide-pulse');
    if (id) document.getElementById(id)?.classList.add('guide-pulse');
  }

  private point(step: GuideStep | null): void {
    const from = this.deps.near();
    const target = step?.assets?.length
      ? this.deps.find(step.assets).sort((a, b) => a.position.distanceToSquared(from) - b.position.distanceToSquared(from))[0] : undefined;
    this.arrow.visible = !!target;
    if (!target) { this.arrow.userData.target = null; return; }
    if (this.arrow.userData.target !== target) {
      this.arrow.userData.target = target;
      const box = boxOf(target).clone().applyMatrix4(target.matrixWorld);
      this.arrow.userData.top = box.isEmpty() ? 1.2 : box.max.y;
      const centre = box.isEmpty() ? target.position : box.getCenter(new THREE.Vector3());
      this.arrow.position.set(centre.x, 0, centre.z);
      this.deps.show(new THREE.Vector3(centre.x, (this.arrow.userData.top as number) / 2, centre.z));
    }
    this.arrow.position.y = (this.arrow.userData.top as number) + ARROW_LIFT + Math.abs(Math.sin(this.time * 3.2)) * 0.18;
    // Swaying, but always with its face to the player: seen from the side it is only a yellow stick.
    const { x, z } = this.deps.camera.getWorldDirection(new THREE.Vector3());
    this.arrow.rotation.y = Math.atan2(-x, -z) + Math.sin(this.time * 2) * 0.6;
  }
}

function makeArrow(): THREE.Group {
  const group = new THREE.Group();
  const paint = [new THREE.MeshBasicMaterial({ color: '#ffd23f', depthTest: false, transparent: true }), new THREE.MeshBasicMaterial({ color: '#c08f12', depthTest: false, transparent: true })];
  const outline = new THREE.Shape([[0, 0], [0.24, 0.26], [0.1, 0.26], [0.1, 0.52], [-0.1, 0.52], [-0.1, 0.26], [-0.24, 0.26]].map(([x, y]) => new THREE.Vector2(x, y)));
  const head = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.1, bevelEnabled: false }), paint);
  head.position.z = -0.05;
  group.add(head);
  group.traverse((object) => { object.renderOrder = 20; object.raycast = () => {}; });
  return group;
}
