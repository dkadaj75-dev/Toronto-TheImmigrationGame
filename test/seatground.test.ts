// seatground.test.ts — ROADMAP_NEXT item 2: sit-on-ground fallback for seat-aware actions
// (typically "Watch TV") when no eligible seat is within tuning.interaction.seatSearchRadius.
// Run: npx tsx test/seatground.test.ts
import * as THREE from 'three';
import { bakeNavGrid, isWalkable, worldToCell } from '../game/nav';
import { SimAgent, findSeatFor } from '../game/sim';
import { usePoseFor, useSpotFor } from '../game/facing';
import { actionAfterSourceFetch, firstLegSeatAware } from '../game/food';
import type { MapData, TuningData, GameData, AssetDef, ActionDef } from '../game/data';

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) console.log(`  ok  ${name}`);
  else { failures++; console.error(`FAIL  ${name} ${detail}`); }
}

const map: MapData = {
  id: 't', name: 't', gridSize: 0.5, bounds: { w: 20, h: 20 },
  floors: [{ id: 'f', polygon: [[0, 0], [20, 0], [20, 20], [0, 20]], material: 'wood' }],
  walls: [], doors: [], spawn: { pos: [1, 1], facingDeg: 0 }, placedObjects: [],
};
const tuning: TuningData = {
  simulation: { needsDecayTickSeconds: 1, activityGainTickSeconds: 2 },
  autonomy: { seekBelowThreshold: 30, stopAtThreshold: 95, postPlayerCommandCooldownSeconds: 10 },
  time: { secondsPerGameDay: 60, nightStartHour: 22, nightEndHour: 6 },
  economy: { startingFunds: 0, currencyName: '$' },
  movement: { walkSpeed: 4, arrivalRadius: 0.35 },
  camera: { minZoom: 4, maxZoom: 18, minPitchDeg: 30, maxPitchDeg: 70, panBoundsPadding: 2 },
  quests: { toastDurationSeconds: 4, completedLogLimit: 5 },
  character: { meshPath: '', heightMeters: 1.55, crossFadeSeconds: 0.25, walkClipSpeedReference: 2, sitHeight: 0.4, lieHeight: 0.7, clipMap: {} },
  interaction: { useSpotClearance: 0.4, seatViewDistance: 2.5, seatSearchRadius: 5 },
};

function asset(partial: Partial<AssetDef> = {}): AssetDef {
  return {
    id: 'a', name: 'A', category: 'misc', mesh: '', buyPrice: 0, sellPrice: 0, environmentScore: 0,
    footprint: [1, 1], interactions: [],
    ...partial,
  };
}

const tvDef = asset({ id: 'tv', name: 'TV', footprint: [1, 1], interactions: ['watch_tv'] });
const sofaDef = asset({ id: 'sofa', name: 'Sofa', footprint: [1, 1], interactions: ['sit'], seatTarget: true });

function makeWorld(seatPos: [number, number] | null, tvPos: [number, number] = [10, 10]) {
  const world = new THREE.Group();
  const tv = new THREE.Group();
  tv.position.set(tvPos[0], 0, tvPos[1]);
  tv.rotation.y = Math.PI; // rotDeg 180 → faces -Z, so a seat at z < tvPos.z is "in front"
  tv.userData.assetId = 'tv';
  world.add(tv);
  if (seatPos) {
    const sofa = new THREE.Group();
    sofa.position.set(seatPos[0], 0, seatPos[1]);
    sofa.userData.assetId = 'sofa';
    world.add(sofa);
  }
  return { world, tv };
}

const gameData = (): GameData => ({
  stats: { needs: [], skills: [] } as any,
  interactions: { actions: [] } as any,
  assets: { categories: [], assets: [tvDef, sofaDef] },
  map,
  tuning,
  simstate: {} as any,
  quests: { quests: [] } as any,
});

console.log('seatground.test — findSeatFor radius cutoff');
{
  // sofa 3m in front of the TV (within default radius 5) → eligible
  const { world, tv } = makeWorld([10, 7]);
  const seat = findSeatFor(world, gameData(), tv);
  check('seat within seatSearchRadius is found', seat !== null && seat.userData.assetId === 'sofa');

  // sofa 8m in front of the TV (beyond default radius 5) → ineligible, null
  const { world: world2, tv: tv2 } = makeWorld([10, 2]);
  const seat2 = findSeatFor(world2, gameData(), tv2);
  check('seat beyond seatSearchRadius is rejected (null)', seat2 === null, `${seat2}`);

  // no seat placed at all → null (pre-existing graceful fallback)
  const { world: world3, tv: tv3 } = makeWorld(null);
  const seat3 = findSeatFor(world3, gameData(), tv3);
  check('no seat placed → null', seat3 === null);

  check('a book is taken to the nearest seat, however far', findSeatFor(world2, gameData(), tv2, 'nearest')?.userData.assetId === 'sofa');
  // custom (tighter) seatSearchRadius via tuning
  const tightTuning: GameData = { ...gameData(), tuning: { ...tuning, interaction: { ...tuning.interaction, seatSearchRadius: 2 } } };
  const { world: world4, tv: tv4 } = makeWorld([10, 7]); // 3m away
  const seat4 = findSeatFor(world4, tightTuning, tv4);
  check('seatSearchRadius is tuning-driven (3m rejected at radius 2)', seat4 === null);

  const { world: nearestWorld, tv: nearestTarget } = makeWorld([10, 12]); // behind the TV
  check('target-facing strategy rejects a seat behind the target', findSeatFor(nearestWorld, gameData(), nearestTarget) === null);
  check('nearest strategy accepts the same nearby seat for self-contained reading',
    findSeatFor(nearestWorld, gameData(), nearestTarget, 'nearest')?.userData.assetId === 'sofa');
}

console.log('seatground.test — sit ON a seat: the target is its own seat (B10 bug fix)');
{
  // Ordering a seat-aware "Sit" on the sofa itself must resolve the sofa as the seat — it used
  // to return null (the loop excludes `target`), flagging groundSit and sitting the sim on the
  // floor at the walk-up spot beside the furniture.
  const { world } = makeWorld([10, 7]);
  const sofa = world.children.find((o) => o.userData.assetId === 'sofa')!;
  const seat = findSeatFor(world, gameData(), sofa);
  check('seat-aware action on a seatTarget resolves the target itself', seat === sofa);

  // ...even when another seat sits in front of it (must NOT get teleported to the other chair)
  const { world: world2 } = makeWorld([10, 7]);
  const other = new THREE.Group();
  other.position.set(10, 0, 5); // 2m "in front" (sofa rotDeg 0 → faces +Z... either way: target wins)
  other.userData.assetId = 'sofa';
  world2.add(other);
  const sofa2 = world2.children.find((o) => o !== other && o.userData.assetId === 'sofa')!;
  check('target seat wins over any other nearby seat', findSeatFor(world2, gameData(), sofa2) === sofa2);

  // non-seat targets (TV) are unaffected — still search for a seat in front
  const { world: world3, tv: tv3 } = makeWorld([10, 7]);
  const seat3 = findSeatFor(world3, gameData(), tv3);
  check('non-seatTarget target still searches for a seat', seat3 !== null && seat3.userData.assetId === 'sofa');
}
{
  // End-to-end: ordering the seat-aware Sit on the sofa perches the sim ON the sofa (usePoseFor
  // footprint center + tuning sitHeight), not groundSit at the approach spot.
  const grid = bakeNavGrid(map);
  const { world } = makeWorld([10, 7]);
  const sofa = world.children.find((o) => o.userData.assetId === 'sofa')!;
  const obj = new THREE.Group(); obj.position.set(1, 0, 1);
  const agent = new SimAgent(obj, grid, tuning, new Map<string, AssetDef>([['tv', tvDef], ['sofa', sofaDef]]));
  const sitAction: ActionDef = {
    id: 'sit', name: 'Sit', needGains: { comfort: 1 }, skillGains: {}, animation: 'sit_idle',
    autonomyEligible: true, primaryNeed: 'comfort', seatAware: true,
  };
  const seat = findSeatFor(world, gameData(), sofa);
  agent.orderAction(sitAction, sofa, seat, sofaDef, sitAction.seatAware);
  for (let i = 0; i < 600 && !agent.current; i++) agent.update(1 / 30);
  check('sit on sofa → groundSit not set', !!agent.current && !agent.current!.groundSit);
  check('sit on sofa → sim perches at the sofa position', Math.abs(obj.position.x - 10) < 1e-6 && Math.abs(obj.position.z - 7) < 1e-6, `${obj.position.x},${obj.position.z}`);
  check('sit on sofa → sim perches at tuning sitHeight', Math.abs(obj.position.y - 0.4) < 1e-6, `${obj.position.y}`);
}

console.log('seatground.test — orderAction groundSit decision');
const watchTvAction: ActionDef = {
  id: 'watch_tv', name: 'Watch TV', needGains: { fun: 2.5 }, skillGains: {}, animation: 'sit_idle',
  autonomyEligible: true, primaryNeed: 'fun', seatAware: true,
};
const assetsById = new Map<string, AssetDef>([['tv', tvDef], ['sofa', sofaDef]]);
{
  // seat found and reachable → groundSit is falsy, sim ends up on the seat (unchanged behavior)
  const grid = bakeNavGrid(map);
  const { world, tv } = makeWorld([10, 7]);
  const obj = new THREE.Group(); obj.position.set(1, 0, 1);
  const agent = new SimAgent(obj, grid, tuning, assetsById);
  const seat = findSeatFor(world, gameData(), tv);
  agent.orderAction(watchTvAction, tv, seat, tvDef, watchTvAction.seatAware);
  for (let i = 0; i < 600 && !agent.current; i++) agent.update(1 / 30);
  check('seat found → groundSit not set', !!agent.current && !agent.current!.groundSit);
  check('seat found → sim ends up at the seat position', Math.abs(obj.position.x - 10) < 1e-6 && Math.abs(obj.position.z - 7) < 1e-6, `${obj.position.x},${obj.position.z}`);
}
{
  // no eligible seat within radius → groundSit true, sim sits at its walked-to spot (ground, y=0)
  const grid = bakeNavGrid(map);
  const { world, tv } = makeWorld([10, 2]); // 8m away, beyond default radius 5
  const obj = new THREE.Group(); obj.position.set(1, 0, 1);
  const agent = new SimAgent(obj, grid, tuning, assetsById);
  const seat = findSeatFor(world, gameData(), tv);
  agent.orderAction(watchTvAction, tv, seat, tvDef, watchTvAction.seatAware);
  for (let i = 0; i < 600 && !agent.current; i++) agent.update(1 / 30);
  check('no eligible seat → groundSit is set', !!agent.current && agent.current!.groundSit === true);
  check('groundSit → sim stays at ground height (y=0)', Math.abs(obj.position.y) < 1e-6, `${obj.position.y}`);
  check('groundSit → sim does NOT snap onto the TV itself', !(Math.abs(obj.position.x - 10) < 1e-6 && Math.abs(obj.position.z - 2) < 1e-6));
  // still faces the target (existing "face the target" step in sim.ts's update(), unaffected by groundSit)
  const dx = tv.position.x - obj.position.x, dz = tv.position.z - obj.position.z;
  const expectedYaw = Math.atan2(dx, dz);
  check('groundSit still faces the TV', Math.abs(obj.rotation.y - expectedYaw) < 1e-3, `${obj.rotation.y} vs ${expectedYaw}`);
}
{
  // a non-seat-aware action never sets groundSit, even with no seat passed (unrelated actions e.g. "cook")
  const grid = bakeNavGrid(map);
  const obj = new THREE.Group(); obj.position.set(1, 0, 1);
  const target = new THREE.Group(); target.position.set(3, 0, 3); target.userData.assetId = 'sofa';
  const agent = new SimAgent(obj, grid, tuning, assetsById);
  const plainAction: ActionDef = { id: 'sit', name: 'Sit', needGains: {}, skillGains: {}, animation: 'sit', autonomyEligible: false, primaryNeed: null };
  agent.orderAction(plainAction, target, null, sofaDef, false);
  for (let i = 0; i < 600 && !agent.current; i++) agent.update(1 / 30);
  check('non-seat-aware action never sets groundSit', !!agent.current && !agent.current!.groundSit);
}

console.log('seatground.test — blocked furniture pivot routes to the seat front, then uses the exact authored perch');
{
  // Regression fixture for the live-condo failure: furniture footprints are included in the nav
  // bake, and the first walkable cell found around this sofa's blocked pivot is on the far side of
  // a wall. The sofa's own front use spot is reachable. The old routeToPivot path rejected the
  // already-resolved sofa, fell through to the TV, and set groundSit — visually sitting at the TV.
  const routedMap: MapData = {
    id: 'seat-route', name: 'seat-route', gridSize: 0.5, bounds: { w: 6, h: 6 },
    floors: [{ id: 'f', polygon: [[0, 0], [6, 0], [6, 6], [0, 6]], material: 'wood' }],
    walls: [{ from: [3.5, 0], to: [3.5, 6] }], doors: [],
    spawn: { pos: [1, 1], facingDeg: 0 },
    placedObjects: [
      { asset: 'sofa_pose', pos: [3, 3], rotDeg: 270 },
      { asset: 'tv_pose', pos: [1, 3], rotDeg: 90 },
    ],
  };
  const posedSofaDef = asset({
    id: 'sofa_pose', name: 'Posed sofa', footprint: [3, 1], interactions: ['sit'], seatTarget: true,
    usePose: { sit: { offset: [0, 0.15], y: 0.05 } },
  });
  const posedTvDef = asset({ id: 'tv_pose', name: 'TV', footprint: [1, 1], interactions: ['watch_tv'] });
  const routedAssets = { categories: [], assets: [posedSofaDef, posedTvDef] };
  const routedData: GameData = { ...gameData(), map: routedMap, assets: routedAssets };
  const routedWorld = new THREE.Group();
  const posedSofa = new THREE.Group();
  posedSofa.position.set(3, 0, 3); posedSofa.rotation.y = THREE.MathUtils.degToRad(270); posedSofa.userData.assetId = 'sofa_pose';
  const posedTv = new THREE.Group();
  posedTv.position.set(1, 0, 3); posedTv.rotation.y = THREE.MathUtils.degToRad(90); posedTv.userData.assetId = 'tv_pose';
  routedWorld.add(posedSofa, posedTv);
  const routedGrid = bakeNavGrid(routedMap, routedAssets);
  const routedById = new Map<string, AssetDef>([['sofa_pose', posedSofaDef], ['tv_pose', posedTvDef]]);
  const expectedPerch = usePoseFor('sit', { pos: [3, 3], rotDeg: 270 }, posedSofaDef, tuning);

  const watchObj = new THREE.Group(); watchObj.position.set(1, 0, 1);
  const watchAgent = new SimAgent(watchObj, routedGrid, tuning, routedById);
  const watchSeat = findSeatFor(routedWorld, routedData, posedTv);
  check('Watch TV resolves the sofa before routing', watchSeat === posedSofa);
  check('Watch TV can route to the reachable front of a nav-blocking sofa', watchAgent.orderAction(watchTvAction, posedTv, watchSeat, posedTvDef, true));
  for (let i = 0; i < 600 && !watchAgent.current; i++) watchAgent.update(1 / 30);
  check('Watch TV keeps the resolved sofa instead of falling back to groundSit at the TV', !!watchAgent.current && watchAgent.current.seat === posedSofa && !watchAgent.current.groundSit);
  check('Watch TV lands at the sofa authored usePose',
    Math.abs(watchObj.position.x - expectedPerch.pos[0]) < 1e-6
      && Math.abs(watchObj.position.z - expectedPerch.pos[1]) < 1e-6
      && Math.abs(watchObj.position.y - expectedPerch.y) < 1e-6,
    `${watchObj.position.toArray()} vs ${JSON.stringify(expectedPerch)}`);
  const watchYaw = Math.atan2(posedTv.position.x - watchObj.position.x, posedTv.position.z - watchObj.position.z);
  check('Watch TV faces the TV from the sofa', Math.abs(watchObj.rotation.y - watchYaw) < 1e-6, `${watchObj.rotation.y} vs ${watchYaw}`);

  const sitObj = new THREE.Group(); sitObj.position.set(1, 0, 1);
  const sitAgent = new SimAgent(sitObj, routedGrid, tuning, routedById);
  const directSeat = findSeatFor(routedWorld, routedData, posedSofa);
  const directSit: ActionDef = { ...watchTvAction, id: 'sit', name: 'Sit', primaryNeed: 'comfort' };
  check('direct Sit can route to the same sofa front', sitAgent.orderAction(directSit, posedSofa, directSeat, posedSofaDef, true));
  for (let i = 0; i < 600 && !sitAgent.current; i++) sitAgent.update(1 / 30);
  check('direct Sit position/height exactly match the preview usePoseFor transform',
    Math.abs(sitObj.position.x - expectedPerch.pos[0]) < 1e-6
      && Math.abs(sitObj.position.z - expectedPerch.pos[1]) < 1e-6
      && Math.abs(sitObj.position.y - expectedPerch.y) < 1e-6,
    `${sitObj.position.toArray()} vs ${JSON.stringify(expectedPerch)}`);
  check('direct Sit keeps the authored usePose facing instead of turning back toward its own pivot',
    Math.abs(sitObj.rotation.y - THREE.MathUtils.degToRad(expectedPerch.facingDeg)) < 1e-6,
    `${THREE.MathUtils.radToDeg(sitObj.rotation.y)}° vs ${expectedPerch.facingDeg}°`);

  // B10-8 regression: B10-5 routes to a walkable seat-front cell, then snaps inside the blocked
  // sofa footprint. The saved pre-perch pose must be the exact walkable endpoint (not merely
  // within arrivalRadius on the furniture side). Stopping restores it, and an unrelated far move
  // order must route successfully instead of getting trapped by an arbitrary normalized start.
  sitAgent.stopAction();
  check('stopping a blocked-footprint seat restores a walkable stand cell',
    isWalkable(routedGrid, worldToCell(routedGrid, sitObj.position.x, sitObj.position.z)),
    `${sitObj.position.x},${sitObj.position.z}`);
  check('far goTo succeeds after stopping the seated action', sitAgent.goTo(1, 5));
  for (let i = 0; i < 600 && sitAgent.isMoving; i++) sitAgent.update(1 / 30);
  check('far goTo completes after the seated action', !sitAgent.isMoving
    && Math.hypot(sitObj.position.x - 1.25, sitObj.position.z - 5.25) < 1e-6,
    `${sitObj.position.x},${sitObj.position.z}`);
}

console.log('seatground.test - B10-12 precise standing approach remains navigable after action');
{
  const stoveDef = asset({
    id: 'stove_like', name: 'Stove-like asset', category: 'appliances', footprint: [1, 1],
    interactions: ['cook'],
  });
  const stoveMap: MapData = {
    id: 'stove-route', name: 'stove-route', gridSize: 0.5, bounds: { w: 6, h: 6 },
    floors: [{ id: 'f', polygon: [[0, 0], [6, 0], [6, 6], [0, 6]], material: 'wood' }],
    walls: [], doors: [], spawn: { pos: [1, 1], facingDeg: 0 },
    placedObjects: [{ asset: 'stove_like', pos: [3, 3], rotDeg: 0 }],
  };
  const stoveGrid = bakeNavGrid(stoveMap, { categories: [], assets: [stoveDef] });
  const stove = new THREE.Group();
  stove.position.set(3, 0, 3); stove.userData.assetId = 'stove_like';
  const sim = new THREE.Group(); sim.position.set(1, 0, 1);
  const agent = new SimAgent(sim, stoveGrid, tuning, new Map([['stove_like', stoveDef]]));
  const cook: ActionDef = {
    id: 'cook', name: 'Cook', needGains: {}, skillGains: {}, animation: 'stand_use',
    autonomyEligible: false, primaryNeed: null,
  };
  const exact = useSpotFor({ pos: [3, 3], rotDeg: 0 }, stoveDef, tuning);
  check('stove-like standing action can route to its approach', agent.orderAction(cook, stove, null, stoveDef));
  for (let i = 0; i < 600 && !agent.current; i++) agent.update(1 / 30);
  check('standing action uses the exact useSpotFor point instead of the cell center',
    !!agent.current && Math.hypot(sim.position.x - exact[0], sim.position.z - exact[1]) < 1e-6,
    `${sim.position.x},${sim.position.z} vs ${exact[0]},${exact[1]}`);
  agent.stopAction(true);
  check('post-action exact standing point remains in a walkable cell',
    isWalkable(stoveGrid, worldToCell(stoveGrid, sim.position.x, sim.position.z)));
  check('post-action goTo succeeds from the exact standing point', agent.goTo(1, 5));
  for (let i = 0; i < 600 && agent.isMoving; i++) agent.update(1 / 30);
  check('post-action goTo completes from the exact standing point', !agent.isMoving
    && Math.hypot(sim.position.x - 1.25, sim.position.z - 5.25) < 1e-6,
    `${sim.position.x},${sim.position.z}`);
}

console.log('seatground.test — faceTarget (B9-1 follow-up): per-action opt-out of the post-arrival face-the-target rotation');
{
  // faceTarget: false (e.g. read_book) → sim keeps whatever facing applyPose/usePose gave it;
  // the target-facing rotation in sim.ts's update() must be skipped entirely.
  const grid = bakeNavGrid(map);
  const { world } = makeWorld([10, 7], [3, 3]); // target far off-axis from the seat so any
  // face-the-target rotation would be obviously different from the seat's own (unrotated) pose
  const sofa = world.children.find((o) => o.userData.assetId === 'sofa')!;
  const obj = new THREE.Group(); obj.position.set(1, 0, 1);
  const agent = new SimAgent(obj, grid, tuning, assetsById);
  const readBookAction: ActionDef = {
    id: 'read_book', name: 'Read a book', needGains: { fun: 1 }, skillGains: {}, animation: 'sit_idle',
    autonomyEligible: true, primaryNeed: 'fun', seatAware: true, faceTarget: false,
  };
  const seat = findSeatFor(world, gameData(), sofa);
  agent.orderAction(readBookAction, sofa, seat, sofaDef, readBookAction.seatAware);
  for (let i = 0; i < 600 && !agent.current; i++) agent.update(1 / 30);
  const targetDx = 3 - obj.position.x, targetDz = 3 - obj.position.z;
  const yawTowardTarget = Math.atan2(targetDx, targetDz);
  check('faceTarget:false → sim does NOT rotate to face the target', Math.abs(obj.rotation.y - yawTowardTarget) > 1e-3, `${obj.rotation.y} vs ${yawTowardTarget}`);
  // sofaDef has no facingDeg/usePose override → usePoseFor's default facing is the sofa's own
  // rotDeg (0 here) — confirm the sim kept exactly that, not some other stray rotation.
  check('faceTarget:false → sim keeps the seat\'s own usePose facing (0 rad, sofa rotDeg 0)', Math.abs(obj.rotation.y) < 1e-6, `${obj.rotation.y}`);
}
{
  // faceTarget absent (e.g. watch_tv) → existing behavior unchanged: rotates to face the target.
  const grid = bakeNavGrid(map);
  const { world, tv } = makeWorld([10, 7]);
  const obj = new THREE.Group(); obj.position.set(1, 0, 1);
  const agent = new SimAgent(obj, grid, tuning, assetsById);
  const seat = findSeatFor(world, gameData(), tv);
  agent.orderAction(watchTvAction, tv, seat, tvDef, watchTvAction.seatAware);
  for (let i = 0; i < 600 && !agent.current; i++) agent.update(1 / 30);
  const dx = tv.position.x - obj.position.x, dz = tv.position.z - obj.position.z;
  const expectedYaw = Math.atan2(dx, dz);
  check('faceTarget absent → sim still rotates to face the target (unchanged default)', Math.abs(obj.rotation.y - expectedYaw) < 1e-3, `${obj.rotation.y} vs ${expectedYaw}`);
}

console.log('seatground.test — B10-6 bookshelf source leg followed by seat leg');
{
  const bookshelfDef = asset({ id: 'bookshelf', name: 'Bookshelf', interactions: ['read_book'] });
  const readingSofaDef = asset({ id: 'reading_sofa', name: 'Reading sofa', seatTarget: true, interactions: ['sit'] });
  const readingData: GameData = {
    ...gameData(),
    assets: { categories: [], assets: [bookshelfDef, readingSofaDef] },
  };
  const readingWorld = new THREE.Group();
  const bookshelf = new THREE.Group();
  bookshelf.position.set(4, 0, 4); bookshelf.userData.assetId = 'bookshelf';
  const readingSofa = new THREE.Group();
  readingSofa.position.set(4, 0, 6); readingSofa.rotation.y = Math.PI; readingSofa.userData.assetId = 'reading_sofa';
  readingWorld.add(bookshelf, readingSofa);
  const readerObj = new THREE.Group(); readerObj.position.set(1, 0, 1);
  const reader = new SimAgent(readerObj, bakeNavGrid(map), tuning,
    new Map<string, AssetDef>([['bookshelf', bookshelfDef], ['reading_sofa', readingSofaDef]]));
  const readBookAction: ActionDef = {
    id: 'read_book', name: 'Read a book', needGains: { fun: 1 }, skillGains: { english: 0.04 },
    animation: 'sit_idle', autonomyEligible: true, primaryNeed: 'fun', seatAware: true,
    fetchBeforeSeat: true, faceTarget: false,
  };
  const arrivals: string[] = [];
  reader.onActionStart = (active) => {
    if (active.action.fetchBeforeSeat) {
      arrivals.push('bookshelf');
      const seat = findSeatFor(readingWorld, readingData, active.target);
      reader.orderAction(actionAfterSourceFetch(active.action), active.target, seat, bookshelfDef, true);
    } else {
      arrivals.push('seat');
    }
  };
  const firstLegIsSeatAware = firstLegSeatAware(readBookAction);
  check('read_book initial order targets the bookshelf rather than resolving a seat', !firstLegIsSeatAware
    && reader.orderAction(readBookAction, bookshelf, null, bookshelfDef, firstLegIsSeatAware));
  for (let i = 0; i < 1200 && arrivals.length < 2; i++) reader.update(1 / 30);
  check('read_book arrives at bookshelf before its seat', arrivals.join('>') === 'bookshelf>seat', arrivals.join('>'));
  check('read_book second leg finishes perched on the resolved sofa', reader.current?.seat === readingSofa
    && Math.abs(readerObj.position.x - readingSofa.position.x) < 1e-6
    && Math.abs(readerObj.position.z - readingSofa.position.z) < 1e-6,
    `${readerObj.position.x},${readerObj.position.z}`);
  check('read_book keeps the sofa authored facing after the fetch', Math.abs(readerObj.rotation.y - Math.PI) < 1e-6,
    `${readerObj.rotation.y}`);
}

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall seatground tests passed');
