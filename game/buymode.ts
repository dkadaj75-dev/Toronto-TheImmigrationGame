// buymode.ts — Buy/Sell mode (PROJECT_CONTEXT.md §7.6). Split like doors.ts/accidents.ts: pure
// logic (catalog filtering, placement validity, the runtime overlay registry incl.
// serialize()/restore(), buy/sell/move flows) is headless-tested in test/buymode.test.ts with
// zero THREE dependency; a thin three.js layer (BuyModeController) below turns that into ghost
// placement, live meshes for purchased furniture, and the designer-object override patching that
// main.ts wires into the tap/HUD/nav-rebake code paths.
//
// OVERLAY MODEL (§7.6: "must NOT be written back into the designer's data/maps/*.json"): runtime
// state layered OVER map.placedObjects, never mutating it. Two halves:
//   - `additions`: player-purchased instances (asset id + pos + rotDeg), keyed by a generated
//     `buy#N` string — these don't exist in map data at all, so they need their own live groups
//     (mirrors AccidentRegistry's instances — pure runtime, rendered by a controller-owned Map).
//   - `overrides`: keyed by a designer object's INDEX into map.placedObjects (stable for the
//     lifetime of one loaded map — the array is never reordered by anything in this repo), either
//     `{type:'moved', pos, rotDeg}` or `{type:'sold'}`. world.ts's buildWorld() tags each placed
//     object's userData with that same index (`placedIndex`) specifically so BuyModeController can
//     find "the live Object3D for designer object #i" after every buildWorld() rebuild (hot-reload
//     rebuilds `world` from scratch on every data poll, exactly like AccidentsController.reattach
//     has to re-parent its own groups) and patch it: hide it if sold, reposition it if moved.
//
// NAV REBAKE (§7.6: "Confirm: ... spawn into the world, rebake nav" / "Sell: ... rebakes nav"):
// `effectiveInstances()`/`effectivePlacedObjects()` below produce the SAME `{asset,pos,rotDeg}[]`
// shape MapData.placedObjects uses (designer objects with overrides applied, minus sold ones,
// plus player additions) — main.ts's nav-rebake callback feeds this straight into
// `bakeNavGrid({ ...data.map, placedObjects: effective }, data.assets)`, no changes to nav.ts
// needed. Placement-validity checks reuse this exact same list as the "existing objects" to test
// footprint overlap against, so what you can't walk through is exactly what blocks a new purchase.
//
// SIM-TIME FREEZE: implemented in main.ts's render loop as an `sdt` override
// (`buyMode.active ? 0 : dt * hud.speed`), not by mutating `hud.speed` — see main.ts's comment
// for why (the player's chosen speed selection is completely undisturbed by entering/exiting buy
// mode). Nothing in this module needs to know about game time at all.

import * as THREE from 'three';
import type { AssetDef, AssetsData, GameData } from './data';
import { footprintRect, rectsOverlap, type Rect } from './accidents';
import { pointInPolygon } from './textures';
import {
  applyAssetPlacement, attachAssetLight, attachMesh, makeStandIn,
  resolveAssetPlacementTransform, resolveMeshFitTransform,
} from './world';
import { carriedAlong, nearestFreeSurfaceSocket, whatStandsWhere, type SurfaceHost, type SurfaceSocketCandidate, type SurfaceSocketRef } from './surfaces';

// ==================================================================== catalog (pure)

/** §7.6 catalog rule, verbatim: purchasable iff not explicitly unbuyable, not transient
 *  (belt-and-braces — transient assets already ship buyable:false, but never rely on that alone), and
 *  either not quest-gated or already unlocked. Doors are excluded purely because door_basic ships
 *  `buyable:false` — no category special-case, per spec ("no special-casing"). */
export function isPurchasable(def: AssetDef, isUnlocked: (assetId: string) => boolean): boolean {
  if (def.category === 'transient') return false;
  if (def.buyable === false) return false;
  if (def.requiresQuestUnlock && !isUnlocked(def.id)) return false;
  return true;
}

export function isAffordable(def: AssetDef, funds: number): boolean {
  return funds >= def.buyPrice;
}

export interface CatalogFilter { category?: string; search?: string; }

/** Every purchasable asset, independent of affordability (affordability governs graying-out a
 *  card, not whether it's offered at all — an item the player can't afford yet is still "in the
 *  catalog", per the Sims reference). */
export function purchasableCatalog(assets: AssetDef[], isUnlocked: (assetId: string) => boolean): AssetDef[] {
  return assets.filter((a) => isPurchasable(a, isUnlocked));
}

/** Category tabs: only categories with at least one purchasable item, in the data's own order. */
export function catalogCategories(assets: AssetsData, isUnlocked: (assetId: string) => boolean): string[] {
  const purchasable = purchasableCatalog(assets.assets, isUnlocked);
  return assets.categories.filter((c) => purchasable.some((a) => a.category === c));
}

export function filterCatalog(assets: AssetDef[], isUnlocked: (assetId: string) => boolean, filter: CatalogFilter): AssetDef[] {
  const q = (filter.search ?? '').trim().toLowerCase();
  return purchasableCatalog(assets, isUnlocked).filter((a) => {
    if (filter.category && a.category !== filter.category) return false;
    if (q && !a.name.toLowerCase().includes(q) && !a.id.toLowerCase().includes(q)) return false;
    return true;
  });
}

// ==================================================================== placement math (pure)

export const DEFAULT_PLACEMENT_SNAP = 0.25;

/** Placement snap is deliberately independent from map.gridSize (the nav/tile cell size). */
export function snapToStep(v: number, snapStep = DEFAULT_PLACEMENT_SNAP): number {
  const step = Number.isFinite(snapStep) && snapStep > 0 ? snapStep : DEFAULT_PLACEMENT_SNAP;
  return Math.round(v / step) * step;
}

export function snapPos(pos: [number, number], snapStep = DEFAULT_PLACEMENT_SNAP): [number, number] {
  return [snapToStep(pos[0], snapStep), snapToStep(pos[1], snapStep)];
}

export function normalizeRotDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** 90°-step rotate, same convention as the Map Editor's own object rotate control (§2b). */
export function rotateStep(deg: number, stepDeg = 90): number {
  return normalizeRotDeg(deg + stepDeg);
}

export interface WallSeg { from: [number, number]; to: [number, number]; }

/** Matches world.ts's WALL_T (0.12m) — the wall render/collision thickness. */
export const WALL_THICKNESS = 0.12;

/**
 * Axis-aligned bounding rect for a wall segment, thickened by WALL_THICKNESS on its perpendicular
 * axis. The Map Editor draws walls "axis-locked and snapped" (§2b) and every wall in the shipped
 * map is exactly horizontal or vertical, so this — rather than an oriented-rect test — is the
 * simplest correct check for this codebase's walls; a wall drawn off-axis (not possible through
 * the Map Editor today) would get a slightly generous (but still safe, never under-sized) rect.
 */
export function wallRect(wall: WallSeg, thickness = WALL_THICKNESS): Rect {
  const [x1, z1] = wall.from, [x2, z2] = wall.to;
  const half = thickness / 2;
  if (Math.abs(x2 - x1) >= Math.abs(z2 - z1)) {
    return { x0: Math.min(x1, x2), x1: Math.max(x1, x2), z0: Math.min(z1, z2) - half, z1: Math.max(z1, z2) + half };
  }
  return { x0: Math.min(x1, x2) - half, x1: Math.max(x1, x2) + half, z0: Math.min(z1, z2), z1: Math.max(z1, z2) };
}

export interface OtherInstance { key: string; pos: [number, number]; rotDeg: number; footprint: [number, number]; }

export interface FloorDef { id: string; polygon: [number, number][]; material?: string }

export interface WallMountPlacement { pos: [number, number]; rotDeg: number; wallIndex: number }

function pointOnAnyFloor(x: number, z: number, floors: FloorDef[]): boolean {
  return floors.some((f) => pointInPolygon(x, z, f.polygon));
}

/** B6-13 authoritative wall mount snap. Each wall's two normals are tested a short distance from
 * the segment; only normals pointing onto authored floor are candidates. The closest candidate
 * to the requested point wins, with the footprint edge flush against the rendered wall edge and
 * local facing corrected so the asset faces along that inward normal. */
export function snapWallMountedPlacement(
  requested: [number, number],
  def: Pick<AssetDef, 'footprint' | 'facingDeg' | 'wallMounted'>,
  walls: WallSeg[],
  floors: FloorDef[],
  gridSize: number,
  maxDistance = Infinity,
): WallMountPlacement | null {
  if (!def.wallMounted) return null;
  let best: (WallMountPlacement & { distance: number }) | null = null;
  walls.forEach((wall, wallIndex) => {
    const dx = wall.to[0] - wall.from[0], dz = wall.to[1] - wall.from[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return;
    const tx = dx / len, tz = dz / len;
    const rawAlong = (requested[0] - wall.from[0]) * tx + (requested[1] - wall.from[1]) * tz;
    for (const sign of [-1, 1]) {
      const nx = -tz * sign, nz = tx * sign;
      const sample = Math.max(gridSize * 0.5, WALL_THICKNESS);
      const midAlong = Math.min(len, Math.max(0, rawAlong));
      const wx = wall.from[0] + tx * midAlong, wz = wall.from[1] + tz * midAlong;
      if (!pointOnAnyFloor(wx + nx * sample, wz + nz * sample, floors)) continue;

      const facingDeg = Math.atan2(nx, nz) * 180 / Math.PI;
      const rotDeg = normalizeRotDeg(facingDeg - (def.facingDeg ?? 0));
      const atOrigin = footprintRect([0, 0], rotDeg, def.footprint);
      const halfX = (atOrigin.x1 - atOrigin.x0) / 2;
      const halfZ = (atOrigin.z1 - atOrigin.z0) / 2;
      const normalSupport = Math.abs(nx) * halfX + Math.abs(nz) * halfZ;
      const tangentSupport = Math.abs(tx) * halfX + Math.abs(tz) * halfZ;
      if (len + 1e-6 < tangentSupport * 2) continue;
      const along = Math.min(len - tangentSupport, Math.max(tangentSupport, rawAlong));
      const wallX = wall.from[0] + tx * along, wallZ = wall.from[1] + tz * along;
      const pos: [number, number] = [
        wallX + nx * (normalSupport + WALL_THICKNESS / 2),
        wallZ + nz * (normalSupport + WALL_THICKNESS / 2),
      ];
      const distance = Math.hypot(requested[0] - pos[0], requested[1] - pos[1]);
      if (distance <= maxDistance && (!best || distance < best.distance)) best = { pos, rotDeg, wallIndex, distance };
    }
  });
  const result = best as (WallMountPlacement & { distance: number }) | null;
  return result ? { pos: result.pos, rotDeg: result.rotDeg, wallIndex: result.wallIndex } : null;
}

export const DEFAULT_EDGE_SNAP_DISTANCE = 0.6;

/** Next.txt (2026-07-18): nudge a footprint flush against the nearest wall face or neighboring
 * asset edge when within `maxDistance` — the "snap to wall / other assets" option that kills
 * awkward slivers of gap. Pure and axis-independent: X and Z snap separately, and a candidate
 * only counts on an axis when the rects roughly line up on the OTHER axis (within `maxDistance`),
 * so furniture across the room never yanks the ghost. Callers re-validate the returned position
 * with isValidPlacement as usual (flush touching edges are not "overlap" — rectsOverlap is
 * strict), and wall-mounted assets keep their own snapWallMountedPlacement flow instead. */
export function snapToNeighborEdges(
  pos: [number, number],
  rotDeg: number,
  footprint: [number, number],
  walls: WallSeg[],
  others: OtherInstance[],
  opts: { maxDistance?: number; excludeKey?: string } = {},
): [number, number] {
  const max = opts.maxDistance ?? DEFAULT_EDGE_SNAP_DISTANCE;
  const rect = footprintRect(pos, rotDeg, footprint);
  const candidates: Rect[] = [
    ...walls.map((wall) => wallRect(wall)),
    ...others.filter((other) => other.key !== opts.excludeKey)
      .map((other) => footprintRect(other.pos, other.rotDeg, other.footprint)),
  ];
  let bestX: number | null = null;
  let bestZ: number | null = null;
  for (const b of candidates) {
    const nearOnZ = rect.z0 < b.z1 + max && rect.z1 > b.z0 - max;
    const nearOnX = rect.x0 < b.x1 + max && rect.x1 > b.x0 - max;
    if (nearOnZ) {
      for (const dx of [b.x0 - rect.x1, b.x1 - rect.x0]) {
        if (Math.abs(dx) <= max && (bestX === null || Math.abs(dx) < Math.abs(bestX))) bestX = dx;
      }
    }
    if (nearOnX) {
      for (const dz of [b.z0 - rect.z1, b.z1 - rect.z0]) {
        if (Math.abs(dz) <= max && (bestZ === null || Math.abs(dz) < Math.abs(bestZ))) bestZ = dz;
      }
    }
  }
  return [pos[0] + (bestX ?? 0), pos[1] + (bestZ ?? 0)];
}

/** True only when an already-authored placement is at the exact flush/inward-facing snap. */
export function isWallMountedPlacement(
  pos: [number, number], rotDeg: number,
  def: Pick<AssetDef, 'footprint' | 'facingDeg' | 'wallMounted'>,
  walls: WallSeg[], floors: FloorDef[], gridSize: number,
): boolean {
  if (!def.wallMounted) return true;
  const snapped = snapWallMountedPlacement(pos, def, walls, floors, gridSize);
  return !!snapped
    && Math.hypot(pos[0] - snapped.pos[0], pos[1] - snapped.pos[1]) < 1e-4
    && Math.abs(normalizeRotDeg(rotDeg) - normalizeRotDeg(snapped.rotDeg)) < 1e-4;
}

/**
 * True iff EVERY nav-grid cell the footprint rect covers has its center inside some floor polygon
 * — i.e. the whole footprint sits on floor, not merely its center point (ROADMAP_NEXT.md item 8:
 * "currently assets can be placed outside the apartment" — a large footprint's center can be
 * comfortably indoors while an edge/corner hangs out over no floor at all). Cell centers/size
 * mirror nav.ts's bakeNavGrid exactly (same gridSize, same `(c+0.5)*cellSize` convention), so
 * "can I place it here" and "can I walk on top of it" use the identical floor test.
 */
export function footprintOnFloor(rect: Rect, floors: FloorDef[], gridSize: number): boolean {
  const c0 = Math.floor(rect.x0 / gridSize);
  const c1 = Math.floor((rect.x1 - 1e-6) / gridSize);
  const r0 = Math.floor(rect.z0 / gridSize);
  const r1 = Math.floor((rect.z1 - 1e-6) / gridSize);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cx = (c + 0.5) * gridSize;
      const cz = (r + 0.5) * gridSize;
      if (!floors.some((f) => pointInPolygon(cx, cz, f.polygon))) return false;
    }
  }
  return true;
}

/** Designer request 2026-07-25 ("the placement is too picky, make it less strict"): the
 *  candidate footprint is shrunk by this many meters on EVERY side before the bounds / floor /
 *  wall / object-overlap tests, so near-misses and slightly-generous authored footprints stop
 *  blocking a drop. Data-driven via `tuning.buy.placementTolerance` (0 restores the old exact
 *  behavior); this constant is only the fallback when the tuning key is absent. */
export const DEFAULT_PLACEMENT_TOLERANCE = 0.1;

/** Shrinks a rect by `by` meters per side, clamped so it can never invert (a footprint smaller
 *  than 2×tolerance still keeps a tiny core rect at its center). */
export function shrinkRect(rect: Rect, by: number): Rect {
  const maxBy = Math.max(0, Math.min(rect.x1 - rect.x0, rect.z1 - rect.z0) / 2 - 1e-3);
  const s = Math.min(Math.max(0, by), maxBy);
  return { x0: rect.x0 + s, x1: rect.x1 - s, z0: rect.z0 + s, z1: rect.z1 - s };
}

/** Edge-snap escape hatch (same designer request): snapToNeighborEdges can drag the ghost INTO
 *  a third object and turn a perfectly good raw position invalid. Prefer the snapped position
 *  when it works, but fall back to the raw one when only the raw one is valid — never let the
 *  convenience snap be the thing that blocks a drop. Pure, tested. */
export function resolveSnappedPosition(
  raw: [number, number],
  snapped: [number, number],
  isValid: (pos: [number, number]) => boolean,
): [number, number] {
  if (raw[0] === snapped[0] && raw[1] === snapped[1]) return snapped;
  if (isValid(snapped)) return snapped;
  return isValid(raw) ? raw : snapped;
}

export interface PlacementCheckInput {
  pos: [number, number];
  rotDeg: number;
  footprint: [number, number];
  bounds: { w: number; h: number };
  walls: WallSeg[];
  others: OtherInstance[];
  floors: FloorDef[];
  gridSize: number;
  /** Asset definition is required for B6-13's wall-only rule; absent preserves old fixtures. */
  def?: Pick<AssetDef, 'footprint' | 'facingDeg' | 'wallMounted'>;
  /** exclude this key from the overlap check — moving/rotating an instance shouldn't collide with itself */
  excludeKey?: string;
  /** per-side footprint forgiveness in meters (see DEFAULT_PLACEMENT_TOLERANCE). Absent = 0 =
   *  the pre-2026-07-25 exact behavior, so every existing fixture/test is byte-identical. */
  tolerance?: number;
}

/** In-bounds + fully on floor + no wall overlap + no overlap with any other placed instance
 *  (§7.6: "green = in bounds + no footprint overlap with placed objects/walls; red = invalid";
 *  ROADMAP_NEXT.md item 8 extends this to require the whole footprint be on a floor, not just in
 *  the rectangular bounds). Reuses accidents.ts's footprintRect/rectsOverlap — same 90°-step
 *  width/depth swap rule as nav.ts's bakeNavGrid and facing.ts's placedHalfExtents, so "what you
 *  can walk through" and "what you can place on top of" agree exactly. */
export function isValidPlacement(input: PlacementCheckInput): boolean {
  const rect = shrinkRect(footprintRect(input.pos, input.rotDeg, input.footprint), input.tolerance ?? 0);
  if (rect.x0 < 0 || rect.z0 < 0 || rect.x1 > input.bounds.w || rect.z1 > input.bounds.h) return false;
  if (!footprintOnFloor(rect, input.floors, input.gridSize)) return false;
  if (input.def?.wallMounted && !isWallMountedPlacement(input.pos, input.rotDeg, input.def, input.walls, input.floors, input.gridSize)) return false;
  for (const w of input.walls) if (rectsOverlap(rect, wallRect(w))) return false;
  for (const o of input.others) {
    if (input.excludeKey && o.key === input.excludeKey) continue;
    if (rectsOverlap(rect, footprintRect(o.pos, o.rotDeg, o.footprint))) return false;
  }
  return true;
}

// ==================================================================== overlay (pure runtime state)

export interface PlacedLike { asset: string; pos: [number, number]; rotDeg: number; }

export interface OverlayAddition { key: string; asset: string; pos: [number, number]; rotDeg: number; surface?: SurfaceSocketRef & { y: number }; }

export type DesignerOverride =
  | { type: 'moved'; pos: [number, number]; rotDeg: number }
  | { type: 'sold' }
  /** ROADMAP_NEXT item 6: an accidents-system fire burned this object down — same "gone, no
   *  un-doing it" semantics as `sold` (hidden, excluded from effectiveInstances/nav), but kept
   *  as its own variant (rather than reusing `sold`) so it's never confused with a refunded
   *  player sale — no refund is ever given for a destroyed object. See `isRemoved`/`destroyDesigner`. */
  | { type: 'destroyed' };

export interface BuyOverlaySaveState {
  additions: OverlayAddition[];
  /** Map serialized as entries — designer object index → override. `asset` = what that object was. */
  overrides: [number, DesignerOverride & { asset?: string }][];
  seq: number;
}

/** A save points at the map's furniture by its place in the list. When the map was edited since then,
 *  each move and sale follows its object to the nearest entry of the same kind, or is forgotten. */
export function followMapEdits(overrides: BuyOverlaySaveState['overrides'], placed: readonly PlacedLike[]): BuyOverlaySaveState['overrides'] {
  const fits = (index: number, asset: string | undefined) => !asset || placed[index]?.asset === asset;
  const used = new Set(overrides.filter(([index, { asset }]) => fits(index, asset)).map(([index]) => index));
  return overrides.flatMap(([index, override]): BuyOverlaySaveState['overrides'] => {
    if (fits(index, override.asset)) return [[index, override]];
    let best = -1;
    placed.forEach((object, i) => {
      if (object.asset === override.asset && !used.has(i) && (best < 0 || Math.abs(i - index) < Math.abs(best - index))) best = i;
    });
    if (best < 0) return [];
    used.add(best);
    return [[best, override]];
  });
}

/**
 * Pure runtime overlay — no THREE dependency, headless-testable (test/buymode.test.ts). Mirrors
 * AccidentRegistry's/QuestRunner's serialize()/restore() convention (§3.3/§7.3) so a future save
 * system is a direct `JSON.stringify(overlay.serialize())` / `overlay.restore(parsed)` call; until
 * then, purchases/moves/sells are runtime-only and reset on reload, same as needs/skills/quests.
 */
export class BuyOverlay {
  private additions: OverlayAddition[] = [];
  private overrides = new Map<number, DesignerOverride>();
  private seq = 0;

  get allAdditions(): readonly OverlayAddition[] { return this.additions; }

  overrideFor(designerIndex: number): DesignerOverride | undefined { return this.overrides.get(designerIndex); }
  isSold(designerIndex: number): boolean { return this.overrides.get(designerIndex)?.type === 'sold'; }
  /** True if this designer object no longer exists in the live world — sold OR destroyed by fire
   *  (ROADMAP_NEXT item 6). Everything that treats "sold" as "gone" (effectiveInstances, the
   *  world-patching helpers below) should use this, not `isSold` — `isSold` stays strictly about
   *  the player-sale case for existing callers/tests. */
  isRemoved(designerIndex: number): boolean {
    const t = this.overrides.get(designerIndex)?.type;
    return t === 'sold' || t === 'destroyed';
  }

  addPurchase(asset: string, pos: [number, number], rotDeg: number, surface?: SurfaceSocketRef & { y: number }): OverlayAddition {
    const rec: OverlayAddition = { key: `buy#${this.seq++}`, asset, pos, rotDeg, ...(surface ? { surface: { ...surface } } : {}) };
    this.additions.push(rec);
    return rec;
  }

  removeAddition(key: string): OverlayAddition | null {
    const idx = this.additions.findIndex((a) => a.key === key);
    if (idx === -1) return null;
    return this.additions.splice(idx, 1)[0];
  }

  moveAddition(key: string, pos: [number, number], rotDeg: number, surface?: SurfaceSocketRef & { y: number }): boolean {
    const a = this.additions.find((x) => x.key === key);
    if (!a) return false;
    a.pos = pos; a.rotDeg = rotDeg;
    if (surface) a.surface = { ...surface }; else delete a.surface;
    return true;
  }

  moveDesigner(designerIndex: number, pos: [number, number], rotDeg: number) {
    this.overrides.set(designerIndex, { type: 'moved', pos, rotDeg });
  }

  /** §7.6: selling a designer-placed object is destructive (refund + removed) — there is no
   *  "un-sell". A later purchase of the same asset id from the catalog is a brand-new addition,
   *  not a restoration of the original. */
  sellDesigner(designerIndex: number) {
    this.overrides.set(designerIndex, { type: 'sold' });
  }

  /** ROADMAP_NEXT item 6: fire consumed this designer object — no refund, no "un-destroy",
   *  distinct from `sellDesigner` only in which override variant gets recorded. */
  destroyDesigner(designerIndex: number) {
    this.overrides.set(designerIndex, { type: 'destroyed' });
  }

  serialize(): BuyOverlaySaveState {
    return {
      additions: this.additions.map((a) => ({ ...a })),
      overrides: [...this.overrides.entries()].map(([k, v]) => [k, { ...v }]),
      seq: this.seq,
    };
  }

  restore(s: BuyOverlaySaveState) {
    this.additions = s.additions.map((a) => ({ ...a }));
    this.overrides = new Map(s.overrides.map(([k, v]) => [k, { ...v }]));
    this.seq = s.seq;
  }
}

/** One live instance, designer-placed or player-bought, after the overlay is applied — the
 *  common shape both nav-rebake and placement-validity/selection code work with. */
export interface EffectiveInstance {
  key: string;
  asset: string;
  pos: [number, number];
  rotDeg: number;
  footprint: [number, number];
  source: 'designer' | 'player';
  /** only set for source:'designer' — its index into map.placedObjects */
  designerIndex?: number;
  /** What it stands on, when that is not the floor. */
  surface?: SurfaceSocketRef & { y: number };
}

/** What to say when a purchase or a move walls things off; null when nothing new is out of reach. */
export function blockedWayNews(before: ReadonlyMap<string, string>, now: ReadonlyMap<string, string>): string | null {
  const names = [...new Set([...now].filter(([key]) => !before.has(key)).map(([, name]) => name.toLowerCase()))];
  if (!names.length) return null;
  const shown = names.slice(0, 2).map((name) => `the ${name}`), more = names.length - shown.length;
  return `Nobody can get to ${more ? `${shown.join(', ')} and ${more} more` : shown.join(' or ')}`;
}

/** An instance's key as the surface registry and the world's objects write it (`assetStateKey`). */
export const surfaceKeyOf = (instanceKey: string): string =>
  instanceKey.startsWith('designer#') ? `designer:${instanceKey.slice('designer#'.length)}` : `player:${instanceKey}`;

/** Designer objects (minus sold, with moved overrides applied) + player additions, resolved
 *  against `assets.json` for footprint. Used for: placement-validity's "others" list, buy-mode
 *  object selection, and (via `toPlacedList` below) the nav-rebake feed. */
export function effectiveInstances(
  designerObjects: PlacedLike[],
  overlay: BuyOverlay,
  byId: Map<string, AssetDef>,
): EffectiveInstance[] {
  const out: EffectiveInstance[] = [];
  designerObjects.forEach((p, i) => {
    if (overlay.isRemoved(i)) return; // sold OR destroyed-by-fire (ROADMAP_NEXT item 6)
    const ov = overlay.overrideFor(i);
    const def = byId.get(p.asset);
    if (!def) return;
    const pos = ov?.type === 'moved' ? ov.pos : p.pos;
    const rotDeg = ov?.type === 'moved' ? ov.rotDeg : p.rotDeg;
    out.push({ key: `designer#${i}`, asset: p.asset, pos, rotDeg, footprint: def.footprint, source: 'designer', designerIndex: i });
  });
  for (const a of overlay.allAdditions) {
    const def = byId.get(a.asset);
    if (!def) continue;
    out.push({ key: a.key, asset: a.asset, pos: a.pos, rotDeg: a.rotDeg, footprint: def.footprint, source: 'player', surface: a.surface });
  }
  return whatStandsWhere(out, byId);
}

/** The same list, in `MapData.placedObjects`'s own element shape — drops straight into
 *  `bakeNavGrid({ ...data.map, placedObjects: effective }, data.assets)` with zero nav.ts changes. */
export function effectivePlacedObjects(instances: EffectiveInstance[], includeSurface = true): PlacedLike[] {
  return instances.filter((i) => includeSurface || !i.surface).map((i) => ({ asset: i.asset, pos: i.pos, rotDeg: i.rotDeg }));
}

/** §7.6: "Transient-category instances (accidents, etc.) and door-category assets are not
 *  selectable/sellable in buy mode." Transient instances never appear in `effectiveInstances` at
 *  all (they're never in map.placedObjects, only AccidentRegistry's own separate runtime list) — this covers the
 *  door-category half of the rule, belt-and-braces against a future designer placing one via
 *  placedObjects instead of map.doors[]. */
export function isSelectableForSell(def: AssetDef): boolean {
  return def.category !== 'transient' && def.category !== 'door';
}

/** Selectable things can always be moved; these can also be turned into money. */
export function isSellable(def: AssetDef): boolean {
  return isSelectableForSell(def) && def.sellable !== false;
}

/** "Room +3": what owning it does to the Environment need. Empty when it does nothing. */
export function roomEffect(def: Pick<AssetDef, 'environmentScore'>): string {
  const score = def.environmentScore || 0;
  return score === 0 ? '' : `Room ${score > 0 ? '+' : '−'}${Math.abs(score)}`;
}

// ==================================================================== buy/sell/move flows (pure)

export type BuyFailReason = 'insufficient_funds' | 'invalid_placement';
export interface BuyResult { ok: boolean; reason?: BuyFailReason; addition?: OverlayAddition; }

/** Validates funds + placement and, if both pass, records the purchase in the overlay. Does NOT
 *  touch funds itself — funds live in QuestRunner (§7.6: "single source of truth"); the caller
 *  (BuyModeController) deducts `def.buyPrice` from `quests.funds` only after `ok` comes back true,
 *  so a failed attempt never touches the balance. */
export function attemptBuy(overlay: BuyOverlay, def: AssetDef, pos: [number, number], rotDeg: number, funds: number, valid: boolean, surface?: SurfaceSocketRef & { y: number }): BuyResult {
  // defensive: shouldn't be reachable from the catalog UI (which already filters via isPurchasable),
  // but never let a stale reference to an unbuyable/transient-category asset slip a purchase through.
  if (def.buyable === false || def.category === 'transient') return { ok: false, reason: 'invalid_placement' };
  if (funds < def.buyPrice) return { ok: false, reason: 'insufficient_funds' };
  if (!valid) return { ok: false, reason: 'invalid_placement' };
  const addition = overlay.addPurchase(def.id, pos, rotDeg, surface);
  return { ok: true, addition };
}

export interface SellResult { ok: boolean; refund: number; }

/** Refunds `def.sellPrice` and marks the instance removed (player addition → deleted outright;
 *  designer object → sold override). Caller applies the refund to `quests.funds`. */
export function attemptSell(overlay: BuyOverlay, inst: EffectiveInstance, def: AssetDef): SellResult {
  if (!isSellable(def)) return { ok: false, refund: 0 };
  if (inst.source === 'player') overlay.removeAddition(inst.key);
  else if (inst.designerIndex !== undefined) overlay.sellDesigner(inst.designerIndex);
  return { ok: true, refund: def.sellPrice };
}

/** ROADMAP_NEXT item 6: destroys an instance outright — no refund, no economy involvement (unlike
 *  attemptSell). A player addition is deleted from the overlay entirely; a designer object gets a
 *  `destroyed` override. Used by AccidentsController when an unextinguished fire consumes its base
 *  object; the caller (main.ts) still owns removing/hiding the live THREE group and rebaking nav,
 *  same division of labor as attemptSell/sellSelected. */
export function attemptDestroy(overlay: BuyOverlay, inst: EffectiveInstance): void {
  if (inst.source === 'player') overlay.removeAddition(inst.key);
  else if (inst.designerIndex !== undefined) overlay.destroyDesigner(inst.designerIndex);
}

/** Applies a validated move (player addition or designer object) to the overlay. Validity must be
 *  checked by the caller via `isValidPlacement` (excluding the instance's own key) BEFORE calling. */
export function attemptMove(overlay: BuyOverlay, inst: EffectiveInstance, pos: [number, number], rotDeg: number, valid: boolean, surface?: SurfaceSocketRef & { y: number }): boolean {
  if (!valid) return false;
  if (inst.source === 'player') return overlay.moveAddition(inst.key, pos, rotDeg, surface);
  if (inst.designerIndex !== undefined) { overlay.moveDesigner(inst.designerIndex, pos, rotDeg); return true; }
  return false;
}

// ==================================================================== icon fallback (pure)

/** Category-colored fallback tile info for the catalog card when `AssetDef.icon` is absent —
 *  "never a broken image" (§7.6). Actual DOM/CSS rendering lives in ui.ts; this just picks the
 *  color + initials so the decision is unit-testable and shared with any other icon consumer. */
const CATEGORY_TILE_COLORS: Record<string, string> = {
  seating: '#6fae5c', beds: '#8a6fd1', appliances: '#c8cdd4', plumbing: '#7ec8e3',
  surfaces: '#c9a06a', electronics: '#4a5568', decor: '#d17a9e',
};

export function iconFallbackColor(category: string): string {
  return CATEGORY_TILE_COLORS[category] ?? '#5f6f93';
}

/** First 1-2 letters of each significant word, uppercased ("Dining chair" → "DC", "Sofa" → "SO"). */
export function iconFallbackInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function clampRect(v: number, lo: number, hi: number): number { return Math.min(hi, Math.max(lo, v)); }

// ==================================================================== three.js layer

const GHOST_VALID_COLOR = 0x6fe36f;
const GHOST_INVALID_COLOR = 0xe35a5a;
export const DEFAULT_GHOST_OPACITY = 0.5;

/** Designer request 2026-07-25 follow-up: while a finger is actively dragging (catalog slide,
 *  object pickup, ghost grab), the ghost visibly HOVERS above the ground with a slight bounce —
 *  "picked up" feedback. Pure cosmetics (real-time driven, sim time is frozen in buy mode
 *  anyway), so constants not tuning fields, per §7.6's ghost-tint precedent. The bounce is
 *  |sin| — a full-wave rectified sine reads as a soft bounce rather than a float. */
export const GHOST_HOVER_BASE_M = 0.18;
export const GHOST_HOVER_BOUNCE_M = 0.07;
export const GHOST_HOVER_BOUNCE_HZ = 1.6;

/** Vertical lift above the placed height at hover time `tSeconds`. Pure, tested. */
export function ghostHoverOffset(
  tSeconds: number,
  base = GHOST_HOVER_BASE_M,
  bounce = GHOST_HOVER_BOUNCE_M,
  hz = GHOST_HOVER_BOUNCE_HZ,
): number {
  return base + bounce * Math.abs(Math.sin(tSeconds * hz * Math.PI));
}

export interface GhostAppearance {
  opacity: number;
  tint: number | null;
  depthWrite: false;
}

/** Pure validity/tuning state machine used by both model and sprite ghost materials. */
export function resolveGhostAppearance(valid: boolean, requestedOpacity?: number): GhostAppearance {
  const finite = Number.isFinite(requestedOpacity) ? requestedOpacity! : DEFAULT_GHOST_OPACITY;
  return {
    opacity: Math.min(1, Math.max(0, finite)),
    tint: valid ? null : GHOST_INVALID_COLOR,
    depthWrite: false,
  };
}

/** Pure descriptor backed by the same numeric resolvers world.ts uses for live assets. */
export function ghostTransformFor(def: AssetDef, pos: [number, number], rotDeg: number) {
  return {
    placement: resolveAssetPlacementTransform(def, pos, rotDeg),
    meshFit: resolveMeshFitTransform(def.meshFit),
  };
}

function disposeGroupLocal(g: THREE.Object3D) {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.sharedResource) {
      o.geometry.dispose();
      const m = o.material;
      (Array.isArray(m) ? m : [m]).forEach((mm) => mm.dispose());
    }
  });
}

/** Keeps the original footprint-sized stand-in as the immediate green/red validity layer. */
function tintFootprint(group: THREE.Object3D, valid: boolean, opacity: number) {
  const color = valid ? GHOST_VALID_COLOR : GHOST_INVALID_COLOR;
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if ('color' in m) (m as THREE.MeshBasicMaterial).color.setHex(color);
        m.transparent = true;
        m.opacity = opacity;
        m.depthWrite = false;
      }
    }
  });
}

function disableGhostRaycasts(group: THREE.Object3D) {
  group.traverse((o) => { o.raycast = () => {}; });
}

/** GLB clones share template materials, so clone before styling to protect placed furniture. */
function styleGhostVisual(group: THREE.Object3D, appearance: GhostAppearance) {
  group.traverse((o) => {
    o.raycast = () => {};
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite)) return;
    if (!o.userData.ghostMaterialsCloned) {
      const source = Array.isArray(o.material) ? o.material : [o.material];
      const cloned = source.map((material) => {
        const copy = material.clone();
        copy.userData.ghostOwnedMaterial = true;
        if ('color' in copy) copy.userData.ghostBaseColor = (copy as THREE.MeshBasicMaterial).color.getHex();
        return copy;
      });
      o.material = Array.isArray(o.material) ? cloned : cloned[0];
      o.userData.ghostMaterialsCloned = true;
    }
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for (const material of materials) {
      if ('color' in material) {
        const colored = material as THREE.MeshBasicMaterial;
        const base = material.userData.ghostBaseColor as number | undefined;
        colored.color.setHex(appearance.tint ?? base ?? 0xffffff);
      }
      material.transparent = true;
      material.opacity = appearance.opacity;
      material.depthWrite = appearance.depthWrite;
      material.needsUpdate = true;
    }
  });
}

function disposeGhostVisual(group: THREE.Object3D) {
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite)) return;
    if (o instanceof THREE.Mesh && !o.userData.sharedResource) o.geometry.dispose();
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for (const material of materials) {
      if (material.userData.ghostOwnedMaterial || !o.userData.sharedResource) material.dispose();
    }
  });
}

interface GhostCacheEntry {
  visual: THREE.Group;
  ready?: Promise<void>;
  appearance: GhostAppearance;
  disposed: boolean;
}

export type BuyModeSelection =
  | { kind: 'placing'; def: AssetDef; pos: [number, number]; rotDeg: number; valid: boolean; surface?: SurfaceSocketCandidate }
  | { kind: 'selected'; inst: EffectiveInstance; def: AssetDef }
  | { kind: 'moving'; inst: EffectiveInstance; def: AssetDef; pos: [number, number]; rotDeg: number; valid: boolean; surface?: SurfaceSocketCandidate }
  | null;

/**
 * Thin three.js-aware wrapper around BuyOverlay: renders purchased-instance meshes (same
 * stand-in-then-GLB-swap pipeline as furniture, via world.ts's makeStandIn/attachMesh), patches
 * designer-object overrides onto freshly-built world children, drives the placement ghost, and
 * re-parents everything across main.ts's hot-reload world rebuilds (mirrors
 * AccidentsController.reattach — buildWorld() has no notion of this runtime overlay).
 */
export class BuyModeController {
  readonly overlay = new BuyOverlay();
  private additionGroups = new Map<string, THREE.Group>();
  private ghost: THREE.Group | null = null;
  private ghostVisualId: string | null = null;
  private ghostCache = new Map<string, GhostCacheEntry>();
  private gridOverlay: THREE.GridHelper | null = null;
  /** live-drag hover state (2026-07-25 follow-up): while a finger actively drags, the ghost
   *  floats above its placed height and bounces (see ghostHoverOffset). Purely visual — the
   *  selection's pos/rot (what confirm uses) is never affected. */
  private dragHover = false;
  private hoverClock = 0;
  private ghostBaseY = 0;

  active = false;
  selection: BuyModeSelection = null;

  constructor(
    private getData: () => GameData,
    private getWorld: () => THREE.Group,
    private surfaceOccupancy?: {
      isOccupied(hostKey: string, index: number): boolean;
      claim(hostKey: string, index: number, occupantId: string): boolean;
      releaseOccupant(occupantId: string): void;
    },
  ) {}

  // -------------------------------------------------------------- mode toggle

  enter() {
    this.active = true;
    this.selection = null;
    this.ensureGridOverlay();
  }

  exit() {
    this.active = false;
    this.selection = null;
    this.dragHover = false;
    this.clearGhost();
    this.removeGridOverlay();
  }

  // ------------------------------------------------------------ live-drag hover (cosmetic)

  /** Applies the ghost's placement transform and records its resting height so the hover
   *  bounce always lifts from the CURRENT placed height (ground, wall mount, or surface). */
  private placeGhost(def: AssetDef, pos: [number, number], rotDeg: number, extraY = 0) {
    if (!this.ghost) return;
    applyAssetPlacement(this.ghost, def, pos, rotDeg);
    this.ghost.position.y += extraY;
    this.ghostBaseY = this.ghost.position.y;
    if (this.dragHover) this.ghost.position.y = this.ghostBaseY + ghostHoverOffset(this.hoverClock);
  }

  /** Finger down-and-dragging (buydrag.ts / catalog slide) ↔ finger released. */
  setGhostDragActive(active: boolean) {
    if (this.dragHover === active) return;
    this.dragHover = active;
    if (!active && this.ghost) this.ghost.position.y = this.ghostBaseY; // settle back down
  }

  /** Called from main.ts's render loop with RAW dt (cosmetic; sim time is frozen in buy mode). */
  tickGhostHover(dtSeconds: number) {
    if (!this.dragHover || !this.ghost) return;
    this.hoverClock += dtSeconds;
    this.ghost.position.y = this.ghostBaseY + ghostHoverOffset(this.hoverClock);
  }

  private ensureGridOverlay() {
    if (this.gridOverlay) return;
    const { bounds, gridSize } = this.getData().map;
    const size = Math.max(bounds.w, bounds.h);
    const divisions = Math.max(1, Math.round(size / gridSize));
    const grid = new THREE.GridHelper(size, divisions, 0x6fa0ff, 0x3a4a6a);
    grid.position.set(bounds.w / 2, 0.02, bounds.h / 2);
    // GridHelper is square (size×size) centered at origin — non-square maps just show extra
    // grid beyond the shorter dimension, which is harmless (floors/walls still bound the room).
    this.gridOverlay = grid;
    this.getWorld().add(grid);
  }

  private removeGridOverlay() {
    if (!this.gridOverlay) return;
    this.gridOverlay.parent?.remove(this.gridOverlay);
    this.gridOverlay = null;
  }

  // -------------------------------------------------------------- effective instances / nav feed

  private byId(): Map<string, AssetDef> {
    return new Map(this.getData().assets.assets.map((a) => [a.id, a]));
  }

  instances(): EffectiveInstance[] {
    return effectiveInstances(this.getData().map.placedObjects, this.overlay, this.byId());
  }

  /** Feed this into bakeNavGrid via `{ ...data.map, placedObjects: effectivePlacedObjectsList() }`. */
  effectivePlacedObjectsList(includeSurface = true): PlacedLike[] {
    return effectivePlacedObjects(this.instances(), includeSurface);
  }

  // -------------------------------------------------------------- placement validity helper

  private checkValidity(pos: [number, number], rotDeg: number, def: AssetDef, excludeKey?: string): boolean {
    const { map, tuning } = this.getData();
    const tolerance = tuning.buy?.placementTolerance ?? DEFAULT_PLACEMENT_TOLERANCE;
    return isValidPlacement({ pos, rotDeg, footprint: def.footprint, def, bounds: map.bounds, walls: map.walls, others: this.floorNeighbours(), floors: map.floors, gridSize: map.gridSize, excludeKey, tolerance });
  }

  /** What takes up floor. A thing on a table does not: its table does, and carries it along when it moves. */
  private floorNeighbours(): OtherInstance[] {
    return this.instances().filter((i) => !i.surface).map((i) => ({ key: i.key, pos: i.pos, rotDeg: i.rotDeg, footprint: i.footprint }));
  }

  // -------------------------------------------------------------- starting a purchase (ghost)

  startPlacing(def: AssetDef) {
    this.clearGhost();
    const { map } = this.getData();
    const pos: [number, number] = [clampRect(map.bounds.w / 2, 0, map.bounds.w), clampRect(map.bounds.h / 2, 0, map.bounds.h)];
    const rotDeg = 0;
    const mounted = def.wallMounted ? snapWallMountedPlacement(pos, def, map.walls, map.floors, map.gridSize) : null;
    const startPos = mounted?.pos ?? pos;
    const startRot = mounted?.rotDeg ?? rotDeg;
    const valid = this.checkValidity(startPos, startRot, def);
    this.selection = { kind: 'placing', def, pos: startPos, rotDeg: startRot, valid };
    this.buildGhost(def, startPos, startRot, valid);
  }

  /** Repositions the ghost (snapped, revalidated). Fed by BOTH ground taps and, since 2026-07-25,
   *  the live drag-follow gestures (buydrag.ts + ui.ts catalog-card drags) — the finger/tap point
   *  arrives here identically either way. */
  /** Next.txt (2026-07-18): edge snap-to-wall/assets for ordinary (non-wall-mounted) placement.
   *  Toggled from the ghost controls; persists for the session. */
  edgeSnapEnabled = true;
  toggleEdgeSnap(): boolean { this.edgeSnapEnabled = !this.edgeSnapEnabled; return this.edgeSnapEnabled; }

  moveGhostTo(worldX: number, worldZ: number) {
    if (!this.selection || this.selection.kind === 'selected') return;
    const snapStep = this.getData().map.snapStep ?? DEFAULT_PLACEMENT_SNAP;
    let pos = snapPos([worldX, worldZ], snapStep);
    let rotDeg = this.selection.rotDeg;
    const { def } = this.selection;
    const mounted = def.wallMounted
      ? snapWallMountedPlacement([worldX, worldZ], def, this.getData().map.walls, this.getData().map.floors, this.getData().map.gridSize, Math.max(this.getData().map.gridSize, 0.75))
      : null;
    if (mounted) { pos = mounted.pos; rotDeg = mounted.rotDeg; }
    const excludeKey = this.selection.kind === 'moving' ? this.selection.inst.key : undefined;
    if (!mounted && !def.wallMounted && this.edgeSnapEnabled) {
      const { map } = this.getData();
      const snapped = snapToNeighborEdges(pos, rotDeg, def.footprint, map.walls, this.floorNeighbours(), { excludeKey });
      // 2026-07-25 less-picky pass: the convenience snap must never turn a valid finger
      // position invalid — fall back to the unsnapped spot when only it validates.
      pos = resolveSnappedPosition(pos, snapped, (p) => this.checkValidity(p, rotDeg, def, excludeKey));
    }
    const valid = this.checkValidity(pos, rotDeg, def, excludeKey);
    this.selection = { ...this.selection, pos, rotDeg, valid, surface: undefined };
    if (this.ghost) { this.placeGhost(def, pos, rotDeg); this.updateGhostAppearance(valid); }
  }

  /** Pointing at a counter or table while holding something that fits on one puts it on the nearest
   *  free spot there. The floor stays available by pointing at the floor. */
  moveGhostToSurface(hostObject: THREE.Object3D, worldX: number, worldZ: number): boolean {
    if (!this.selection || this.selection.kind === 'selected' || !this.selection.def.placeableOnSurface) return false;
    const pointed = this.instanceForObject(hostObject), own = this.selection.kind === 'moving' ? this.selection.inst : undefined;
    // Pointing at the thing already standing there means its table.
    const hostInst = pointed?.surface ? this.instances().find((i) => i.key === pointed.surface!.hostKey) : pointed;
    if (!hostInst || hostInst.key === own?.key) return false;
    const hostDef = this.byId().get(hostInst.asset);
    if (!hostDef?.surfaceSockets?.length) return false;
    const host: SurfaceHost = { key: hostInst.key, pos: hostInst.pos, rotDeg: hostInst.rotDeg, sockets: hostDef.surfaceSockets };
    const socket = nearestFreeSurfaceSocket([host], [worldX, worldZ], Infinity, (key, index) =>
      !(own?.surface?.hostKey === key && own.surface.index === index)
      && (this.instances().some((i) => i.surface?.hostKey === key && i.surface.index === index)
        || this.surfaceOccupancy?.isOccupied(surfaceKeyOf(key), index) === true));
    if (!socket) return false;
    const pos: [number, number] = [socket.pos[0], socket.pos[2]];
    this.selection = { ...this.selection, pos, rotDeg: socket.rotDeg, valid: true, surface: socket };
    if (this.ghost) {
      this.placeGhost(this.selection.def, pos, socket.rotDeg, socket.pos[1]);
      this.updateGhostAppearance(true);
    }
    return true;
  }

  rotateGhost() {
    if (!this.selection || this.selection.kind === 'selected') return;
    const rotDeg = rotateStep(this.selection.rotDeg);
    const def = this.selection.def;
    if (this.selection.surface) {
      const surface = this.selection.surface;
      this.selection = { ...this.selection, rotDeg, valid: true };
      if (this.ghost) {
        this.placeGhost(def, this.selection.pos, rotDeg, surface.pos[1]);
        this.updateGhostAppearance(true);
      }
      return;
    }
    const excludeKey = this.selection.kind === 'moving' ? this.selection.inst.key : undefined;
    const valid = this.checkValidity(this.selection.pos, rotDeg, def, excludeKey);
    this.selection = { ...this.selection, rotDeg, valid };
    if (this.ghost) { this.placeGhost(def, this.selection.pos, rotDeg); this.updateGhostAppearance(valid); }
  }

  /** Confirms the pending placement (new purchase) or move. Returns the result so the caller
   *  (main.ts) can deduct funds / refresh the catalog / re-render the HUD. `funds` is read from
   *  the caller's QuestRunner and passed in — this class never touches funds directly. */
  confirm(funds: number): { kind: 'bought'; def: AssetDef; cost: number } | { kind: 'moved' } | { kind: 'failed'; reason: BuyFailReason } | null {
    if (!this.selection) return null;
    if (this.selection.kind === 'placing') {
      const { def, pos, rotDeg, valid } = this.selection;
      const result = attemptBuy(this.overlay, def, pos, rotDeg, funds, valid, this.spotOf(this.selection.surface));
      if (!result.ok) { this.clearGhost(); this.selection = null; return { kind: 'failed', reason: result.reason! }; }
      this.buildAdditionGroup(result.addition!, def);
      this.arrange();
      this.clearGhost();
      this.selection = null;
      return { kind: 'bought', def, cost: def.buyPrice };
    }
    if (this.selection.kind === 'moving') {
      const { inst, def, pos, rotDeg, valid } = this.selection;
      const surface = this.spotOf(this.selection.surface);
      const ok = this.moveInstance(inst, pos, rotDeg, valid, surface);
      this.clearGhost();
      this.selection = { kind: 'selected', inst: ok ? { ...inst, pos, rotDeg, surface } : inst, def };
      this.arrange();
      return ok ? { kind: 'moved' } : { kind: 'failed', reason: 'invalid_placement' };
    }
    return null;
  }

  private spotOf(socket: SurfaceSocketCandidate | undefined): (SurfaceSocketRef & { y: number }) | undefined {
    return socket && { hostKey: socket.hostKey, index: socket.index, y: socket.pos[1] };
  }

  /** Moves something together with whatever stands on it. */
  private moveInstance(inst: EffectiveInstance, pos: [number, number], rotDeg: number, valid: boolean, surface?: SurfaceSocketRef & { y: number }): boolean {
    const riders = this.instances().filter((other) => other.surface?.hostKey === inst.key);
    if (!attemptMove(this.overlay, inst, pos, rotDeg, valid, surface)) return false;
    for (const rider of riders) {
      const spot = carriedAlong(rider, inst, { pos, rotDeg });
      attemptMove(this.overlay, rider, spot.pos, spot.rotDeg, true, rider.surface);
    }
    return true;
  }

  /** Cancels a pending placement/move, discarding the ghost (moving reverts to the plain
   *  selection/chips state; placing clears the selection entirely). */
  cancel() {
    if (this.selection?.kind === 'moving') {
      const { inst, def } = this.selection;
      this.selection = { kind: 'selected', inst, def };
    } else {
      this.selection = null;
    }
    this.clearGhost();
  }

  // -------------------------------------------------------------- selecting a placed instance

  /** Finds the selectable effective instance (if any) behind a tapped Object3D — walks up via
   *  userData like input.ts's own tap resolution. Returns null for accidents/doors/unknown hits. */
  instanceForObject(obj: THREE.Object3D): EffectiveInstance | null {
    let o: THREE.Object3D | null = obj;
    while (o && o.userData?.assetId === undefined) o = o.parent;
    if (!o) return null;
    const placedIndex = o.userData.placedIndex as number | undefined;
    const buyKey = o.userData.buyKey as string | undefined;
    for (const inst of this.instances()) {
      if (placedIndex !== undefined && inst.designerIndex === placedIndex) return inst;
      if (buyKey !== undefined && inst.key === buyKey) return inst;
    }
    return null;
  }

  select(inst: EffectiveInstance): boolean {
    const def = this.byId().get(inst.asset);
    if (!def || !isSelectableForSell(def)) return false;
    this.clearGhost();
    this.selection = { kind: 'selected', inst, def };
    return true;
  }

  deselect() {
    this.clearGhost();
    this.selection = null;
  }

  /** "Move" chip: switches the current selection into a repositionable ghost seeded at the
   *  instance's current pos/rot. */
  beginMoveSelected() {
    if (this.selection?.kind !== 'selected') return;
    const { inst, def } = this.selection;
    const surface: SurfaceSocketCandidate | undefined = inst.surface
      && { hostKey: inst.surface.hostKey, index: inst.surface.index, pos: [inst.pos[0], inst.surface.y, inst.pos[1]], rotDeg: inst.rotDeg, distance: 0 };
    const valid = !!surface || this.checkValidity(inst.pos, inst.rotDeg, def, inst.key);
    this.selection = { kind: 'moving', inst, def, pos: inst.pos, rotDeg: inst.rotDeg, valid, surface };
    this.buildGhost(def, inst.pos, inst.rotDeg, valid);
    this.placeGhost(def, inst.pos, inst.rotDeg, surface?.pos[1]);
  }

  /** "Rotate" chip: rotates the selected instance in place immediately (no ghost/confirm step),
   *  same 90°-step convention as everywhere else. No-ops (leaves the rotation alone) if the turn
   *  would make it overlap something — the object simply doesn't spin, rather than glitching into
   *  furniture. */
  rotateSelectedInPlace(): boolean {
    if (this.selection?.kind !== 'selected') return false;
    const { inst, def } = this.selection;
    const rotDeg = rotateStep(inst.rotDeg);
    const valid = !!inst.surface || this.checkValidity(inst.pos, rotDeg, def, inst.key);
    if (!valid) return false;
    this.moveInstance(inst, inst.pos, rotDeg, true, inst.surface);
    this.selection = { kind: 'selected', inst: { ...inst, rotDeg }, def };
    this.arrange();
    return true;
  }

  /** "Sell" chip. Returns the refund (0 is a valid price), or null when it cannot be sold. Caller
   *  applies the refund to funds and refreshes the catalog. */
  sellSelected(): number | null {
    if (this.selection?.kind !== 'selected' || !isSellable(this.selection.def)) return null;
    const { inst, def } = this.selection;
    const refund = this.sellInstance(inst, def);
    this.selection = null;
    return refund;
  }

  /** F2 repo seam: removes an arbitrary effective instance through the exact player-sale overlay
   * path. The caller owns applying the returned credit and rebaking nav after a seizure batch. */
  sellInstance(inst: EffectiveInstance, def: AssetDef): number {
    const result = attemptSell(this.overlay, inst, def);
    if (!result.ok) return 0;
    if (inst.source === 'player') this.removeAdditionGroup(inst.key);
    this.arrange();
    return result.refund;
  }

  /** ROADMAP_NEXT item 6: destroys an effective instance outright (no refund, no selection state
   *  touched) — called by AccidentsController via main.ts's `destroyBase` callback when a fire
   *  finishes burning down its base object. Caller (main.ts) is still responsible for rebaking nav
   *  afterward, same as every other overlay mutation here (buy/move/sell). */
  destroyInstance(inst: EffectiveInstance) {
    attemptDestroy(this.overlay, inst);
    if (inst.source === 'player') this.removeAdditionGroup(inst.key);
    this.arrange();
  }

  // -------------------------------------------------------------- rendering

  private buildGhost(def: AssetDef, pos: [number, number], rotDeg: number, valid: boolean) {
    const ghost = new THREE.Group();
    ghost.name = `buy-ghost:${def.id}`;
    const footprint = makeStandIn(def);
    footprint.userData.buyGhostFootprint = true;
    const appearance = resolveGhostAppearance(valid, this.getData().tuning.buy?.ghostOpacity);
    tintFootprint(footprint, valid, appearance.opacity);
    disableGhostRaycasts(footprint);
    ghost.add(footprint);

    let entry = this.ghostCache.get(def.id);
    if (!entry) {
      const visual = new THREE.Group();
      visual.name = `buy-ghost-visual:${def.id}`;
      entry = { visual, appearance, disposed: false };
      this.ghostCache.set(def.id, entry);
      entry.ready = attachMesh(visual, def);
      if (entry.ready) {
        const captured = entry;
        void entry.ready.then(() => {
          if (captured.disposed) { disposeGhostVisual(captured.visual); return; }
          styleGhostVisual(captured.visual, captured.appearance);
        });
      }
    }
    entry.appearance = appearance;
    styleGhostVisual(entry.visual, appearance);
    ghost.add(entry.visual);
    this.ghostVisualId = def.id;
    disableGhostRaycasts(ghost);
    this.ghost = ghost;
    this.placeGhost(def, pos, rotDeg);
    this.getWorld().add(ghost);
  }

  private updateGhostAppearance(valid: boolean) {
    if (!this.ghost || !this.ghostVisualId) return;
    const appearance = resolveGhostAppearance(valid, this.getData().tuning.buy?.ghostOpacity);
    const footprint = this.ghost.children.find((child) => child.userData.buyGhostFootprint);
    if (footprint) tintFootprint(footprint, valid, appearance.opacity);
    const entry = this.ghostCache.get(this.ghostVisualId);
    if (entry) {
      entry.appearance = appearance;
      styleGhostVisual(entry.visual, appearance);
    }
  }

  private clearGhost() {
    if (!this.ghost) return;
    if (this.ghostVisualId) {
      const cached = this.ghostCache.get(this.ghostVisualId);
      if (cached?.visual.parent === this.ghost) this.ghost.remove(cached.visual);
    }
    this.ghost.parent?.remove(this.ghost);
    disposeGroupLocal(this.ghost);
    this.ghost = null;
    this.ghostVisualId = null;
  }

  /** Cancel and dispose pending/cached visuals before the old world graph is torn down. */
  prepareForWorldRebuild() {
    this.dragHover = false;
    this.clearGhost();
    this.selection = null;
    for (const entry of this.ghostCache.values()) {
      entry.disposed = true;
      entry.visual.parent?.remove(entry.visual);
      disposeGhostVisual(entry.visual);
    }
    this.ghostCache.clear();
  }

  private buildAdditionGroup(addition: OverlayAddition, def: AssetDef) {
    const group = makeStandIn(def);
    applyAssetPlacement(group, def, addition.pos, addition.rotDeg);
    group.userData = { ...group.userData, assetId: def.id, interactions: def.interactions, buyKey: addition.key, assetStateKey: `player:${addition.key}` };
    attachAssetLight(group, def);
    attachMesh(group, def);
    this.additionGroups.set(addition.key, group);
    this.getWorld().add(group);
  }

  private removeAdditionGroup(key: string) {
    const group = this.additionGroups.get(key);
    if (!group) return;
    group.parent?.remove(group);
    disposeGroupLocal(group);
    this.additionGroups.delete(key);
  }

  /** A sold/destroyed designer object is GONE, not merely hidden. Detaching it from the world graph
   *  (rather than `child.visible = false`) is the root-cause fix for a sold ORIGINAL asset lingering:
   *  many consumers scan `world.children` by `userData.assetId` WITHOUT checking `.visible` — input.ts
   *  raycasts it (tap/hover/contextmenu still hit an invisible mesh) and sim.ts's findSeatFor still
   *  counts it as a seat candidate. Nav + environment already drop it via effectivePlacedObjectsList.
   *  buildWorld rebuilds it fresh on the next hot-reload; reattach() detaches it again there, so a
   *  sold object never reappears. Meshes are disposed via disposeGroupLocal (shared GLB resources are
   *  guarded by userData.sharedResource; makeStandIn geometry is per-instance). */
  private removeFromWorld(world: THREE.Group, objects: THREE.Object3D[]) {
    for (const child of objects) {
      world.remove(child);
      disposeGroupLocal(child);
    }
  }

  private readonly surfaceClaims = new Set<string>();

  /** Puts every placed thing where it belongs right now: sold and burnt ones leave the world, moved
   *  ones stand in their new place, and what stands on a table is as high as that table. Runs after
   *  every change here and after every world rebuild. */
  private arrange(world = this.getWorld()): void {
    const byId = this.byId();
    const groups = new Map<string, THREE.Object3D>(this.additionGroups);
    const removed: THREE.Object3D[] = [];
    for (const child of world.children) {
      const index = child.userData?.placedIndex as number | undefined;
      if (index === undefined) continue;
      if (this.overlay.isRemoved(index)) removed.push(child); else groups.set(`designer#${index}`, child);
    }
    this.removeFromWorld(world, removed);
    for (const occupant of this.surfaceClaims) this.surfaceOccupancy?.releaseOccupant(occupant);
    this.surfaceClaims.clear();
    for (const inst of this.instances()) {
      const group = groups.get(inst.key), def = byId.get(inst.asset);
      if (!group || !def) continue;
      applyAssetPlacement(group, def, inst.pos, inst.rotDeg);
      if (!inst.surface) continue;
      group.position.y += inst.surface.y;
      const occupant = `buy:${inst.key}`;
      if (this.surfaceOccupancy?.claim(surfaceKeyOf(inst.surface.hostKey), inst.surface.index, occupant)) this.surfaceClaims.add(occupant);
    }
  }

  /** After a world rebuild, which knows nothing of purchases, moves and sales: put them back. */
  reattach(world: THREE.Group) {
    for (const group of this.additionGroups.values()) world.add(group);
    this.arrange(world);
    if (this.gridOverlay && this.active) world.add(this.gridOverlay);
    // prepareForWorldRebuild deliberately cancels pending ghosts before this reattach path.
  }

  serialize(): BuyOverlaySaveState {
    const { placedObjects } = this.getData().map, state = this.overlay.serialize();
    return { ...state, overrides: state.overrides.map(([index, override]) => [index, { ...override, asset: placedObjects[index]?.asset }]) };
  }

  /** Rebuilds both the pure overlay and every live group from a save. */
  restore(s: BuyOverlaySaveState) {
    for (const group of this.additionGroups.values()) { group.parent?.remove(group); disposeGroupLocal(group); }
    this.additionGroups.clear();
    this.overlay.restore({ ...s, overrides: followMapEdits(s.overrides, this.getData().map.placedObjects) });
    const byId = this.byId();
    for (const a of this.overlay.allAdditions) {
      const def = byId.get(a.asset);
      if (def) this.buildAdditionGroup(a, def);
    }
    this.arrange();
  }
}
