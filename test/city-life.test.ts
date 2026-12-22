// city-life.test.ts — pure logic behind the city: life counters, random events, achievements,
// transit, the home kept as it was, moving furniture parts and NPC wardrobe.
// Run: npx tsx test/city-life.test.ts
import * as THREE from 'three';
import type { AssetDef, EventsData, MapData } from '../game/data';
import { HomeStateKeeper } from '../game/homestate';
import { LIFE_COUNTERS, LifeStats } from '../game/lifestats';
import { MovingPartsController, PartMotion } from '../game/movingparts';
import { lookPartFor } from '../game/npclook';
import { ProgressTracker, conditionProgress, type ProgressData } from '../game/progress';
import type { EvalContext } from '../game/quests';
import { RandomEventScheduler, eligibleRandomEvents, pickWeighted, type RandomEventContext } from '../game/randomevents';
import { isLotOpen, lotViews, travelPhrase, type LotViewContext } from '../game/travel';

let failures = 0;
const check = (label: string, ok: boolean, detail: unknown = '') => { console.log(`${ok ? 'ok' : 'FAIL'} — ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`); if (!ok) failures++; };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const context = (extra: Partial<EvalContext> = {}): EvalContext => ({ needs: {}, skills: {}, funds: 100, time: { hour: 12, day: 1 }, vars: {}, quests: {}, counters: {}, ...extra });

{ // counters
  const life = new LifeStats();
  life.visitLot('park'); life.visitLot('park'); life.visitLot('bar'); life.add('earned', 50); life.add('earned', Number.NaN); life.set('friends', 3);
  check('repeat visits count, but as one place', life.get(LIFE_COUNTERS.lot('park')) === 2 && life.get('lotsVisited') === 2);
  check('bad amounts are ignored', life.get('earned') === 50);
  const copy = new LifeStats(); copy.restore(JSON.parse(JSON.stringify(life.serialize())));
  check('counters survive a save', JSON.stringify(copy.all) === JSON.stringify(life.all));
  copy.restore(undefined); check('an old save starts from zero', copy.get('earned') === 0);
}
{ // random events
  const data: EventsData = { schedule: { minHours: 5, maxHours: 5, graceHours: 10 }, events: [
    { id: 'home', effects: [], random: { weight: 1, places: ['home'] } },
    { id: 'bar', effects: [], random: { weight: 3, places: ['lot'], lots: ['bar'] } },
    { id: 'anywhere', effects: [], random: { weight: 1, places: ['lot'] } },
    { id: 'rich', effects: [], random: { weight: 1, places: ['home'] }, conditions: { var: 'funds', gte: 1000 } },
    { id: 'manual', effects: [] },
  ] };
  const at = (place: RandomEventContext['place'], mapId = '', blocked: string[] = []): RandomEventContext => ({ place, mapId, eval: context(), canFire: (def) => !blocked.includes(def.id) });
  const ids = (ctx: RandomEventContext) => eligibleRandomEvents(data, ctx).map((def) => def.id).join();
  check('place, lot list and conditions decide who is eligible', ids(at('home')) === 'home' && ids(at('lot', 'bar')) === 'bar,anywhere' && ids(at('lot', 'gym')) === 'anywhere' && ids(at('work')) === '');
  check('fired-out events are skipped', ids(at('lot', 'bar', ['bar'])) === 'anywhere');
  const pool = eligibleRandomEvents(data, at('lot', 'bar'));
  check('weights split the roll', pickWeighted(pool, () => 0.74)?.id === 'bar' && pickWeighted(pool, () => 0.76)?.id === 'anywhere' && pickWeighted([], () => 0) === null);
  const scheduler = new RandomEventScheduler(() => data, () => 0);
  check('nothing happens during the quiet start', scheduler.tick(8, () => at('home')) === null && scheduler.tick(17.9, () => at('home')) === null);
  check('then an event strikes', scheduler.tick(18, () => at('home'))?.id === 'home');
  check('and the next one waits', scheduler.tick(22.9, () => at('home')) === null && scheduler.tick(23, () => at('home'))?.id === 'home');
  check('an empty draw retries an hour later', scheduler.tick(28, () => at('work')) === null && scheduler.tick(28.5, () => at('home')) === null && scheduler.tick(29, () => at('home'))?.id === 'home');
  const restored = new RandomEventScheduler(() => data, () => 0); restored.restore(scheduler.serialize());
  check('the schedule survives a save', restored.tick(33.9, () => at('home')) === null && restored.tick(34, () => at('home')) !== null);
}
{ // achievements
  const data: ProgressData = { endings: [], achievements: [
    { id: 'rich', name: 'Rich', description: '', condition: { var: 'funds', gte: 400 } },
    { id: 'secret', name: 'Secret', description: 'x', hidden: true, condition: { var: 'counters.goose', gte: 1 } },
  ] };
  const tracker = new ProgressTracker(data); const earned: string[] = []; tracker.onEarned = (def) => earned.push(def.id);
  tracker.tick(context());
  check('progress is partial and secrets stay secret', near(tracker.views(context())[0].progress, 0.25) && tracker.views(context())[1].name === '???' && tracker.views(context())[1].progress === 0);
  tracker.tick(context({ funds: 400 })); tracker.tick(context({ funds: 0 }));
  check('earned once, kept for good', earned.join() === 'rich' && tracker.earnedCount === 1 && tracker.views(context({ funds: 0 }))[0].earned);
  const silent = new ProgressTracker(data); silent.onEarned = () => earned.push('again'); silent.restore(tracker.serialize()); silent.tick(context({ funds: 999 }));
  check('loading does not announce it again', earned.length === 1);
  check('any takes the closest route, all averages', near(conditionProgress({ any: [{ var: 'funds', gte: 200 }, { var: 'funds', gte: 1000 }] }, context()), 0.5)
    && near(conditionProgress({ all: [{ var: 'funds', gte: 100 }, { var: 'funds', gte: 200 }] }, context()), 0.75));
}
{ // transit
  check('opening hours may cross midnight', isLotOpen({ openHours: { from: 18, to: 4 } }, 2) && isLotOpen({ openHours: { from: 18, to: 4 } }, 23) && !isLotOpen({ openHours: { from: 18, to: 4 } }, 4) && isLotOpen({}, 3));
  const map = (id: string, lot?: object) => ({ id, name: id, lot }) as unknown as MapData;
  const maps = [map('house'), map('cafe', { tagline: '', travelMinutes: 30, fare: 3, openHours: { from: 9, to: 17 } }), map('vip', { tagline: '', travelMinutes: 0, conditions: { var: 'funds', gte: 5000 } })];
  const ctx = (extra: Partial<LotViewContext> = {}): LotViewContext => ({ hour: 12, funds: 10, currencyName: '$', currentMapId: 'house', eval: context(), ...extra });
  const reasons = (extra?: Partial<LotViewContext>) => lotViews(maps, ctx(extra)).map((view) => view.blockedReason);
  check('homes are not listed; open places are free to visit', reasons().join('|') === '|Locked');
  check('arrival time counts, not departure time', reasons({ hour: 8.6 })[0] === '' && reasons({ hour: 16.6 })[0] === 'Closed when you would arrive');
  check('fare, work and being there block the trip', reasons({ funds: 2 })[0] === 'Cannot afford the fare' && reasons({ busyReason: 'At work' })[0] === 'At work' && reasons({ currentMapId: 'cafe' })[0] === 'You are here');
  check('phrases rotate and never crash', travelPhrase(['a', 'b'], 3) === 'b' && travelPhrase([], 1).length > 0);
}
{ // home kept while away
  let fires = ['kitchen'];
  const keeper = new HomeStateKeeper<string[]>({ fires: { saveable: { serialize: () => fires, restore: (value) => { fires = value as string[]; } }, reset: () => { fires = []; } } });
  keeper.leaveHome({ id: 'house' } as MapData, ['sofa']); fires.push('barbecue');
  keeper.leaveHome({ id: 'park' } as MapData, ['bench']);
  check('lot to lot keeps the real home', keeper.home?.map.id === 'house' && keeper.home.placedObjects[0] === 'sofa' && fires.length === 0);
  check('saving while out stores the home', JSON.stringify(keeper.saveable('fires').serialize()) === '["kitchen"]');
  keeper.returnHome(); check('and it is as you left it', fires.join() === 'kitchen' && !keeper.isAway);
}
{ // moving parts
  const door = new PartMotion({ node: 'door', openSeconds: 1, closeSeconds: 0.5, holdSeconds: 2 });
  door.update(0.5, true); check('opens over openSeconds', near(door.openness, 0.5));
  door.update(0.5, true); check('fully open', door.openness === 1);
  for (let i = 0; i < 30; i++) door.update(0.1, true); check('closes by itself after holdSeconds', door.openness === 0);
  door.update(0, true); check('a paused game moves nothing', door.openness === 0);
  const flick = new PartMotion({ node: 'lid', openSeconds: 1 }); flick.trigger(); flick.update(0.5, false); flick.update(0.5, false);
  check('a very short action still opens the lid', flick.openness === 1);

  const object = new THREE.Group(); const node = new THREE.Object3D(); node.name = 'drawer'; node.position.set(1, 0, 0); object.add(node);
  let def = { id: 'a', movingParts: [{ node: 'drawer', slide: [0, 0, 0.5], openSeconds: 1, actions: ['open'] }, { node: 'missing' }] } as unknown as AssetDef;
  const controller = new MovingPartsController(() => def, () => undefined);
  controller.update(1, [object], new Map([[object, ['sit']]])); check('other actions leave it shut', node.position.z === 0);
  controller.update(1, [object], new Map([[object, ['open']]])); check('its own action slides it out', near(node.position.z, 0.5) && node.position.x === 1);
  def = { ...def }; controller.update(0.001, [object], new Map()); check('editing the asset while open does not shift the drawer', near(node.position.z, 0), node.position.z);
}
{ // wardrobe
  check('mesh names map to clothes', lookPartFor('SM_Pants_4002') === 'bottom' && lookPartFor('SM_Body_M_1001') === 'skin' && lookPartFor('Cube') === null);
}
if (failures) { console.error(`${failures} FAILURE(S)`); process.exit(1); }
console.log('All city-life checks passed.');
