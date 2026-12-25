// picking.ts — which thing a tap or the mouse means (PROJECT_CONTEXT §7.88).
//
// Hitting the exact shape of a lamp post or a cup is hard, above all with a finger. So everything has a
// minimum size on screen, a little margin, and its gaps count (between chair legs, under a table).
// `choose` is the pure rule; `gather` measures the scene for it.

import * as THREE from 'three';

export interface PickTuning {
  /** smallest click area of anything, in screen pixels: mouse, finger */
  mousePx?: number;
  touchPx?: number;
  /** margin around small things when something else is right under the pointer */
  mouseMarginPx?: number;
  touchMarginPx?: number;
  /** that something else must be this many times bigger, or a hit right on it counts */
  marginTakesFrom?: number;
}
export const DEFAULT_PICKING: Required<PickTuning> = { mousePx: 28, touchPx: 46, mouseMarginPx: 5, touchMarginPx: 12, marginTakesFrom: 4 };

export interface Candidate<T> {
  item: T;
  /** box on screen: left, top, right, bottom */
  rect: [number, number, number, number];
  /** metres from the camera to its nearest corner */
  depth: number;
  /** metres to where the pointer's ray enters its box, or null */
  box: number | null;
  /** metres to where the ray meets its actual shape, or null */
  shape: number | null;
  /** lies on the floor and yields to whatever stands on it */
  flat?: boolean;
}

/** How far the pointer is from the centre of a rectangle with rounded corners: 0 centre, 1 edge. Pure. */
export function offCentre([left, top, right, bottom]: Candidate<unknown>['rect'], x: number, y: number, least = 0, margin = 0): number {
  const halfW = Math.max((right - left) / 2 + margin, least / 2, 1), halfH = Math.max((bottom - top) / 2 + margin, least / 2, 1);
  return (((x - (left + right) / 2) / halfW) ** 4 + ((y - (top + bottom) / 2) / halfH) ** 4) ** 0.25;
}

/** The thing meant by a pointer at (x, y), or null for the floor. `wall` = metres to the first wall. Pure. */
export function choose<T>(all: readonly Candidate<T>[], x: number, y: number, size: { least: number; margin: number; takesFrom?: number }, wall = Infinity): T | null {
  const inSight = all.filter((c) => c.depth < wall + 0.05);
  const nearest = (list: Candidate<T>[], by: (c: Candidate<T>) => number | null) => list.reduce<Candidate<T> | null>((best, c) => (
    by(c) !== null && (!best || by(c)! < by(best)!) ? c : best), null);
  const isSmall = ({ rect }: Candidate<T>) => rect[2] - rect[0] < size.least || rect[3] - rect[1] < size.least;
  const area = ({ rect }: Candidate<T>) => (rect[2] - rect[0]) * (rect[3] - rect[1]);

  const direct = nearest(inSight.filter((c) => !c.flat && (c.shape ?? wall) < wall + 0.05), (c) => c.shape);
  if (direct && isSmall(direct)) return direct.item;

  // Small things ask for more room than they have: from the floor, and from what has plenty (a mug on a
  // table; not a lamp beside a box). Not if something hides them from view.
  const spares = (c: Candidate<T>) => !direct || area(direct) > area(c) * (size.takesFrom ?? DEFAULT_PICKING.marginTakesFrom);
  const small = inSight.filter((c) => isSmall(c) && spares(c) && c.depth < (direct?.shape ?? Infinity) + 0.3)
    .map((c) => ({ c, off: direct ? offCentre(c.rect, x, y, 0, size.margin) : offCentre(c.rect, x, y, size.least, size.margin) }))
    .filter(({ off }) => off <= 1).sort((a, b) => a.off - b.off)[0];
  if (small) return small.c.item;
  if (direct) return direct.item;

  // Through the gaps of a chair, past the pole of a lamp.
  const gap = nearest(inSight.filter((c) => !c.flat && c.box !== null && c.box < wall && offCentre(c.rect, x, y) <= 1), (c) => c.box);
  return (gap ?? nearest(inSight.filter((c) => c.flat), (c) => c.shape ?? c.box))?.item ?? null;
}

// ---------------------------------------------------------------- scene side

const FLAT_METERS = 0.12;
const PERSON = new THREE.Box3(new THREE.Vector3(-0.27, 0, -0.27), new THREE.Vector3(0.27, 1.7, 0.27));
const boxes = new WeakMap<THREE.Object3D, { key: string; box: THREE.Box3 }>();

/** Everything that can be tapped under `parent`: the outermost objects that carry an id. */
export function tappables(parent: THREE.Object3D, into: THREE.Object3D[] = []): THREE.Object3D[] {
  for (const child of parent.children) {
    if (!child.visible) continue;
    if (child.userData.assetId !== undefined || child.userData.npcId !== undefined) into.push(child); else tappables(child, into);
  }
  return into;
}

const solid = (node: THREE.Object3D): boolean => ((node as THREE.Mesh).isMesh || (node as THREE.Sprite).isSprite) && !node.userData.air;

/** A thing's own box, in its own space. Kept until its model changes. */
export function boxOf(root: THREE.Object3D): THREE.Box3 {
  if (root.userData.npcId !== undefined) return PERSON;
  let key = '';
  root.traverse((node) => { if (solid(node)) key += node.id + ','; });
  const known = boxes.get(root);
  if (known?.key === key) return known.box;
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert(), box = new THREE.Box3(), part = new THREE.Box3();
  root.traverse((node) => {
    if (!solid(node) || !node.visible || node.name === 'floor-shade' || node.userData.outline) return;
    if ((node as THREE.Sprite).isSprite) part.set(new THREE.Vector3(-0.5, -0.5, 0), new THREE.Vector3(0.5, 0.5, 0));
    else {
      const { geometry } = node as THREE.Mesh;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      part.copy(geometry.boundingBox!);
    }
    box.union(part.applyMatrix4(node.matrixWorld).applyMatrix4(inverse));
  });
  boxes.set(root, { key, box });
  return box;
}

const corner = new THREE.Vector3();

/** The rectangle a box takes up on screen, or null if some of it is behind the camera. */
export function rectOnScreen(box: THREE.Box3, camera: THREE.Camera, view: { left: number; top: number; width: number; height: number }, toWorld?: THREE.Matrix4): Candidate<unknown>['rect'] | null {
  const rect: Candidate<unknown>['rect'] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    if (toWorld) corner.applyMatrix4(toWorld);
    if (corner.project(camera).z > 1) return null;
    const x = view.left + (corner.x + 1) / 2 * view.width, y = view.top + (1 - corner.y) / 2 * view.height;
    rect[0] = Math.min(rect[0], x); rect[1] = Math.min(rect[1], y); rect[2] = Math.max(rect[2], x); rect[3] = Math.max(rect[3], y);
  }
  return rect;
}

/** Measures every object for `choose`: its box on screen, and whether the pointer's ray meets it. */
export function gather(objects: readonly THREE.Object3D[], camera: THREE.Camera, ray: THREE.Raycaster, view: { left: number; top: number; width: number; height: number }): Candidate<THREE.Object3D>[] {
  const eye = ray.ray.origin, found: Candidate<THREE.Object3D>[] = [], local = new THREE.Ray(), hit = new THREE.Vector3(), scale = new THREE.Vector3();
  for (const item of objects) {
    const box = boxOf(item);
    if (box.isEmpty()) continue;
    item.updateWorldMatrix(true, false);
    if (scale.setFromMatrixScale(item.matrixWorld).x < 0.01) continue; // folded away with its wall
    const rect = rectOnScreen(box, camera, view, item.matrixWorld);
    if (!rect) continue;
    const back = item.matrixWorld.clone().invert();
    const depth = box.clampPoint(corner.copy(eye).applyMatrix4(back), hit).applyMatrix4(item.matrixWorld).distanceTo(eye);
    const through = local.copy(ray.ray).applyMatrix4(back).intersectBox(box, hit)?.applyMatrix4(item.matrixWorld).distanceTo(eye) ?? null;
    const person = item.userData.npcId !== undefined;
    found.push({
      item, rect, depth, box: through,
      // A person is their box: testing thousands of moving triangles for every mouse move is not worth it.
      shape: through === null ? null : person ? through : ray.intersectObject(item, true)[0]?.distance ?? null,
      flat: !person && (box.max.y - box.min.y) * scale.y < FLAT_METERS && item.position.y < 0.05,
    });
  }
  return found;
}
