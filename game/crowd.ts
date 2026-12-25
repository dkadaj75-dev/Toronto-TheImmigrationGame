// crowd.ts — everybody at a public place: who is there, who works there, and their bodies.
//
// A map's `lot.staff` stand at their posts; `lot.crowd` drift in and out through the door. What each
// of them does is drawn by game/crowdlife.ts; this file turns that into walking, sitting, holding a
// coffee and talking, and makes room when the player wants a chair somebody is using.

import * as THREE from 'three';
import type { ActionDef, AssetDef } from './data';
import type { Runtime } from './runtime';
import type { SimAgent } from './sim';
import { findSeatFor } from './sim';
import { firstLegSeatAware } from './food';
import { facingVector, seatLocationCandidates } from './facing';
import { cellCenter, isWalkable, reachableFrom, worldToCell } from './nav';
import { chatRules, CrowdLife, type CrowdActivity, type CrowdBody, type StaffPost } from './crowdlife';
import type { Bubbles } from './bubbles';
import { isNpcAvailable, NpcVisitorController, type NpcDef, type NpcVisitorControllerOptions } from './npc';

export interface CrowdDeps {
  sim: THREE.Group;
  agent: SimAgent;
  visitorOptions: Omit<NpcVisitorControllerOptions, 'getArrivalSpot' | 'onCallFallback' | 'feedback'>;
  bubbles: Bubbles;
}

const DEFAULT_ARRIVAL_GAP_MINUTES = 45;
const DEFAULT_STAY_HOURS = 8;
/** Share of the crowd that is already there when the player walks in. */
const FILLED_ON_ARRIVAL = 0.8;
/** People keep this much floor to themselves, metres. */
const ELBOW_ROOM = 0.5;
const TALK_RING: [number, number] = [0.75, 1.2];
/** How far someone strays when an activity says nothing about where. */
const STROLL_RING: [number, number] = [0.8, 3.5];
const NEAR_THING: [number, number] = [0.6, 1.9];
/** A counter this far away still counts as "between" the staff and the customer. */
const COUNTER_REACH = 2.2;
/** Places along a counter, metres to the side of the person behind it. */
const COUNTER_PLACES = [0.5, -0.5, 0.75, -0.75];
/** Behind a counter = this far around the person at work, and not further forward than one step. */
const STAFF_AREA = 2.4;
const STAFF_STEP = 0.5;

type Spot = [number, number];

/** Where a customer stands to talk to someone behind a counter; null = nothing in between. */
export function talkAcross(
  post: Pick<StaffPost, 'pos' | 'facingDeg'>,
  walkable: (x: number, z: number) => boolean,
  taken: (x: number, z: number) => boolean = () => false,
  step = 0.125,
): Spot | null {
  const [dx, dz] = facingVector(post.facingDeg);
  const across = (aside: number): Spot | null => {
    let blocked = false;
    for (let distance = step; distance <= COUNTER_REACH; distance += step) {
      const x = post.pos[0] + dx * distance + dz * aside, z = post.pos[1] + dz * distance - dx * aside;
      if (!walkable(x, z)) blocked = true;
      else if (blocked) return [x, z];
    }
    return null;
  };
  const straight = across(0);
  if (!straight) return null;
  // Somebody is being served there: beside them, as long as it is the same counter.
  return [0, ...COUNTER_PLACES].map(across).find((spot) => spot && !taken(...spot)) ?? straight;
}

/** How many people can use one thing at the same time. */
export function roomFor(def: Pick<AssetDef, 'footprint'>, seats: number, pose: 'sit' | 'lie' | null): number {
  if (pose) return Math.max(1, seats);
  return Math.max(1, Math.round(def.footprint[0]));
}

const poseOf = (action: ActionDef): 'sit' | 'lie' | null =>
  action.pose === 'sit' || action.pose === 'lie' ? action.pose : action.animation.startsWith('lie') ? 'lie' : action.animation.startsWith('sit') ? 'sit' : null;

export function createCrowd(rt: Runtime, deps: CrowdDeps) {
  const { sim, agent, bubbles } = deps;
  const lot = () => rt.data.map.lot;
  const npcs = (): NpcDef[] => rt.data.npcs?.npcs ?? [];
  const chat = () => chatRules(rt.data.social?.chat);

  interface Member { controller: NpcVisitorController; body: CrowdBody; post: StaffPost | null; wasHere: boolean }
  let members: Member[] = [];
  let arrivalClock = 0;

  const life = new CrowdLife({
    activities: () => lot()?.crowd?.doing ?? [],
    chat,
    post: (id) => members.find((member) => member.controller.state.npcId === id)?.post ?? null,
  });

  // --- floor space -------------------------------------------------------------------------------
  const everyone = (): SimAgent[] => [agent, ...members.flatMap((member) => member.controller.visitorAgent ?? [])];
  const taken = (self: SimAgent) => (x: number, z: number): boolean =>
    everyone().some((other) => other !== self && Math.hypot(other.spot[0] - x, other.spot[1] - z) < ELBOW_ROOM);
  const walkable = (x: number, z: number) => isWalkable(rt.grid, worldToCell(rt.grid, x, z));
  /** The staff side of a counter: guests stay out. */
  const staffOnly = (x: number, z: number): boolean => members.some(({ post }) => {
    if (!post || !talkAcross(post, walkable)) return false;
    const [fx, fz] = facingVector(post.facingDeg);
    const dx = x - post.pos[0], dz = z - post.pos[1];
    return Math.hypot(dx, dz) < STAFF_AREA && dx * fx + dz * fz < STAFF_STEP;
  });

  /** Free, reachable floor cells that pass a test, in random order. */
  const cells = (from: SimAgent, test: (x: number, z: number) => boolean): Spot[] => {
    const { grid } = rt;
    const reached = reachableFrom(grid, from.spot);
    const crowded = taken(from);
    const found: { spot: Spot; order: number }[] = [];
    for (let row = 0; row < grid.rows; row++) {
      for (let col = 0; col < grid.cols; col++) {
        if (!reached[row * grid.cols + col]) continue;
        const [x, z] = cellCenter(grid, { col, row });
        if (test(x, z) && !crowded(x, z) && !staffOnly(x, z)) found.push({ spot: [x, z], order: Math.random() });
      }
    }
    return found.sort((a, b) => a.order - b.order).map(({ spot }) => spot);
  };
  const within = ([x0, z0]: Spot, [near, far]: [number, number]) => (x: number, z: number) => {
    const distance = Math.hypot(x - x0, z - z0);
    return distance >= near && distance <= far;
  };
  const goToAny = (who: SimAgent, spots: Spot[], atOnce: boolean): boolean => {
    for (const [x, z] of spots.slice(0, 6)) {
      if (!who.goTo(x, z)) continue;
      if (atOnce) who.arriveNow();
      return true;
    }
    return false;
  };

  // --- things ------------------------------------------------------------------------------------
  const assetOf = (object: THREE.Object3D) => (object.visible ? rt.assetOf(object) : undefined);
  const seatsOf = (object: THREE.Object3D, def: AssetDef, pose: 'sit' | 'lie'): number =>
    seatLocationCandidates(def, pose, { pos: [object.position.x, object.position.z], rotDeg: THREE.MathUtils.radToDeg(object.rotation.y) }, def, rt.data.tuning).length;
  const usersOf = (object: THREE.Object3D, except?: SimAgent): SimAgent[] =>
    everyone().filter((who) => who !== except && who.engagedWith.includes(object));
  const hasRoom = (object: THREE.Object3D, def: AssetDef, action: ActionDef, who: SimAgent): boolean => {
    const pose = poseOf(action);
    return usersOf(object, who).length < roomFor(def, pose ? seatsOf(object, def, pose) : 0, pose);
  };
  const shuffled = <T>(list: T[]): T[] => list.map((item) => ({ item, order: Math.random() })).sort((a, b) => a.order - b.order).map(({ item }) => item);

  const makeBody = (controller: NpcVisitorController): CrowdBody => {
    let turn: (() => void) | null = null; // which way to look once there
    const body = (): SimAgent => controller.visitorAgent!;
    const start = (ok: boolean, look: (() => void) | null): boolean => { if (ok) { controller.hold(null); turn = look; } return ok; };
    return {
      get id() { return controller.state.npcId ?? ''; },
      get available() { return controller.isFree; },
      get moving() { const who = controller.visitorAgent; return !!who && who.isBusy && !who.current; },
      use(activity, atOnce) {
        const action = rt.data.interactions.actions.find((entry) => entry.id === activity.do);
        if (!action) return false;
        const who = body();
        for (const object of shuffled(rt.world.children)) {
          const def = assetOf(object);
          if (!def?.interactions.includes(action.id) || !hasRoom(object, def, action, who)) continue;
          const seatAware = firstLegSeatAware(action);
          const seat = seatAware ? findSeatFor(rt.world, rt.data, object, action.seatSearch) : null;
          if (seat && seat !== object) { const seatDef = assetOf(seat); if (!seatDef || !hasRoom(seat, seatDef, action, who)) continue; }
          if (!who.orderAction(action, object, seat, def, seatAware)) continue;
          if (atOnce) who.arriveNow();
          return start(true, null);
        }
        return false;
      },
      standBy(activity, atOnce) {
        const who = body();
        if (!activity.at) return start(goToAny(who, cells(who, within(who.spot, STROLL_RING)), atOnce), () => {});
        for (const object of shuffled(rt.world.children)) {
          const def = assetOf(object);
          if (def?.id !== activity.at) continue;
          const { x: ox, z: oz } = object.position;
          const flat = def.blocksNav === false && Math.min(...def.footprint) >= 0.9;
          const [fx, fz] = facingVector(THREE.MathUtils.radToDeg(object.rotation.y) + (def.facingDeg ?? 0));
          const near = within([ox, oz], [NEAR_THING[0] + def.footprint[1] / 2, NEAR_THING[1] + def.footprint[1] / 2]);
          const on = (x: number, z: number) => {
            const local = object.worldToLocal(new THREE.Vector3(x, object.position.y, z));
            return Math.abs(local.x) < def.footprint[0] / 2 - 0.2 && Math.abs(local.z) < def.footprint[1] / 2 - 0.2;
          };
          const inFront = (x: number, z: number) => near(x, z) && (x - ox) * fx + (z - oz) * fz > 0.25;
          const angle = Math.random() * Math.PI * 2;
          const look = flat ? () => who.faceToward(who.object.position.x + Math.sin(angle), who.object.position.z + Math.cos(angle)) : () => who.faceToward(ox, oz);
          if (goToAny(who, cells(who, flat ? on : inFront), atOnce)) return start(true, look);
        }
        return false;
      },
      approach(other, atOnce) {
        const who = body();
        const them = members.find((member) => member.body === other)?.controller.visitorAgent;
        if (!them) return false;
        const spots = cells(who, within(them.spot, TALK_RING)).sort((a, b) => Math.hypot(a[0] - who.spot[0], a[1] - who.spot[1]) - Math.hypot(b[0] - who.spot[0], b[1] - who.spot[1]));
        return start(goToAny(who, spots, atOnce), null);
      },
      returnToPost(post, atOnce) {
        const who = body();
        const [dx, dz] = facingVector(post.facingDeg);
        if (Math.hypot(who.object.position.x - post.pos[0], who.object.position.z - post.pos[1]) > 0.3 && who.goTo(post.pos[0], post.pos[1]) && atOnce) who.arriveNow();
        turn = () => who.faceToward(who.object.position.x + dx, who.object.position.z + dz);
      },
      perform(animation, holding) {
        turn?.();
        turn = null;
        if (animation) controller.playInteraction(animation, Math.random());
        const thing = holding ?? controller.visitorAgent?.current?.action.carriedAsset?.assetId; // dumbbells come with the lifting
        controller.hold(thing ? rt.data.assets.assets.find((def) => def.id === thing) ?? null : null);
      },
      faceEachOther(other) {
        const them = members.find((member) => member.body === other)?.controller.visitorAgent;
        const who = controller.visitorAgent;
        if (!them || !who) return;
        who.faceToward(them.object.position.x, them.object.position.z);
        them.faceToward(who.object.position.x, who.object.position.z);
      },
      say(topic) {
        const { bubbleSeconds, bubbleMeters } = chat();
        if (controller.visitorObject) bubbles.show(controller.visitorObject, topic, bubbleSeconds, bubbleMeters);
      },
      rest() {
        const who = controller.visitorAgent;
        if (!who) return;
        who.stopAction(false);
        who.halt();
        controller.hold(null);
        controller.playInteraction('idle');
      },
    };
  };

  // --- coming and going --------------------------------------------------------------------------
  /** Somewhere on the floor, so nobody walks in through the wall while the place fills up. */
  const someSpot = (): { pos: Spot; facingDeg: number } | null => {
    const { grid } = rt;
    for (let attempt = 0; attempt < 80; attempt++) {
      const cell = { col: Math.floor(Math.random() * grid.cols), row: Math.floor(Math.random() * grid.rows) };
      const pos = cellCenter(grid, cell);
      if (isWalkable(grid, cell) && Math.hypot(pos[0] - sim.position.x, pos[1] - sim.position.z) >= 1) return { pos, facingDeg: Math.random() * 360 };
    }
    return null;
  };
  const add = (npcId: string, post: StaffPost | null, wasHere: boolean): boolean => {
    const free = post ? undefined : members.find((member) => !member.post && member.controller.canInvite());
    const member = free ?? ({} as Member);
    member.post = post;
    member.wasHere = wasHere;
    if (!free) {
      member.controller = new NpcVisitorController({
        ...deps.visitorOptions,
        directed: true,
        stays: () => member.post !== null,
        minimumHours: () => lot()?.crowd?.stayHours ?? DEFAULT_STAY_HOURS,
        getArrivalSpot: () => (member.post ? { pos: member.post.pos, facingDeg: member.post.facingDeg } : member.wasHere ? someSpot() : null),
      });
      member.body = makeBody(member.controller);
      members.push(member);
    }
    return wasHere ? member.controller.inviteNow(npcId) : member.controller.invite(npcId);
  };
  const inviteStranger = (wasHere: boolean, alsoTaken: readonly (string | null)[]): void => {
    const config = lot()?.crowd;
    if (!config) return;
    const busy = new Set([...members.map((member) => member.controller.state.npcId), ...(lot()?.staff ?? []).map((post) => post.npc), ...alsoTaken]);
    const pool = npcs().filter((npc) => !busy.has(npc.id)
      && (!config.npcs?.length || config.npcs.includes(npc.id))
      && isNpcAvailable(rt.gameSeconds / 3600, npc.availableHours));
    const npc = pool[Math.floor(Math.random() * pool.length)];
    if (npc) add(npc.id, null, wasHere);
  };
  const guests = () => members.filter((member) => !member.post && !member.controller.canInvite()).length;

  const clear = () => {
    for (const member of members) member.controller.clear();
    members = [];
    life.clear();
    bubbles.clear();
    arrivalClock = 0;
  };

  return {
    controllers: () => members.map((member) => member.controller),
    /** Everybody's body has arrived from the server. */
    loaded: () => members.every((member) => member.controller.isLoaded),
    clear,
    /** After every map switch: a public place is already lived-in when the player walks in. */
    fill(alsoTaken: readonly (string | null)[]): void {
      clear();
      for (const post of lot()?.staff ?? []) if (npcs().some((npc) => npc.id === post.npc)) add(post.npc, post, true);
      const max = lot()?.crowd?.max ?? 0;
      for (let i = 0; i < Math.ceil(max * FILLED_ON_ARRIVAL); i++) inviteStranger(true, alsoTaken);
    },
    update(sdt: number, clockScale: number, alsoTaken: readonly (string | null)[]): void {
      const config = lot()?.crowd;
      if (config) {
        arrivalClock += (sdt * clockScale) / 60;
        if (arrivalClock >= (config.minutesBetweenArrivals ?? DEFAULT_ARRIVAL_GAP_MINUTES)) {
          arrivalClock = 0;
          if (guests() < config.max) inviteStranger(false, alsoTaken);
        }
      }
      for (const member of members) {
        member.controller.update(sdt, clockScale);
        const who = member.controller.visitorAgent;
        if (who && !who.isSpotTaken) who.isSpotTaken = taken(who);
      }
      if (!members.length) return;
      for (const object of agent.engagedWith) this.makeRoom(object);
      life.tick(sdt, members.map((member) => member.body), (id) => members.some((member) => member.wasHere && member.controller.state.npcId === id));
      for (const member of members) if (member.wasHere && member.controller.isFree) member.wasHere = false;
    },
    /** The player wants to use this: whoever has it, and leaves no room, gets up. */
    makeRoom(object: THREE.Object3D): void {
      const def = assetOf(object);
      if (!def || object.userData.npcId !== undefined) return;
      const inUse = members.filter((member) => member.controller.visitorAgent?.engagedWith.includes(object));
      if (!inUse.length) return;
      const action = inUse[0].controller.visitorAgent!.engagedWith.length ? (inUse[0].controller.visitorAgent!.current?.action ?? null) : null;
      const pose = action ? poseOf(action) : null;
      if (inUse.length < roomFor(def, pose ? seatsOf(object, def, pose) : 0, pose)) return;
      life.interrupt(inUse[0].body.id, members.map((member) => member.body));
    },
    isTaken: (x: number, z: number) => taken(agent)(x, z),
    /** Where the player stands to talk to this person, if there is a counter in between. */
    talkSpot(npcId: string): Spot | null {
      const post = members.find((member) => member.controller.state.npcId === npcId)?.post;
      return post ? talkAcross(post, walkable, taken(agent)) : null;
    },
    activityOf: (npcId: string) => life.activityOf(npcId),
  };
}
export type Crowd = ReturnType<typeof createCrowd>;
