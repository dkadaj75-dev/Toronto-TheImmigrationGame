// surfaces.ts — pure elevated-socket placement shared by transient drops and Buy Mode.

export interface SurfaceSocketDef {
  /** Model-local horizontal offset from the host asset anchor. */
  offset: [number, number];
  /** Height above the host asset's ground anchor, in metres. */
  y: number;
  /** Optional local yaw for an object snapped into this socket. */
  rotationDeg?: number;
}

export interface SurfaceHost {
  key: string;
  pos: [number, number];
  rotDeg: number;
  sockets: readonly SurfaceSocketDef[];
}

export interface SurfaceSocketCandidate {
  hostKey: string;
  index: number;
  pos: [number, number, number];
  rotDeg: number;
  distance: number;
}

export interface SurfaceSocketRef { hostKey: string; index: number; }

/** Model-local +Z follows the project's placed-object facing convention. */
export function surfaceSocketWorld(
  host: Pick<SurfaceHost, 'pos' | 'rotDeg'>,
  socket: SurfaceSocketDef,
): { pos: [number, number, number]; rotDeg: number } {
  const r = host.rotDeg * Math.PI / 180;
  const c = Math.cos(r), s = Math.sin(r);
  const [x, z] = socket.offset;
  return {
    pos: [host.pos[0] + x * c + z * s, socket.y, host.pos[1] - x * s + z * c],
    rotDeg: ((host.rotDeg + (socket.rotationDeg ?? 0)) % 360 + 360) % 360,
  };
}

/** Nearest free socket inside radius; distance ties are stable by host order then socket index. */
export function nearestFreeSurfaceSocket(
  hosts: readonly SurfaceHost[],
  from: readonly [number, number],
  radiusMeters: number,
  isOccupied: (hostKey: string, index: number) => boolean,
): SurfaceSocketCandidate | null {
  const radius = radiusMeters === Infinity ? Infinity : Number.isFinite(radiusMeters) ? Math.max(0, radiusMeters) : 0;
  let best: SurfaceSocketCandidate | null = null;
  for (const host of hosts) {
    host.sockets.forEach((socket, index) => {
      if (isOccupied(host.key, index)) return;
      const resolved = surfaceSocketWorld(host, socket);
      const distance = Math.hypot(resolved.pos[0] - from[0], resolved.pos[2] - from[1]);
      if (distance > radius + 1e-9) return;
      if (!best || distance < best.distance - 1e-9) {
        best = { hostKey: host.key, index, pos: resolved.pos, rotDeg: resolved.rotDeg, distance };
      }
    });
  }
  return best;
}

/** How far from the middle of a spot something may stand and still be standing on it. */
export const RESTING_REACH = 0.2;
/** Somebody sits at a table when its top is this close, straight ahead of them. Metres. */
export const TABLE_REACH = 0.9;

export interface StandingThing {
  key: string;
  asset: string;
  pos: [number, number];
  rotDeg: number;
  /** What it stands on, when that is not the floor. */
  surface?: SurfaceSocketRef & { y: number };
}

/** Works out what stands on what, and returns the same list. A bought thing remembers its spot for as
 *  long as the table is there; anything else that fits on a table and was put right on one stands on
 *  it too, so a map only has to say where the coffee machine is. The rest stands on the floor. */
export function whatStandsWhere<T extends StandingThing>(
  things: T[],
  byId: ReadonlyMap<string, { surfaceSockets?: readonly SurfaceSocketDef[]; placeableOnSurface?: boolean }>,
): T[] {
  const hosts = things.flatMap((thing): SurfaceHost[] => {
    const sockets = byId.get(thing.asset)?.surfaceSockets;
    return sockets?.length ? [{ key: thing.key, pos: thing.pos, rotDeg: thing.rotDeg, sockets }] : [];
  });
  const taken = new Set<string>();
  for (const thing of things) {
    const { surface } = thing;
    if (!surface) continue;
    const socket = hosts.find((host) => host.key === surface.hostKey)?.sockets[surface.index];
    thing.surface = socket && { hostKey: surface.hostKey, index: surface.index, y: socket.y };
    if (socket) taken.add(`${surface.hostKey}/${surface.index}`);
  }
  for (const thing of things) {
    if (thing.surface || !byId.get(thing.asset)?.placeableOnSurface) continue;
    const spot = nearestFreeSurfaceSocket(hosts.filter((host) => host.key !== thing.key), thing.pos, RESTING_REACH, (key, index) => taken.has(`${key}/${index}`));
    if (!spot) continue;
    taken.add(`${spot.hostKey}/${spot.index}`);
    thing.surface = { hostKey: spot.hostKey, index: spot.index, y: spot.pos[1] };
  }
  return things;
}

/** Where something ends up when the table under it is moved or turned. */
export function carriedAlong(
  thing: Pick<StandingThing, 'pos' | 'rotDeg'>,
  from: Pick<SurfaceHost, 'pos' | 'rotDeg'>,
  to: Pick<SurfaceHost, 'pos' | 'rotDeg'>,
): { pos: [number, number]; rotDeg: number } {
  const turn = to.rotDeg - from.rotDeg;
  const { pos } = surfaceSocketWorld({ pos: to.pos, rotDeg: turn }, { offset: [thing.pos[0] - from.pos[0], thing.pos[1] - from.pos[1]], y: 0 });
  return { pos: [pos[0], pos[2]], rotDeg: ((thing.rotDeg + turn) % 360 + 360) % 360 };
}

/** Resolve an item's existing socket only when that exact item still owns it. This lets an
 * interrupted table action keep the plate where it already is instead of releasing the claim and
 * selecting the table's other socket from the sim's current position. */
export function retainedSurfaceSocket(
  hosts: readonly SurfaceHost[],
  ref: SurfaceSocketRef | undefined,
  occupantId: string,
  occupantAt: (hostKey: string, index: number) => string | undefined,
): SurfaceSocketCandidate | null {
  if (!ref || occupantAt(ref.hostKey, ref.index) !== occupantId) return null;
  const host = hosts.find((entry) => entry.key === ref.hostKey);
  const socket = host?.sockets[ref.index];
  if (!host || !socket) return null;
  const resolved = surfaceSocketWorld(host, socket);
  return { hostKey: ref.hostKey, index: ref.index, pos: resolved.pos, rotDeg: resolved.rotDeg, distance: 0 };
}

/** Where a plate goes for somebody on this seat: on the tabletop straight ahead of them, near its
 *  edge. Null when no table is within reach in the direction they face. */
export function placeSettingFor(
  seat: { pos: readonly [number, number]; facingDeg: number },
  table: { pos: readonly [number, number]; rotDeg: number; footprint: readonly [number, number] },
  reach: number,
  inset = 0.17,
): [number, number] | null {
  const facing = seat.facingDeg * Math.PI / 180, turn = -table.rotDeg * Math.PI / 180;
  const half = table.footprint.map((size) => Math.max(0.02, size / 2 - inset));
  for (let d = 0.15; d <= reach + inset; d += 0.02) {
    const x = seat.pos[0] + Math.sin(facing) * d, z = seat.pos[1] + Math.cos(facing) * d;
    const dx = x - table.pos[0], dz = z - table.pos[1];
    if (Math.abs(dx * Math.cos(turn) + dz * Math.sin(turn)) <= half[0] && Math.abs(-dx * Math.sin(turn) + dz * Math.cos(turn)) <= half[1]) return [x, z];
  }
  return null;
}

/** Stable token used as the occupant id for a purchased or transient object. */
export function surfaceOccupantId(kind: 'buy' | 'transient', key: string): string {
  return `${kind}:${key}`;
}
