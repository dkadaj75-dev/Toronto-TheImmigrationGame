// itemflow.ts — everything the sim carries, eats, drops, washes or puts away.
//
// Owns the food registry, the thing in the sim's hands, surface-socket claims, spawned products (a
// finished "cook" leaves a meal, which starts "eat"), detours to a required asset (fridge before
// stove) and transfers (dirty dishes → sink, empty bottle → bin). One rule holds it together: once
// picked up, an item stays in the hands until it reaches its destination; it is only put down when
// somebody changes their mind. World changes still happen on completion only.

import * as THREE from 'three';
import type { ActionDef, AssetDef } from './data';
import type { Runtime } from './runtime';
import { findSeatFor, type ActiveAction, type SimAgent } from './sim';
import type { SimStats } from './stats';
import type { AccidentsController } from './accidents';
import { wasteItemCount, type GarbageController } from './garbage';
import type { OccupancyRegistry } from './occupancy';
import { FoodRegistry, foodAssetForActionEvent, firstLegSeatAware, actionAfterSourceFetch, cookedMealHungerGain, resolveFoodConfig } from './food';
import { nearestFreeSurfaceSocket, placeSettingFor, retainedSurfaceSocket, surfaceOccupantId, surfaceSocketWorld, type SurfaceHost, type SurfaceSocketRef } from './surfaces';
import { usePoseFor } from './facing';
import { carriesSpawnedProduct, nearestRequiredAsset, resolvedFollowUpActionId, transferAssetIds, type RequiredAssetMatch, type SpawnedAssetRule } from './actionchain';
import { CarriedPropController } from './actionprops';
import { CarryPose, DEFAULT_CARRY_TUNING } from './carrypose';
import { contactOf, type Contact } from './gestures';
import { SetOut } from './setout';
import { transientContainerSpace } from './containers';
import { isActionAvailable } from './quests';
import { isRefusedByMood } from './happiness';
import { canAffordActionCost } from './actioncost';

export interface ItemFlowDeps {
  sim: THREE.Group;
  agent: SimAgent;
  stats: SimStats;
  accidents: AccidentsController;
  garbage: GarbageController;
  occupancy: OccupancyRegistry;
  surfaceOccupancy: OccupancyRegistry;
  funds(): number;
  notify(eventId: string, title: string, body?: string): void;
}

export type ItemFlow = ReturnType<typeof createItemFlow>;

export function createItemFlow(rt: Runtime, deps: ItemFlowDeps) {
  const { sim, agent, stats, accidents, garbage, occupancy, surfaceOccupancy, notify } = deps;

  const food = new FoodRegistry();
  const carry = new CarryPose(sim);
  const carriedProps = new CarriedPropController({
    sim,
    getWorld: () => rt.world,
    assetById: rt.asset,
    transients: accidents,
    nowSeconds: () => rt.simClockSeconds,
    holdInFront: (group, def) => holdInFront(group, def),
    letGo: (group) => carry.release(group),
    putDown: (key) => settle(key),
  });
  const setOut = new SetOut(() => rt.world, rt.asset);
  const holdInFront = (group: THREE.Object3D, def: AssetDef | undefined) => carry.hold(group, {
    ...DEFAULT_CARRY_TUNING, ...rt.data.tuning.carry, width: Math.min(...(def?.footprint ?? [0.2, 0.2])),
  });
  const simPos = (): [number, number] => [sim.position.x, sim.position.z];
  const worldPos = (object: THREE.Object3D): [number, number] => {
    const pos = object.getWorldPosition(new THREE.Vector3());
    return [pos.x, pos.z];
  };
  const actionById = (id: string | undefined) => rt.data.interactions.actions.find((action) => action.id === id);

  // --- putting things down -----------------------------------------------------------------------
  /** A claimed surface socket. `spot` = the exact place, when it is somebody's place at the table. */
  type SurfacePlace = SurfaceSocketRef & { spot?: { pos: [number, number, number]; rotDeg: number } };
  const onSurface = new Map<string, SurfacePlace>();
  const surfaceHosts = (): (SurfaceHost & { footprint: [number, number] })[] => rt.world.children.flatMap((object) => {
    if (!object.visible) return [];
    const def = rt.assetOf(object);
    if (!def?.surfaceSockets?.length) return [];
    const key = (object.userData.assetStateKey as string | undefined)
      ?? (object.userData.buyKey ? `player:${object.userData.buyKey}` : `object:${object.uuid}`);
    return [{ key, pos: [object.position.x, object.position.z] as [number, number], rotDeg: THREE.MathUtils.radToDeg(object.rotation.y), sockets: def.surfaceSockets, footprint: def.footprint }];
  });
  const releaseSurface = (key: string) => {
    const ref = onSurface.get(key);
    if (ref && surfaceOccupancy.occupantAt(ref.hostKey, ref.index) === surfaceOccupantId('transient', key)) {
      surfaceOccupancy.release(ref.hostKey, ref.index);
    }
    onSurface.delete(key);
  };
  const seatSearchRadius = () => rt.data.tuning.interaction?.seatSearchRadius ?? 5;

  /** Puts an item down where a person would: the surface it came from, the nearest free one, or the
   *  floor. */
  const settle = (key: string, prefer?: SurfacePlace | null) => {
    const group = accidents.groupFor(key);
    if (!group) return;
    carry.release(group);
    if (group.parent !== rt.world) rt.world.attach(group);
    const hosts = surfaceHosts();
    const occupant = surfaceOccupantId('transient', key);
    const spot = retainedSurfaceSocket(hosts, onSurface.get(key), occupant, (hostKey, index) => surfaceOccupancy.occupantAt(hostKey, index))
      ?? (prefer && surfaceOccupancy.isFree(prefer.hostKey, prefer.index)
        ? retainedSurfaceSocket(hosts, prefer, occupant, () => occupant) : null)
      ?? nearestFreeSurfaceSocket(hosts, simPos(), rt.data.tuning.surfacePlacement?.radiusMeters ?? 3, (hostKey, index) => !surfaceOccupancy.isFree(hostKey, index));
    const held = onSurface.get(key);
    if (spot && ((held?.hostKey === spot.hostKey && held.index === spot.index) || surfaceOccupancy.claim(spot.hostKey, spot.index, occupant))) {
      if (held && (held.hostKey !== spot.hostKey || held.index !== spot.index)) releaseSurface(key);
      const exact = [held, prefer].find((place) => place?.hostKey === spot.hostKey && place.index === spot.index)?.spot;
      onSurface.set(key, { hostKey: spot.hostKey, index: spot.index, spot: exact });
      accidents.setTransientElevatedPlacement(key, exact?.pos ?? spot.pos, exact?.rotDeg ?? spot.rotDeg, true);
    } else {
      releaseSurface(key);
      accidents.setTransientPlacement(key, simPos(), true);
    }
    const item = food.all.find((entry) => entry.key === key);
    if (item) item.pos = [group.position.x, group.position.z];
  };

  /** Stops eating or carrying the current food. What is left of it stays edible, and starts to age. */
  const dropActiveFood = (progress = 0) => {
    const interrupted = food.interruptActiveWithProgress(simPos(), rt.hourNow(), progress);
    if (!interrupted) return;
    if (interrupted.consumedGain > 0) stats.refillNeed('hunger', (stats.needs.get('hunger') ?? 0) + interrupted.consumedGain);
    settle(interrupted.item.key);
  };
  /** Removes an item for good: washed, binned or eaten. */
  const useUp = (key: string) => {
    carriedProps.releaseBinding(key);
    const group = accidents.groupFor(key);
    if (group) carry.release(group);
    food.discard(key);
    releaseSurface(key);
    accidents.despawnTransient(key);
  };

  // --- stops on the way --------------------------------------------------------------------------
  // "Fridge before stove" and "drop it in the bin" are short timed actions of their own, so the sim
  // visibly stops, turns to the thing and uses it. They never appear in a menu.
  const LEG_ID = '__leg';
  let pendingLeg: { actionId: string; then: () => void } | null = null;
  const stopAt = (object: THREE.Object3D, actionId: string, name: string, then: () => void): boolean => {
    const leg: ActionDef = {
      id: LEG_ID, name, animation: 'pickup', autonomyEligible: false, primaryNeed: null, needGains: {}, skillGains: {},
      duration: { baseSeconds: rt.data.tuning.interaction?.fetchSeconds ?? 0.8 },
    };
    if (!agent.orderAction(leg, object, null, rt.assetOf(object))) return false;
    pendingLeg = { actionId, then };
    return true;
  };

  const liveAssets = (exclude?: THREE.Object3D) => {
    const found: { assetId: string; pos: [number, number]; value: THREE.Object3D }[] = [];
    for (const root of [rt.world, rt.doors.group]) {
      root.traverse((object) => {
        const assetId = object.userData?.assetId as string | undefined;
        if (assetId && object !== exclude && object.visible && object.parent) found.push({ assetId, pos: worldPos(object), value: object });
      });
    }
    return found;
  };
  const requiredAssetMatch = (action: ActionDef, target: THREE.Object3D): RequiredAssetMatch<THREE.Object3D> | null =>
    nearestRequiredAsset(worldPos(target), action.requiredAsset, liveAssets(target));
  const notifyMissingRequiredAsset = (action: ActionDef, target: THREE.Object3D) => {
    const rule = action.requiredAsset;
    if (!rule) return;
    notify(
      'actionTargetUnavailable',
      `${rt.asset(rule.assetId)?.name ?? rule.assetId} required`,
      `Place one within ${Math.max(0, rule.radiusMeters)} m of ${rt.assetOf(target)?.name ?? 'the action target'}.`,
    );
  };

  // --- transfers: carry it there, then deposit, wash or empty it ---------------------------------
  let transfer: { key: string; processActionId?: string } | null = null;
  /** Every usable destination for this item, nearest first. */
  const destinationsFor = (action: ActionDef, source: THREE.Object3D): THREE.Object3D[] => {
    const rule = action.containerTransfer;
    if (!rule) return [];
    const from = worldPos(source);
    const ids = transferAssetIds(rule);
    const space = rule.mode === 'deposit' ? transientContainerSpace(rt.assetOf(source)) : 0;
    if (space === null) return [];
    return liveAssets(source)
      .filter(({ assetId, value }) => ids.includes(assetId) && (rule.mode !== 'deposit' || garbage.hasRoom(value, space)))
      .map(({ value, pos }) => ({ value, distance: Math.hypot(pos[0] - from[0], pos[1] - from[1]) }))
      .sort((a, b) => a.distance - b.distance)
      .map(({ value }) => value);
  };
  const containerTransferAvailable = (action: ActionDef, target: THREE.Object3D): boolean => {
    const rule = action.containerTransfer;
    if (!rule) return true;
    if (rule.mode === 'empty' && garbage.fillOfObject(target) <= 0) return false;
    return destinationsFor(action, target).length > 0;
  };
  const NO_DESTINATION = {
    deposit: 'No bin nearby has room for this', process: 'There is nowhere here to do that', empty: 'No emptying destination is available',
  };
  /** Presence + destination gate shared by the tap menu, free will and arrivals. */
  const requirementAvailable = (action: ActionDef, target: THREE.Object3D): boolean =>
    (!action.requiredAsset || !!requiredAssetMatch(action, target)) && containerTransferAvailable(action, target);

  const cancelContainerTransfer = () => {
    const key = transfer?.key;
    transfer = null;
    if (!key) return;
    carriedProps.releaseBinding(key);
    settle(key);
  };
  const cancelCarry = () => {
    cancelContainerTransfer();
    if (food.active?.phase === 'carried') dropActiveFood();
  };

  const deposit = (container: THREE.Object3D, key: string, space: number) => {
    transfer = null;
    if (garbage.depositInto(container, space)) { useUp(key); return; }
    carriedProps.releaseBinding(key);
    settle(key);
    notify('garbageUnavailable', 'Somebody filled that up in the meantime');
  };
  /** Second half of a transfer action: pick the exact item up and set off with it. */
  const beginTransfer = (action: ActionDef, source: THREE.Object3D, active?: ActiveAction): boolean => {
    const rule = action.containerTransfer;
    if (!rule) return false;
    const destinations = destinationsFor(action, source);
    if (rule.mode === 'empty') {
      const empty = () => { garbage.emptyContainer(source.uuid); if (active) carriedProps.stop(active, true); };
      if (destinations.some((door) => stopAt(door, action.id, action.name, empty))) return true;
      if (active) carriedProps.stop(active, true);
      notify('garbageUnavailable', NO_DESTINATION.empty);
      return false;
    }
    const key = source.userData?.accidentKey as string | undefined;
    const group = key ? accidents.groupFor(key) : null;
    if (!key || !group || !destinations.length) { notify('garbageUnavailable', NO_DESTINATION[rule.mode]); return false; }
    const surface = onSurface.get(key) ?? null;
    releaseSurface(key);
    carriedProps.pickUp(key, group, action);
    const process = rule.mode === 'process' ? actionById(rule.actionId) : undefined;
    const space = transientContainerSpace(rt.assetOf(source)) ?? 1;
    const setOff = (goal: THREE.Object3D) => (rule.mode === 'process'
      ? !!process && orderDirect(process, goal, rt.assetOf(goal))
      : stopAt(goal, action.id, action.name, () => deposit(goal, key, space)));
    if (destinations.some(setOff)) {
      transfer = { key, processActionId: process?.id };
      return true;
    }
    carriedProps.releaseBinding(key);
    settle(key, surface);
    notify('actionTargetUnavailable', 'No path to the transfer destination');
    return false;
  };

  // --- ordering ----------------------------------------------------------------------------------
  const orderDirect = (action: ActionDef, target: THREE.Object3D, targetDef?: AssetDef): boolean => {
    const seatAware = firstLegSeatAware(action);
    return agent.orderAction(action, target, seatAware ? findSeatFor(rt.world, rt.data, target, action.seatSearch) : null, targetDef, seatAware);
  };
  /** Food and drinks already standing around are picked up first, then taken to a seat. */
  const isPickedUpFirst = (action: ActionDef, target: THREE.Object3D, def: AssetDef | undefined): boolean =>
    !!def && !!target.userData?.accidentKey && !!accidents.groupFor(target.userData.accidentKey) && !action.fetchBeforeSeat && !action.containerTransfer
    && ((!!action.consumesFood && !!def.food) || carriesSpawnedProduct(action, def.id));
  const order = (action: ActionDef, target: THREE.Object3D, targetDef: AssetDef | undefined): boolean => {
    const rule = action.requiredAsset;
    const match = rule ? requiredAssetMatch(action, target) : null;
    if (rule && !match) { notifyMissingRequiredAsset(action, target); return false; }
    const go = () => {
      if (!isPickedUpFirst(action, target, targetDef)) return orderDirect(action, target, targetDef);
      const key = target.userData.accidentKey as string;
      return stopAt(target, action.id, action.name, () => launch({ key, def: targetDef!, rule: { assetId: targetDef!.id, actionId: action.id } }));
    };
    if (!rule?.visitBefore || !match) return go();
    return stopAt(match.value, action.id, `Fetching: ${rt.asset(match.assetId)?.name ?? match.assetId}`, () => { go(); });
  };
  /** The live exterior door (the one carrying `leave_for_work`), if the map has one. */
  const findExteriorDoorObject = (): THREE.Object3D | undefined =>
    rt.doors.group.children.find((entry) => rt.assetOf(entry)?.door?.exterior === true);

  // --- where to eat ------------------------------------------------------------------------------
  const seatAvailable = (object: THREE.Object3D, def: AssetDef): boolean => {
    const locations = [...(def.useLocations?.sit ?? []), ...(def.useLocations?.lie ?? [])];
    if (locations.length < 2) return true;
    const key = object.userData?.assetStateKey as string | undefined;
    return !!key && occupancy.claimedIndices(key).size < locations.length;
  };
  const nearestSeat = (from: [number, number], maxDistance = Infinity): THREE.Object3D | null => {
    let best: THREE.Object3D | null = null;
    let bestDistance = maxDistance;
    for (const object of rt.world.children) {
      const def = object.visible ? rt.assetOf(object) : undefined;
      if (!def?.seatTarget || !seatAvailable(object, def)) continue;
      const distance = Math.hypot(object.position.x - from[0], object.position.z - from[1]);
      if (distance <= bestDistance) { best = object; bestDistance = distance; }
    }
    return best;
  };
  /** A free seat with a table straight ahead of it, else any seat (plate on the lap). */
  const placeToEat = (key: string): THREE.Object3D | null => {
    const reach = rt.data.tuning.interaction?.eatAtTableRadius ?? 0.9;
    const tables = surfaceHosts();
    const options = rt.world.children.flatMap((seat) => {
      const def = seat.visible ? rt.assetOf(seat) : undefined;
      if (!def?.seatTarget || !seatAvailable(seat, def)) return [];
      const at = usePoseFor('sit', { pos: [seat.position.x, seat.position.z], rotDeg: THREE.MathUtils.radToDeg(seat.rotation.y) }, def, rt.data.tuning);
      return tables.flatMap((table) => {
        const spot = placeSettingFor(at, table, reach);
        const free = table.sockets.map((socket, index) => ({ index, world: surfaceSocketWorld(table, socket) }))
          .filter(({ index }) => surfaceOccupancy.isFree(table.key, index));
        if (!spot || !free.length) return [];
        const near = free.reduce((a, b) => (Math.hypot(a.world.pos[0] - spot[0], a.world.pos[2] - spot[1])
          <= Math.hypot(b.world.pos[0] - spot[0], b.world.pos[2] - spot[1]) ? a : b));
        const place: SurfacePlace = { hostKey: table.key, index: near.index, spot: { pos: [spot[0], near.world.pos[1], spot[1]], rotDeg: at.facingDeg } };
        return [{ seat, place, distance: Math.hypot(seat.position.x - sim.position.x, seat.position.z - sim.position.z) }];
      });
    }).sort((a, b) => a.distance - b.distance);
    const best = options[0];
    if (best && surfaceOccupancy.claim(best.place.hostKey, best.place.index, surfaceOccupantId('transient', key))) {
      onSurface.set(key, best.place);
      return best.seat;
    }
    return nearestSeat(simPos(), seatSearchRadius()) ?? nearestSeat(simPos());
  };

  // --- products: what a finished action leaves behind --------------------------------------------
  interface Product { key: string; def: AssetDef; rule: SpawnedAssetRule }
  const legacySpawnRule = (action: ActionDef, event: 'arrival' | 'completion'): SpawnedAssetRule | null => {
    const assetId = foodAssetForActionEvent(action.id, event);
    return assetId ? { assetId, actionId: 'consume_food', applyCookingSkill: event === 'completion' } : null;
  };
  const createProduct = (source: ActionDef, rule: SpawnedAssetRule): Product | null => {
    const def = rt.asset(rule.assetId);
    if (!def) { console.log('spawned asset is unknown', rule.assetId); return null; }
    const rec = accidents.spawnTransient(rule.assetId, simPos(), THREE.MathUtils.radToDeg(sim.rotation.y), rt.simClockSeconds);
    if (!rec) return null;
    if (def.food) {
      let config = resolveFoodConfig(def.food, source.food);
      if (rule.applyCookingSkill) {
        const tuning = rt.data.tuning.food;
        const skillMax = rt.data.stats.skills.find((skill) => skill.id === 'cooking')?.max ?? 100;
        config = {
          ...config,
          hungerGain: cookedMealHungerGain(config.hungerGain, stats.skills.get('cooking') ?? 0, skillMax, {
            cookHungerAtSkill0: tuning?.cookHungerAtSkill0 ?? 0.6,
            cookHungerAtSkillMax: tuning?.cookHungerAtSkillMax ?? 1.5,
          }),
        };
      }
      food.startCarrying(rec.key, rule.assetId, config, simPos());
    }
    return { key: rec.key, def, rule };
  };
  /** Nobody deals with the product now: it stays where a person would leave it. */
  const leave = (product: Product, prefer?: SurfacePlace | null) => {
    if (food.active?.key === product.key) dropActiveFood();
    else settle(product.key, prefer);
  };

  const launch = (product: Product, prefer?: SurfacePlace | null) => {
    const group = accidents.groupFor(product.key);
    if (!group) return;
    const known = new Set(rt.data.interactions.actions.map((action) => action.id));
    const action = actionById(resolvedFollowUpActionId(product.rule, known) ?? undefined);
    const refusal = !action ? null
      : !isActionAvailable(action.conditions, rt.evalContext()) ? ['actionTargetUnavailable', `${action.name} conditions are not met`]
        : isRefusedByMood(action.happinessMod, rt.happiness) ? ['actionRefusedUnhappy', `Too unhappy for ${action.name}`]
          : !canAffordActionCost(deps.funds(), action.cost) ? ['insufficientFunds', `Not enough funds for ${action.name}`] : null;
    if (refusal) notify(refusal[0], refusal[1]);
    if (!action || refusal || !isActionAvailable(product.rule.autoIf, rt.evalContext())) { leave(product, prefer); return; }

    if (action.containerTransfer) {
      // Nowhere to wash or bin it (somebody else's café): leave it on the table without a fuss.
      if (!destinationsFor(action, group).length || !beginTransfer(action, group)) leave(product, prefer);
      return;
    }
    const eats = !!action.consumesFood && !!product.def.food;
    if (!eats && !carriesSpawnedProduct(action, product.def.id)) {
      settle(product.key, prefer);
      order(action, group, product.def);
      return;
    }
    if (eats && !food.beginCarrying(product.key)) { leave(product, prefer); return; }
    releaseSurface(product.key);
    // While carried, the item has no world position of its own, so the action gets a stand-in target.
    const target = new THREE.Object3D();
    target.userData = { assetId: product.def.id, accidentKey: product.key, interactions: product.def.interactions };
    target.position.copy(sim.position);
    const seat = !action.seatAware ? null : eats ? placeToEat(product.key) : findSeatFor(rt.world, rt.data, target, action.seatSearch);
    const table = onSurface.get(product.key)?.spot;
    if (table) target.position.fromArray(table.pos); else target.position.copy(seat?.position ?? sim.position);
    if (eats) holdInFront(group, product.def);
    else carriedProps.pickUp(product.key, group, action);
    if (agent.orderAction(action, target, seat, undefined, !!action.seatAware)) return;
    if (!eats) carriedProps.releaseBinding(product.key);
    leave(product, prefer);
  };
  const runProduct = (source: ActionDef, rule: SpawnedAssetRule, sourceTarget: THREE.Object3D, prefer?: SurfacePlace | null) => {
    const product = createProduct(source, rule);
    if (!product) return;
    const group = accidents.groupFor(product.key);
    if (group) holdInFront(group, product.def);
    if (source.requiredAsset?.visitAfter) {
      const match = requiredAssetMatch(source, sourceTarget);
      if (match && stopAt(match.value, source.id, source.name, () => launch(product, prefer))) return;
      if (!match) notifyMissingRequiredAsset(source, sourceTarget);
    }
    launch(product, prefer);
  };

  // --- called by actionflow.ts ---------------------------------------------------------------------
  /** Action arrivals that belong to this module. True = handled, the action must not start. */
  const handleArrival = (a: ActiveAction): boolean => {
    // A required asset may have been sold or moved while the sim was walking.
    if (a.action.requiredAsset && !requiredAssetMatch(a.action, a.target)) {
      notifyMissingRequiredAsset(a.action, a.target);
      agent.stopAction(false);
      return true;
    }
    // Source-first seated action (grab the book, then sit): swap the just-started action for a
    // second leg to the seat, so cost, duration and gains begin once, at the seat.
    if (a.action.fetchBeforeSeat) {
      const seat = findSeatFor(rt.world, rt.data, a.target, a.action.seatSearch);
      const secondLeg = actionAfterSourceFetch(a.action);
      carriedProps.start(a);
      const ordered = carriedProps.withTransition(() => agent.orderAction(secondLeg, a.target, seat, rt.assetOf(a.target), true));
      if (!ordered) carriedProps.stop(a, false);
      return true;
    }
    // At the sink with the dishes: one hand holds the plate where the other one can scrub it.
    const washing = transfer?.processActionId === a.action.id ? accidents.groupFor(transfer.key) : null;
    if (washing) {
      const contact = contactOf(sim, a, rt.assetOf(a.target));
      carry.hold(washing, {
        ...DEFAULT_CARRY_TUNING, ...rt.data.tuning.carry, width: Math.min(...(rt.assetOf(washing)?.footprint ?? [0.2, 0.2])),
        height: contact.height ?? DEFAULT_CARRY_TUNING.height, forward: contact.forward ?? DEFAULT_CARRY_TUNING.forward, hands: 'left',
      });
    }
    return false;
  };
  /** Gets out what the action needs, and says where the hands go (gestures.ts): to that, the plate, the thing itself. */
  const contactFor = (a: ActiveAction): Contact => {
    const key = a.action.consumesFood && !a.action.carriedAsset ? food.active?.key : undefined;
    return setOut.begin(sim, a, contactOf(sim, a, rt.assetOf(a.target), key ? accidents.groupFor(key) : null), agent.heading);
  };

  /** Puts the meal on its table, or in the lap, and starts eating. False = nothing to eat. */
  const beginEating = (a: ActiveAction): boolean => {
    const key = a.target.userData?.accidentKey as string | undefined;
    const item = key && food.active?.key === key ? food.active : key ? food.activateDropped(key) : null;
    const group = key ? accidents.groupFor(key) : null;
    if (!key || !item || !group) return false;
    food.beginEating(key);
    if (a.action.carriedAsset) return true; // drinks stay in the hand
    carry.release(group);
    const table = onSurface.get(key)?.spot;
    if (table && a.seat) {
      if (group.parent !== rt.world) rt.world.attach(group);
      accidents.setTransientElevatedPlacement(key, table.pos, table.rotDeg, true);
    } else {
      const lap = rt.data.tuning.carry?.lap ?? DEFAULT_CARRY_TUNING.lap;
      sim.add(group);
      group.position.set(0, a.groundSit ? 0 : lap[0], a.groundSit ? lap[1] + 0.15 : lap[1]);
      group.rotation.set(0, 0, 0);
      group.scale.setScalar(1);
      group.visible = true;
    }
    return true;
  };

  /** Stops of this module's own legs, and of the last step of a transfer. True = fully handled. */
  const handleInternalStop = (a: ActiveAction, completed: boolean): boolean => {
    if (a.action.id === LEG_ID) {
      const leg = pendingLeg;
      pendingLeg = null;
      if (completed) leg?.then(); else cancelCarry();
      return true;
    }
    if (transfer && transfer.processActionId === a.action.id) {
      if (completed) { useUp(transfer.key); transfer = null; } else cancelContainerTransfer();
    }
    return false;
  };

  const releaseCarriedProps = (a: ActiveAction, completed: boolean) => {
    setOut.end(sim);
    // The bag of an "empty the can" action shows the can's load: gone on a cancel, kept for the walk
    // to the door on completion.
    if (a.action.containerTransfer?.mode === 'empty') { if (!completed) carriedProps.stop(a, true); } else carriedProps.stop(a, completed);
  };

  let lastTable: SurfacePlace | null = null;
  /** Spawns whatever the completed action leaves behind and launches its follow-up. */
  const spawnCompletionProduct = (a: ActiveAction) => {
    const rule = a.action.spawnsAsset ?? legacySpawnRule(a.action, 'completion');
    if (rule) runProduct(a.action, rule, a.target, lastTable);
    lastTable = null;
  };
  const spawnArrivalProduct = (a: ActiveAction) => {
    const rule = a.action.spawnsAsset ? null : legacySpawnRule(a.action, 'arrival');
    if (rule) runProduct(a.action, rule, a.target);
  };

  const handleProducedWaste = (assetId: string) => {
    const count = wasteItemCount(rt.data.tuning.waste, rt.evalContext(), rt.data.stats);
    const cleanliness = stats.personality.get(garbage.cleanlinessVarId());
    for (let i = 0; i < count; i++) garbage.handleWaste(assetId, simPos(), cleanliness, accidents);
  };
  /** A finished meal feeds the sim; an interrupted one is put down with what is left of it. */
  const finishEating = (a: ActiveAction, completed: boolean, progress: number) => {
    if (!completed) { dropActiveFood(progress); return; }
    const active = food.active;
    if (active) {
      const eaten = food.completeEating(active.key, stats.needs.get('hunger') ?? 0);
      if (eaten) stats.refillNeed('hunger', eaten.hunger);
      lastTable = onSurface.get(active.key) ?? null;
      releaseSurface(active.key);
      accidents.despawnTransient(active.key);
    }
    if (a.action.producesWaste) handleProducedWaste(a.action.producesWaste);
  };

  /** "Throw away": reserves can capacity first, so a can that filled up meanwhile leaves the food. */
  const finishDiscarding = (a: ActiveAction) => {
    if (!garbage.depositAtNearestCan(simPos())) {
      notify('garbageUnavailable', 'No empty garbage can available');
      return;
    }
    const key = a.target.userData?.accidentKey as string | undefined;
    if (key && food.discard(key)) { releaseSurface(key); accidents.despawnTransient(key); }
    else accidents.maybeCleanup(a.target, a.action.id);
  };

  /** Ages dropped food; perished items are swapped for their rotten asset on the same surface. */
  const tickPerishing = () => {
    for (const perished of food.tickDetailed(rt.hourNow())) {
      const ref = onSurface.get(perished.key) ?? null;
      if (transfer?.key === perished.key) { transfer = null; carriedProps.releaseBinding(perished.key); }
      accidents.despawnTransient(perished.key);
      releaseSurface(perished.key);
      if (!perished.rottenAssetId) continue;
      const rotten = accidents.spawnTransient(perished.rottenAssetId, perished.pos, 0, rt.simClockSeconds);
      if (rotten && ref) settle(rotten.key, ref);
    }
  };

  /** Drops everything map-bound without side effects (map switch / load). */
  const reset = () => {
    cancelContainerTransfer();
    pendingLeg = null;
  };
  const discardAllFood = () => { for (const item of [...food.all]) food.discard(item.key); };

  return {
    food, carriedProps, cancelCarry, cancelContainerTransfer, requirementAvailable, containerTransferAvailable,
    order, handleArrival, handleInternalStop, beginEating,
    beginContainerTransfer: (a: ActiveAction) => { if (a.action.containerTransfer) beginTransfer(a.action, a.target, a); return !!a.action.containerTransfer; },
    releaseCarriedProps, spawnCompletionProduct, spawnArrivalProduct, finishEating, finishDiscarding,
    handleProducedWaste, findExteriorDoorObject, tickPerishing, reset, discardAllFood,
    contactFor,
    /** The real action behind an internal stop, so the right doors and lids move. */
    legActionId: (a: ActiveAction) => (a.action.id === LEG_ID ? pendingLeg?.actionId ?? null : null),
    /** After the animation mixer: arms onto the carried item, then authored prop rotation locks. */
    updateHands: (sdt: number) => { carry.update(sdt); carriedProps.updateRotationLocks(); },
    rigChanged: () => carry.refresh(),
  };
}
