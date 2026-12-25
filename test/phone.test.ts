// phone.test.ts — headless tests for game/phone.ts. Run: npx tsx test/phone.test.ts

import {
  PhoneJobSearch,
  applyForJob,
  applyForVisa,
  jobListingViews,
  jobSwitchPrompt,
  pendingDaysRemaining,
  rentalCardViews,
  visaApplicationViews,
} from '../game/phone';
import type { RentalListing } from '../game/rental';
import type { EvalContext, VarValue } from '../game/quests';
import type { JobsData, VisasData } from '../game/data';

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) console.log(`  ok  ${name}`);
  else { failures++; console.error(`FAIL  ${name} ${detail}`); }
}

const jobs: JobsData = {
  jobs: [
    { id: 'dishwasher', name: 'Dishwasher', grantsVisa: 'lmia', hours: { startHour: 9, endHour: 17 }, payPerShift: 100, maxSkips: 3 },
    { id: 'cook', name: 'Cook', requirements: { var: 'skills.cooking', gte: 3 }, hours: { startHour: 15, endHour: 23 }, payPerShift: 200, maxSkips: 2 },
    { id: 'tutor', name: 'Tutor', requirements: { var: 'skills.english', gte: 6 }, minCreditScore: 650, hours: { startHour: 10, endHour: 18 }, payPerShift: 250, maxSkips: 2 },
    { id: 'barista', name: 'Barista', hours: { startHour: 6, endHour: 14 }, payPerShift: 150, maxSkips: 3 },
  ],
};

function makeContext(overrides: Partial<EvalContext> = {}): EvalContext {
  return {
    needs: {},
    skills: { cooking: 2, english: 7 },
    funds: 1200,
    time: { hour: 8, day: 2 },
    vars: { job: null, visaStatus: 'visitor' },
    quests: {},
    ...overrides,
  };
}

console.log('phone.test — job roll cadence and subset size');
{
  let rngCalls = 0;
  const sequence = [0.1, 0.7, 0.3, 0.9, 0.2, 0.8];
  const search = new PhoneJobSearch(jobs, 3, () => sequence[(rngCalls++) % sequence.length]);
  const first = search.search({ day: 1, hour: 8 });
  const callsAfterFirst = rngCalls;
  const sameHour = search.search({ day: 1, hour: 8.99 });
  check('subset uses tuning size', first.length === 3);
  check('subset has no duplicate jobs', new Set(first.map((job) => job.id)).size === 3);
  check('same in-game hour returns identical ids', sameHour.map((job) => job.id).join(',') === first.map((job) => job.id).join(','));
  check('same in-game hour consumes no more RNG', rngCalls === callsAfterFirst);
  search.search({ day: 1, hour: 9 });
  check('next hour permits exactly one fresh roll', rngCalls > callsAfterFirst);
  const callsAfterNextHour = rngCalls;
  search.search({ day: 1, hour: 9.5 });
  check('second click in next hour does not reroll', rngCalls === callsAfterNextHour);
  search.search({ day: 2, hour: 9 });
  check('same clock hour on another day is a new roll window', rngCalls > callsAfterNextHour);

  const all = { ...jobs, jobs: Array.from({ length: 12 }, (_, i) => ({ ...jobs.jobs[0], id: `job${i}` })) };
  const easy = (job: { id: string }) => ['job3', 'job7', 'job9'].includes(job.id);
  let worst = 9, sizes = new Set<number>(), twins = 0;
  for (let hour = 0; hour < 300; hour++) {
    const list = new PhoneJobSearch(all, 5, Math.random, 2).search({ day: 1, hour }, easy);
    worst = Math.min(worst, list.filter(easy).length); sizes.add(list.length); twins += list.length - new Set(list.map((job) => job.id)).size;
  }
  check('the list always holds jobs that would take you', worst === 2, String(worst));
  check('without getting longer or repeating itself', [...sizes].join() === '5' && twins === 0, `${[...sizes]} ${twins}`);
  check('nobody would take you: the list is still a list', new PhoneJobSearch(all, 5).search({ day: 1, hour: 1 }, () => false).length === 5);

  const oversized = new PhoneJobSearch(jobs, 99, () => 0);
  check('subset size clamps to available jobs', oversized.search({ day: 1, hour: 1 }).length === jobs.jobs.length);
}

console.log('phone.test — requirement gating');
{
  const c = makeContext();
  const listings = jobListingViews(jobs.jobs, c, 600);
  check('job without requirements is met', listings.find((x) => x.job.id === 'dishwasher')?.requirementsMet === true);
  check('cooking requirement is unmet against live context', listings.find((x) => x.job.id === 'cook')?.requirementsMet === false);
  check('credit minimum gates a job even when skill requirement is met', listings.find((x) => x.job.id === 'tutor')?.requirementsMet === false);
  check('credit requirement display carries its unmet state', listings.find((x) => x.job.id === 'tutor')?.requirements[1]?.met === false);
  check('requirement display carries met/unmet state', listings.find((x) => x.job.id === 'cook')?.requirements[0]?.met === false);
}

console.log('phone.test — job apply effects');
{
  const c = makeContext();
  const vars: Record<string, VarValue> = { ...c.vars };
  const grants: { id: string; day: number }[] = [];
  vars.income = 0;
  const denied = applyForJob('cook', jobs, c, vars, (id, day) => grants.push({ id, day }));
  check('unmet job application is rejected', denied.ok === false && denied.reason === 'requirements_unmet');
  check('rejected job does not mutate vars.job', vars.job === null);
  check('rejected job does not mutate vars.income', vars.income === 0);

  const accepted = applyForJob('dishwasher', jobs, c, vars, (id, day) => grants.push({ id, day }));
  check('met job application succeeds', accepted.ok === true);
  check('successful job application sets vars.job', vars.job === 'dishwasher');
  // BUG 1 (2026-07-17): applyForJob now also seeds the designer-facing `income` quest var with the
  // hired job's base pay so income-gated quests (e.g. PR-application `vars.income >= 350`) can fire.
  check('successful job application sets vars.income to base pay', vars.income === 100);
  check('grantsVisa goes through injected visa callback with live day', grants.length === 1 && grants[0].id === 'lmia' && grants[0].day === 2);
  const creditDenied = applyForJob('tutor', jobs, c, vars, () => {}, 600);
  check('authoritative apply path rejects unmet minCreditScore', creditDenied.ok === false && creditDenied.reason === 'requirements_unmet');
  const creditAccepted = applyForJob('tutor', jobs, c, vars, () => {}, 650);
  check('job applies at exact minCreditScore', creditAccepted.ok === true && vars.job === 'tutor');
  check('different employed job produces exact switch confirmation',
    jobSwitchPrompt(jobs.jobs[0], jobs.jobs[1]) === 'You already work as Dishwasher. Switch to Cook?');
  check('same current job needs no switch confirmation', jobSwitchPrompt(jobs.jobs[0], jobs.jobs[0]) === null);
}

const visas: VisasData = {
  visas: [
    { id: 'visitor', name: 'Visitor', durationDays: 15 },
    { id: 'lmia', name: 'LMIA', durationDays: 90, obtainedVia: 'quest' },
    { id: 'pr', name: 'Permanent Resident', durationDays: null, obtainedVia: 'application', applicationDays: 30, requirements: { var: 'skills.english', gte: 8 } },
    { id: 'open_permit', name: 'Open Permit', durationDays: 180, obtainedVia: 'application', applicationDays: 7, requirements: { var: 'skills.english', gte: 5 } },
  ],
};

console.log('phone.test — visa application listing and gating');
{
  const c = makeContext();
  const list = visaApplicationViews(visas, c);
  check('only obtainedVia application statuses are listed', list.map((x) => x.visa.id).join(',') === 'pr,open_permit');
  check('unmet application requirement is marked unmet', list.find((x) => x.visa.id === 'pr')?.requirementsMet === false);
  check('met application requirement is marked met', list.find((x) => x.visa.id === 'open_permit')?.requirementsMet === true);

  let applied: { id: string; day: number } | null = null;
  const denied = applyForVisa('pr', visas, c, (id, day) => { applied = { id, day }; return true; });
  check('visa application is denied before machine call when requirements are unmet', denied.ok === false && applied === null);
  const accepted = applyForVisa('open_permit', visas, c, (id, day) => { applied = { id, day }; return true; });
  check('eligible visa application calls pending-flow seam', accepted.ok === true && applied?.id === 'open_permit' && applied.day === 2);
  const rejected = applyForVisa('open_permit', visas, c, () => false);
  check('visa machine rejection is surfaced', rejected.ok === false && rejected.reason === 'application_rejected');
  check('pending days remaining is day based', pendingDaysRemaining({ resolvesAtDay: 12 }, 5) === 7);
}

console.log('phone.test — ROADMAP_APT R3 rental card view-models');
{
  const listings: RentalListing[] = [
    { mapId: 'available_apt', title: 'Sunny 1BR', text: 'Great light', image: 'ads/a.jpg', areaM2: 44.6, available: true, rentPrice: 812.4, statusLabel: 'Available', moveInHours: 48, isCurrentHome: false },
    { mapId: 'gated_apt', title: 'Loft', text: 'Downtown', areaM2: 60, available: false, statusLabel: 'Not available yet', moveInHours: 24, isCurrentHome: false },
    { mapId: 'home_apt', title: 'My place', text: 'Home', areaM2: 30, available: true, rentPrice: 500, statusLabel: 'Available', moveInHours: 0, isCurrentHome: true },
  ];
  const views = rentalCardViews(listings, { currencyName: '§' });

  check('every ad carries an m2 label', views.every((v) => v.areaLabel.endsWith(' m2')));
  check('m2 label rounds the computed area', views[0].areaLabel === '45 m2' && views[1].areaLabel === '60 m2');
  check('available ad exposes a formatted price', views[0].priceLabel === '§812');
  check('unavailable ad exposes NO price', views[1].priceLabel === null);
  check('unavailable ad keeps the not-available status label', views[1].statusLabel === 'Not available yet');
  check('available non-home ad is rentable', views[0].rentEnabled === true);
  check('unavailable ad is not rentable', views[1].rentEnabled === false);
  check('current home is flagged and never rentable', views[2].isCurrentHome === true && views[2].rentEnabled === false);

  const pending = rentalCardViews(listings, { currencyName: '§', movePending: true });
  check('a pending move disables renting everything', pending.every((v) => v.rentEnabled === false));
}

if (failures > 0) { console.error(`\n${failures} FAILURE(S)`); process.exit(1); }
console.log('\nAll phone.test checks passed.');
