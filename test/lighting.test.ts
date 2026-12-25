// lighting.test.ts — where the sun stands and when it is day. Run: npx tsx test/lighting.test.ts
import { readFileSync } from 'node:fs';
import { DEFAULT_LIGHTING, daylightFactor, lowSun, resolveLighting, sunDirection } from '../game/lighting';

let failures = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? '  ok  ' : 'FAIL  '}${name}`); if (!ok) failures++; };

check('noon is day, midnight is night', daylightFactor(12, 20, 6) === 1 && daylightFactor(0, 20, 6) === 0);
check('dawn and dusk take an hour each', daylightFactor(6.5, 20, 6) === 0.5 && Math.abs(daylightFactor(19.5, 20, 6) - 0.5) < 1e-9);
check('hours wrap around', daylightFactor(36, 20, 6) === 1 && daylightFactor(-12, 20, 6) === 1);

const hours = Array.from({ length: 48 }, (_, i) => i / 2);
check('the sun is always a unit vector, never below 35 degrees', hours.every((hour) => {
  const [x, y, z] = sunDirection(hour, 20, 6);
  return Math.abs(Math.hypot(x, y, z) - 1) < 1e-6 && y >= Math.sin(35 * Math.PI / 180) - 1e-6;
}));
check('it rises on one side and sets on the other', sunDirection(8, 20, 6)[0] > 0.3 && sunDirection(18, 20, 6)[0] < -0.3);
check('it is highest around noon', sunDirection(13, 20, 6)[1] > sunDirection(8, 20, 6)[1]);
check('it never jumps while the light is on', hours.every((hour) => {
  const a = sunDirection(hour, 20, 6), b = sunDirection(hour + 0.05, 20, 6);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.2;
}));
check('warm light belongs to morning and evening only', lowSun(13, 20, 6) < 0.2 && lowSun(6.5, 20, 6) > 0.5);

const { lighting } = JSON.parse(readFileSync(new URL('../data/tuning.json', import.meta.url), 'utf8'));
check('tuning names every setting', Object.keys(DEFAULT_LIGHTING).every((key) => key in lighting));
check('absent settings fall back', resolveLighting({ sunDay: 9 }).sunDay === 9 && resolveLighting({ sunDay: 9 }).skyDay === DEFAULT_LIGHTING.skyDay && resolveLighting().exposure === DEFAULT_LIGHTING.exposure);

if (failures) { console.error(`${failures} failure(s)`); process.exit(1); }
console.log('lighting: day, night and the way of the sun passed');
