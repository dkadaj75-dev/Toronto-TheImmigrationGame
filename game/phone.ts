// phone.ts — pure smartphone/job/application logic (PROJECT_CONTEXT.md §7.20 V2).
// No DOM or three.js dependency: cadence, requirement gates, and state effects are headless-tested.

import type { Condition, GameData, JobDef, JobsData, VisaDef, VisasData } from './data';
import { evaluate, resolveVar, type EvalContext, type VarValue } from './quests';
import { pendingMoveLabel, type RentalListing } from './rental';

export const DEFAULT_PHONE_JOB_LIST_SIZE = 3;
/** Jobs on the list that would take the player as they are (tuning phone.reachableJobs). */
export const DEFAULT_REACHABLE_JOBS = 2;

export interface RequirementView {
  text: string;
  met: boolean;
}

export interface JobListingView {
  job: JobDef;
  requirementsMet: boolean;
  requirements: RequirementView[];
}

export interface VisaApplicationView {
  visa: VisaDef;
  requirementsMet: boolean;
  requirements: RequirementView[];
}

export type PhoneApplyResult =
  | { ok: true; id: string }
  | { ok: false; reason: 'not_found' | 'requirements_unmet' | 'application_rejected' };

/** Copy used by the runtime confirmation seam; null means no switch confirmation is needed. */
export function jobSwitchPrompt(current: JobDef | null, next: JobDef): string | null {
  if (!current || current.id === next.id) return null;
  return `You already work as ${current.name}. Switch to ${next.name}?`;
}

/** A day-aware hour key: 08:00 on consecutive days must count as two distinct roll windows. */
export function gameHourKey(time: { hour: number; day: number }): number {
  return time.day * 24 + Math.floor(time.hour);
}

/** Random subset without replacement. Exported for deterministic headless coverage. */
export function randomSubset<T>(items: readonly T[], requestedSize: number, rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const raw = rng();
    const bounded = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.9999999999999999) : 0;
    const j = Math.floor(bounded * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(copy.length, Math.max(0, Math.floor(requestedSize))));
}

/** Owns only the search-result roll and its once-per-in-game-hour cadence. */
export class PhoneJobSearch {
  private defs: JobDef[];
  private listSize: number;
  private resultIds: string[] = [];
  private lastRollHour: number | null = null;

  constructor(data: JobsData, listSize = DEFAULT_PHONE_JOB_LIST_SIZE, private rng: () => number = Math.random, private reachable = DEFAULT_REACHABLE_JOBS) {
    this.defs = data.jobs;
    this.listSize = listSize;
  }

  /** Hot-reload adopts definitions/tuning without manufacturing an extra roll in the same hour. */
  retune(data: JobsData, listSize = DEFAULT_PHONE_JOB_LIST_SIZE, reachable = DEFAULT_REACHABLE_JOBS) {
    this.defs = data.jobs;
    this.listSize = listSize;
    this.reachable = reachable;
    const liveIds = new Set(this.defs.map((job) => job.id));
    this.resultIds = this.resultIds.filter((id) => liveIds.has(id));
  }

  /** Clicking Search repeatedly in one game hour returns the exact same result. `wouldTake`: the list
   *  is never only jobs that turn the player down, as long as there are others. */
  search(time: { hour: number; day: number }, wouldTake?: (job: JobDef) => boolean): readonly JobDef[] {
    const hour = gameHourKey(time);
    if (this.lastRollHour !== hour) {
      const shuffled = randomSubset(this.defs, this.defs.length, this.rng);
      const listed = shuffled.slice(0, Math.max(0, Math.floor(this.listSize)));
      if (wouldTake) {
        const others = shuffled.slice(listed.length).filter(wouldTake);
        let missing = Math.min(this.reachable, listed.length) - listed.filter(wouldTake).length;
        for (let i = listed.length - 1; i >= 0 && missing > 0 && others.length; i--) {
          if (!wouldTake(listed[i])) { listed[i] = others.shift()!; missing--; }
        }
      }
      this.resultIds = listed.map((job) => job.id);
      this.lastRollHour = hour;
    }
    return this.current();
  }

  current(): readonly JobDef[] {
    const byId = new Map(this.defs.map((job) => [job.id, job]));
    return this.resultIds.map((id) => byId.get(id)).filter((job): job is JobDef => !!job);
  }

  get lastRolledHour(): number | null { return this.lastRollHour; }
}

export function requirementsMet(requirements: Condition | undefined, ctx: EvalContext): boolean {
  return !requirements || evaluate(requirements, ctx);
}

/** Sparse F3 job gate. A score is required only when the job authors a minimum. */
export function jobCreditRequirementMet(job: Pick<JobDef, 'minCreditScore'>, creditScore?: number): boolean {
  return job.minCreditScore === undefined
    || (Number.isFinite(creditScore) && creditScore! >= job.minCreditScore);
}

function titleCase(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Display names for requirement text, from the data files (built by requirementNames). */
export interface RequirementNames {
  /** Condition path → name ("skills.english" → "English"). */
  paths: Record<string, string>;
  /** Variables with a full sentence for true/false ("vars.job" → ["Have a job", "Have no job"]). */
  flags: Record<string, [string, string]>;
  /** Visa status id → name. */
  statuses: Record<string, string>;
  currency: string;
}

export function requirementNames(data: Pick<GameData, 'stats' | 'simstate' | 'quests' | 'visas' | 'tuning'>): RequirementNames {
  const names: RequirementNames = { paths: {}, flags: {}, statuses: {}, currency: data.tuning.economy.currencyName };
  for (const need of data.stats.needs) names.paths[`needs.${need.id}`] = need.name;
  for (const skill of data.stats.skills) names.paths[`skills.${skill.id}`] = skill.name;
  for (const quest of data.quests.quests) names.paths[`quests.${quest.id}.state`] = quest.name;
  for (const status of data.visas.visas) names.statuses[status.id] = status.name;
  for (const variable of data.simstate.variables) {
    names.paths[`vars.${variable.id}`] = variable.name;
    if (variable.requirementText) names.flags[`vars.${variable.id}`] = [variable.requirementText, variable.requirementNotText ?? `Not: ${variable.requirementText}`];
  }
  return names;
}

const FIXED_LABELS: Record<string, string> = {
  funds: 'Savings', 'time.hour': 'Time of day', 'time.day': 'Days in Toronto', happiness: 'Happiness', creditScore: 'Credit score', 'job.level': 'Job level',
};

function pathLabel(path: string, names?: RequirementNames): string {
  return names?.paths[path] ?? FIXED_LABELS[path] ?? titleCase(path.replace(/^(skills|needs|vars|quests|counters)\./, '').replace(/\.state$/, ''));
}

/** Player-facing wording of one condition tree — the same tree evaluate() consumes. */
export function describeCondition(condition: Condition, names?: RequirementNames): string {
  const inner = (entry: Condition) => describeCondition(entry, names);
  if ('all' in condition) return condition.all.map(inner).join(' and ') || 'No requirements';
  if ('any' in condition) return condition.any.map((entry) => ('all' in entry ? `(${inner(entry)})` : inner(entry))).join(' or ') || 'No alternatives';
  const path = condition.var;
  const label = pathLabel(path, names);
  const amount = (value: number) => path === 'funds' || path === 'vars.income' ? `${names?.currency ?? '$'}${value.toLocaleString('en-CA')}` : String(value);
  if (path === 'place.isHome') return (condition.eq ?? !condition.neq) ? 'Only at home' : 'Not at home';
  if (condition.gte !== undefined) return `${label} ${amount(condition.gte)} or more`;
  if (condition.lte !== undefined) return `${label} ${amount(condition.lte)} or less`;
  const wanted = condition.eq !== undefined ? condition.eq : condition.neq;
  if (wanted === undefined) return `${label} has an invalid requirement`;
  const positive = condition.eq !== undefined;
  if (wanted === true || wanted === false || wanted === null) {
    const yes = (wanted === true) === positive;
    return names?.flags[path]?.[yes ? 0 : 1] ?? (yes ? label : `No ${label.toLowerCase()}`);
  }
  if (path.startsWith('quests.')) {
    return wanted === 'done' ? `${positive ? 'Finish' : 'Before finishing'} “${label}”` : `“${label}” ${positive ? 'is' : 'is not'} ${wanted}`;
  }
  const value = path === 'vars.visaStatus' ? names?.statuses[String(wanted)] ?? titleCase(String(wanted)) : titleCase(String(wanted));
  return `${label}: ${positive ? '' : 'not '}${value}`;
}

/** Where the sim is now, for numeric requirements that are still short ("you: 5"). */
function currentAmount(condition: Condition, ctx: EvalContext, names?: RequirementNames): string {
  if (!('var' in condition) || (condition.gte === undefined && condition.lte === undefined)) return '';
  const value = resolveVar(condition.var, ctx);
  if (typeof value !== 'number') return '';
  const rounded = Math.floor(value);
  const money = condition.var === 'funds' || condition.var === 'vars.income';
  return ` (you: ${money ? `${names?.currency ?? '$'}${rounded.toLocaleString('en-CA')}` : rounded})`;
}

/** One line per top-level requirement, so the player sees exactly which one is missing. */
export function requirementViews(requirements: Condition | undefined, ctx: EvalContext): RequirementView[] {
  if (!requirements) return [{ text: 'No requirements', met: true }];
  const parts = 'all' in requirements ? requirements.all : [requirements];
  if (!parts.length) return [{ text: 'No requirements', met: true }];
  return parts.map((part) => {
    const met = evaluate(part, ctx);
    return { text: describeCondition(part, ctx.names) + (met ? '' : currentAmount(part, ctx, ctx.names)), met };
  });
}

export function jobListingViews(jobs: readonly JobDef[], ctx: EvalContext, creditScore?: number): JobListingView[] {
  return jobs.map((job) => {
    const conditionMet = requirementsMet(job.requirements, ctx);
    const creditMet = jobCreditRequirementMet(job, creditScore);
    const requirements = requirementViews(job.requirements, ctx);
    if (job.minCreditScore) requirements.push({
      text: `Credit score ${job.minCreditScore} or more${creditMet || !Number.isFinite(creditScore) ? '' : ` (you: ${Math.floor(creditScore!)})`}`,
      met: creditMet,
    });
    return { job, requirementsMet: conditionMet && creditMet, requirements };
  });
}

/** Apply side effects are deliberately explicit/injected so this remains a pure-logic module. */
export function applyForJob(
  jobId: string,
  data: JobsData,
  ctx: EvalContext,
  vars: Record<string, VarValue>,
  grantVisa: (statusId: string, day: number) => void,
  creditScore?: number,
): PhoneApplyResult {
  const job = data.jobs.find((entry) => entry.id === jobId);
  if (!job) return { ok: false, reason: 'not_found' };
  if (!requirementsMet(job.requirements, ctx)) return { ok: false, reason: 'requirements_unmet' };
  if (!jobCreditRequirementMet(job, creditScore)) return { ok: false, reason: 'requirements_unmet' };
  vars.job = job.id;
  // Keep the designer-facing `income` var (data/simstate.json, read by quest conditions such as the
  // PR-application trigger `vars.income >= 350`) in step with employment. At hire the sim is at the
  // base level, so base pay is the income; promotions and job loss update it at those call sites in
  // game/main.ts (jobLevelPay / 0). Without this write income stays at its `0` default forever and
  // income-gated quests never trigger.
  vars.income = job.payPerShift;
  if (job.grantsVisa) grantVisa(job.grantsVisa, ctx.time.day);
  return { ok: true, id: job.id };
}

export function visaApplicationViews(data: VisasData, ctx: EvalContext): VisaApplicationView[] {
  return data.visas
    .filter((visa) => visa.obtainedVia === 'application')
    .map((visa) => ({
      visa,
      requirementsMet: requirementsMet(visa.requirements, ctx),
      requirements: requirementViews(visa.requirements, ctx),
    }));
}

export function applyForVisa(
  statusId: string,
  data: VisasData,
  ctx: EvalContext,
  apply: (statusId: string, day: number) => boolean,
): PhoneApplyResult {
  const visa = data.visas.find((entry) => entry.id === statusId && entry.obtainedVia === 'application');
  if (!visa) return { ok: false, reason: 'not_found' };
  if (!requirementsMet(visa.requirements, ctx)) return { ok: false, reason: 'requirements_unmet' };
  if (!apply(statusId, ctx.time.day)) return { ok: false, reason: 'application_rejected' };
  return { ok: true, id: statusId };
}

export function pendingDaysRemaining(pending: { resolvesAtDay: number } | null, day: number): number | null {
  return pending ? Math.max(0, pending.resolvesAtDay - day) : null;
}

// ================================================================ ROADMAP_APT R3 (Kijiji rental tab)

/** Per-ad view-model the phone's Kijiji tab renders. Pure DOM-free massaging of R2's
 *  RentalListing (game/rental.ts): keeps the UI layer dumb (it just paints fields) and keeps the
 *  formatting/gating decisions here where they're headless-tested (test/phone.test.ts).
 *  Design rules straight from ROADMAP_APT §2/R3: m² shows on EVERY ad; the rent price + an ENABLED
 *  Rent button appear ONLY on an available, non-current, no-move-pending listing; an unavailable ad
 *  shows the "Not available yet" chip with NO price and NO conditions. The current home is flagged
 *  and never rentable. NOTE: for R3 the Rent button is present but always DISABLED (R4 wires the
 *  actual rent flow) — `rentEnabled` still encodes the eventual gating so R4 need only flip one
 *  guard, not reshape this view. */
export interface RentalCardView {
  mapId: string;
  title: string;
  text: string;
  image?: string;
  /** Always present — e.g. "45 m2". Shown on every ad regardless of availability. */
  areaLabel: string;
  /** Present (formatted with the currency) ONLY when the listing is available; null otherwise. */
  priceLabel: string | null;
  /** Themeable status text supplied by R2 ("Available" / "Not available yet"). */
  statusLabel: string;
  /** This map is the sim's current home — flag it "current" and never offer to rent it. */
  isCurrentHome: boolean;
  /** Whether the Rent action is permitted for this ad (R4 wires the flow: available AND not the
   *  current home AND no move already pending). The UI renders the button disabled otherwise. */
  rentEnabled: boolean;
  /** R4: true when THIS ad is the destination of the currently pending move — the card shows the
   *  countdown + cancel control instead of the Rent button. Sparse for pre-R4 fixtures. */
  pendingHere?: boolean;
  /** R4: countdown copy for the pending card ("Moving in 3h..."); null on every other card.
   *  Sparse for pre-R4 fixtures. */
  pendingLabel?: string | null;
}

export interface RentalCardOptions {
  /** tuning.economy.currencyName — no hardcoded "§" (design pillar). */
  currencyName: string;
  /** True when a move-in is already pending (R4). Disables renting anything meanwhile. */
  movePending?: boolean;
  /** R4: the live pending move (mapId + remaining sim-time hours). Presence implies movePending
   *  (either signal disables renting everywhere); additionally flags/labels the destination card. */
  pendingMove?: { mapId: string; remainingHours: number } | null;
}

/** Formats R2's listings into rent-card view-models. Deterministic/DOM-free — safe to call every
 *  tab refresh from the thin UI layer (game/ui.ts renderPhone). */
export function rentalCardViews(listings: readonly RentalListing[], opts: RentalCardOptions): RentalCardView[] {
  const pending = opts.pendingMove ?? null;
  const movePending = (opts.movePending ?? false) || pending !== null;
  return listings.map((listing) => {
    const available = listing.available;
    const priceLabel = available && listing.rentPrice !== undefined
      ? `${opts.currencyName}${Math.round(listing.rentPrice).toLocaleString()}`
      : null;
    const pendingHere = pending !== null && pending.mapId === listing.mapId;
    return {
      mapId: listing.mapId,
      title: listing.title,
      text: listing.text,
      image: listing.image,
      areaLabel: `${Math.round(listing.areaM2)} m2`,
      priceLabel,
      statusLabel: listing.statusLabel,
      isCurrentHome: listing.isCurrentHome,
      rentEnabled: available && !listing.isCurrentHome && !movePending,
      pendingHere,
      pendingLabel: pendingHere ? pendingMoveLabel(pending!.remainingHours) : null,
    };
  });
}
