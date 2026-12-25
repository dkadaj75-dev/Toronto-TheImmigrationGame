// freewill.test.ts — left alone, somebody in need looks after that need, in every home there is.
// Run: npx tsx test/freewill.test.ts
import { readdirSync, readFileSync } from 'node:fs';
import { pickBest, type BehaviorCandidate } from '../game/behavior';
import { expectationOf, foresightOver, worthStarting } from '../game/foresight';
import { evaluate, type EvalContext } from '../game/quests';
import type { ActionDef, AssetDef, GameData, MapData } from '../game/data';

let failures = 0;
function check(name: string, condition: boolean, detail = '') {
  if (condition) console.log(`  ok  ${name}`);
  else { failures++; console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
}
const load = (file: string) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const data = {
  assets: load('assets.json'), interactions: load('interactions.json'), tuning: load('tuning.json'),
  stats: load('stats.json'), behavior: load('behavior.json'),
} as GameData;
const foresight = foresightOver(data);
const asset = (id: string): AssetDef => foresight.asset(id)!;
const action = (id: string): ActionDef => foresight.action(id)!;

// Food is worth making because of the eating.
{
  const arepa = expectationOf(action('eat'), asset('fridge'), foresight);
  check('heating an arepa counts as food', arepa.gains.hunger > 0 && arepa.meal === asset('snack').food!.hungerGain, JSON.stringify(arepa));
  check('without foresight it is worth nothing, as before', !Object.keys(expectationOf(action('eat'), asset('fridge')).gains).length);
  const novice = expectationOf(action('cook'), asset('stove'), foresight), chef = expectationOf(action('cook'), asset('stove'), foresightOver(data, 100));
  check('a chef expects more of a meal than a novice', chef.meal > novice.meal * 2 && chef.gains.hunger > novice.gains.hunger);
  check('fetching a book counts for the reading', expectationOf(action('read_book'), asset('bookshelf'), foresight).gains.fun === action('read').needGains.fun);
  const coffee = expectationOf(action('make_coffee'), asset('coffee_machine'), foresight).gains;
  check('coffee wakes up, and has to go somewhere', coffee.energy > 0 && coffee.bladder < 0, JSON.stringify(coffee));
  check('an ordinary action is worth what its table says', JSON.stringify(expectationOf(action('watch_tv'), asset('tv'), foresight).gains)
    === JSON.stringify(expectationOf(action('watch_tv'), asset('tv')).gains));
}

// Nothing is started for a need that is as good as full, and nobody cooks what they cannot finish.
{
  const read = expectationOf(action('read_book'), asset('bookshelf'), foresight), eat = expectationOf(action('eat'), asset('fridge'), foresight);
  check('no book at full fun', !worthStarting(action('read_book'), read, { fun: 90 }, 85));
  check('a book when bored', worthStarting(action('read_book'), read, { fun: 60 }, 85));
  check('no arepa on a full stomach', !worthStarting(action('eat'), eat, { hunger: 90 }, 85));
  check('an arepa when there is room for it', worthStarting(action('eat'), eat, { hunger: 70 }, 85));
}

// Every home: with one need nearly empty and the rest fine, the first thing chosen fills it.
const homes = readdirSync(new URL('../data/maps/', import.meta.url)).map((file) => load(`maps/${file}`) as MapData & { propertyType?: string })
  .filter((map) => map.propertyType);
check('there are homes to look at', homes.length >= 8);
for (const map of homes) {
  const wrong: string[] = [];
  for (const need of ['hunger', 'energy', 'bladder', 'hygiene', 'fun', 'comfort']) {
    const needs = Object.fromEntries(data.stats.needs.map(({ id }) => [id, id === need ? 8 : 80]));
    const ctx: EvalContext = {
      needs, skills: Object.fromEntries(data.stats.skills.map((skill) => [skill.id, skill.default ?? 0])),
      personality: Object.fromEntries((data.stats.personality ?? []).map((trait) => [trait.id, trait.default])),
      funds: 200, time: { hour: 12, day: 3 }, vars: {}, quests: {},
    };
    const candidates: BehaviorCandidate[] = map.placedObjects.flatMap((placed) => {
      const def = foresight.asset(placed.asset);
      return (def?.interactions ?? []).map((id) => foresight.action(id)).filter((entry): entry is ActionDef => !!entry?.autonomyEligible
        && (!entry.conditions || evaluate(entry.conditions, ctx))
        && worthStarting(entry, expectationOf(entry, def!, foresight), needs, 85))
        .map((entry) => ({ asset: def!, action: entry, distance: Math.hypot(placed.pos[0] - map.spawn.pos[0], placed.pos[1] - map.spawn.pos[1]) }));
    });
    const helps = (candidate: BehaviorCandidate) => (expectationOf(candidate.action, candidate.asset, foresight).gains[need] ?? 0) > 0;
    if (!candidates.some(helps)) continue; // nothing here for it: that is for the shop to solve
    const best = pickBest(candidates, { behavior: data.behavior!, eval: ctx, foresight });
    if (!best || !helps(best.candidate)) wrong.push(`${need} → ${best?.candidate.action.id ?? 'nothing'}`);
  }
  check(`${map.id}: every need is looked after`, !wrong.length, wrong.join(', '));
}

if (failures) { console.error(`\n${failures} freewill check(s) failed`); process.exit(1); }
console.log('\nAll freewill.test checks passed.');
