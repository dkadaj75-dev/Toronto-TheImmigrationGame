// crowdlife.test.ts — what people in public places do (game/crowdlife.ts, crowd.ts), their speech
// bubbles, borrowed movements and full hands. Run: npx tsx test/crowdlife.test.ts
import * as THREE from 'three';
import { CrowdLife, drawActivity, type CrowdActivity, type CrowdBody, type CrowdRules, type StaffPost } from '../game/crowdlife';
import { roomFor, talkAcross } from '../game/crowd';
import { bubbleScale } from '../game/bubbles';
import { handRoll, normalizeCarryBoneName, otherHand } from '../game/carry';
import { betweenHands } from '../game/actionprops';
import { MovingPartsController } from '../game/movingparts';
import { fitClips, hipsStayPut, lowerHips, readClipLibrary } from '../game/sharedclips';
import type { AssetDef } from '../game/data';

let failures = 0;
const check = (label: string, ok: boolean, detail: unknown = '') => { console.log(`${ok ? 'ok' : 'FAIL'} — ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`); if (!ok) failures++; };
const near = (a: number, b: number, by = 1e-6) => Math.abs(a - b) < by;

class Dummy implements CrowdBody {
  available = true; moving = false; log: string[] = []; refuses = new Set<string>();
  constructor(readonly id: string) {}
  private go(what: string, key: string, atOnce: boolean): boolean { if (this.refuses.has(key)) return false; this.log.push(what); this.moving = !atOnce; return true; }
  use(a: CrowdActivity, atOnce: boolean) { return this.go(`use ${a.do}`, a.do!, atOnce); }
  standBy(a: CrowdActivity, atOnce: boolean) { return this.go(`stand ${a.at ?? 'around'}`, a.at ?? 'around', atOnce); }
  approach(other: CrowdBody, atOnce: boolean) { return this.go(`to ${other.id}`, 'approach', atOnce); }
  returnToPost(_: StaffPost, atOnce: boolean) { this.go('post', 'post', atOnce); }
  perform(animation: string | null, holding: string | null) { this.log.push(`do ${animation}${holding ? ` + ${holding}` : ''}`); }
  faceEachOther(other: CrowdBody) { this.log.push(`face ${other.id}`); }
  say(topic: string) { this.log.push(`say ${topic}`); }
  rest() { this.log.push('rest'); this.moving = false; }
  get last() { return this.log[this.log.length - 1]; }
}
const rules = (activities: CrowdActivity[], posts: StaffPost[] = []): CrowdRules => ({
  activities: () => activities, post: (id) => posts.find((post) => post.npc === id) ?? null,
  chat: () => ({ secondsPerTurn: 3, topics: ['rent'], bubbleSeconds: 2, bubbleMeters: 0.4 }),
});
const middle = () => 0.5;

{ // drawing
  const list: CrowdActivity[] = [{ do: 'a', weight: 1 }, { do: 'b', weight: 3 }, { do: 'c', weight: 0 }];
  check('heavier activities are drawn more often, zero never', drawActivity(list, () => 0.1)!.do === 'a' && drawActivity(list, () => 0.3)!.do === 'b' && drawActivity(list, () => 0.999)!.do === 'b');
  check('impossible ones are left out', drawActivity(list, () => 0.9, (a) => a.do === 'a')!.do === 'a' && drawActivity(list, middle, () => false) === null);
}
{ // one person, two things to do
  const sit: CrowdActivity = { do: 'sit', animation: 'sit_drink', holding: 'coffee', seconds: [10, 10] }, look: CrowdActivity = { at: 'pond', seconds: [4, 4] };
  const life = new CrowdLife(rules([sit, look]), () => 0), ana = new Dummy('ana');
  life.tick(0.1, [ana]); check('walks up first', ana.last === 'use sit' && life.activityOf('ana') === sit);
  life.tick(20, [ana]); check('the clock waits for the walk', ana.last === 'use sit');
  ana.moving = false; life.tick(0.1, [ana]); check('then drinks a coffee there', ana.last === 'do sit_drink + coffee');
  life.tick(10, [ana]); check('gets up when the time is over', ana.last === 'rest' && life.activityOf('ana') === null);
  life.tick(1, [ana]); check('and does something else next', ana.last === 'stand pond', ana.log);
  ana.moving = false; life.tick(0.1, [ana]); check('standing around has a movement too', ana.last === 'do idle');
  ana.available = false; life.tick(0.1, [ana]); check('talking to the player interrupts everything', ana.last === 'rest' && life.activityOf('ana') === null);
}
{ // no free chair
  const life = new CrowdLife(rules([{ do: 'sit' }, { at: 'pond' }]), () => 0), ben = new Dummy('ben'); ben.refuses.add('sit');
  life.tick(0.1, [ben]); check('no free chair: the next idea', ben.last === 'stand pond');
  const cat = new Dummy('cat'); cat.refuses = new Set(['sit', 'pond']);
  life.tick(0.1, [cat]); check('nothing possible: waits, no endless search', cat.log.length === 0 && life.activityOf('cat') === null);
}
{ // two people talking
  const life = new CrowdLife(rules([{ chat: true, seconds: [10, 10] }]), middle), a = new Dummy('a'), b = new Dummy('b');
  life.tick(0.1, [a, b]);
  check('one walks over, the other stops for it', a.last === 'to b' && b.last === 'rest' && life.partnerOf('a') === 'b' && life.partnerOf('b') === 'a');
  a.moving = false; life.tick(0.1, [a, b]);
  check('they turn to each other; one talks, the other listens', b.log.includes('face a') && a.log.includes('do Talking') && a.last === 'say rent' && b.last === 'do idle', [a.log, b.log]);
  life.tick(3, [a, b]); check('then the other way round', b.last === 'say rent' && a.last === 'do idle');
  b.available = false; life.tick(0.1, [a, b]); check('when one is called away, the other is free again', life.activityOf('a') === null && a.last === 'rest');
  b.available = true; life.tick(9, [a, b]); check('and they can meet again', life.partnerOf('a') === 'b');
  life.interrupt('b', [a, b]); check('somebody needs the chair of one: both stop', !life.activityOf('a') && !life.activityOf('b'));
}
{ // people at work, and people who were there before the player
  const post: StaffPost = { npc: 'eve', pos: [1, 1], facingDeg: 0, doing: [{ animation: 'serve', seconds: [5, 5] }] };
  const life = new CrowdLife(rules([{ chat: true }, { do: 'sit' }], [post]), () => 0), eve = new Dummy('eve'), guest = new Dummy('guest');
  life.tick(0.1, [eve, guest], () => true);
  check('staff stand at their post and nobody chats them up', eve.last === 'post' && guest.last === 'use sit', [eve.log, guest.log]);
  check('whoever was here already does not walk in first', !eve.moving && !guest.moving);
  life.tick(0.1, [eve, guest]); check('at work', eve.last === 'do serve');
}
{ // counters and room
  const counter = (x: number, z: number) => !(z > 1.5 && z < 2.25 && Math.abs(x) < 1);
  const spot = talkAcross({ pos: [0, 1.1], facingDeg: 0 }, counter);
  check('customers talk across the counter', !!spot && near(spot[0], 0) && spot[1] >= 2.25 && spot[1] < 2.6, spot);
  const beside = talkAcross({ pos: [0, 1.1], facingDeg: 0 }, counter, (x) => Math.abs(x) < 0.4);
  check('somebody is being served: beside them, at the same counter', !!beside && Math.abs(beside[0]) === 0.5 && near(beside[1], spot![1]), beside);
  check('everybody wants coffee: straight ahead after all', near(talkAcross({ pos: [0, 1.1], facingDeg: 0 }, counter, () => true)![0], 0));
  check('no counter: walk up as usual', talkAcross({ pos: [0, 3], facingDeg: 0 }, counter) === null);
  check('a wall right behind the counter is not a customer side', talkAcross({ pos: [0, 1.1], facingDeg: 0 }, (_, z) => z < 1.5) === null);
  check('seats decide for sitting, width for standing', roomFor({ footprint: [1.8, 0.5] }, 3, 'sit') === 3 && roomFor({ footprint: [0.4, 0.4] }, 0, 'lie') === 1 && roomFor({ footprint: [2, 0.75] }, 0, null) === 2 && roomFor({ footprint: [0.4, 0.4] }, 0, null) === 1);
}
check('bubbles pop in and out', bubbleScale(0, 2) === 0 && bubbleScale(1, 2) === 1 && bubbleScale(2, 2) === 0 && bubbleScale(0.05, 2) > 0 && bubbleScale(0.05, 2) < 1);
check('the other hand', otherHand('mixamorig2:RightHand') === 'mixamorig2:LeftHand' && otherHand('LeftHand') === 'RightHand' && otherHand('Head') === null);
check('hands of other rigs are found', normalizeCarryBoneName('hand.R') === 'righthand' && normalizeCarryBoneName('upper_arm.L') === 'leftarm' && normalizeCarryBoneName('mixamorig2:RightHand') === 'righthand');
check('and which way they hold things', handRoll([3.3, 9.2, 0], [-3.1, 8.4, 0.2], true) === 0 && handRoll([-3.5, 9.7, -0.8], [2.2, 8.7, 1.9], false) === 0
  && handRoll([0, 0.078, 0.028], [0, 0.089, -0.03], true) === 270 && handRoll([0, 0.076, 0.029], [0, 0.088, -0.03], false) === 90);
{ // a barbell follows both hands and goes back to its rack
  const person = new THREE.Group();
  for (const [name, x] of [['mixamorigRightHand', -0.3], ['mixamorigLeftHand', 0.3]] as const) { const hand = new THREE.Bone(); hand.name = name; hand.position.set(x, 0.9, 0.2); person.add(hand); }
  person.position.set(5, 0, 5); person.updateMatrixWorld(true);
  const at = betweenHands(person)!; check('the point between two palms', near(at.x, 5) && near(at.y, 0.985) && near(at.z, 5.23), at.toArray());
  check('no hands, no point', betweenHands(new THREE.Group()) === null);
  const bench = new THREE.Group(), bar = new THREE.Object3D(); bar.name = 'bar'; bar.position.set(0, 1.1, -0.4); bench.position.set(5, 0, 5); bench.add(bar); bench.updateMatrixWorld(true);
  const def = { id: 'bench', movingParts: [{ node: 'bar', inHands: true, openSeconds: 1 }] } as unknown as AssetDef;
  const parts = new MovingPartsController(() => def, () => undefined), using = new Map([[bench as THREE.Object3D, ['press']]]);
  parts.update(1, [bench], using, () => betweenHands(person));
  check('in use: the bar is where the hands are', near(bar.position.y, 0.985) && near(bar.position.z, 0.23), bar.position.toArray());
  person.children.forEach((hand) => { hand.position.y = 1.2; }); person.updateMatrixWorld(true); parts.update(0.1, [bench], using, () => betweenHands(person));
  check('and moves with them', near(bar.position.y, 1.285), bar.position.y);
  parts.update(1, [bench], new Map()); check('afterwards it is back on the rack', near(bar.position.y, 1.1) && near(bar.position.z, -0.4));
}
{ // borrowed movements
  const body = (hips: number) => { const root = new THREE.Group(), bone = new THREE.Bone(); bone.name = 'mixamorigHips'; bone.position.y = hips; root.add(bone); root.updateMatrixWorld(true); return root; };
  const clip = (name: string, y: number) => new THREE.AnimationClip(name, 1, [
    new THREE.VectorKeyframeTrack('mixamorigHips.position', [0], [0, y, 0]), new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0], [0, 0, 0, 1]),
    new THREE.QuaternionKeyframeTrack('mixamorigTail.quaternion', [0], [0, 0, 0, 1])]);
  const scene = body(1); scene.userData.height = 1.75;
  const library = readClipLibrary(scene, [clip('Walk', 0.98), clip('Sit', 0.5)])!;
  check('a clip with low hips is a seat or a bed', library.supported.has('Sit') && !library.supported.has('Walk'));
  const [walk, sit] = fitClips(library, body(1.2), 1.4);
  check('longer legs walk higher', near(walk.tracks[0].values[1], 0.98 * 1.2, 1e-4));
  check('but everybody sits as high as the seats are', near(sit.tracks[0].values[1], 0.5 * 0.8, 1e-4));
  const own = new THREE.Group(), spine = new THREE.Bone(), thigh = new THREE.Bone(); spine.name = 'spine'; spine.position.y = 90; thigh.name = 'thighL'; thigh.position.y = 4; spine.add(thigh); own.add(spine); own.scale.setScalar(0.01); own.updateMatrixWorld(true);
  const stiff = [new THREE.AnimationClip('Sit', 1, [new THREE.QuaternionKeyframeTrack('spine.quaternion', [0], [0, 0, 0, 1])]), new THREE.AnimationClip('Walk', 1, [])];
  check('clips recorded in place are noticed', hipsStayPut(own, stiff) && !hipsStayPut(scene, library.clips));
  const [seated, walking] = lowerHips(library, own, stiff, 1.75);
  check('whoever sits is lowered until the legs begin at seat height', near(seated.tracks.find((entry) => entry.name === 'spine.position')!.values[1], 46, 1e-3) && walking === stiff[1] && near(spine.position.y, 90));
  check('bones this body lacks are left out, and the library stays as it was', walk.tracks.length === 2 && near(library.clips[0].tracks[0].values[1], 0.98, 1e-4));
}

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall crowd tests passed');
process.exit(0);
