// fence.ts — the iron railing around a park: a wall one looks over and through (`walls[].kind: 'fence'`).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TuningData } from './data';

export interface FenceStyle { heightMeters: number; barSpacingMeters: number; postSpacingMeters: number; color: string }
const DEFAULTS: FenceStyle = { heightMeters: 1.1, barSpacingMeters: 0.13, postSpacingMeters: 2.4, color: '#20282a' };

export function resolveFence(tuning: TuningData['fence']): FenceStyle {
  const use = (value: number | undefined, fallback: number) => (typeof value === 'number' && value > 0.02 ? value : fallback);
  return {
    heightMeters: use(tuning?.heightMeters, DEFAULTS.heightMeters), barSpacingMeters: use(tuning?.barSpacingMeters, DEFAULTS.barSpacingMeters),
    postSpacingMeters: use(tuning?.postSpacingMeters, DEFAULTS.postSpacingMeters), color: tuning?.color || DEFAULTS.color,
  };
}

/** Even steps along `length` metres, about `spacing` apart, both ends included. */
export const stepsAlong = (length: number, spacing: number): number[] => {
  const count = Math.max(1, Math.round(length / spacing));
  return Array.from({ length: count + 1 }, (_, index) => (index * length) / count);
};

/** A stretch of railing along +x, centred, standing on the ground. */
export function buildFence(length: number, style: FenceStyle, material: THREE.Material): THREE.Mesh {
  const { heightMeters: height } = style, parts: THREE.BufferGeometry[] = [];
  const add = (geometry: THREE.BufferGeometry, x: number, y: number) => parts.push(geometry.translate(x - length / 2, y, 0));
  const posts = stepsAlong(length, style.postSpacingMeters);
  for (const x of posts) {
    add(new THREE.BoxGeometry(0.055, height, 0.055), x, height / 2);
    add(new THREE.BoxGeometry(0.075, 0.02, 0.075), x, height + 0.01);
    add(new THREE.SphereGeometry(0.036, 12, 8), x, height + 0.05);
  }
  for (const y of [0.12, height - 0.16]) add(new THREE.BoxGeometry(length, 0.022, 0.036), length / 2, y);
  for (const x of stepsAlong(length, style.barSpacingMeters)) {
    if (posts.some((post) => Math.abs(post - x) < 0.05)) continue;
    add(new THREE.CylinderGeometry(0.0085, 0.0085, height - 0.12, 6), x, height / 2 - 0.01);
    add(new THREE.ConeGeometry(0.019, 0.075, 6), x, height - 0.035);
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  parts.forEach((part) => part.dispose());
  mesh.name = 'fence';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
