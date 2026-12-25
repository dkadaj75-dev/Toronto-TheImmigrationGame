// lighting.ts — how a place is lit (PROJECT_CONTEXT §7.87): one sun (or moon) with soft shadows that
// follows the clock, light from the sky, a soft room for shiny things to reflect, and dark patches
// where furniture and walls meet the floor. Numbers: data/tuning.json → lighting.
// daylightFactor and sunDirection are pure; the rest is a thin three.js layer.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface LightingTuning {
  exposure?: number;
  sunDay?: number;
  sunNight?: number;
  sunDayColor?: string;
  sunLowColor?: string;
  sunNightColor?: string;
  skyDay?: number;
  skyNight?: number;
  skyColor?: string;
  bounceColor?: string;
  reflectionsDay?: number;
  reflectionsNight?: number;
  shadowMapSize?: number;
  shadowBlur?: number;
  contactShadow?: number;
  wallShadow?: number;
}

export const DEFAULT_LIGHTING: Required<LightingTuning> = {
  exposure: 0.88,
  sunDay: 2.6,
  sunNight: 0.5,
  sunDayColor: '#fff3e2',
  sunLowColor: '#ffbf85',
  sunNightColor: '#8fa5dc',
  skyDay: 0.6,
  skyNight: 0.5,
  skyColor: '#e6eefb',
  bounceColor: '#a98f78',
  reflectionsDay: 0.55,
  reflectionsNight: 0.22,
  shadowMapSize: 2048,
  shadowBlur: 3,
  contactShadow: 0.4,
  wallShadow: 0.34,
};

export const resolveLighting = (tuning?: LightingTuning): Required<LightingTuning> => ({ ...DEFAULT_LIGHTING, ...tuning });

/**
 * 0 = full night, 1 = full day, with a 1-game-hour cosmetic ramp at dawn and dusk.
 * The night window itself comes from tuning.json (time.nightStartHour/nightEndHour).
 */
export function daylightFactor(hour: number, nightStartHour: number, nightEndHour: number): number {
  const RAMP = 1; // visual transition length (cosmetic, not gameplay)
  const h = ((hour % 24) + 24) % 24;
  // hours since dawn (nightEndHour), in a 24h wrap
  const sinceDawn = (h - nightEndHour + 24) % 24;
  const dayLength = (nightStartHour - nightEndHour + 24) % 24;
  if (sinceDawn >= dayLength) return 0;                    // night
  if (sinceDawn < RAMP) return sinceDawn / RAMP;           // dawn ramp
  if (sinceDawn > dayLength - RAMP) return (dayLength - sinceDawn) / RAMP; // dusk ramp
  return 1;                                                // day
}

const MOON: [number, number, number] = [-0.35, 0.82, 0.45];

/** Unit vector towards the sun: up in the east (+x), over the south (+z), down in the west. Never
 *  lower than 35°, so walls do not bury a room in shadow. At night: the moon, which stays put. */
export function sunDirection(hour: number, nightStartHour: number, nightEndHour: number): [number, number, number] {
  const f = daylightFactor(hour, nightStartHour, nightEndHour);
  const dayLength = ((nightStartHour - nightEndHour + 24) % 24) || 24;
  const t = Math.min(1, ((((hour - nightEndHour) % 24) + 24) % 24) / dayLength);
  const around = Math.PI * (0.08 + 0.84 * t);
  const up = (35 + 27 * Math.sin(Math.PI * t)) * Math.PI / 180;
  const sun = [Math.cos(around) * Math.cos(up), Math.sin(up), Math.sin(around) * Math.cos(up)];
  const mixed = MOON.map((moon, i) => moon + (sun[i] - moon) * f);
  const length = Math.hypot(...mixed);
  return [mixed[0] / length, mixed[1] / length, mixed[2] / length];
}

/** How close the sun is to the horizon: 1 at dawn and dusk, 0 from mid-morning to mid-afternoon. */
export function lowSun(hour: number, nightStartHour: number, nightEndHour: number): number {
  const dayLength = ((nightStartHour - nightEndHour + 24) % 24) || 24;
  const since = (((hour - nightEndHour) % 24) + 24) % 24;
  return Math.max(0, 1 - Math.min(since, Math.max(0, dayLength - since)) / 3);
}

// ---------------------------------------------------------------- three.js layer

export function prepareRenderer(renderer: THREE.WebGLRenderer, tuning?: LightingTuning): void {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = resolveLighting(tuning).exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
}

/** What shiny things reflect: a plain bright room, blurred. */
export function makeReflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const generator = new THREE.PMREMGenerator(renderer);
  const texture = generator.fromScene(new RoomEnvironment(), 0.04).texture;
  generator.dispose();
  return texture;
}

export function makeLights(tuning?: LightingTuning): THREE.Group {
  const look = resolveLighting(tuning);
  const group = new THREE.Group();
  const sun = new THREE.DirectionalLight(look.sunDayColor, look.sunDay);
  sun.name = 'sun';
  sun.castShadow = true;
  const size = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? look.shadowMapSize / 2 : look.shadowMapSize;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = look.shadowBlur;
  const sky = new THREE.HemisphereLight(look.skyColor, look.bounceColor, look.skyDay);
  sky.name = 'sky';
  group.add(sun, sun.target, sky);
  fitLights(group, { w: 20, h: 20 });
  return group;
}

/** Aims the sun at the middle of a map and stretches its shadows over all of it. */
export function fitLights(lights: THREE.Object3D, bounds: { w: number; h: number }): void {
  const sun = lights.getObjectByName('sun') as THREE.DirectionalLight | undefined;
  if (!sun) return;
  const reach = Math.hypot(bounds.w, bounds.h) / 2 + 1;
  sun.target.position.set(bounds.w / 2, 0, bounds.h / 2);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 60 });
  sun.shadow.camera.updateProjectionMatrix();
  aimSun(sun, sunDirection(12, 20, 6));
}

function aimSun(sun: THREE.DirectionalLight, [x, y, z]: [number, number, number]): void {
  sun.position.copy(sun.target.position).addScaledVector(new THREE.Vector3(x, y, z), 30);
  sun.target.updateMatrixWorld();
}

// How dark a custom sky and ground get at night (multiplied into their day colour).
export const EXTERIOR_SKY_NIGHT_SCALE = 0.32;
const EXTERIOR_GROUND_NIGHT_SCALE = 0.4;
const SKY_DAY = new THREE.Color(0x2a3346);
const SKY_NIGHT = new THREE.Color(0x0d1220);
const tint = new THREE.Color();

/** Blend sun, sky, reflections and background between day and night. Call per frame with the game hour. */
export function applyDayNight(lights: THREE.Object3D, scene: THREE.Scene, hour: number, nightStartHour: number, nightEndHour: number, tuning?: LightingTuning): void {
  const look = resolveLighting(tuning);
  const f = daylightFactor(hour, nightStartHour, nightEndHour);
  const sun = lights.getObjectByName('sun') as THREE.DirectionalLight | undefined;
  const sky = lights.getObjectByName('sky') as THREE.HemisphereLight | undefined;
  if (sun) {
    aimSun(sun, sunDirection(hour, nightStartHour, nightEndHour));
    sun.intensity = THREE.MathUtils.lerp(look.sunNight, look.sunDay, f);
    tint.set(look.sunDayColor).lerp(new THREE.Color(look.sunLowColor), lowSun(hour, nightStartHour, nightEndHour));
    sun.color.set(look.sunNightColor).lerp(tint, f);
  }
  if (sky) sky.intensity = THREE.MathUtils.lerp(look.skyNight, look.skyDay, f);
  scene.environmentIntensity = THREE.MathUtils.lerp(look.reflectionsNight, look.reflectionsDay, f);
  // Sky: an outdoor map supplies its own day/night pair (applyExteriorScene); otherwise the
  // default interior pair is used.
  const exSky = scene.userData.exteriorSky as { day: THREE.Color; night: THREE.Color } | undefined;
  if (scene.background instanceof THREE.Color) {
    if (exSky) scene.background.lerpColors(exSky.night, exSky.day, f);
    else scene.background.lerpColors(SKY_NIGHT, SKY_DAY, f);
  }
  const ground = scene.userData.exteriorGround as THREE.Mesh | null | undefined;
  const day = ground?.userData.exteriorDayColor as THREE.Color | undefined;
  const material = ground?.material as THREE.MeshStandardMaterial | undefined;
  if (day && material?.color) material.color.copy(day).multiplyScalar(THREE.MathUtils.lerp(EXTERIOR_GROUND_NIGHT_SCALE, 1, f));
}

// ---------------------------------------------------------------- where things touch the floor
type Falloff = 'patch' | 'edge';
const falloffs = new Map<Falloff, THREE.Texture>();

/** Soft-edged darkness: `patch` fades out on all four sides, `edge` from one side to the other. */
function falloff(kind: Falloff): THREE.Texture {
  let texture = falloffs.get(kind);
  if (!texture) {
    const n = 64, data = new Uint8Array(n * n * 4), soft = 0.34;
    const ramp = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n, v = (y + 0.5) / n;
      const a = kind === 'patch' ? ramp(Math.min(u, 1 - u) / soft) * ramp(Math.min(v, 1 - v) / soft) : (1 - v) ** 2.2;
      data.set([0, 0, 0, Math.round(a * 255)], (y * n + x) * 4);
    }
    texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    falloffs.set(kind, texture);
  }
  return texture;
}

export function makeFloorShade(kind: Falloff, width: number, depth: number, opacity: number): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({ map: falloff(kind), color: 0x000000, transparent: true, opacity, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  shade.geometry.rotateX(-Math.PI / 2);
  shade.position.y = 0.006;
  shade.renderOrder = -1;
  shade.name = 'floor-shade';
  shade.raycast = () => {}; // never a tap target
  return shade;
}
