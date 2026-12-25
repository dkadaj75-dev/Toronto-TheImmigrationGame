// sim.ts — Phase 1 slice 1: the sim walks where the player taps.
// Speed and arrival radius come from tuning.json (movement.*) — design pillar: no magic numbers.
// Needs/autonomy/actions plug into this same class in the next slices.

import * as THREE from 'three';
import type { TuningData, ActionDef, GameData, AssetDef, UsePoseEntry } from './data';
import { findPath, nearestWalkable, worldToCell, cellCenter, isWalkable, reachableFrom, standCellsNear, wallBetween, type NavGrid } from './nav';
import { placeSettingFor, TABLE_REACH } from './surfaces';
import { standOf, type Stand } from './glide';
import { isInFrontHalfSpace, viewingPointFor, standSpotsFor, standingFaceDeg, usePoseFor, usePoseForEntry, type FacingInstance } from './facing';

/** THREE.Object3D → the {pos, rotDeg} shape facing.ts's pure math works with. Objects are
 *  placed with `obj.rotation.y = degToRad(placed.rotDeg)` and nothing else touches that outer
 *  rotation (world.ts), so this recovers the exact original instance rotation. */
function facingInstanceOf(obj: THREE.Object3D): FacingInstance {
  return { pos: [obj.position.x, obj.position.z], rotDeg: THREE.MathUtils.radToDeg(obj.rotation.y) };
}

/** share of a turn made per second (eased) */
const TURN_RATE = 10;

/** What the sim is doing right now. */
export interface ActiveAction {
  action: ActionDef;
  target: THREE.Object3D;
  /** where the sim actually sits/lies while performing (couch for TV, the bed itself for sleep) */
  seat: THREE.Object3D | null;
  /** ROADMAP_NEXT item 2: true when a seat-aware action found no eligible seat (none within
   *  tuning.interaction.seatSearchRadius, or the resolved seat was unreachable) — the sim sits
   *  on the ground at its walked-to spot instead of snapping onto the target object itself. */
  groundSit?: boolean;
  /** Runtime choreography override; social bed pairs use the existing lie machinery even when
   * their authored role clip does not use the conventional `lie_` prefix. */
  poseOverride?: 'sit' | 'lie' | 'use';
  /** New.txt #5: the specific authored sit/lie location this character claimed on a multi-location
   * asset (couch cushion, bed side). Absent = the asset's single usePose entry, i.e. today's
   * behaviour. Consumed by applyPose via usePoseForEntry; the occupancy claim/release lives in
   * main.ts around order/stop. */
  poseLocation?: UsePoseEntry;
}

/**
 * For a seat-aware action, find the best seat-target object to serve the action's object
 * (e.g. the couch that faces the TV) — §7.2's "sit in front of the TV" screen: candidate
 * seats are filtered to the target's front half-space (dot(seatPos − targetPos, targetFacing)
 * > 0) AND within `tuning.interaction.seatSearchRadius` of the target itself (ROADMAP_NEXT
 * item 2, default 5 — "no eligible seat" beyond this range), then the nearest to a viewing
 * point projected out along the target's facing wins among survivors.
 * This replaces the old "nearest seat regardless of side" heuristic and the TV-specific
 * RightVector exception the Unreal prototype needed (CLAUDE.md ANIMATION_PLAN Phase A) —
 * with per-asset facingDeg, any seat-aware asset gets the same treatment for free.
 * `strategy: nearest` is for things one takes along, like a book or a drink: the nearest seat wins,
 * wherever it faces and however far it is (in a big house the bookshelf has no sofa within 5 m).
 * Returns null when the home has no eligible seat within range — the caller
 * (sim.ts's orderAction) then falls back to sitting the sim on the ground (groundSit).
 */
export function findSeatFor(
  world: THREE.Group,
  data: GameData,
  target: THREE.Object3D,
  strategy: 'targetFacing' | 'nearest' = 'targetFacing',
): THREE.Object3D | null {
  const assetsById = new Map(data.assets.assets.map((a) => [a.id, a]));
  const targetDef = assetsById.get(target.userData?.assetId as string);
  if (!targetDef) return null;
  // A seat-aware action ordered ON a seat itself (Sit on the sofa/armchair): the target IS the
  // seat. Without this, the candidate loop below excludes `target` and demands other seats sit
  // in the target's OWN front half-space — usually none, so the action fell into the groundSit
  // fallback and the sim sat on the floor at the walk-up spot beside the furniture (or, worse,
  // on some other chair that happened to face it). Watch-TV-style targets (TV, fridge) are not
  // seatTarget, so their seat search is unchanged.
  if (targetDef.seatTarget) return target;
  const targetInstance = facingInstanceOf(target);
  const viewPoint = strategy === 'nearest' ? targetInstance.pos : viewingPointFor(targetInstance, targetDef, data.tuning);
  const searchRadius = data.tuning.interaction?.seatSearchRadius ?? 5;

  let best: THREE.Object3D | null = null;
  let bestDist = Infinity;
  for (const obj of world.children) {
    const assetId = obj.userData?.assetId as string | undefined;
    if (!assetId || obj === target) continue;
    const def = assetsById.get(assetId);
    if (!def?.seatTarget) continue;
    if (strategy === 'targetFacing' && !isInFrontHalfSpace([obj.position.x, obj.position.z], targetInstance, targetDef)) continue;
    const distToTarget = Math.hypot(obj.position.x - targetInstance.pos[0], obj.position.z - targetInstance.pos[1]);
    if (strategy === 'targetFacing' && distToTarget > searchRadius) continue;
    const d = Math.hypot(obj.position.x - viewPoint[0], obj.position.z - viewPoint[1]);
    if (d < bestDist) { bestDist = d; best = obj; }
  }
  return best;
}

export class SimAgent {
  private path: [number, number][] = [];
  private pathIndex = 0;
  /** Optional exact visual action point reached after the route's safe walkable cell center. */
  private actionArrival: [number, number] | null = null;
  /** action waiting for arrival at its object */
  private queued: ActiveAction | null = null;
  /** action currently being performed */
  current: ActiveAction | null = null;
  /** fired when a queued action starts (arrival at the object) */
  onActionStart: ((a: ActiveAction) => void) | null = null;
  /** fired when the current action stops for any reason. `completed` (ROADMAP_NEXT B3-4)
   *  distinguishes a NATURAL finish (primaryNeed threshold reached, or a `duration` timer running
   *  out — see stopAction's doc comment) from a CANCEL (player override, a fresh order replacing
   *  this one, a hot-reload teleport, an interrupt like bladder-failure/panic) — `false` unless the
   *  caller explicitly passes `true`. Consumers that should only fire on genuine completion
   *  (accident clearedBy despawn, waste production, garbage-can deposits/empties — anything that
   *  represents "the sim actually finished doing this") must check this flag rather than assuming
   *  every stop means done. */
  onActionStop: ((a: ActiveAction, completed: boolean) => void) | null = null;
  /** fired when walking starts/stops — drives idle↔walk animation without per-frame polling */
  onLocomotionChange: ((moving: boolean) => void) | null = null;
  /** New.txt #5 occupancy hooks (set by main.ts / the NPC controller, which own the shared
   *  OccupancyRegistry and the occupant id). onClaimSeat is asked, as a sit/lie action is queued
   *  onto a seat, which authored location this character should take — it returns that location's
   *  pose entry (and registers the claim) or undefined for the single-location/default path.
   *  onReleaseSeat frees whatever this character held; it fires on every stopAction. */
  /** undefined = legacy/single location; null = authored multi-location asset is fully occupied. */
  onClaimSeat: ((action: ActionDef, seat: THREE.Object3D, fromPos: [number, number]) => UsePoseEntry | null | undefined) | null = null;
  onReleaseSeat: (() => void) | null = null;
  /** Put on a seat, in a bed or a shower, or back on their feet, in one step from `from`. Null = moved
   *  somewhere else altogether. */
  onSettle: ((from: Stand | null, sittingDown?: boolean) => void) | null = null;
  /** true once the rigged GLB is attached: real clips replace the transform-pose hacks */
  hasRig = false;
  private wasMoving = false;
  /** yaw a standing person is turning towards after arriving (radians) */
  private turnTo: number | null = null;

  constructor(
    public readonly object: THREE.Group,
    private grid: NavGrid,
    private tuning: TuningData,
    /** id → AssetDef lookup for perch (sit/lie) pose resolution (usePoseFor) — a plain test
     *  double with no userData.assetId simply misses this map and gets the pre-usePose
     *  fallback (see applyPose), so omitting this param is still safe. */
    private assetsById: Map<string, AssetDef> = new Map(),
  ) {}

  /** Called on data hot-reload so speed/radius/asset-def tweaks apply live. */
  retune(tuning: TuningData, grid: NavGrid, assetsById?: Map<string, AssetDef>) {
    this.tuning = tuning;
    this.grid = grid;
    if (assetsById) this.assetsById = assetsById;
  }

  /** Route to a world position. Cancels any action. Returns false if no path exists. */
  /** Everybody else's spots, so people do not stand inside each other (set by the stage). */
  isSpotTaken?: (x: number, z: number) => boolean;

  goTo(x: number, z: number): boolean {
    this.stopAction();
    this.queued = null;
    this.actionArrival = null;
    return this.route(x, z);
  }

  /**
   * Walk to an object, then perform an action on it. For seat-aware actions pass the
   * resolved seat (findSeatFor) — the sim walks to the seat's reachable front use spot,
   * then snaps onto its authored perch and faces the target. Unreachable seat falls back
   * to sitting at the target. Returns false only
   * if neither is reachable.
   *
   * `targetDef` (optional, §7.2): when supplied, the sim walks to the best free spot around the
   * asset (standSpotsFor: its front first, then further along, the sides, the back; never across a
   * wall) rather than beelining to its center. Omitting it (e.g. tests with no asset data) falls
   * back to the old pivot heuristic. Seats use the same approach calculation when their AssetDef is available:
   * their pivot is normally inside a nav-blocked furniture footprint, and an arbitrary
   * `nearestWalkable` cell can be behind the seat or in a disconnected pocket. The FINAL
   * sit/lie position still snaps onto the seat/target itself (applyPose, below), so the
   * approach point affects walking only, never the authored perch transform.
   *
   * `seatAware` (optional, ROADMAP_NEXT item 2): pass the action's own `seatAware` flag (NOT
   * just "was a seat resolved") so that BOTH "no eligible seat found" (`seat` is null) AND
   * "a seat was found but is unreachable" (falls through to the target-front branch below)
   * are treated the same way — the queued action is flagged `groundSit`, and the sim sits on
   * the floor at wherever it walked to instead of snapping onto the target object itself
   * (which, for something like a TV, made no sense — see sim.ts's applyPose doc comment).
   * Actions that aren't seat-aware at all (seatAware omitted/false) never set groundSit; they
   * keep whatever pose their own `action.animation` implies, unchanged.
   */
  orderAction(action: ActionDef, target: THREE.Object3D, seat: THREE.Object3D | null = null, targetDef?: AssetDef, seatAware = false, poseOverride?: 'sit' | 'lie' | 'use', poseLocation?: UsePoseEntry): boolean {
    this.stopAction();
    const routeToPivot = (obj: THREE.Object3D): boolean => {
      const stand = nearestWalkable(this.grid, worldToCell(this.grid, obj.position.x, obj.position.z));
      if (!stand) return false;
      const [sx, sz] = cellCenter(this.grid, stand);
      return this.route(sx, sz);
    };
    const routeToTargetFront = (obj: THREE.Object3D, def: AssetDef): boolean => {
      const instance = facingInstanceOf(obj);
      const { grid } = this;
      const reached = reachableFrom(grid, [this.object.position.x, this.object.position.z]);
      const back = action.standBack ?? 0;
      const usual = standSpotsFor(instance, def, this.tuning);
      const spots = back > 0 ? [...standSpotsFor(instance, def, this.tuning, back), ...usual] : usual;
      const close = back < 0 ? standSpotsFor(instance, def, this.tuning, back) : null; // walk up as usual, then step in
      const open = [...spots.entries()].filter(([, { pos }]) => {
        const cell = worldToCell(grid, pos[0], pos[1]);
        return isWalkable(grid, cell) && reached[cell.row * grid.cols + cell.col] && !wallBetween(grid, pos, instance.pos);
      });
      const free = open.filter(([, { pos }]) => !this.isSpotTaken?.(pos[0], pos[1]));
      for (const [i, { pos }] of free.length ? free : open) {
        // Walk through the safe cell centre, then act from the exact spot in front of the asset.
        const [sx, sz] = cellCenter(grid, worldToCell(grid, pos[0], pos[1]));
        if (this.route(sx, sz, close?.[i]?.pos ?? pos)) return true;
      }
      for (const [x, z] of standCellsNear(grid, instance.pos)) {
        const cell = worldToCell(grid, x, z);
        if (reached[cell.row * grid.cols + cell.col] && this.route(x, z)) return true;
      }
      return routeToPivot(obj); // enclosed on this side of the wall: old heuristic still gets close
    };
    const routeBesideSim = (obj: THREE.Object3D): boolean => {
      // Across the counter from someone at work (game/crowd.ts), instead of climbing behind it.
      const across = obj.userData.talkFrom as [number, number] | undefined;
      if (across && this.route(across[0], across[1])) return true;
      const occupied = worldToCell(this.grid, obj.position.x, obj.position.z);
      const candidates: { pos: [number, number]; distance: number }[] = [];
      for (let rowOffset = -1; rowOffset <= 1; rowOffset++) {
        for (let colOffset = -1; colOffset <= 1; colOffset++) {
          if (rowOffset === 0 && colOffset === 0) continue;
          const cell = { col: occupied.col + colOffset, row: occupied.row + rowOffset };
          if (!isWalkable(this.grid, cell)) continue;
          const pos = cellCenter(this.grid, cell);
          candidates.push({ pos, distance: Math.hypot(pos[0] - this.object.position.x, pos[1] - this.object.position.z) });
        }
      }
      candidates.sort((a, b) => a.distance - b.distance);
      for (const candidate of candidates) if (this.route(candidate.pos[0], candidate.pos[1])) return true;
      return routeToPivot(obj);
    };
    if (seat) {
      const seatDef = this.assetsById.get(seat.userData?.assetId as string);
      const reachedSeat = seatDef ? routeToTargetFront(seat, seatDef) : routeToPivot(seat);
      if (reachedSeat) {
        const claimed = poseLocation ?? this.onClaimSeat?.(action, seat, [this.object.position.x, this.object.position.z]);
        if (claimed !== null) {
          this.queued = { action, target, seat, poseOverride, poseLocation: claimed ?? undefined };
          return true;
        }
        if (seat === target) { this.halt(); return false; } // somebody sits there already
      }
    }
    const reachedTarget = target.userData?.npcId !== undefined
      ? routeBesideSim(target)
      : targetDef ? routeToTargetFront(target, targetDef) : routeToPivot(target);
    if (reachedTarget) {
      this.queued = { action, target, seat: null, groundSit: seatAware, poseOverride, poseLocation };
      return true;
    }
    return false;
  }

  /** Could the sim walk up to this, with the furniture as it stands? Same rules as an order. */
  canReach(target: THREE.Object3D, def: AssetDef): boolean {
    const { grid } = this, instance = facingInstanceOf(target);
    const reached = reachableFrom(grid, [this.object.position.x, this.object.position.z]);
    const inReach = (pos: [number, number]): boolean => {
      const cell = worldToCell(grid, pos[0], pos[1]);
      return isWalkable(grid, cell) && reached[cell.row * grid.cols + cell.col] === 1;
    };
    return standSpotsFor(instance, def, this.tuning).some(({ pos }) => inReach(pos) && !wallBetween(grid, pos, instance.pos))
      || standCellsNear(grid, instance.pos).some(inReach);
  }

  /** Stop the current action (auto-stop, player override, hot-reload, an interrupt like bladder
   *  failure/panic). `completed` (ROADMAP_NEXT B3-4, default false) should be passed `true` ONLY
   *  by the two call sites that represent the sim genuinely finishing the action on its own terms:
   *  main.ts's primaryNeed-threshold auto-stop, and its `duration` timer running out. Every other
   *  caller (goTo, orderAction's own override-stop, teleportTo, hud.onCancelAction, the bladder-
   *  failure/panic interrupts) leaves it at the default `false` — a cancel, not a completion. */
  stopAction(completed = false) {
    if (this.current || this.queued) this.onReleaseSeat?.(); // New.txt #5: free any claimed seat location
    if (this.current) {
      const a = this.current;
      this.current = null;
      this.restorePose();
      this.onActionStop?.(a, completed);
    } else if (this.queued) {
      // A queued social order pauses the visitor before the player reaches them. Surface an
      // override/cancel through the same completed=false callback so that engagement can unwind.
      const a = this.queued;
      this.queued = null;
      this.actionArrival = null;
      this.onActionStop?.(a, false);
    }
  }

  /** Stop locomotion without manufacturing another action callback. Used after an interrupted
   * queued two-Sim action so both agents are genuinely idle, not still walking to a cancelled use. */
  halt(): void {
    this.path = [];
    this.pathIndex = 0;
    this.actionArrival = null;
    if (this.wasMoving) {
      this.wasMoving = false;
      this.onLocomotionChange?.(false);
    }
  }

  /** Hard relocation (map switch): clears path, queued & current action, sets position/facing. */
  teleportTo(x: number, z: number, facingDeg = 0) {
    this.stopAction();
    this.queued = null;
    this.path = [];
    this.pathIndex = 0;
    this.actionArrival = null;
    this.turnTo = null;
    this.object.position.set(x, 0, z);
    this.object.rotation.set(0, (facingDeg * Math.PI) / 180, 0);
    this.onSettle?.(null);
  }

  // --- stand-in poses (replaced by real animation clips when the rigged GLB lands) ---
  private savedPose: { pos: THREE.Vector3; rotX: number } | null = null;
  private groundLieRotX: number | null = null;

  /** B6-14/B6-15 event pose: lie at the current world spot without manufacturing an ActionDef. */
  setGroundLie(active: boolean): void {
    if (active) {
      if (this.groundLieRotX === null) this.groundLieRotX = this.object.rotation.x;
      this.object.position.y = 0;
      if (!this.hasRig) this.object.rotation.x = -Math.PI / 2;
    } else if (this.groundLieRotX !== null) {
      this.object.position.y = 0;
      this.object.rotation.x = this.groundLieRotX;
      this.groundLieRotX = null;
    }
  }

  /**
   * Snap onto the seat/target for sit/lie actions (roadmap item 1 fix, PROJECT_CONTEXT.md §7.8):
   * category is derived from `action.animation`'s "sit_"/"lie_" prefix (interactions.json's
   * actual values — "sit_idle", "sit_eat", "lie_sleep" — never matched the old EXACT 'sit'/'lie'
   * comparison, so this never fired for any shipped action; that silent no-op, not pivot math,
   * was the actual root cause of "sits/lies completely outside the furniture": the sim was left
   * standing at its walk-up approach point, useSpotFor's point OUTSIDE the footprint edge).
   * `perch` also now defaults to `a.target` (not just seat-aware actions' resolved seat) — a
   * plain "Sit" on an armchair has no separate seat object, the armchair itself IS the seat.
   * Stand actions (prefix neither "sit" nor "lie", e.g. "stand_use") keep their walked-to spot and
   * turn to the thing they use, UNLESS the asset defines `usePose.use` (ROADMAP_NEXT B2-3, e.g. the
   * shower — "stand INSIDE it"): see the `use` branch below.
   */
  private applyPose(a: ActiveAction, safeGroundPose?: THREE.Vector3) {
    const saveGroundPose = () => ({
      pos: safeGroundPose?.clone() ?? this.object.position.clone(),
      rotX: this.object.rotation.x,
    });
    if (a.groundSit) {
      // ROADMAP_NEXT item 2: no eligible seat in range — sit right where the sim already
      // walked to (useSpotFor's in-front-of-the-target spot) instead of snapping onto the
      // target object itself (which, e.g. for a TV, made no geometric sense). Animation state
      // is resolved separately by the caller (main.ts) to 'sit_ground', not action.animation.
      this.savedPose = saveGroundPose();
      this.object.position.y = 0;
      return;
    }
    const anim = a.action.animation.toLowerCase();
    const pose: 'sit' | 'lie' | 'use' | null = a.poseOverride
      ?? a.action.pose
      ?? (anim.startsWith('lie') ? 'lie' : anim.startsWith('sit') ? 'sit' : null);
    const perch = a.seat ?? a.target;
    const def = this.assetsById.get(perch.userData?.assetId as string);

    if (!pose || pose === 'use') {
      // Standing action: keep the approach spot and turn to the asset, unless it authors an
      // explicit `use` perch (B2-3). People arrange themselves (socialstage.ts).
      if (!def?.usePose?.use) {
        const { x, z } = this.object.position;
        const dx = perch.position.x - x, dz = perch.position.z - z;
        if (perch.userData?.npcId !== undefined || Math.hypot(dx, dz) < 0.05) return;
        if (def) this.turnTo = THREE.MathUtils.degToRad(standingFaceDeg([x, z], facingInstanceOf(perch), def));
        else if (Math.hypot(dx, dz) > 1e-3) this.turnTo = Math.atan2(dx, dz);
        return;
      }
      this.savedPose = saveGroundPose();
      const { pos, y, facingDeg } = usePoseFor('use', facingInstanceOf(perch), def, this.tuning);
      this.object.position.x = pos[0];
      this.object.position.z = pos[1];
      this.object.position.y = y;
      this.object.rotation.y = THREE.MathUtils.degToRad(facingDeg); // may be overridden right after by "face the target" (update())
      return;
    }

    this.savedPose = saveGroundPose();

    if (def) {
      // New.txt #5: a claimed multi-location entry overrides the asset's single usePose[pose].
      const { pos, y, facingDeg } = a.poseLocation
        ? usePoseForEntry(pose, a.poseLocation, facingInstanceOf(perch), def, this.tuning)
        : usePoseFor(pose, facingInstanceOf(perch), def, this.tuning);
      this.object.position.x = pos[0];
      this.object.position.z = pos[1];
      this.object.position.y = y;
      this.object.rotation.y = THREE.MathUtils.degToRad(facingDeg); // may be overridden right after by "face the target" (update())
    } else {
      // no AssetDef on record (e.g. a bare test double) — old fallback: snap onto the perch's
      // raw position at the tuning height, no rotation override.
      const c = this.tuning.character;
      this.object.position.x = perch.position.x;
      this.object.position.z = perch.position.z;
      this.object.position.y = pose === 'sit' ? (c?.sitHeight ?? 0.25) : (c?.lieHeight ?? 0.55);
    }
    // capsule stand-in tips over to "lie"; a rigged lie clip is already horizontal
    if (pose === 'lie' && !this.hasRig) this.object.rotation.x = -Math.PI / 2;
  }

  private restorePose() {
    if (!this.savedPose) return;
    const from = standOf(this.object);
    this.object.position.copy(this.savedPose.pos); // back to the stand cell beside the seat
    this.object.rotation.x = this.savedPose.rotX;
    this.savedPose = null;
    this.onSettle?.(from, false);
  }

  private route(x: number, z: number, actionArrival: [number, number] | null = null): boolean {
    const p = this.object.position;
    const path = findPath(this.grid, [p.x, p.z], [x, z]);
    if (!path) return false;
    this.path = path;
    this.pathIndex = 0;
    this.actionArrival = actionArrival;
    return true;
  }

  /** Turns on the spot towards a point. */
  /** Where they look, or will once they have finished turning (radians about y). */
  get heading(): number { return this.turnTo ?? this.object.rotation.y; }

  /** At a table one looks straight ahead, not at its middle. */
  private sitsAt(target: THREE.Object3D): boolean {
    const def = this.assetsById.get(target.userData.assetId as string);
    return !!def && placeSettingFor(
      { pos: [this.object.position.x, this.object.position.z], facingDeg: THREE.MathUtils.radToDeg(this.object.rotation.y) },
      { pos: [target.position.x, target.position.z], rotDeg: THREE.MathUtils.radToDeg(target.rotation.y), footprint: def.footprint }, TABLE_REACH,
    ) !== null;
  }

  faceToward(x: number, z: number): void {
    const dx = x - this.object.position.x, dz = z - this.object.position.z;
    if (Math.hypot(dx, dz) > 1e-3) this.turnTo = Math.atan2(dx, dz);
  }

  /** Skips the walk: people who were there before the player came in. */
  arriveNow(): void {
    const end = this.path[this.path.length - 1];
    if (!end) return;
    this.object.position.set(end[0], this.object.position.y, end[1]);
    this.path = [end]; // the next update arrives, and starts what they came for
    this.pathIndex = 0;
  }

  /** Where they are, or where they are walking to. */
  get spot(): [number, number] {
    const end = this.isMoving ? this.path[this.path.length - 1] : null;
    return end ? [end[0], end[1]] : [this.object.position.x, this.object.position.z];
  }

  /** The things they are using or walking up to use: the target and the seat. */
  get engagedWith(): THREE.Object3D[] {
    const active = this.current ?? this.queued;
    return active ? [active.target, ...(active.seat ? [active.seat] : [])] : [];
  }

  get isMoving(): boolean {
    return this.pathIndex < this.path.length;
  }

  /** Current position + remaining unvisited waypoints — the "current nav path" systems like
   *  game/doors.ts's crossing test need to know what the sim is about to walk through. Empty
   *  while not moving (nothing planned to cross anything). */
  getPathPoints(): [number, number][] {
    if (!this.isMoving) return [];
    return [[this.object.position.x, this.object.position.z], ...this.path.slice(this.pathIndex)];
  }

  /** Moving, en route to an action, or performing one — autonomy stays out of the way. */
  get isBusy(): boolean {
    return this.isMoving || this.queued !== null || this.current !== null;
  }

  /** B7-6: the id of whatever action the sim is currently performing OR walking toward (queued),
   *  or null when idle. Lets main.ts avoid re-issuing an auto-departure while one is already
   *  in-flight (the leave_for_work walk hasn't reached the door yet, so `current` is still null). */
  get pendingActionId(): string | null {
    return this.current?.action.id ?? this.queued?.action.id ?? null;
  }

  update(dt: number) {
    if (this.isMoving !== this.wasMoving) {
      this.wasMoving = this.isMoving;
      this.onLocomotionChange?.(this.isMoving);
    }
    if (this.isMoving) this.turnTo = null;
    else if (this.turnTo !== null) {
      this.object.rotation.y = lerpAngle(this.object.rotation.y, this.turnTo, Math.min(1, dt * TURN_RATE));
      if (Math.abs(Math.sin((this.turnTo - this.object.rotation.y) / 2)) < 1e-3) this.turnTo = null;
    }
    if (!this.isMoving) return;
    const speed = this.tuning.movement.walkSpeed;
    const arrive = this.tuning.movement.arrivalRadius;
    const p = this.object.position;
    let budget = speed * dt;

    while (budget > 0 && this.pathIndex < this.path.length) {
      const [tx, tz] = this.path[this.pathIndex];
      const dx = tx - p.x, dz = tz - p.z;
      const dist = Math.hypot(dx, dz);
      const isLast = this.pathIndex === this.path.length - 1;

      if (dist <= (isLast ? Math.max(arrive, 1e-3) : 1e-3)) {
        // B10-8: every route endpoint is a known-walkable cell center. Action approaches must
        // reach it exactly before applyPose captures savedPose; stopping merely within the
        // arrival radius can leave that saved stand position inside adjacent furniture, making
        // the next route start from a blocked/possibly disconnected cell after pose restoration.
        if (isLast) { p.x = tx; p.z = tz; }
        this.pathIndex++;
        continue;
      }

      // face the direction of travel (nose cone points +Z in the stand-in)
      this.object.rotation.y = lerpAngle(this.object.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * TURN_RATE));

      const step = Math.min(budget, dist);
      p.x += (dx / dist) * step;
      p.z += (dz / dist) * step;
      budget -= step;
    }

    // arrived → start the queued action, facing its object
    if (!this.isMoving && this.queued) {
      const a = this.queued;
      this.queued = null;
      this.current = a;
      // B10-12: B10-8's route endpoint remains the safe pose used for later restoration, while
      // the live action returns to useSpotFor's precise footprint-edge point. Generic standing
      // actions keep that precise position; sit/lie/authored-use poses replace it visually.
      const safeGroundPose = this.actionArrival ? p.clone() : undefined, from = standOf(this.object);
      if (this.actionArrival) {
        p.x = this.actionArrival[0];
        p.z = this.actionArrival[1];
      }
      this.actionArrival = null;
      this.applyPose(a, safeGroundPose); // sit on the couch / lie on the bed first…
      const perch = a.seat ?? a.target;
      // A direct Sit has target === perch. Its authored usePose already owns the final facing;
      // with a non-zero offset, turning back toward the same object's pivot both disagreed with
      // the Asset Editor preview and could swing an animated rig visibly off the cushion. Only
      // target→different-seat actions (Watch TV), plus the no-seat ground fallback, need this
      // post-pose target-facing override.
      if (a.action.faceTarget !== false && (a.groundSit || (a.target !== perch && !this.sitsAt(a.target)))) {
        const dx = a.target.position.x - p.x, dz = a.target.position.z - p.z;
        if (Math.hypot(dx, dz) > 1e-3) this.object.rotation.y = Math.atan2(dx, dz);
      }
      if (this.savedPose) this.onSettle?.(from);
      this.onActionStart?.(a);
    }
    // Say at once that the walk is over: a step later it would overwrite what they do by then.
    if (!this.isMoving && this.wasMoving) {
      this.wasMoving = false;
      this.onLocomotionChange?.(false);
    }
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Sims-style click cue: a ring that pulses at the tapped spot, then fades. */
export class ClickCue {
  readonly object: THREE.Mesh;
  private life = 0;

  constructor() {
    const geo = new THREE.RingGeometry(0.18, 0.28, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0x6fe36f, transparent: true, opacity: 0, depthWrite: false });
    this.object = new THREE.Mesh(geo, mat);
    this.object.position.y = 0.02;
    this.object.visible = false;
  }

  showAt(x: number, z: number) {
    this.object.position.x = x;
    this.object.position.z = z;
    this.object.visible = true;
    this.life = 0.8;
  }

  update(dt: number) {
    if (!this.object.visible) return;
    this.life -= dt;
    if (this.life <= 0) { this.object.visible = false; return; }
    const t = this.life / 0.8;
    const s = 1 + (1 - t) * 0.8;
    this.object.scale.setScalar(s);
    (this.object.material as THREE.MeshBasicMaterial).opacity = t;
  }
}
