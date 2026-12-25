// sharedclips.ts — one set of clips for many bodies.
//
// The people of data/npcs.json (made by scripts/models/people) are skin, clothes and bones, without
// clips. They borrow those in tuning.character.sharedClips, recorded on the player's body. The bones
// have the same names and axes, so turns carry over as they are; only the travel of the hips depends
// on the size of the body.

import * as THREE from 'three';

const HIPS = /Hips$|^spine$/; // Mixamo's name, Blender's name
const LEG = /UpLeg$|^thigh/;

export interface ClipLibrary {
  clips: THREE.AnimationClip[];
  /** Hip height at rest and full height of the body the clips were made for, metres. */
  hips: number;
  height: number;
  /** Clips where something holds the body up (a seat, a bed, the floor) → how high the legs begin. */
  supported: ReadonlyMap<string, number>;
}

function hipsOf(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((object) => { if (!found && HIPS.test(object.name)) found = object; });
  return found;
}
const track = (clip: THREE.AnimationClip, kind: string) =>
  clip.tracks.find((entry) => { const [bone, rest] = [entry.name.slice(0, -kind.length - 1), entry.name.slice(-kind.length)]; return rest === kind && HIPS.test(bone); });

/** How high the legs begin in the first moment of a clip, metres above the body's origin: hip bones sit
 *  at different places in different rigs, legs do not. */
function legHeight(root: THREE.Object3D, hips: THREE.Object3D, clip: THREE.AnimationClip): number {
  const at = track(clip, 'position'), turn = track(clip, 'quaternion');
  const position = hips.position.clone(), rotation = hips.quaternion.clone();
  if (at) hips.position.fromArray(at.values, 0);
  if (turn) hips.quaternion.fromArray(turn.values, 0);
  hips.updateMatrixWorld(true);
  const legs = hips.children.filter((bone) => LEG.test(bone.name));
  const heights = (legs.length ? legs : [hips]).map((bone) => bone.getWorldPosition(new THREE.Vector3()).y);
  hips.position.copy(position);
  hips.quaternion.copy(rotation);
  hips.updateMatrixWorld(true);
  return heights.reduce((sum, y) => sum + y, 0) / heights.length - root.getWorldPosition(new THREE.Vector3()).y;
}

/** Reads a clip file: a skeleton without a body. `height` comes from the file (scene extras). */
export function readClipLibrary(scene: THREE.Object3D, clips: THREE.AnimationClip[]): ClipLibrary | null {
  const hips = hipsOf(scene);
  if (!hips?.parent) return null;
  scene.updateMatrixWorld(true);
  const rest = hips.getWorldPosition(new THREE.Vector3()).y;
  const frame = hips.parent.matrixWorld;
  const supported = new Map<string, number>();
  for (const clip of clips) {
    const at = track(clip, 'position'), turn = track(clip, 'quaternion');
    const y = at ? new THREE.Vector3().fromArray(at.values, 0).applyMatrix4(frame).y : rest;
    const up = turn ? new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().fromArray(turn.values, 0)).transformDirection(frame).y : 1;
    if (y < rest * 0.75 || up < 0.5) supported.set(clip.name, legHeight(scene, hips, clip));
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

/**
 * For bodies with clips of their own that were recorded in place: the hips never leave standing height,
 * so whoever sits down hangs in the air. Moves them to where the library has them. Use
 * together with hipsStayPut.
 */
export function lowerHips(library: ClipLibrary, body: THREE.Object3D, clips: THREE.AnimationClip[], playerHeight: number): THREE.AnimationClip[] {
  const hips = hipsOf(body);
  if (!hips?.parent) return clips;
  body.updateMatrixWorld(true);
  const toLocal = new THREE.Matrix3().setFromMatrix4(hips.parent.matrixWorld.clone().invert());
  return clips.map((clip) => {
    const wanted = library.supported.get(clip.name);
    if (wanted === undefined) return clip;
    const at = track(clip, 'position');
    const local = new THREE.Vector3(0, wanted * playerHeight / library.height - legHeight(body, hips, clip), 0).applyMatrix3(toLocal);
    const times = at ? at.times : [0], values = at ? at.values : hips.position.toArray();
    const moved = new THREE.VectorKeyframeTrack(`${hips.name}.position`, Array.from(times), Array.from(values, (value, i) => value + local.getComponent(i % 3)));
    return new THREE.AnimationClip(clip.name, clip.duration, [...clip.tracks.filter((entry) => entry !== at), moved]);
  });
}

/** True when no clip ever moves the hips up or down by much: they were recorded in place. */
export function hipsStayPut(body: THREE.Object3D, clips: readonly THREE.AnimationClip[]): boolean {
  const hips = hipsOf(body);
  if (!hips || !clips.length) return false;
  const size = hips.position.length() || 1;
  return clips.every((clip) => {
    const at = track(clip, 'position');
    return !at || new THREE.Vector3().fromArray(at.values, 0).distanceTo(hips.position) < size * 0.15;
  });
}
