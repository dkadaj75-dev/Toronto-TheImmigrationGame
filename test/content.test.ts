// content.test.ts — integrity of the authored game: every id and file the data mentions exists, and
// every goal is reachable. Runs against LIVE data, so a rename in one tool that breaks another file
// is caught here instead of in play. Run: npx tsx test/content.test.ts

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { InteractionsData, AssetsData, Condition, EventEffect, EventsData, JobsData, MapData, NotificationsData, QuestsData, SimStateData, StatsData, TuningData, VisasData } from '../game/data';
import { isNpcAvailable, type NpcsData } from '../game/npc';
import { bakeNavGrid, isWalkable, reachableFrom, wallBetween, worldToCell } from '../game/nav';
import { facingVector, standSpotsFor } from '../game/facing';
import { whatStandsWhere, type StandingThing } from '../game/surfaces';
import type { SocialData } from '../game/social';
import { ENGINE_ENDINGS, type ProgressData } from '../game/progress';
import { LIFE_COUNTERS } from '../game/lifestats';
import { MAX_EVENT_DEPTH, eventOptions } from '../game/events';
import { placeSettingFor } from '../game/surfaces';

let failures = 0;
const check = (name: string, problems: string[]) => {
  if (!problems.length) { console.log(`  ok  ${name}`); return; }
  failures++; console.error(`FAIL  ${name}: ${[...new Set(problems)].slice(0, 12).join(' | ')}`);
};
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = <T>(file: string): T => JSON.parse(readFileSync(join(root, 'data', file), 'utf8')) as T;

const assets = read<AssetsData>('assets.json'), actions = read<InteractionsData>('interactions.json'), stats = read<StatsData>('stats.json');
const events = read<EventsData>('events.json'), quests = read<QuestsData>('quests.json'), simstate = read<SimStateData>('simstate.json');
const jobs = read<JobsData>('jobs.json'), visas = read<VisasData>('visas.json'), npcs = read<NpcsData>('npcs.json'), social = read<SocialData>('social.json');
const progress = read<ProgressData>('progress.json'), notifications = read<NotificationsData>('notifications.json'), tuning = read<TuningData>('tuning.json');
const maps = readdirSync(join(root, 'data/maps')).filter((file) => file.endsWith('.json') && file !== 'index.json').map((file) => read<MapData>(`maps/${file}`));

const ids = (list: readonly { id: string }[]) => new Set(list.map((entry) => entry.id));
const A = { asset: ids(assets.assets), action: ids(actions.actions), event: ids(events.events), quest: ids(quests.quests), need: ids(stats.needs), skill: ids(stats.skills),
  trait: ids(stats.personality ?? []), variable: ids(simstate.variables), job: ids(jobs.jobs), visa: ids(visas.visas), npc: ids(npcs.npcs), social: ids(social.interactions),
  map: ids(maps), ending: ids(progress.endings), note: new Set(Object.keys(notifications.events)) };

console.log('content.test — no duplicate ids');
for (const [name, list] of Object.entries({ assets: assets.assets, actions: actions.actions, events: events.events, quests: quests.quests, jobs: jobs.jobs, visas: visas.visas, npcs: npcs.npcs, achievements: progress.achievements, endings: progress.endings })) {
  const seen = new Set<string>();
  check(name, (list as { id: string }[]).filter(({ id }) => seen.has(id) || !seen.add(id)).map(({ id }) => id));
}

{
  const states = tuning.character?.clipMap ?? {};
  check('every social interaction has a movement', social.interactions.filter((i) => i.animation && !states[i.animation]).map((i) => `${i.id}: ${i.animation}`));
}

console.log('content.test — effects');
const effects: [string, EventEffect][] = events.events.flatMap((def) => [
  ...def.effects, ...(def.choices ?? []).flatMap((choice) => [...choice.effects, ...(choice.failEffects ?? [])]),
].map((effect): [string, EventEffect] => [def.id, effect]));
const customCounters = new Set(effects.flatMap(([, effect]) => (effect.type === 'counter' ? [effect.counter] : [])));
check('every effect points at something real', effects.flatMap(([where, e]) => {
  const bad = (ok: boolean, what: string) => (ok ? [] : [`${where}: ${e.type} ${what}`]);
  switch (e.type) {
    case 'notification': return bad(A.note.has(e.event), e.event);
    case 'setVar': return bad(A.variable.has(e.var), e.var);
    case 'grantVisa': return bad(A.visa.has(e.statusId), e.statusId);
    case 'unlockAsset': case 'spawnTransient': return bad(A.asset.has(e.asset), e.asset);
    case 'needDelta': return bad(A.need.has(e.need), e.need);
    case 'skillDelta': return bad(A.skill.has(e.skill), e.skill);
    case 'relationshipDelta': return bad(!e.npc || A.npc.has(e.npc), e.npc ?? '');
    case 'grantContact': return bad(A.npc.has(e.npc), e.npc);
    case 'fireEvent': return bad(eventOptions(e).length > 0 && eventOptions(e).every((id) => A.event.has(id)), eventOptions(e).join());
    case 'ending': return bad(A.ending.has(e.ending), e.ending);
    default: return [];
  }
}));
const depth = (id: string, seen: string[] = []): number => seen.includes(id) ? Infinity
  : 1 + Math.max(0, ...effects.flatMap(([where, e]) => (where === id && e.type === 'fireEvent' ? eventOptions(e).map((next) => depth(next, [...seen, id])) : [])));
check('no event chain loops or outruns the depth cap', events.events.filter((def) => depth(def.id) > MAX_EVENT_DEPTH).map((def) => def.id));
check('dilemmas offer 2–4 answers and at least one is always available', events.events.filter((def) => def.choices)
  .filter((def) => def.choices!.length < 2 || def.choices!.length > 4 || def.choices!.every((choice) => choice.conditions)).map((def) => def.id));
check('random events are dilemmas or do something', events.events.filter((def) => def.random && !def.choices?.length && !def.effects.length).map((def) => def.id));
check('random events name real places', events.events.flatMap((def) => (def.random?.lots ?? []).filter((lot) => !maps.find((map) => map.id === lot)?.lot).map((lot) => `${def.id}: ${lot}`)));

console.log('content.test — conditions');
const counterIds = new Set<string>([...Object.values(LIFE_COUNTERS).filter((value): value is Exclude<typeof value, (id: string) => string> => typeof value === 'string'), ...customCounters]);
const counterOk = (id: string) => counterIds.has(id)
  || (id.startsWith('action.') && A.action.has(id.slice(7))) || (id.startsWith('event.') && A.event.has(id.slice(6)))
  || (id.startsWith('social.') && A.social.has(id.slice(7))) || (id.startsWith('lot.') && !!maps.find((map) => map.id === id.slice(4))?.lot);
const conditions: [string, Condition][] = [
  ...actions.actions.map((x) => [`action ${x.id}`, x.conditions]), ...quests.quests.flatMap((x) => [[`quest ${x.id}`, x.trigger], [`quest ${x.id}`, x.completion]]),
  ...events.events.flatMap((x) => [[`event ${x.id}`, x.conditions], ...(x.choices ?? []).map((c) => [`event ${x.id}`, c.conditions])]),
  ...jobs.jobs.flatMap((x) => [[`job ${x.id}`, x.requirements], ...x.levels!.map((l) => [`job ${x.id}`, l.requirements])]), ...visas.visas.map((x) => [`visa ${x.id}`, x.requirements]),
  ...social.interactions.map((x) => [`social ${x.id}`, x.conditions]), ...progress.achievements.map((x) => [`achievement ${x.id}`, x.condition]),
  ...maps.flatMap((x) => [[`map ${x.id}`, x.rental?.availability], [`map ${x.id}`, x.lot?.conditions]]),
].filter((entry): entry is [string, Condition] => !!entry[1]);
const numeric = /^(needs|skills|personality|counters|relationships)\.|^(funds|creditScore|happiness|time\.hour|time\.day|job\.level)$/;
check('every condition reads a real value, with an operator that can work', conditions.flatMap(([where, condition]) => {
  const walk = (node: Condition): string[] => {
    if ('all' in node) return node.all.flatMap(walk);
    if ('any' in node) return node.any.flatMap(walk);
    const [space, ...rest] = node.var.split('.'), id = rest.join('.');
    const value = node.eq ?? node.neq;
    const known = { needs: A.need.has(id), skills: A.skill.has(id), personality: A.trait.has(id), vars: A.variable.has(id), counters: counterOk(id), relationships: A.npc.has(id),
      quests: A.quest.has(id.replace(/\.state$/, '')) && ['locked', 'active', 'done'].includes(String(value)), place: id === 'isHome' ? typeof value === 'boolean' : A.map.has(String(value)) }[space] ?? numeric.test(node.var);
    if (!known) return [`${where}: ${JSON.stringify(node)}`];
    const type = simstate.variables.find((entry) => entry.id === id)?.type;
    if ((node.gte !== undefined || node.lte !== undefined) && !numeric.test(node.var) && !(space === 'vars' && type === 'number')) return [`${where}: ${node.var} is not a number`];
    if (node.var === 'vars.visaStatus' && !A.visa.has(String(value))) return [`${where}: unknown visa ${value}`];
    if (node.var === 'vars.homeMap' && value !== null && !A.map.has(String(value)) && node.eq !== undefined) return [`${where}: unknown map ${value}`];
    return [];
  };
  return walk(condition);
}));

console.log('content.test — links between files');
check('actions fire real events', actions.actions.filter((x) => x.emitsEvent && !A.event.has(x.emitsEvent)).map((x) => `${x.id}: ${x.emitsEvent}`));
check('social interactions fire real events', social.interactions.filter((x) => x.emitsEvent && !A.event.has(x.emitsEvent)).map((x) => x.id));
check('assets offer real interactions', assets.assets.flatMap((x) => x.interactions.filter((id) => !A.action.has(id)).map((id) => `${x.id}: ${id}`)));
check('quest rewards are real', quests.quests.flatMap((x) => x.rewards.filter((r) => (r.type === 'event' && !A.event.has(r.event)) || (r.type === 'grantVisa' && !A.visa.has(r.statusId)) || (r.type === 'unlockAsset' && !A.asset.has(r.asset)) || (r.type === 'setVar' && !A.variable.has(r.var))).map(() => x.id)));
check('jobs grant real visas', jobs.jobs.filter((x) => x.grantsVisa && !A.visa.has(x.grantsVisa)).map((x) => x.id));
check('jobs have levels that never pay less', jobs.jobs.filter((x) => !x.levels?.length || x.levels.some((level, i, all) => i > 0 && level.payPerShift < all[i - 1].payPerShift)).map((x) => x.id));
check('NPC autonomy uses real actions', npcs.npcs.flatMap((x) => (x.visitorActions ?? []).filter((id) => !A.action.has(id)).map((id) => `${x.id}: ${id}`)));
check('lot crowds are real people', maps.flatMap((x) => (x.lot?.crowd?.npcs ?? []).filter((id) => !A.npc.has(id)).map((id) => `${x.id}: ${id}`)));
check('the engine’s losing endings are written', Object.values(ENGINE_ENDINGS).filter((id) => progress.endings.find((ending) => ending.id === id)?.kind !== 'lose'));

console.log('content.test — goals can be reached');
const granted = new Set(['visitor', ...visas.visas.filter((x) => x.obtainedVia === 'application').map((x) => x.id), ...jobs.jobs.flatMap((x) => x.grantsVisa ?? []),
  ...effects.flatMap(([, e]) => (e.type === 'grantVisa' ? [e.statusId] : [])), ...quests.quests.flatMap((x) => x.rewards.flatMap((r) => (r.type === 'grantVisa' ? [r.statusId] : [])))]);
check('every visa can be obtained', visas.visas.filter((x) => !granted.has(x.id)).map((x) => x.id));
const reachable = new Set<string>([...actions.actions.flatMap((x) => x.emitsEvent ?? []), ...social.interactions.flatMap((x) => x.emitsEvent ?? []), ...events.events.filter((x) => x.random).map((x) => x.id),
  ...quests.quests.flatMap((x) => x.rewards.flatMap((r) => (r.type === 'event' ? [r.event] : []))), ...assets.assets.flatMap((x) => (x.accidentRisks ?? []).flatMap((r) => r.emitsEvent ?? []))]);
for (let grew = true; grew;) { grew = false; for (const [where, e] of effects) if (e.type === 'fireEvent' && reachable.has(where)) for (const next of eventOptions(e)) if (!reachable.has(next)) { reachable.add(next); grew = true; } }
check('every event can happen', events.events.filter((x) => !reachable.has(x.id)).map((x) => x.id));
check('there is a way to win', effects.some(([where, e]) => e.type === 'ending' && reachable.has(where) && progress.endings.find((x) => x.id === e.ending)?.kind === 'win') ? [] : ['no reachable winning ending']);
check('quest hints say click or tap, whichever fits', quests.quests.filter((x) => /(^|[^{])\b[Tt]ap\b/.test(x.hint ?? '')).map((x) => x.id));
check('every quest completes on something and says how', quests.quests.filter((x) => ('all' in x.completion && !x.completion.all.length) || !x.description || !x.hint).map((x) => x.id));
const placed = new Set(maps.flatMap((x) => x.placedObjects.map((o) => o.asset)));
const offered = new Set(assets.assets.filter((x) => placed.has(x.id) || typeof x.buyPrice === 'number' || x.category === 'transient' || x.category === 'door').flatMap((x) => x.interactions));
check('actions that goals count can be done somewhere', conditions.flatMap(([where, c]) => [...JSON.stringify(c).matchAll(/counters\.action\.(\w+)/g)].filter((m) => !offered.has(m[1])).map((m) => `${where}: ${m[1]}`)));

console.log('content.test — files');
const files = (folder: string): string[] => readdirSync(join(root, 'public', folder), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]));
const present = new Set(['icons', 'models', 'sounds', 'textures', 'npcs'].filter((folder) => existsSync(join(root, 'public', folder))).flatMap(files)); // exact case, as on the web host
const mentioned: string[] = [];
const collect = (value: unknown, key = ''): void => {
  if (key.startsWith('_')) return;
  if (typeof value === 'string') { if (/^\/?(icons|models|sounds|textures|npcs)\/.+\.\w+$/.test(value)) mentioned.push(value.replace(/^\//, '')); }
  else if (value && typeof value === 'object') for (const [k, child] of Object.entries(value)) collect(child, Array.isArray(value) ? key : k);
};
for (const file of readdirSync(join(root, 'data')).filter((name) => name.endsWith('.json'))) collect(read(file));
maps.forEach((map) => collect(map));
check(`${new Set(mentioned).size} pictures, models and sounds exist`, mentioned.filter((path) => !present.has(path)));
check('tuning names a real start', [A.map.has(tuning.game?.activeMap ?? 'condo') ? '' : 'activeMap', A.visa.has(tuning.visa?.startStatus ?? '') ? '' : 'startStatus'].filter(Boolean));

// The designer's rule: apart from the building itself, every object does something or changes the room,
// and nothing is there for ever: it can be sold, got rid of, or belongs to a public place.
{
  const objects = assets.assets.filter((def) => def.category !== 'door' && def.category !== 'window');
  const inHand = new Set(actions.actions.flatMap((action) => [action.carriedAsset?.assetId ?? [], action.setsOut ?? []].flat()));
  check('every object can be used', objects.filter((def) => !def.interactions.length && !inHand.has(def.id)).map((def) => def.id));
  const inPublic = new Set(maps.filter((map) => map.lot).flatMap((map) => map.placedObjects.map((object) => object.asset)));
  check('every object can be sold, got rid of, or belongs to a public place', objects.filter((def) => !(def.buyable !== false && def.sellable !== false)
    && !def.clearedBy?.length && !inPublic.has(def.id) && !inHand.has(def.id)).map((def) => def.id));
}

// Public places are full of people who know what to do there.
{
  const defs = new Map(assets.assets.map((def) => [def.id, def]));
  const states = new Set(Object.keys(tuning.character?.clipMap ?? {}));
  const people = new Map(npcs.npcs.map((npc) => [npc.id, npc]));
  const problems: string[] = [], quiet: string[] = [], lost: string[] = [];
  for (const map of maps) {
    if (!map.lot) continue;
    const { crowd, staff = [], openHours } = map.lot;
    const here = map.placedObjects.flatMap((object) => defs.get(object.asset) ?? []);
    const say = (what: string) => problems.push(`${map.id}: ${what}`);
    const pool = crowd?.npcs?.length ? crowd.npcs : [...people.keys()];
    for (const id of [...pool, ...staff.map((post) => post.npc)]) if (!people.has(id)) say(`nobody called ${id}`);
    for (const activity of [...crowd?.doing ?? [], ...staff.flatMap((post) => post.doing ?? [])]) {
      if (activity.do && !here.some((def) => def.interactions.includes(activity.do!))) say(`nothing here for ${activity.do}`);
      if (activity.at && !here.some((def) => def.id === activity.at)) say(`no ${activity.at} here`);
      if (activity.animation && !states.has(activity.animation)) say(`no movement ${activity.animation}`);
      if (activity.holding && !defs.get(activity.holding)?.carryHandle) say(`${activity.holding} cannot be held`);
      if (activity.seconds && !(activity.seconds[0] > 0 && activity.seconds[1] >= activity.seconds[0])) say(`odd duration ${activity.seconds}`);
    }
    const grid = bakeNavGrid(map, assets);
    for (const post of staff) if (!isWalkable(grid, worldToCell(grid, ...post.pos))) lost.push(`${map.id}: ${post.npc} stands in something`);
    const from = openHours?.from ?? 0, hours = ((openHours?.to ?? 24) - from + 24) % 24 || 24;
    for (let h = 0; h < hours; h++) {
      const about = pool.filter((id) => !staff.some((post) => post.npc === id) && isNpcAvailable(from + h, people.get(id)!.availableHours)).length;
      if (about < (crowd?.max ?? 0) * 0.4) quiet.push(`${map.id} at ${(from + h) % 24}: ${about} of ${crowd?.max}`);
    }
  }
  check('everything people do in public places can be done there', problems);
  check('staff have room to stand', lost);
  check('no place is deserted while it is open', quiet);
  const pictures = [...social.chat?.topics ?? [], ...social.interactions.flatMap((interaction) => interaction.topics ?? [])];
  check('speech bubbles have pictures', pictures.length && pictures.every((path) => present.has(path)) ? [] : pictures.filter((path) => !present.has(path)));
}

// Pictures, lamps and flags hang on a wall, not in the air in front of one.
{
  const defs = new Map(assets.assets.map((def) => [def.id, def]));
  check('what hangs, hangs on a wall', maps.flatMap((map) => map.placedObjects.filter((object) => {
    const def = defs.get(object.asset);
    if (!def?.wallMounted) return false;
    const [dx, dz] = facingVector(object.rotDeg ?? 0), back = def.footprint[1] / 2 + 0.1;
    const x = object.pos[0] - dx * back, z = object.pos[1] - dz * back;
    return !map.walls.some(({ from, to }) => {
      const wx = to[0] - from[0], wz = to[1] - from[1];
      const t = Math.min(1, Math.max(0, ((x - from[0]) * wx + (z - from[1]) * wz) / (wx * wx + wz * wz || 1)));
      return Math.hypot(x - from[0] - t * wx, z - from[1] - t * wz) < 0.12;
    });
  }).map((object) => `${map.id}: ${object.asset} at ${object.pos.join(',')}`)));
}

// Kitchen machines and TVs stand on something, never on the bare floor.
{
  const defs = new Map(assets.assets.map((def) => [def.id, def]));
  check('what belongs on a counter stands on one', maps.flatMap((map) =>
    whatStandsWhere<StandingThing>(map.placedObjects.map((object, i) => ({ ...object, key: String(i) })), defs)
      .filter((thing) => defs.get(thing.asset)?.placeableOnSurface && !thing.surface)
      .map((thing) => `${map.id}: ${thing.asset} at ${thing.pos.join(',')}`)));
}

// Everything that can be used can also be walked up to, from where people come in.
{
  const defs = new Map(assets.assets.map((def) => [def.id, def]));
  const cut = maps.flatMap((map) => {
    const grid = bakeNavGrid(map, assets), reached = reachableFrom(grid, map.spawn.pos);
    return map.placedObjects.filter((object) => {
      const def = defs.get(object.asset);
      return !!def?.interactions.length && !def.wallMounted && !standSpotsFor({ pos: object.pos, rotDeg: object.rotDeg ?? 0 }, def, tuning).some(({ pos }) => {
        const cell = worldToCell(grid, pos[0], pos[1]);
        return isWalkable(grid, cell) && reached[cell.row * grid.cols + cell.col] && !wallBetween(grid, pos, object.pos);
      });
    }).map((object) => `${map.id}: ${object.asset} at ${object.pos.join(',')}`);
  });
  check('every object can be walked up to', cut);
}

// People sit where they can use the table, and every home can cope with its own dishes.
{
  const defs = new Map(assets.assets.map((def) => [def.id, def]));
  const away: string[] = [];
  for (const map of maps) {
    const placed = map.placedObjects.map((object) => ({ ...object, def: defs.get(object.asset)! })).filter((object) => object.def);
    const tables = placed.filter((object) => ['dining_table', 'cafe_table'].includes(object.asset));
    for (const chair of placed.filter((object) => ['dining_chair', 'stool'].includes(object.asset))) {
      const near = tables.filter((table) => Math.hypot(table.pos[0] - chair.pos[0], table.pos[1] - chair.pos[1]) < Math.max(...table.def.footprint) / 2 + 0.6);
      if (near.length && !near.some((table) => placeSettingFor({ pos: chair.pos, facingDeg: chair.rotDeg ?? 0 },
        { pos: table.pos, rotDeg: table.rotDeg ?? 0, footprint: table.def.footprint }, tuning.interaction.eatAtTableRadius ?? 0.9))) {
        away.push(`${map.id}: ${chair.asset} at ${chair.pos.join(',')}`);
      }
    }
  }
  check('every chair at a table faces it, within reach of a plate', away);
  const washesUp = actions.actions.flatMap((action) => action.containerTransfer?.mode === 'process' && action.containerTransfer.actionId === 'do_dishes' ? action.containerTransfer.destinationAssetIds : []);
  const homes = maps.filter((map) => map.propertyType);
  check('every home has a sink for the dishes', homes.filter((map) => !map.placedObjects.some((object) => washesUp.includes(object.asset))).map((map) => map.id));
  check('every home has a bin', homes.filter((map) => !map.placedObjects.some((object) => defs.get(object.asset)?.garbage || defs.get(object.asset)?.container)).map((map) => map.id));
}

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall content tests passed');
