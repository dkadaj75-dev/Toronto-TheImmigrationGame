// setout.test.ts — what an action gets out (game/setout.ts), steam and smoke (game/puffs.ts), looking
// straight ahead at a table (sim.ts), and fires (accidents.ts, survivalflow.ts). Run: npx tsx test/setout.test.ts
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { setOutPlace, SetOut } from '../game/setout';
import { PuffView, puffCount, puffsAt } from '../game/puffs';
import { boxOf } from '../game/picking';
import { Glide, standOf, stillToGo } from '../game/glide';
import { AccidentsController } from '../game/accidents';
import { createSurvivalFlow, type SurvivalFlowDeps } from '../game/survivalflow';
import { SimAgent, type ActiveAction } from '../game/sim';
import { bakeNavGrid } from '../game/nav';
import type { ActionDef, AssetDef, AssetsData, GameData, InteractionsData, MapData, TuningData } from '../game/data';
import type { Runtime } from '../game/runtime';

let failures = 0;
const check = (label: string, ok: boolean, detail: unknown = '') => { console.log(`${ok ? 'ok' : 'FAIL'} — ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`); if (!ok) failures++; };
const near = (a: readonly number[] | null, b: readonly number[], by = 1e-6) => !!a && a.every((value, i) => Math.abs(value - b[i]) < by);
const read = <T>(file: string): T => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8')) as T;
const live = { assets: read<AssetsData>('assets.json'), actions: read<InteractionsData>('interactions.json').actions, tuning: read<TuningData>('tuning.json') };
const known = new Map(live.assets.assets.map((def) => [def.id, def]));

{ // where it goes
  const stove = { pos: [0, 0, 0] as [number, number, number], rotDeg: 0, footprint: [0.6, 0.6] as const, spots: [[-0.15, 1, -0.15], [0.15, 1, -0.15], [-0.15, 1, 0.15], [0.15, 1, 0.15]] as [number, number, number][] };
  const cook = setOutPlace({ pos: [0, 0, 0.7], facingDeg: 180 }, 0.3, stove);
  check('the pan goes on the front burner by the right hand', near(cook, [0.15, 1, 0.15]), cook);
  const turned = setOutPlace({ pos: [0.7, 0, 0], facingDeg: 270 }, 0.3, { ...stove, rotDeg: 90 });
  check('also when the stove is turned', near(turned, [0.15, 1, -0.15]), turned);
  const table = { pos: [2, 0, 2] as [number, number, number], rotDeg: 0, footprint: [1.4, 0.8] as const, top: 0.74 };
  const seated = setOutPlace({ pos: [2.3, 0.45, 2.7], facingDeg: 180, sitting: true }, 0.2, table);
  check('dominoes lie on the table straight ahead', near(seated, [2.3, 0.74, 2.28], 0.03), seated);
  const upright = setOutPlace({ pos: [2.3, 0, 2.7], facingDeg: 180 }, 0.2, table);
  check('further from the edge for somebody who stands', !!upright && !!seated && upright[2] < seated[2], upright);
  check('without a table they go where the hands are', near(setOutPlace({ pos: [5, 0, 5], facingDeg: 90 }, 0.2, null, { height: 0.9, forward: 0.4 }), [5.4, 0.9, 5]));
  check('nothing hangs in the air at an unknown height', setOutPlace({ pos: [0, 0, 0], facingDeg: 0 }, 0.2, null) === null);
}

{ // while it lasts
  const world = new THREE.Group(), person = new THREE.Group(), target = new THREE.Group();
  person.position.set(0, 0, 0.7); target.userData.assetId = 'stove';
  const defs = new Map<string, AssetDef>([
    ['stove', { id: 'stove', footprint: [0.6, 0.6], workSpots: [[-0.15, 1, 0.1], [0.15, 1, 0.1]], interactions: [] } as unknown as AssetDef],
    ['pan', { id: 'pan', mesh: '', footprint: [0.3, 0.3], useHeight: 0.05, interactions: [] } as unknown as AssetDef]]);
  const setOut = new SetOut(() => world, (id) => defs.get(id));
  const start = (setsOut?: string): ActiveAction => ({ action: { id: 'cook', setsOut } as ActionDef, target, seat: null } as unknown as ActiveAction);
  const cooking = start('pan'), hands = setOut.begin(person, cooking, { height: 0.5 }, Math.PI);
  check('it is on the stove', world.children.length === 1 && near(world.children[0].position.toArray(), [0.15, 1, 0.1]), world.children[0]?.position);
  check('and the hands go there', near([hands.side!, hands.height!, hands.forward!], [-0.15, 1.05, 0.6]), hands);
  check('asking again gets out nothing more', setOut.begin(person, cooking, {}, Math.PI) === hands && world.children.length === 1);
  check('it belongs to nobody', world.children[0].userData.assetId === undefined);
  setOut.end(person);
  check('and is put away', !world.children.length);
  const plain = { height: 0.5 };
  check('an action that needs nothing changes nothing', setOut.begin(person, start(), plain, 0) === plain && !world.children.length);
}

{ // puffs
  const smoke = { at: [0, 1, 0] as [number, number, number], push: [0, 0.5, 0] as [number, number, number], size: [0.1, 0.4] as [number, number], seconds: 2, perSecond: 5, opacity: 0.4 };
  const now = puffsAt(smoke, 10.3);
  check('as many as authored', now.length === 10 && puffCount(smoke) === 10 && now.every(Boolean));
  check('they rise, grow and stay thin', now.every((puff) => puff!.at[1] >= 0.95 && puff!.at[1] < 2.1 && puff!.size > 0.07 && puff!.size < 0.5 && puff!.opacity >= 0 && puff!.opacity <= 0.4), now);
  check('the same moment always looks the same', JSON.stringify(now) === JSON.stringify(puffsAt(smoke, 10.3)));
  check('none left before it began', puffsAt(smoke, 10.3, 10.3).every((puff) => !puff) && puffsAt(smoke, 11.3, 10.3).filter(Boolean).length === 5, puffsAt(smoke, 11.3, 10.3).filter(Boolean).length);
  check('half filled in fields still make puffs', puffsAt({}, 3).every((puff) => !puff || [puff.size, puff.opacity, ...puff.at].every(Number.isFinite)));

  const view = new PuffView({ ...smoke, actions: ['cook'] }), shown = () => view.visible && view.children.some((sprite) => sprite.visible);
  view.update(1); check('no steam while nobody cooks', !shown());
  view.turn(true); view.update(0.5); check('it starts with the cooking', shown());
  view.turn(false); view.update(0.5); check('what is in the air stays a moment', shown());
  view.update(2.5); check('then it is gone', !shown());
  const pot = new THREE.Group(); pot.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2)), new PuffView(smoke));
  (pot.children[1] as PuffView).update(5);
  check('smoke is not part of the thing', boxOf(pot).max.y < 0.11, boxOf(pot).max.y);
}

{ // sitting at a table one looks straight ahead, not at its middle
  const map = { id: 'm', gridSize: 0.5, bounds: { w: 8, h: 8 }, floors: [{ id: 'f', polygon: [[0, 0], [8, 0], [8, 8], [0, 8]], material: 'wood' }], walls: [], doors: [], spawn: { pos: [1, 1], facingDeg: 0 }, placedObjects: [] } as unknown as MapData;
  const defs = new Map<string, AssetDef>([
    ['table', { id: 'table', category: 'table', footprint: [1.6, 0.8], interactions: ['play'] } as unknown as AssetDef],
    ['chair', { id: 'chair', category: 'seating', footprint: [0.5, 0.5], seatTarget: true, interactions: [] } as unknown as AssetDef]]);
  const table = new THREE.Group(), chair = new THREE.Group(), body = new THREE.Group();
  table.position.set(4, 0, 4); table.userData.assetId = 'table';
  chair.position.set(4.5, 0, 4.7); chair.rotation.y = Math.PI; chair.userData.assetId = 'chair';
  body.position.set(1, 0, 1);
  const agent = new SimAgent(body, bakeNavGrid(map), live.tuning, defs);
  agent.orderAction({ id: 'play', name: 'Play', needGains: {}, skillGains: {}, animation: 'sit_play', seatAware: true } as unknown as ActionDef, table, chair, defs.get('table'), true);
  for (let i = 0; i < 900 && !(agent.current && !agent.isMoving); i++) agent.update(1 / 30);
  for (let i = 0; i < 60; i++) agent.update(1 / 30);
  check('she sits down to play', agent.current?.action.id === 'play' && !!agent.current.seat, agent.current?.action.id);
  check('and looks straight ahead', Math.abs(Math.cos(body.rotation.y) + 1) < 1e-3, body.rotation.y);
}

{ // sitting down: there at once for the game, a moment later for the eye
  const holder = new THREE.Group(), body = new THREE.Group(); holder.add(body); body.position.y = 0.02;
  const seen = () => { holder.updateMatrixWorld(true); const at = body.getWorldPosition(new THREE.Vector3()); return [at.x, at.y, at.z]; };
  const facing = () => { const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion())); return [ahead.x, ahead.z]; };
  const glide = new Glide(body);
  holder.position.set(1, 0, 1); holder.rotation.y = Math.PI; // walks up, looking at the chair
  const from = standOf(holder);
  holder.position.set(1, 0.13, 0.3); holder.rotation.y = 0; // sits, looking away from it
  glide.start(from, 0.5, true);
  check('the body is still where it stood', near(seen(), [1, 0.02, 1]) && near(facing(), [0, -1]), [seen(), facing()]);
  glide.update(0.25); const half = seen();
  check('soon it is nearly there', half[2] > 0.3 && half[2] < 0.42 && half[1] > 0.12 && half[1] < 0.16, half);
  const up = standOf(holder); holder.position.set(1, 0, 1); holder.rotation.y = Math.PI;
  glide.start(up, 0.5, false);
  check('up again half-way: nothing jumps', near(seen(), half), [seen(), half]);
  glide.update(0.6); check('and it ends exactly where the person is', near(seen(), [1, 0.02, 1]) && near(facing(), [0, -1]), [seen(), facing()]);
  const floor = standOf(holder); holder.position.set(1, 0.3, 0.2);
  glide.start(floor, 0.5, true); glide.update(0.08);
  check('into bed over the footboard, not through it', seen()[1] > 0.4, seen());
  glide.stop(); check('a new map ends it at once', near(seen(), [1, 0.32, 0.2]), seen());
  check('sitting leads, getting up lags', stillToGo(0.4, true) < 0.25 && stillToGo(0.4, false) > 0.6 && stillToGo(1, true) === 0 && stillToGo(1, false) === 0);
}

{ // a fire burns on top of the thing, and whoever is putting it out does not run away
  const world = new THREE.Group(), stove = new THREE.Group();
  stove.userData.assetId = 'stove'; stove.position.set(3, 0, 3);
  stove.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 2, 0.6))); world.add(stove);
  const fire = { ...known.get('fire')!, mesh: '' }, data = { assets: { assets: [fire, { ...known.get('stove')!, useHeight: 0.93 }] }, tuning: live.tuning } as unknown as GameData;
  let spread = 0;
  const accidents = new AccidentsController(() => data, () => world, () => bakeNavGrid({ id: 'm', gridSize: 0.5, bounds: { w: 8, h: 8 }, floors: [{ id: 'f', polygon: [[0, 0], [8, 0], [8, 8], [0, 8]], material: 'wood' }], walls: [], doors: [], spawn: { pos: [1, 1], facingDeg: 0 }, placedObjects: [] } as unknown as MapData), () => {}, () => { spread++; });
  (accidents as unknown as { spawnFireOn(on: THREE.Object3D, now: number): void }).spawnFireOn(stove, 0);
  const flames = world.children.find((child) => child.userData.assetId === 'fire');
  check('flames come out of the stove top', Math.abs((flames?.position.y ?? 0) - 0.93) < 1e-6 && spread === 1, flames?.position);
  accidents.spawnTransient('fire', [1, 1], 0, 0);
  const onFloor = world.children.filter((child) => child.userData.assetId === 'fire').map((child) => child.position.y);
  check('a fire on the floor is on the floor', Math.min(...onFloor) === 0, onFloor);

  let interrupted = 0, doing: string | null = 'extinguish';
  const rt = { data: { tuning: live.tuning }, asset: () => known.get('fire'), anim: null } as unknown as Runtime;
  const survival = createSurvivalFlow(rt, { agent: { get pendingActionId() { return doing; } }, interrupt: () => { interrupted++; }, forceCooldown: () => {} } as unknown as SurvivalFlowDeps);
  survival.panic(); check('whoever is putting it out carries on', interrupted === 0);
  doing = 'watch_tv'; survival.panic(); check('everybody else drops everything', interrupted === 1);
  const first = read<{ rules: { action?: string; scoreBonus?: number }[] }>('behavior.json').rules.reduce((best, rule) => ((rule.scoreBonus ?? 0) > (best.scoreBonus ?? 0) ? rule : best));
  check('left alone, a fire comes before everything', first.action === 'extinguish', first);
}

{ // the shipped game
  const bad: string[] = [];
  for (const action of live.actions) {
    for (const id of [action.setsOut, action.carriedAsset?.assetId]) if (id && known.get(id)?.category !== 'transient') bad.push(`${action.id}: ${id}`);
    if (!action.setsOut) continue;
    for (const def of live.assets.assets.filter((asset) => asset.interactions.includes(action.id))) {
      if (!def.workSpots && def.useHeight === undefined && !def.surfaceSockets?.length) bad.push(`${action.id}: how high is ${def.id}?`);
    }
  }
  check('everything that is got out exists and has a place to go', !bad.length, bad);
  const lost = live.assets.assets.flatMap((def) => (def.puffs ?? []).flatMap((puffs) => [
    ...(puffs.actions ?? []).filter((id) => !live.actions.some((action) => action.id === id)), ...(puffs.states ?? []).filter((id) => !def.states?.some((state) => state.id === id))].map((id) => `${def.id}: ${id}`)));
  check('steam and smoke belong to real actions and states', !lost.length, lost);
}

if (failures) { console.error(`${failures} FAILURE(S)`); process.exit(1); }
console.log('All setout checks passed.');
