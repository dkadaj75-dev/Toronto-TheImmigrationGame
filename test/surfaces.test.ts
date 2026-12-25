import { carriedAlong, nearestFreeSurfaceSocket, placeSettingFor, retainedSurfaceSocket, surfaceOccupantId, surfaceSocketWorld, whatStandsWhere } from '../game/surfaces';

let failures = 0;
function eq(name: string, actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log(`  ok  ${name}`);
  else { failures++; console.error(`FAIL  ${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); }
}

console.log('surfaces.test - elevated placement sockets');
eq('local socket rotates with host', surfaceSocketWorld(
  { pos: [10, 20], rotDeg: 90 }, { offset: [1, 2], y: 0.9, rotationDeg: 45 },
), { pos: [12, 0.9, 19], rotDeg: 135 });

const hosts = [
  { key: 'counter:a', pos: [2, 2] as [number, number], rotDeg: 0, sockets: [
    { offset: [0, 0] as [number, number], y: 0.9 },
    { offset: [1, 0] as [number, number], y: 0.9 },
  ] },
  { key: 'table:b', pos: [5, 2] as [number, number], rotDeg: 0, sockets: [
    { offset: [0, 0] as [number, number], y: 0.8 },
  ] },
];
eq('nearest free socket chosen', nearestFreeSurfaceSocket(hosts, [1.8, 2], 5, () => false)?.index, 0);
eq('occupied nearest socket skipped', nearestFreeSurfaceSocket(hosts, [1.8, 2], 5, (key, i) => key === 'counter:a' && i === 0)?.index, 1);
eq('radius excludes distant sockets', nearestFreeSurfaceSocket(hosts, [20, 20], 2, () => false), null);
eq('zero radius includes exact socket', nearestFreeSurfaceSocket(hosts, [2, 2], 0, () => false)?.hostKey, 'counter:a');
eq('stable occupant token', surfaceOccupantId('transient', 'accident#3'), 'transient:accident#3');
const plateId = surfaceOccupantId('transient', 'plate#1');
eq('interrupted item retains its own exact socket', retainedSurfaceSocket(
  hosts, { hostKey: 'counter:a', index: 0 }, plateId,
  (key, index) => key === 'counter:a' && index === 0 ? plateId : undefined,
)?.index, 0);
eq('cannot retain a socket now owned by somebody else', retainedSurfaceSocket(
  hosts, { hostKey: 'counter:a', index: 0 }, plateId, () => 'transient:other',
), null);
eq('missing host invalidates a stale retained reference', retainedSurfaceSocket(
  hosts, { hostKey: 'gone', index: 0 }, plateId, () => plateId,
), null);

console.log('surfaces.test - a plate goes straight ahead of whoever sits there');
{
  const table = { pos: [4, 4] as [number, number], rotDeg: 0, footprint: [1.5, 0.75] as [number, number] };
  const at = (pos: [number, number], facingDeg: number, reach = 0.9) => placeSettingFor({ pos, facingDeg }, table, reach);
  const plate = at([4.3, 4.725], 180);
  eq('ahead of the seat, not in the middle of the table', !!plate && Math.abs(plate[0] - 4.3) < 0.001 && plate[1] > 4.17 && plate[1] < 4.22, true);
  eq('nothing for somebody facing away', at([4.3, 4.725], 0), null);
  eq('nothing when the table is too far', at([4.3, 6.5], 180), null);
  eq('the short side works too', at([5.1, 4], 270)?.map((v) => Math.round(v * 100) / 100), [4.57, 4]);
  const turned = placeSettingFor({ pos: [4, 5.1], facingDeg: 180 }, { ...table, rotDeg: 90 }, 0.9);
  eq('and a turned table', turned?.map((v) => Math.round(v * 100) / 100), [4, 4.57]);
}

if (failures) process.exit(1);
console.log('surfaces.test - what stands on what');
{
  const byId = new Map(Object.entries({ table: { surfaceSockets: [{ offset: [-0.5, 0] as [number, number], y: 0.8 }, { offset: [0.5, 0] as [number, number], y: 0.8 }] }, pot: { placeableOnSurface: true }, chair: {} }));
  const things = whatStandsWhere([
    { key: 'table', asset: 'table', pos: [2, 2], rotDeg: 90 },
    { key: 'left', asset: 'pot', pos: [2, 2.45], rotDeg: 0 }, // the table is turned: its left spot is at +z
    { key: 'second', asset: 'pot', pos: [2.05, 2.5], rotDeg: 0 }, // that spot is taken by then
    { key: 'floor', asset: 'pot', pos: [2, 2], rotDeg: 0 }, // the middle of the table is no spot
    { key: 'chair', asset: 'chair', pos: [2, 1.5], rotDeg: 0 }, // not something one puts on a table
    { key: 'gone', asset: 'pot', pos: [9, 9], rotDeg: 0, surface: { hostKey: 'sold', index: 0, y: 0.8 } },
  ], byId);
  eq('each stands where it was put', Object.fromEntries(things.map((thing) => [thing.key, thing.surface ? `${thing.surface.hostKey}/${thing.surface.index} ${thing.surface.y}` : 'floor'])),
    { table: 'floor', left: 'table/0 0.8', second: 'floor', floor: 'floor', chair: 'floor', gone: 'floor' });
  const moved = carriedAlong({ pos: [2, 2.45], rotDeg: 0 }, { pos: [2, 2], rotDeg: 90 }, { pos: [5, 6], rotDeg: 180 });
  eq('it keeps its place on a table that is moved and turned', [moved.pos.map((v) => Math.round(v * 100) / 100), moved.rotDeg], [[5.45, 6], 90]);
}

console.log('\nall surface tests passed');
