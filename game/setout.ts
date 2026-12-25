// setout.ts — what people get out to do something: a pan on the stove, dominoes on the table.
//
// An action names it (`setsOut`). It appears in front of whoever starts and is gone when they stop.
// It belongs to nobody, so it is never clicked, washed, sold or saved.

import * as THREE from 'three';
import type { AssetDef } from './data';
import type { ActiveAction } from './sim';
import type { Contact } from './gestures';
import type { Vec3 } from './carry';
import { placeSettingFor, TABLE_REACH } from './surfaces';
import { attachMesh } from './world';

/** How far ahead somebody works who is not at a table, metres. */
const AHEAD = 0.36;
/** Between the edge of a table and what lies on it: less for somebody who sits there. */
const EDGE = { sitting: 0.02, standing: 0.09 };
/** The right hand is this far beside the body: the burner under it is the one they use. */
const RIGHT_HAND = 0.14;

export interface WorkedAt {
  pos: Vec3;
  rotDeg: number;
  footprint: readonly [number, number];
  /** `AssetDef.workSpots` */
  spots?: readonly Vec3[];
  /** Height of its top above its own base. */
  top?: number;
}

/** Where it goes: the burner nearest to the right hand, the tabletop straight ahead, or simply in front
 *  of the person. Null when nothing there has a known height. Pure. */
export function setOutPlace(
  person: { pos: Vec3; facingDeg: number; sitting?: boolean }, depth: number, at: WorkedAt | null, contact: Contact = {},
): Vec3 | null {
  const turn = person.facingDeg * Math.PI / 180;
  const beside = (left: number, ahead: number): [number, number] => [
    person.pos[0] + Math.cos(turn) * left + Math.sin(turn) * ahead,
    person.pos[2] - Math.sin(turn) * left + Math.cos(turn) * ahead,
  ];
  const ahead = contact.forward ?? AHEAD;
  if (at?.spots?.length) {
    const hand = beside(-RIGHT_HAND, ahead), yaw = at.rotDeg * Math.PI / 180;
    const places = at.spots.map(([x, y, z]): Vec3 => [
      at.pos[0] + x * Math.cos(yaw) + z * Math.sin(yaw), at.pos[1] + y, at.pos[2] - x * Math.sin(yaw) + z * Math.cos(yaw),
    ]);
    const far = (place: Vec3) => Math.hypot(place[0] - hand[0], place[2] - hand[1]);
    return places.reduce((best, place) => (far(place) < far(best) ? place : best));
  }
  const height = at?.top !== undefined ? at.pos[1] + at.top : contact.height;
  if (height === undefined) return null;
  const [x, z] = (at && placeSettingFor(
    { pos: [person.pos[0], person.pos[2]], facingDeg: person.facingDeg },
    { pos: [at.pos[0], at.pos[2]], rotDeg: at.rotDeg, footprint: at.footprint },
    TABLE_REACH, depth / 2 + EDGE[person.sitting ? 'sitting' : 'standing'],
  )) ?? beside(0, ahead);
  return [x, height, z];
}

export class SetOut {
  private readonly shown = new Map<THREE.Object3D, { active: ActiveAction; group: THREE.Group; contact: Contact }>();

  constructor(private readonly parent: () => THREE.Object3D, private readonly assetById: (id: string) => AssetDef | undefined) {}

  /** Gets it out, and says where the hands go; `contact` is where they would go without it. `heading`:
   *  where the person looks once they have turned (SimAgent.heading). */
  begin(person: THREE.Object3D, active: ActiveAction, contact: Contact, heading: number): Contact {
    const before = this.shown.get(person);
    if (before?.active === active) return before.contact;
    this.end(person);
    const def = active.action.setsOut ? this.assetById(active.action.setsOut) : undefined;
    if (!def) return contact;
    const { target } = active, host = this.assetById(target.userData?.assetId as string);
    const place = setOutPlace({
      pos: person.position.toArray() as Vec3, facingDeg: THREE.MathUtils.radToDeg(heading), sitting: !!active.seat || person.position.y > 0.05,
    }, def.footprint[1], host ? {
      pos: target.position.toArray() as Vec3, rotDeg: THREE.MathUtils.radToDeg(target.rotation.y), footprint: host.footprint,
      spots: host.workSpots, top: host.surfaceSockets?.[0]?.y ?? host.useHeight,
    } : null, contact);
    if (!place) return contact;
    const group = new THREE.Group();
    group.name = `set-out:${def.id}`;
    group.position.fromArray(place);
    group.rotation.y = heading;
    void attachMesh(group, def, { allowSprite: false });
    this.parent().add(group);
    const dx = place[0] - person.position.x, dz = place[2] - person.position.z;
    const hands = {
      side: dx * Math.cos(heading) - dz * Math.sin(heading),
      height: place[1] + (def.useHeight ?? 0),
      forward: dx * Math.sin(heading) + dz * Math.cos(heading),
    };
    this.shown.set(person, { active, group, contact: hands });
    return hands;
  }

  end(person: THREE.Object3D): void {
    this.shown.get(person)?.group.removeFromParent(); // its geometry is shared with the next one
    this.shown.delete(person);
  }
}
