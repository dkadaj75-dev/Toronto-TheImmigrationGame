// itemflow.ts — everything the sim carries, eats, drops or puts away.
//
// Extracted from main.ts. Owns the food registry, carried props, surface-socket claims, spawned
// products (a finished "cook" leaves a meal, which starts "eat"), required-asset detours and
// two-leg container transfers (dirty dishes → garbage can). main.ts forwards action start/stop
// here; every world change still happens on completion only.

import * as THREE from 'three';
import type { ActionDef, AssetDef } from './data';
import type { Runtime } from './runtime';
import { findSeatFor, type ActiveAction, type SimAgent } from './sim';
import type { SimStats } from './stats';
import type { AccidentsController } from './accidents';
import { wasteItemCount, type GarbageController } from './garbage';
import type { OccupancyRegistry } from './occupancy';
import { FoodRegistry, foodAssetForActionEvent, firstLegSeatAware, actionAfterSourceFetch, cookedMealHungerGain, resolveFoodConfig } from './food';
import { nearestFreeSurfaceSocket, retainedSurfaceSocket, surfaceOccupantId, surfaceSocketWorld, type SurfaceHost, type SurfaceSocketCandidate, type SurfaceSocketRef } from './surfaces';
import { DEFAULT_CARRY_BONE } from './carry';
import { carriesSpawnedProduct, nearestRequiredAsset, resolvedFollowUpActionId, type RequiredAssetMatch, type SpawnedAssetRule } from './actionchain';
import { attachGroupToBone, CarriedPropController, findCharacterBone } from './actionprops';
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
  const { sim, agent, stats, accidents, garbage, occupancy, surfaceOccupancy, notify: postNotification } = deps;

  // One authored two-leg state for every container transfer. The source object remains authoritative
  // until the destination route genuinely arrives, which makes cancellation side-effect free.
  type ContainerTransferState =
    | { mode: 'deposit'; source: THREE.Object3D; sourceKey: string; action: ActiveAction; containerAssetId: string; space: number }
    | { mode: 'empty'; source: THREE.Object3D; action: ActiveAction; destinationAssetId: string };
  let containerTransferState: ContainerTransferState | null = null;
  const food = new FoodRegistry();
  const foodSurface = new Map<string, SurfaceSocketRef>();
  let foodTransitioning = false;
  const carriedProps = new CarriedPropController({
    sim,
    getWorld: () => rt.world,
    assetById: rt.asset,
    transients: accidents,
    nowSeconds: () => rt.simClockSeconds,
  });
  const findCarryBone = (name: string) => findCharacterBone(sim, name);
  const handleProducedWaste = (assetId: string) => {
    const count = wasteItemCount(rt.data.tuning.waste, rt.evalContext(), rt.data.stats);
    const cleanliness = stats.personality.get(garbage.cleanlinessVarId());
    for (let i = 0; i < count; i++) {
      garbage.handleWaste(assetId, [sim.position.x, sim.position.z], cleanliness, accidents);
    }
  };

  const surfaceHosts = (): SurfaceHost[] => rt.world.children.flatMap((object) => {
    if (!object.visible) return [];
    const def = rt.assetOf(object);
    if (!def?.surfaceSockets?.length) return [];
    const key = (object.userData.assetStateKey as string | undefined)
      ?? (object.userData.buyKey ? `player:${object.userData.buyKey}` : `object:${object.uuid}`);
    return [{ key, pos: [object.position.x, object.position.z] as [number, number], rotDeg: THREE.MathUtils.radToDeg(object.rotation.y), sockets: def.surfaceSockets }];
  });
  const releaseFoodSurface = (key: string) => {
    const ref = foodSurface.get(key);
    const occupantId = surfaceOccupantId('transient', key);
    if (ref && surfaceOccupancy.occupantAt(ref.hostKey, ref.index) === occupantId) {
      surfaceOccupancy.release(ref.hostKey, ref.index);
    }
    foodSurface.delete(key);
  };
  const placeFoodAfterInterrupt = (key: string) => {
    const carriedGroup = accidents.groupFor(key);
    if (carriedGroup && carriedGroup.parent !== rt.world) rt.world.attach(carriedGroup);
    const hosts = surfaceHosts();
    const occupantId = surfaceOccupantId('transient', key);
    const retained = retainedSurfaceSocket(
      hosts, foodSurface.get(key), occupantId,
      (hostKey, index) => surfaceOccupancy.occupantAt(hostKey, index),
    );
    if (retained) {
      accidents.setTransientElevatedPlacement(key, retained.pos, retained.rotDeg, true);
      const item = food.all.find((entry) => entry.key === key);
      if (item) item.pos = [retained.pos[0], retained.pos[2]];
      return;
    }
    releaseFoodSurface(key);
    const socket = nearestFreeSurfaceSocket(
      hosts, [sim.position.x, sim.position.z], rt.data.tuning.surfacePlacement?.radiusMeters ?? 3,
      (hostKey, index) => !surfaceOccupancy.isFree(hostKey, index),
    );
    if (socket && surfaceOccupancy.claim(socket.hostKey, socket.index, occupantId)) {
      foodSurface.set(key, { hostKey: socket.hostKey, index: socket.index });
      accidents.setTransientElevatedPlacement(key, socket.pos, socket.rotDeg, true);
      const item = food.all.find((entry) => entry.key === key);
      if (item) item.pos = [socket.pos[0], socket.pos[2]];
      return;
    }
    accidents.setTransientPlacement(key, [sim.position.x, sim.position.z], true);
    const group = accidents.groupFor(key);
    const item = food.all.find((entry) => entry.key === key);
    if (group && item) item.pos = [group.position.x, group.position.z];
  };

  const dropActiveFood = (progress = 0) => {
    const interrupted = food.interruptActiveWithProgress([sim.position.x, sim.position.z], rt.hourNow(), progress);
    if (!interrupted) return;
    const dropped = interrupted.item;
    // Current behavior: preserve the uneaten portion as food. It prefers a nearby free elevated
    // socket and otherwise uses the existing nearest-free-floor resolver; perishing starts now.
    if (interrupted.consumedGain > 0) {
      stats.refillNeed('hunger', (stats.needs.get('hunger') ?? 0) + interrupted.consumedGain);
    }
    placeFoodAfterInterrupt(dropped.key);
  };
  /** Any order that redirects the sim away from an in-progress "carry to garbage" walk cancels it —
   *  the transient stays exactly where it was (still dirty), the can's fill is untouched. Call this
   *  from every place that can send the sim somewhere else: a fresh ground-tap/action order, the
   *  buy-mode "stop in place" safety net, and the panic/bladder-failure interrupts (both of which
   *  otherwise leave the sim mid-walk toward the can while "reacting" to something else). */
  const cancelContainerTransfer = () => {
    const state = containerTransferState;
    containerTransferState = null;
    if (!state) return;
    if (state.mode === 'deposit') {
      carriedProps.releaseBinding(state.sourceKey);
      const group = accidents.groupFor(state.sourceKey);
      if (group && group.parent !== rt.world) rt.world.attach(group);
      accidents.setTransientPlacement(state.sourceKey, [sim.position.x, sim.position.z], true);
      const foodItem = food.all.find((entry) => entry.key === state.sourceKey);
      if (foodItem) foodItem.pos = [sim.position.x, sim.position.z];
    } else {
      // The carried object on an empty action is only a presentation prop. Cancelling removes it,
      // while the exact source container and its load remain untouched.
      carriedProps.stop(state.action, true);
    }
  };
  const cancelCarry = () => { cancelContainerTransfer(); dropActiveFood(); };

    const REQUIRED_ASSET_VISIT_ID = '__required_asset_visit';
  const requiredAssetVisitAction: ActionDef = {
    id: REQUIRED_ASSET_VISIT_ID, name: 'Collecting required asset', animation: 'idle',
    autonomyEligible: false, primaryNeed: null, needGains: {}, skillGains: {},
  };
  const CONTAINER_TRANSFER_ARRIVAL_ID = '__container_transfer_arrival';
  const containerTransferArrivalAction: ActionDef = {
    id: CONTAINER_TRANSFER_ARRIVAL_ID, name: 'Transferring item', animation: 'idle',
    autonomyEligible: false, primaryNeed: null, needGains: {}, skillGains: {},
  };
  let completingContainerTransferArrival = false;
  let requiredVisitTransitioning = false;
  let pendingRequiredVisit: { onArrive: () => void } | null = null;
  const liveAssetCandidates = (exclude?: THREE.Object3D) => {
    const candidates: { assetId: string; pos: [number, number]; value: THREE.Object3D }[] = [];
    for (const root of [rt.world, rt.doors.group]) {
      root.traverse((object) => {
        const assetId = object.userData?.assetId as string | undefined;
        if (!assetId || object === exclude || object.visible === false || !object.parent) return;
        const worldPos = object.getWorldPosition(new THREE.Vector3());
        candidates.push({ assetId, pos: [worldPos.x, worldPos.z], value: object });
      });
    }
    return candidates;
  };
  const requiredAssetMatch = (action: ActionDef, target: THREE.Object3D): RequiredAssetMatch<THREE.Object3D> | null =>
    nearestRequiredAsset(
      (() => { const pos = target.getWorldPosition(new THREE.Vector3()); return [pos.x, pos.z] as [number, number]; })(), action.requiredAsset,
      liveAssetCandidates(target),
    );
  const notifyMissingRequiredAsset = (action: ActionDef, target: THREE.Object3D) => {
    const rule = action.requiredAsset;
    if (!rule) return;
    const requiredDef = rt.asset(rule.assetId);
    const targetDef = rt.assetOf(target);
    postNotification(
      'actionTargetUnavailable',
      `${requiredDef?.name ?? rule.assetId} required`,
      `Place one within ${Math.max(0, rule.radiusMeters)} m of ${targetDef?.name ?? 'the action target'}.`,
    );
  };
  const orderDirectAction = (action: ActionDef, target: THREE.Object3D, targetDef?: AssetDef): boolean => {
    const legSeatAware = firstLegSeatAware(action);
    const seat = legSeatAware ? findSeatFor(rt.world, rt.data, target, action.seatSearch) : null;
    return agent.orderAction(action, target, seat, targetDef, legSeatAware);
  };
  const nearestLiveAsset = (assetId: string, from: [number, number]): THREE.Object3D | null => {
    let best: THREE.Object3D | null = null;
    let bestDistance = Infinity;
    for (const candidate of liveAssetCandidates()) {
      if (candidate.assetId !== assetId) continue;
      const distance = Math.hypot(candidate.pos[0] - from[0], candidate.pos[1] - from[1]);
      if (distance < bestDistance) { best = candidate.value; bestDistance = distance; }
    }
    return best;
  };
  const transferDestination = (action: ActionDef, target: THREE.Object3D): THREE.Object3D | null => {
    const transfer = action.containerTransfer;
    if (!transfer) return null;
    const pos = target.getWorldPosition(new THREE.Vector3());
    if (transfer.mode === 'empty') return nearestLiveAsset(transfer.destinationAssetId, [pos.x, pos.z]);
    const space = transientContainerSpace(rt.assetOf(target));
    if (space === null) return null;
    const destinationPos = garbage.nearestContainerWithSpacePos([pos.x, pos.z], transfer.containerAssetId, space);
    return destinationPos ? nearestLiveAsset(transfer.containerAssetId, destinationPos) : null;
  };
  const containerTransferAvailable = (action: ActionDef, target: THREE.Object3D): boolean => {
    const transfer = action.containerTransfer;
    if (!transfer) return true;
    if (transfer.mode === 'empty' && garbage.fillOfObject(target) <= 0) return false;
    return !!transferDestination(action, target);
  };
  /** Presence + container-capacity gate shared by the tap menu, free will and arrivals. */
  const requirementAvailable = (action: ActionDef, target: THREE.Object3D): boolean =>
    (!action.requiredAsset || !!requiredAssetMatch(action, target)) && containerTransferAvailable(action, target);
  const queueRequiredVisit = (required: THREE.Object3D, onArrive: () => void): boolean => {
    pendingRequiredVisit = { onArrive };
    const requiredDef = rt.assetOf(required);
    if (agent.orderAction(requiredAssetVisitAction, required, null, requiredDef)) return true;
    pendingRequiredVisit = null;
    return false;
  };
  const orderWithRequirements = (
    action: ActionDef,
    target: THREE.Object3D,
    targetDef: AssetDef | undefined,
    directOrder: () => boolean = () => orderDirectAction(action, target, targetDef),
  ): boolean => {
    const rule = action.requiredAsset;
    const match = rule ? requiredAssetMatch(action, target) : null;
    if (rule && !match) { notifyMissingRequiredAsset(action, target); return false; }
    if (rule?.visitBefore && match) {
      return queueRequiredVisit(match.value, () => {
        if (!directOrder()) console.log('no path from required asset to action target', action.id);
      });
    }
    return directOrder();
  };
  const finishContainerTransfer = () => {
    const state = containerTransferState;
    containerTransferState = null;
    if (!state) return;
    if (state.mode === 'deposit') {
      const deposited = garbage.depositAtNearestContainer(
        [sim.position.x, sim.position.z], state.containerAssetId, state.space,
      );
      carriedProps.releaseBinding(state.sourceKey);
      if (deposited) {
        if (food.discard(state.sourceKey)) releaseFoodSurface(state.sourceKey);
        accidents.despawnTransient(state.sourceKey);
      } else {
        const group = accidents.groupFor(state.sourceKey);
        if (group && group.parent !== rt.world) rt.world.attach(group);
        accidents.setTransientPlacement(state.sourceKey, [sim.position.x, sim.position.z], true);
        const foodItem = food.all.find((entry) => entry.key === state.sourceKey);
        if (foodItem) foodItem.pos = [sim.position.x, sim.position.z];
        postNotification('garbageUnavailable', 'That container no longer has enough space');
      }
      return;
    }
    garbage.emptyContainer(state.source.uuid);
    carriedProps.stop(state.action, true);
  };
  const beginContainerTransfer = (active: ActiveAction): boolean => {
    const transfer = active.action.containerTransfer;
    if (!transfer) return false;
    const destination = transferDestination(active.action, active.target);
    if (!destination) {
      if (transfer.mode === 'empty') carriedProps.stop(active, true);
      postNotification('garbageUnavailable', transfer.mode === 'deposit'
        ? 'No compatible container has enough space'
        : 'No emptying destination is available');
      return true;
    }
    if (transfer.mode === 'deposit') {
      const sourceKey = active.target.userData?.accidentKey as string | undefined;
      const sourceDef = rt.assetOf(active.target);
      const sourceGroup = sourceKey ? accidents.groupFor(sourceKey) : null;
      const space = transientContainerSpace(sourceDef);
      const carryAction: ActionDef | null = sourceDef
        ? (active.action.carriedAsset ? active.action : {
          ...active.action,
          carriedAsset: { assetId: sourceDef.id, bone: sourceDef.carryBone ?? DEFAULT_CARRY_BONE },
        })
        : null;
      if (!sourceKey || !sourceGroup || space === null
        || !carryAction || !carriedProps.bindExisting(sourceKey, sourceGroup, carryAction)) {
        postNotification('garbageUnavailable', 'That item cannot be transferred');
        return true;
      }
      // A carried food transient no longer occupies its former table/counter socket. Generic
      // non-food transients have no surface claim, so this is a harmless no-op for them.
      releaseFoodSurface(sourceKey);
      containerTransferState = {
        mode: 'deposit', source: active.target, sourceKey, action: active,
        containerAssetId: transfer.containerAssetId, space,
      };
    } else {
      containerTransferState = {
        mode: 'empty', source: active.target, action: active,
        destinationAssetId: transfer.destinationAssetId,
      };
    }
    if (!orderDirectAction(containerTransferArrivalAction, destination, rt.assetOf(destination))) {
      cancelContainerTransfer();
      postNotification('actionTargetUnavailable', 'No path to the transfer destination');
    }
    return true;
  };
  /** The live exterior-door Object3D (the one carrying `empty_garbage`/`leave_for_work`), or
   *  undefined if the map has none. Same lookup autoDepart uses for the work door. */
  const findExteriorDoorObject = (): THREE.Object3D | undefined =>
    rt.doors.group.children.find((entry) => rt.assetOf(entry)?.door?.exterior === true);

  const foodSeatAvailable = (object: THREE.Object3D, def: AssetDef): boolean => {
    const locations = [...(def.useLocations?.sit ?? []), ...(def.useLocations?.lie ?? [])];
    if (locations.length < 2) return true;
    const key = object.userData?.assetStateKey as string | undefined;
    return !!key && occupancy.claimedIndices(key).size < locations.length;
  };
  const nearestFoodSeat = (from: [number, number] = [sim.position.x, sim.position.z], maxDistance = Infinity): THREE.Object3D | null => {
    const byId = new Map(rt.data.assets.assets.map((a) => [a.id, a]));
    let best: THREE.Object3D | null = null;
    let bestDist = Infinity;
    for (const obj of rt.world.children) {
      if (obj.visible === false) continue;
      const def = byId.get(obj.userData?.assetId as string);
      if (!def?.seatTarget || !foodSeatAvailable(obj, def)) continue;
      const dist = Math.hypot(obj.position.x - from[0], obj.position.z - from[1]);
      if (dist > maxDistance) continue;
      if (dist < bestDist) { best = obj; bestDist = dist; }
    }
    return best;
  };
  const foodDestination = (foodKey: string): { seat: THREE.Object3D | null; surface: SurfaceSocketCandidate | null } => {
    const candidates: SurfaceSocketCandidate[] = [];
    for (const host of surfaceHosts()) {
      host.sockets.forEach((socket, index) => {
        if (!surfaceOccupancy.isFree(host.key, index)) return;
        const resolved = surfaceSocketWorld(host, socket);
        const seat = nearestFoodSeat([resolved.pos[0], resolved.pos[2]], rt.data.tuning.interaction?.seatSearchRadius ?? 5);
        if (!seat) return;
        candidates.push({ hostKey: host.key, index, pos: resolved.pos, rotDeg: resolved.rotDeg,
          distance: Math.hypot(resolved.pos[0] - sim.position.x, resolved.pos[2] - sim.position.z) });
      });
    }
    candidates.sort((a, b) => a.distance - b.distance || a.index - b.index);
    const surface = candidates[0] ?? null;
    if (surface && surfaceOccupancy.claim(surface.hostKey, surface.index, surfaceOccupantId('transient', foodKey))) {
      foodSurface.set(foodKey, { hostKey: surface.hostKey, index: surface.index });
      return { surface, seat: nearestFoodSeat([surface.pos[0], surface.pos[2]], rt.data.tuning.interaction?.seatSearchRadius ?? 5) };
    }
    return { surface: null, seat: nearestFoodSeat() };
  };

  interface SpawnedProduct {
    key: string;
    def: AssetDef;
    rule: SpawnedAssetRule;
    sourceAction: ActionDef;
  }
  const legacySpawnRule = (sourceAction: ActionDef, event: 'arrival' | 'completion'): SpawnedAssetRule | null => {
    const assetId = foodAssetForActionEvent(sourceAction.id, event);
    return assetId ? { assetId, actionId: 'consume_food', applyCookingSkill: event === 'completion' } : null;
  };
  const createSpawnedProduct = (sourceAction: ActionDef, rule: SpawnedAssetRule): SpawnedProduct | null => {
    const def = rt.asset(rule.assetId);
    if (!def) { console.log('spawned asset is unknown', rule.assetId); return null; }
    const pos: [number, number] = [sim.position.x, sim.position.z];
    const rec = accidents.spawnTransient(rule.assetId, pos, THREE.MathUtils.radToDeg(sim.rotation.y), rt.simClockSeconds);
    if (!rec) return null;
    if (def.food) {
      let foodConfig = resolveFoodConfig(def.food, sourceAction.food);
      if (rule.applyCookingSkill) {
        const ft = rt.data.tuning.food;
        const cookingSkill = stats.skills.get('cooking') ?? 0;
        const skillMax = rt.data.stats.skills.find((skill) => skill.id === 'cooking')?.max ?? 100;
        foodConfig = {
          ...foodConfig,
          hungerGain: cookedMealHungerGain(foodConfig.hungerGain, cookingSkill, skillMax, {
            cookHungerAtSkill0: ft?.cookHungerAtSkill0 ?? 0.6,
            cookHungerAtSkillMax: ft?.cookHungerAtSkillMax ?? 1.5,
          }),
        };
      }
      food.startCarrying(rec.key, rule.assetId, foodConfig, pos);
    }
    return { key: rec.key, def, rule, sourceAction };
  };
  const attachFoodProduct = (product: SpawnedProduct): boolean => {
    if (!product.def.food || !food.beginCarrying(product.key)) return false;
    const group = accidents.groupFor(product.key);
    if (!group) return false;
    attachGroupToBone(
      sim,
      group,
      findCarryBone(product.def.carryBone ?? DEFAULT_CARRY_BONE),
      product.def.carryHandle,
      [0, 0.06, 0],
      [0, 0, 0],
      1,
    );
    return true;
  };
  const placeSpawnedProduct = (product: SpawnedProduct) => {
    if (product.def.food && food.active?.key === product.key) {
      const dropped = food.interruptActive([sim.position.x, sim.position.z], rt.hourNow());
      if (dropped) { placeFoodAfterInterrupt(product.key); return; }
    }
    const group = accidents.groupFor(product.key);
    if (group && group.parent !== rt.world) rt.world.attach(group);
    accidents.setTransientPlacement(product.key, [sim.position.x, sim.position.z], true);
  };
  const launchSpawnedFollowUp = (product: SpawnedProduct) => {
    const followUpId = resolvedFollowUpActionId(
      product.rule,
      new Set(rt.data.interactions.actions.map((action) => action.id)),
    );
    if (!followUpId) {
      if (product.rule.actionId) postNotification('actionTargetUnavailable', `Automatic action ${product.rule.actionId} is unavailable`);
      placeSpawnedProduct(product);
      return;
    }
    const followUp = rt.data.interactions.actions.find((action) => action.id === followUpId)!;
    if (!isActionAvailable(followUp.conditions, rt.evalContext())) {
      postNotification('actionTargetUnavailable', `${followUp.name} conditions are not met`);
      placeSpawnedProduct(product);
      return;
    }
    if (isRefusedByMood(followUp.happinessMod, rt.happiness)) {
      postNotification('actionRefusedUnhappy', `Too unhappy for ${followUp.name}`);
      placeSpawnedProduct(product);
      return;
    }
    if (!canAffordActionCost(deps.funds(), followUp.cost)) {
      postNotification('insufficientFunds', `Not enough funds for ${followUp.name}`);
      placeSpawnedProduct(product);
      return;
    }
    const transferTarget = followUp.containerTransfer ? accidents.groupFor(product.key) : null;
    if (followUp.containerTransfer && (!transferTarget || !containerTransferAvailable(followUp, transferTarget))) {
      postNotification('garbageUnavailable', followUp.containerTransfer.mode === 'deposit'
        ? 'No compatible container has enough space'
        : 'No emptying destination is available');
      placeSpawnedProduct(product);
      return;
    }
    if (followUp.consumesFood && product.def.food) {
      if (!attachFoodProduct(product)) { placeSpawnedProduct(product); return; }
      const destination = foodDestination(product.key);
      const seat = destination.seat;
      const target = new THREE.Object3D();
      target.userData = {
        assetId: product.def.id,
        accidentKey: product.key,
        interactions: product.def.interactions,
        autoSpawnedFollowUp: true,
      };
      if (destination.surface) target.position.set(destination.surface.pos[0], destination.surface.pos[1], destination.surface.pos[2]);
      else if (seat) target.position.copy(seat.position);
      else target.position.copy(sim.position);
      const direct = () => agent.orderAction(followUp, target, seat, undefined, !!seat);
      foodTransitioning = true;
      const ordered = orderWithRequirements(followUp, target, product.def, direct);
      foodTransitioning = false;
      if (!ordered) placeSpawnedProduct(product);
      return;
    }
    const group = accidents.groupFor(product.key);
    if (!group) return;
    if (carriesSpawnedProduct(followUp, product.def.id)) {
      let placementHandled = false;
      const direct = () => {
        // Resolve the destination while the exact product is still at its source, then attach it
        // before walking. onActionStart adopts this pending carried record instead of creating a
        // second transient when the sim reaches the seat/ground-reading destination.
        const legSeatAware = firstLegSeatAware(followUp);
        const seat = legSeatAware ? findSeatFor(rt.world, rt.data, group, followUp.seatSearch) : null;
        const actionTarget = new THREE.Object3D();
        actionTarget.position.copy(group.getWorldPosition(new THREE.Vector3()));
        actionTarget.userData = { ...group.userData };
        if (!carriedProps.bindExisting(product.key, group, followUp)) {
          placementHandled = true;
          placeSpawnedProduct(product);
          return false;
        }
        // Once attached, the product's `.position` is bone-local. Keep a world-space target proxy
        // for routing/facing/event context; the carried record still owns the real transient.
        const ordered = agent.orderAction(followUp, actionTarget, seat, product.def, legSeatAware);
        if (!ordered) {
          carriedProps.releaseBinding(product.key);
          placementHandled = true;
          placeSpawnedProduct(product);
        }
        return ordered;
      };
      if (!orderWithRequirements(followUp, group, product.def, direct) && !placementHandled) {
        placeSpawnedProduct(product);
      }
      return;
    }
    if (group.parent !== rt.world) rt.world.attach(group);
    accidents.setTransientPlacement(product.key, [sim.position.x, sim.position.z], true);
    if (!orderWithRequirements(followUp, group, product.def)) placeSpawnedProduct(product);
  };
  const runSpawnedProduct = (sourceAction: ActionDef, rule: SpawnedAssetRule, sourceTarget: THREE.Object3D) => {
    const product = createSpawnedProduct(sourceAction, rule);
    if (!product) return;
    const afterMatch = sourceAction.requiredAsset?.visitAfter
      ? requiredAssetMatch(sourceAction, sourceTarget)
      : null;
    if (sourceAction.requiredAsset?.visitAfter && afterMatch) {
      if (product.def.food) attachFoodProduct(product);
      if (queueRequiredVisit(afterMatch.value, () => launchSpawnedFollowUp(product))) return;
    } else if (sourceAction.requiredAsset?.visitAfter) {
      notifyMissingRequiredAsset(sourceAction, sourceTarget);
    }
    launchSpawnedFollowUp(product);
  };

  /** Action arrivals that belong to this module. True = handled, main.ts must not start the action. */
  const handleArrival = (a: ActiveAction): boolean => {
    if (a.action.id === CONTAINER_TRANSFER_ARRIVAL_ID) {
      completingContainerTransferArrival = true;
      agent.stopAction(true);
      completingContainerTransferArrival = false;
      return true;
    }
    if (a.action.id === REQUIRED_ASSET_VISIT_ID) {
      const pending = pendingRequiredVisit;
      pendingRequiredVisit = null;
      requiredVisitTransitioning = true;
      agent.stopAction(false);
      pending?.onArrive();
      requiredVisitTransitioning = false;
      return true;
    }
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
    return false;
  };

  /** Puts the meal on its reserved surface (or floor) and starts eating. False = nothing to eat. */
  const beginEating = (a: ActiveAction): boolean => {
    const key = a.target.userData?.accidentKey as string | undefined;
    const item = key && food.active?.key === key ? food.active : key ? food.activateDropped(key) : null;
    if (!key || !item) return false;
    if (a.target.userData?.autoSpawnedFollowUp) {
      const ref = foodSurface.get(key);
      const host = ref ? surfaceHosts().find((entry) => entry.key === ref.hostKey) : undefined;
      const socket = host && ref ? host.sockets[ref.index] : undefined;
      if (host && socket) {
        const resolved = surfaceSocketWorld(host, socket);
        const group = accidents.groupFor(key);
        if (group && group.parent !== rt.world) rt.world.attach(group);
        accidents.setTransientElevatedPlacement(key, resolved.pos, resolved.rotDeg, true);
      }
    } else {
      releaseFoodSurface(key);
      accidents.setTransientPlacement(key, [sim.position.x, sim.position.z], false);
    }
    food.beginEating(key);
    return true;
  };

  /** Stops that belong to this module's internal walk legs. True = fully handled. */
  const handleInternalStop = (a: ActiveAction, completed: boolean): boolean => {
    if (a.action.id === CONTAINER_TRANSFER_ARRIVAL_ID) {
      if (completed && completingContainerTransferArrival) finishContainerTransfer();
      else cancelContainerTransfer();
      return true;
    }
    if (a.action.id === REQUIRED_ASSET_VISIT_ID) {
      if (!requiredVisitTransitioning) {
        pendingRequiredVisit = null;
        if (food.active?.phase === 'carried') dropActiveFood();
      }
      return true;
    }
    return false;
  };

  const releaseCarriedProps = (a: ActiveAction, completed: boolean) => {
    // An "empty the can" prop visualizes the source's load; cancelling must not turn it into a new
    // world transient. A completed source phase keeps it for the destination leg.
    if (a.action.containerTransfer?.mode === 'empty') {
      if (!completed) carriedProps.stop(a, true);
    } else {
      carriedProps.stop(a, completed);
    }
  };

  /** Spawns whatever the completed action leaves behind and launches its follow-up. */
  const spawnCompletionProduct = (a: ActiveAction) => {
    const rule = a.action.spawnsAsset ?? legacySpawnRule(a.action, 'completion');
    if (rule) runSpawnedProduct(a.action, rule, a.target);
  };
  const spawnArrivalProduct = (a: ActiveAction) => {
    const rule = a.action.spawnsAsset ? null : legacySpawnRule(a.action, 'arrival');
    if (rule) runSpawnedProduct(a.action, rule, a.target);
  };

  /** A finished meal feeds the sim; an interrupted one is put down with what is left of it. */
  const finishEating = (a: ActiveAction, completed: boolean, progress: number) => {
    if (!completed) {
      if (!foodTransitioning) dropActiveFood(progress);
      return;
    }
    const active = food.active;
    if (active) {
      const eaten = food.completeEating(active.key, stats.needs.get('hunger') ?? 0);
      if (eaten) stats.refillNeed('hunger', eaten.hunger);
      releaseFoodSurface(active.key);
      accidents.despawnTransient(active.key);
    }
    if (a.action.producesWaste) handleProducedWaste(a.action.producesWaste);
  };

  /** "Throw away": reserves can capacity first, so a can that filled up meanwhile leaves the food. */
  const finishDiscarding = (a: ActiveAction) => {
    if (!garbage.depositAtNearestCan([sim.position.x, sim.position.z])) {
      postNotification('garbageUnavailable', 'No empty garbage can available');
      return;
    }
    const key = a.target.userData?.accidentKey as string | undefined;
    if (key && food.discard(key)) { releaseFoodSurface(key); accidents.despawnTransient(key); }
    else accidents.maybeCleanup(a.target, a.action.id);
  };

  /** Ages dropped food; perished items are swapped for their rotten asset on the same surface. */
  const tickPerishing = () => {
    for (const perished of food.tickDetailed(rt.hourNow())) {
      const socketRef = foodSurface.get(perished.key);
      accidents.despawnTransient(perished.key);
      releaseFoodSurface(perished.key);
      if (!perished.rottenAssetId) continue;
      const rotten = accidents.spawnTransient(perished.rottenAssetId, perished.pos, 0, rt.simClockSeconds);
      if (!rotten || !socketRef) continue;
      const host = surfaceHosts().find((entry) => entry.key === socketRef.hostKey);
      const socket = host?.sockets[socketRef.index];
      if (!host || !socket) continue;
      const resolved = nearestFreeSurfaceSocket([host], perished.pos, Infinity, () => false);
      if (!resolved || !surfaceOccupancy.claim(socketRef.hostKey, socketRef.index, surfaceOccupantId('transient', rotten.key))) continue;
      accidents.setTransientElevatedPlacement(rotten.key, resolved.pos, resolved.rotDeg, true);
    }
  };

  /** Drops everything map-bound without side effects (map switch / load). */
  const reset = () => {
    cancelContainerTransfer();
    foodTransitioning = false;
    pendingRequiredVisit = null;
  };
  const discardAllFood = () => { for (const item of [...food.all]) food.discard(item.key); };

  return {
    food, carriedProps, cancelCarry, cancelContainerTransfer, requirementAvailable, containerTransferAvailable,
    order: orderWithRequirements, handleArrival, handleInternalStop, beginEating, beginContainerTransfer,
    releaseCarriedProps, spawnCompletionProduct, spawnArrivalProduct, finishEating, finishDiscarding,
    handleProducedWaste, findExteriorDoorObject, tickPerishing, reset, discardAllFood,
  };
}
