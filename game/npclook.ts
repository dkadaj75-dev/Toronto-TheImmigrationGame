// npclook.ts — dresses a shared rig up as a particular person (data/npcs.json `look`).
//
// Every townsperson reuses one of a few character files; clothes, hair and skin colour, height and a
// hat make them somebody. Parts are recognised by mesh name, so any rig exported with ordinary names
// (…Shirt, …Pants, …Hair) works without per-file setup.

import * as THREE from 'three';
import { publicUrl } from './urls';
import { loadMeshTemplate } from './world';

export type LookPart = 'skin' | 'hair' | 'top' | 'bottom' | 'shoes';
export interface NpcLook {
  colors?: Partial<Record<LookPart, string>>;
  /** Multiplies the authored character height (0.9 = short, 1.1 = tall). */
  heightScale?: number;
  /** Model worn on the head, e.g. "models/kit/hat_toque.glb". */
  hat?: string;
}

const PART_PATTERNS: [LookPart, RegExp][] = [
  ['top', /shirt|jacket|top|coat|hoodie/i],
  ['bottom', /pants|trousers|skirt|shorts/i],
  ['shoes', /shoe|sneaker|boot/i],
  ['hair', /hair|brow/i],
  ['skin', /body|skin|head/i],
];
/** Fabric is repainted flat (keeping its creases); skin and hair keep their painted texture. */
const REPAINTED: ReadonlySet<LookPart> = new Set(['top', 'bottom']);
/** Hair textures are nearly black, so a plain multiply would never read as another colour. */
const HAIR_LIFT = 4;
const FABRIC_ROUGHNESS = 0.85;
const HEAD_BONE = /head$|spine\.?006$/i;

export function lookPartFor(meshName: string): LookPart | null {
  return PART_PATTERNS.find(([, pattern]) => pattern.test(meshName))?.[0] ?? null;
}

function recolor(material: THREE.Material, part: LookPart, color: string): THREE.Material {
  const clone = material.clone() as THREE.Material & Partial<Pick<THREE.MeshStandardMaterial, 'color' | 'map' | 'roughnessMap' | 'roughness'>>;
  if (!clone.color) return clone;
  const wanted = new THREE.Color(color);
  if (REPAINTED.has(part)) { clone.map = null; clone.roughnessMap = null; clone.roughness = FABRIC_ROUGHNESS; clone.color.copy(wanted); }
  else clone.color.multiply(part === 'hair' ? wanted.multiplyScalar(HAIR_LIFT) : wanted);
  return clone;
}

/** Some rigs export every part as see-through, which draws the legs over the trousers. */
function makeSolid(material: THREE.Material): void {
  material.transparent = false;
  material.depthWrite = true;
}

export function applyLook(model: THREE.Object3D, look: NpcLook | undefined): void {
  if (!look) return;
  if (look.heightScale && look.heightScale > 0) model.scale.multiplyScalar(look.heightScale);
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const part = lookPartFor(object.name);
    if (!part) return;
    if (part !== 'hair') for (const material of Array.isArray(object.material) ? object.material : [object.material]) makeSolid(material);
    const color = look.colors?.[part];
    if (!color) return;
    object.material = Array.isArray(object.material)
      ? object.material.map((material) => recolor(material, part, color))
      : recolor(object.material, part, color);
  });
  if (look.hat) void wearHat(model, look.hat);
}

/** Hats are modelled in metres with the brim at y = 0; the bone's own scale is cancelled out. */
async function wearHat(model: THREE.Object3D, path: string): Promise<void> {
  let head: THREE.Object3D | undefined;
  model.traverse((object) => { if (!head && HEAD_BONE.test(object.name)) head = object; });
  if (!head) return;
  try {
    const hat = (await loadMeshTemplate(publicUrl(path))).clone(true);
    hat.traverse((object) => { object.userData.sharedResource = true; });
    model.updateWorldMatrix(true, true);
    const scale = head.getWorldScale(new THREE.Vector3());
    hat.scale.setScalar(1 / (scale.x || 1));
    hat.position.set(0, HAT_LIFT_METERS / (scale.y || 1), 0);
    head.add(hat);
  } catch (error) { console.warn(`Hat "${path}" failed to load.`, error); }
}
/** From the head joint (base of the skull) up to the brow. */
const HAT_LIFT_METERS = 0.105;
