// sharedclips.ts — one set of clips for many bodies.
//
// The people of data/npcs.json (made by scripts/models/people) are skin, clothes and bones, without
// clips. They borrow those in tuning.character.sharedClips, recorded on the player's body. The bones
// have the same names and axes, so turns carry over as they are; only the travel of the hips depends
// on the size of the body.

import * as THREE from 'three';

const HIPS = /Hips$/;

export interface ClipLibrary {
  clips: THREE.AnimationClip[];
  /** Hip height at rest and full height of the body the clips were made for, metres. */
  hips: number;
  height: number;
  /** Clips where something holds the body up: a seat, a bed, the floor. */
  supported: ReadonlySet<string>;
}

function hipsOf(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((object) => { if (!found && HIPS.test(object.name)) found = object; });
  return found;
}
const track = (clip: THREE.AnimationClip, kind: string) =>
  clip.tracks.find((entry) => { const [bone, rest] = [entry.name.slice(0, -kind.length - 1), entry.name.slice(-kind.length)]; return rest === kind && HIPS.test(bone); });

/** Reads a clip file: a skeleton without a body. `height` comes from the file (scene extras). */
export function readClipLibrary(scene: THREE.Object3D, clips: THREE.AnimationClip[]): ClipLibrary | null {
  const hips = hipsOf(scene);
  if (!hips?.parent) return null;
  scene.updateMatrixWorld(true);
  const rest = hips.getWorldPosition(new THREE.Vector3()).y;
  const frame = hips.parent.matrixWorld;
  const supported = new Set<string>();
  for (const clip of clips) {
    const at = track(clip, 'position'), turn = track(clip, 'quaternion');
    const y = at ? new THREE.Vector3().fromArray(at.values, 0).applyMatrix4(frame).y : rest;
    const up = turn ? new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().fromArray(turn.values, 0)).transformDirection(frame).y : 1;
    if (y < rest * 0.75 || up < 0.5) supported.add(clip.name);
  }
  return { clips, hips: rest, height: Number(scene.userData.height) || rest * 1.75, supported };
}

/**
 * The library's clips for another body. On their feet, people travel in proportion to their legs.
 * On a seat or a bed they stay as high as the player does, because that is what every seat in
 * data/assets.json is measured for; longer legs simply reach further down.
 */
export function fitClips(library: ClipLibrary, body: THREE.Object3D, playerHeight: number): THREE.AnimationClip[] {
  const hips = hipsOf(body);
  if (!hips) return [];
  body.updateMatrixWorld(true);
  const feet = body.getWorldPosition(new THREE.Vector3()).y;
  const legs = (hips.getWorldPosition(new THREE.Vector3()).y - feet) / library.hips;
  const names = new Set<string>();
  body.traverse((object) => names.add(object.name));
  return library.clips.map((clip) => {
    const size = library.supported.has(clip.name) ? playerHeight / library.height : legs;
    const tracks = clip.tracks.flatMap((entry) => {
      if (!names.has(entry.name.slice(0, entry.name.lastIndexOf('.')))) return [];
      if (!entry.name.endsWith('.position')) return [entry];
      const own = entry.clone();
      own.values = own.values.map((value) => value * size);
      return [own];
    });
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  });
}
