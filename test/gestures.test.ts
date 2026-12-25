// gestures.test.ts — hands find the stove, the plate and the mouth. Run: npx tsx test/gestures.test.ts
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { contactOf, handAt, leanFor, mouthAt, type Gesture, type HandAnchors, type HandKey } from '../game/gestures';
import type { AssetDef, InteractionsData, TuningData } from '../game/data';
import type { ActiveAction } from '../game/sim';

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => {
  if (ok) console.log(`  ok  ${name}`); else { failures++; console.error(`FAIL  ${name} ${String(detail)}`); }
};
const near = (a: readonly number[], b: readonly number[], eps = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < eps);
const anchors: HandAnchors = { contact: [0, 0.9, 0.4], mouth: [0, 1.4, 0.17], ear: { [-1]: [-0.1, 1.45, 0], 1: [0.1, 1.45, 0] } };

console.log('gestures.test — a loop of key positions');
{
  const keys: HandKey[] = [[0, 0.1, 0, 0], [0.5, 'mouth'], [0.75, 0.1, 0.1, 0]];
  check('outwards is to the right for the right hand', near(handAt(keys, 0, -1, anchors), [-0.1, 0.9, 0.4]), handAt(keys, 0, -1, anchors));
  check('and to the left for the left hand', near(handAt(keys, 0, 1, anchors), [0.1, 0.9, 0.4]));
  check('named places are where they say', near(handAt(keys, 0.5, -1, anchors), anchors.mouth));
  check('halfway between two keys is in between', near(handAt(keys, 0.25, -1, anchors), [-0.05, 1.15, 0.285]), handAt(keys, 0.25, -1, anchors));
  check('the loop closes without a jump', near(handAt(keys, 0.99999, -1, anchors), handAt(keys, 0, -1, anchors), 1e-3));
  const late: HandKey[] = [[0.4, 0, 0, 0], [0.9, 0, 0.2, 0]];
  check('before the first key it is still coming from the last', near(handAt(late, 0.15, 1, anchors), [0, 1, 0.4]), handAt(late, 0.15, 1, anchors));
  check('one key just holds', near(handAt([[0, 'ear']], 0.7, 1, anchors), anchors.ear[1]));
}

console.log('gestures.test — bending down');
{
  const g: Gesture = { seconds: 1, leanDeg: 5 };
  check('a counter needs no bending', leanFor(g, 0.92) === 5);
  check('lower things bend the back more', leanFor(g, 0.3) > leanFor(g, 0.6) && leanFor(g, 0.6) > 5);
  check('nobody folds in half', leanFor(g, -3) <= 70);
  check('chest gestures ignore the height of the thing', leanFor({ ...g, from: 'chest' }, 0) === 5);
}

console.log('gestures.test — where the thing is');
{
  const holder = new THREE.Object3D(); holder.position.set(0, 0, 1);
  const at = (y: number) => ({ target: { position: new THREE.Vector3(0, y, 0.2), rotation: new THREE.Euler() } }) as unknown as ActiveAction;
  const def = (over: Partial<AssetDef>) => ({ id: 'x', category: 'appliance', footprint: [0.6, 0.6], ...over }) as unknown as AssetDef;
  check('height counts from the base of the thing', contactOf(holder, at(0.9), def({ useHeight: 0.2 })).height === 0.9 + 0.2);
  check('something small on a counter is touched where it stands', Math.abs(contactOf(holder, at(0.9), def({})).height! - 0.95) < 1e-9);
  check('a thing on the floor without a height uses the gesture', contactOf(holder, at(0), def({})).height === undefined);
  const forward = contactOf(holder, at(0), def({})).forward!;
  check('hands reach just past the edge, never through the wall', forward >= 0.2 && forward <= 0.46, forward);
}

console.log('gestures.test — shipped data');
{
  const read = <T>(file: string) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8')) as T;
  const character = read<TuningData>('tuning.json').character, actions = read<InteractionsData>('interactions.json').actions;
  const gestures = character.gestures ?? {};
  const bad: string[] = [];
  for (const [state, gesture] of Object.entries(gestures)) {
    if (!(gesture.seconds > 0)) bad.push(`${state}: no length`);
    if (!character.clipMap[state]) bad.push(`${state}: no clip underneath`);
    for (const key of [...gesture.right ?? [], ...gesture.left ?? []]) {
      const moment = key[0] >= 0 && key[0] <= 1;
      const place = key.length === 4 ? key.slice(1).every((v) => Math.abs(v as number) <= 0.6) : key[1] === 'mouth' || key[1] === 'ear';
      if (!moment || !place) bad.push(`${state}: ${JSON.stringify(key)}`);
    }
  }
  check('every gesture has a length, a clip and sane keys', !bad.length, bad.join(' | '));
  const unmapped = actions.map((action) => action.animation).filter((state) => state && !character.clipMap[state]);
  check('every action animation is mapped to a clip', !unmapped.length, [...new Set(unmapped)].join(', '));
}

{
  const straight = mouthAt([0, 1.4, 0], [0, 0.2, 0]), bent = mouthAt([0, 1.1, 0.25], [0, 0.14, 0.14]);
  check('sitting up: the wrist waits in front of the chin', straight[2] > 0.12 && straight[1] < 1.4 && straight[1] > 1.25, straight);
  check('bent over a plate: it follows the face down', bent[1] < 1.1 - 0.12 && bent[2] > 0.25 + 0.1, bent);
  check('it is the right hand', straight[0] < 0 && bent[0] < 0);
}

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall gestures tests passed');
