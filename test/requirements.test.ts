// requirements.test.ts — wording and per-line state of the requirement list shown on phone cards,
// lots and dilemma answers (game/phone.ts), against the shipped data names.
import { readFileSync } from 'node:fs';
import { describeCondition, requirementNames, requirementViews } from '../game/phone';
import type { EvalContext } from '../game/quests';

const read = (name: string) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const names = requirementNames({ stats: read('stats'), simstate: read('simstate'), quests: read('quests'), visas: read('visas'), tuning: read('tuning') });
const ctx: EvalContext = {
  needs: {}, skills: { english: 5.9 }, funds: 300, time: { hour: 9, day: 1 }, place: { id: 'x', isHome: false },
  vars: { job: null, visaStatus: 'visitor', ielts: false, income: 0 }, quests: { find_a_job: 'active' }, names,
};
let failures = 0;
const equal = (label: string, actual: unknown, expected: unknown) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? 'ok' : 'FAIL'} — ${label}${ok ? '' : `\n  got ${JSON.stringify(actual)}\n  want ${JSON.stringify(expected)}`}`);
  if (!ok) failures++;
};

equal('an "all" list becomes one line per requirement, short ones showing the current value',
  requirementViews({ all: [{ var: 'vars.job', eq: true }, { var: 'skills.english', gte: 15 }, { var: 'funds', gte: 250 }] }, ctx),
  [{ text: 'Have a job', met: false }, { text: 'English 15 or more (you: 5)', met: false }, { text: `Savings ${names.currency}250 or more`, met: true }]);
equal('no requirements is met', requirementViews(undefined, ctx), [{ text: 'No requirements', met: true }]);
equal('an empty list is met', requirementViews({ all: [] }, ctx), [{ text: 'No requirements', met: true }]);
equal('"neq true" and "eq false" read as the opposite',
  [describeCondition({ var: 'vars.job', neq: true }, names), describeCondition({ var: 'vars.job', eq: false }, names)], ['Have no job', 'Have no job']);
equal('"neq null" reads as having it', describeCondition({ var: 'vars.job', neq: null }, names), 'Have a job');
equal('quests use their title', describeCondition({ var: 'quests.find_a_job.state', eq: 'done' }, names), `Finish “${names.paths['quests.find_a_job.state']}”`);
equal('visa statuses use their name', describeCondition({ var: 'vars.visaStatus', eq: 'permanent_resident' }, names), 'Visa Status: Permanent Resident');
equal('alternatives group nested lists',
  describeCondition({ any: [{ var: 'vars.ielts', eq: true }, { all: [{ var: 'skills.english', gte: 50 }, { var: 'funds', gte: 1 }] }] }, names),
  `Pass the IELTS at the Immigration Office or (English 50 or more and Savings ${names.currency}1 or more)`);
equal('home gate', describeCondition({ var: 'place.isHome', eq: false }, names), 'Not at home');
equal('works without names', describeCondition({ var: 'skills.big_talk', lte: 3 }), 'Big Talk 3 or less');
if (failures) { console.error(`${failures} FAILURE(S)`); process.exit(1); }
console.log('All requirements.test checks passed.');
