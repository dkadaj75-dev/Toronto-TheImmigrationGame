// bubbles.ts — speech bubbles with a picture in them: what two people are on about, readable from
// across the room. Pictures are ordinary icons (data/social.json `chat.topics`).

import * as THREE from 'three';
import { publicUrl } from './urls';

const PIXELS = 128;
const POP_SECONDS = 0.18;
const HEAD_BONE = /head$/i;
/** Above the head bone, metres; the bubble's tail points down at the speaker. */
const LIFT_METERS = 0.42;

interface Picture { texture: THREE.CanvasTexture; ready: boolean }
interface Bubble { picture: Picture; sprite: THREE.Sprite; person: THREE.Object3D; head: THREE.Object3D | null; age: number; seconds: number; meters: number }

/** Size of a bubble over its life: pops in, stays, pops out. */
export function bubbleScale(age: number, seconds: number): number {
  const edge = Math.min(age, seconds - age) / POP_SECONDS;
  if (edge <= 0) return 0;
  return edge >= 1 ? 1 : 1 - (1 - edge) ** 3;
}

function balloon(context: CanvasRenderingContext2D): void {
  const s = PIXELS / 128;
  context.scale(s, s);
  context.beginPath();
  context.moveTo(58, 104); context.lineTo(56, 124); context.lineTo(76, 104);
  context.lineTo(100, 104); context.quadraticCurveTo(122, 104, 122, 82);
  context.lineTo(122, 26); context.quadraticCurveTo(122, 4, 100, 4);
  context.lineTo(28, 4); context.quadraticCurveTo(6, 4, 6, 26);
  context.lineTo(6, 82); context.quadraticCurveTo(6, 104, 28, 104);
  context.closePath();
  context.fillStyle = 'rgba(255, 252, 245, .96)';
  context.strokeStyle = 'rgba(40, 32, 28, .55)';
  context.lineWidth = 3;
  context.fill();
  context.stroke();
}

export function createBubbles(scene: THREE.Object3D) {
  const pictures = new Map<string, Picture>();
  const live = new Map<THREE.Object3D, Bubble>();

  const pictureFor = (path: string): Picture => {
    const known = pictures.get(path);
    if (known) return known;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PIXELS;
    const context = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const picture: Picture = { texture, ready: false };
    pictures.set(path, picture);
    if (!context) return picture;
    balloon(context);
    const image = new Image();
    image.onload = () => { context.drawImage(image, 24, 14, 80, 80); texture.needsUpdate = true; picture.ready = true; };
    image.src = publicUrl(path);
    return picture;
  };
  const remove = (bubble: Bubble) => {
    scene.remove(bubble.sprite);
    bubble.sprite.material.dispose(); // the texture is shared
    live.delete(bubble.person);
  };

  return {
    show(person: THREE.Object3D, path: string, seconds: number, meters: number): void {
      const old = live.get(person);
      if (old) remove(old);
      const picture = pictureFor(path);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: picture.texture, depthWrite: false, toneMapped: false }));
      sprite.scale.setScalar(0);
      sprite.raycast = () => {}; // never in the way of a click
      let head: THREE.Object3D | null = null;
      person.traverse((object) => { if (!head && HEAD_BONE.test(object.name)) head = object; });
      scene.add(sprite);
      live.set(person, { picture, sprite, person, head, age: 0, seconds, meters });
    },
    /** Follows the speakers. Simulation time, so a paused game keeps its bubbles. */
    update(sdt: number): void {
      for (const bubble of [...live.values()]) {
        bubble.sprite.visible = bubble.picture.ready;
        bubble.age += sdt;
        if (bubble.age >= bubble.seconds || !bubble.person.parent) { remove(bubble); continue; }
        (bubble.head ?? bubble.person).getWorldPosition(bubble.sprite.position);
        bubble.sprite.position.y += bubble.head ? LIFT_METERS : LIFT_METERS * 4;
        bubble.sprite.scale.setScalar(bubble.meters * bubbleScale(bubble.age, bubble.seconds));
      }
    },
    clear(): void { for (const bubble of [...live.values()]) remove(bubble); },
  };
}
export type Bubbles = ReturnType<typeof createBubbles>;
