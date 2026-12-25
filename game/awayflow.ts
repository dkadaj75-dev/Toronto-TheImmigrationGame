// awayflow.ts — everything that takes the sim off the current map: work shifts, visits to a friend's
// place, and TTC trips to community lots.
//
// The trackers (work.ts, visit.ts) decide when somebody leaves or returns; this file walks the sim
// through the door, hides them, and applies pay, promotions, friendships and firings on return.

import * as THREE from 'three';
import type { JobDef } from './data';
import type { Runtime } from './runtime';
import type { Hud } from './ui';
import type { ActiveAction, SimAgent } from './sim';
import type { SimStats } from './stats';
import { isActionAvailable, type QuestRunner } from './quests';
import type { VisaMachine } from './visas';
import type { SocialRuntime } from './socialruntime';
import { LIFE_COUNTERS, type LifeStats } from './lifestats';
import type { ExteriorDoorTransitRequest } from './doors';
import {
  applyNeedsCost, decideAutoDepart, isScheduledWorkWindow, isWithinDepartureWindow, jobLevelPay,
  promotionRequirementsFor, shouldStartVisaGrace, type WorkReturnPoint, type WorkTickEvent, type WorkTracker,
} from './work';
import type { VisitAwayTracker, VisitReturnEvent } from './visit';
import { compatibility, happinessSocialFactor, visitOutcome } from './social';
import { discoverWorkContact } from './contacts';
import { mapSpawnTransform } from './npc';

const DEFAULT_DEPARTURE_WINDOW_HOURS = 2;
const DEFAULT_DECISION_GRACE_SECONDS = 5;

export interface AwayFlowDeps {
  sim: THREE.Group;
  agent: SimAgent;
  hud: Hud;
  stats: SimStats;
  quests: QuestRunner;
  visa: VisaMachine;
  work: WorkTracker;
  visitAway: VisitAwayTracker;
  social: SocialRuntime;
  life: LifeStats;
  findExit(): THREE.Object3D | undefined;
  /** Opens the exterior door, runs `passThrough`, closes it. False/undefined = no usable door. */
  requestTransit(request: ExteriorDoorTransitRequest): unknown;
  cancelCarry(): void;
  forceCooldown(seconds: number): void;
  playerCommandActive(): boolean;
  notify(eventId: string, title: string, body?: string): void;
  onFundsChanged(): void;
  onVisaChanged(): void;
  refreshPhone(): void;
  /** Performs the actual map switch once the sim is out of the door. */
  travelTo(mapId: string): void;
  /** Back from a shift that started at a lot: the sim goes home, not back to the bar. */
  goHomeIfOut(): void;
}

export type AwayFlow = ReturnType<typeof createAwayFlow>;

export function createAwayFlow(rt: Runtime, deps: AwayFlowDeps) {
  const { sim, agent, hud, stats, quests, visa, work, visitAway, social, life, notify } = deps;
  let returning = false;
  // Stamped when the walk to the door is ordered, read only when that walk completes — so a
  // cancelled walk needs no undo.
  let pendingVisitNpcId: string | null = null;
  let pendingTravelMapId: string | null = null;

  const time = () => ({ hour: rt.gameSeconds / 3600, day: rt.gameDay });
  const currentJob = (): JobDef | null => rt.data.jobs.jobs.find((job) => job.id === quests.vars.job) ?? null;
  const npcById = (id: string | null) => rt.data.npcs?.npcs.find((npc) => npc.id === id);
  const departureWindow = () => rt.data.tuning.work?.departureWindowHours ?? DEFAULT_DEPARTURE_WINDOW_HOURS;
  const isAway = () => work.isAtWork || visitAway.isAway || returning;

  // --- leaving and coming back -------------------------------------------------------------------
  const setPresent = (present: boolean, label?: string) => {
    sim.visible = present;
    if (rt.marker) rt.marker.pivot.visible = present;
    hud.setAtWork(!present, label);
  };
  const stopInPlace = () => {
    deps.cancelCarry();
    agent.teleportTo(sim.position.x, sim.position.z, THREE.MathUtils.radToDeg(sim.rotation.y));
  };
  const comeBack = (point: WorkReturnPoint) => {
    returning = false;
    agent.teleportTo(point.pos[0], point.pos[1], point.facingDeg);
    setPresent(true);
    // A beat for the player before free will takes over again.
    deps.forceCooldown(rt.data.tuning.autonomy.decisionGraceSeconds ?? DEFAULT_DECISION_GRACE_SECONDS);
  };
  const throughDoor = (step: () => void) => {
    if (!deps.requestTransit({ passThrough: step, passComplete: () => true })) step();
  };
  const doorPoint = (a: ActiveAction): WorkReturnPoint => ({
    pos: [a.target.position.x, a.target.position.z],
    facingDeg: THREE.MathUtils.radToDeg(a.target.rotation.y),
  });
  const orderExitAction = (actionId: string): boolean => {
    const exit = deps.findExit();
    const action = rt.action(actionId);
    if (!exit || !action || isAway()) return false;
    deps.cancelCarry();
    return agent.orderAction(action, exit, null, rt.assetOf(exit));
  };

  // --- work --------------------------------------------------------------------------------------
  const loseJob = (job: JobDef | null | undefined, startGrace: boolean) => {
    quests.vars.job = null;
    quests.vars.income = 0;
    life.add(LIFE_COUNTERS.jobsLost);
    if (startGrace) visa.startGrace(rt.gameDay);
    deps.onVisaChanged();
    deps.refreshPhone();
    return job?.name ?? 'your job';
  };

  const applyShiftReturn = (event: Extract<WorkTickEvent, { type: 'returned' }>) => {
    comeBack(mapSpawnTransform(rt.data.map));
    quests.funds += event.pay;
    life.add(LIFE_COUNTERS.shifts);
    life.add(LIFE_COUNTERS.earned, event.pay);
    for (const [needId, value] of Object.entries(applyNeedsCost(Object.fromEntries(stats.needs), event.needsCost))) {
      stats.needs.set(needId, value);
    }
    deps.onFundsChanged();
    const currency = rt.data.tuning.economy.currencyName;
    notify('workReturned', `Back from work · +${currency}${event.pay.toLocaleString()}`);

    const job = rt.data.jobs.jobs.find((entry) => entry.id === event.jobId);
    if (job) {
      const met = discoverWorkContact(rt.data.npcs?.npcs ?? [], social.contacts, job.contactChancePercent ?? 0);
      if (met && social.contacts.add(met.id)) {
        notify('contactLearned', `Met ${met.name} at work`, 'Their contact was added to your phone');
      }
      for (const moodEvent of work.recordShiftMood(job, rt.happiness)) handleWorkEvent(moodEvent);
      if (work.jobId === job.id && currentJob()?.id === job.id) {
        const requirementsMet = isActionAvailable(promotionRequirementsFor(job, work.getJobLevel(job.id)), rt.evalContext());
        const promotion = work.rollPromotion(job, rt.happiness, rt.data.tuning.work?.promotionHappinessFactor ?? 1, Math.random, requirementsMet);
        if (promotion.promoted) {
          life.add(LIFE_COUNTERS.promotions);
          quests.vars.income = jobLevelPay(job, work.getJobLevel(job.id));
          const raise = `${promotion.payIncrease >= 0 ? '+' : ''}${currency}${promotion.payIncrease}`;
          notify('promotion', `Promoted to ${promotion.title}! ${raise}`);
        }
      }
    }
    deps.refreshPhone();
    deps.goHomeIfOut();
  };

  function handleWorkEvent(event: WorkTickEvent): void {
    const job = 'jobId' in event ? rt.data.jobs.jobs.find((entry) => entry.id === event.jobId) : undefined;
    switch (event.type) {
      case 'due': {
        if (tryAutoDepart()) return; // already on the way: nothing to remind anybody of
        const minutes = Math.round(event.departByHour * 60) % (24 * 60);
        const clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
        notify('workDue', `Time for work! Leave through the front door before ${clock} or you'll miss the shift`);
        return;
      }
      case 'returned':
        applyShiftReturn(event);
        return;
      case 'skipped':
        // A walk ordered before the deadline must not still start the shift it just missed.
        if (agent.pendingActionId === 'leave_for_work') stopInPlace();
        life.add(LIFE_COUNTERS.missedShifts);
        notify('workMissed', 'You missed your shift');
        return;
      case 'unhappy_shift': {
        const cap = event.maxUnhappyShifts > 0 ? ` (${event.streak}/${event.maxUnhappyShifts + 1})` : '';
        notify('unhappyShift', `Rough shift${cap}`, 'Keep working this unhappy and you will be fired');
        return;
      }
      case 'fired': {
        // Being fired costs any temporary status its sponsor; permanent residents just feel bad.
        const name = loseJob(job, visa.currentDef()?.durationDays != null);
        notify('firedUnhappy', `Fired from ${name}`, 'Too many miserable shifts in a row');
        return;
      }
      default: { // too many skipped shifts
        const name = loseJob(job, !!job && shouldStartVisaGrace(job, visa.statusId, visa.currentDef()));
        notify('jobLost', `Job lost: ${name}`);
      }
    }
  }

  const beginShift = (a: ActiveAction) => {
    const job = currentJob();
    if (!job) return;
    throughDoor(() => {
      const started = work.beginShift(job, time(), doorPoint(a), departureWindow(), rt.data.tuning.calendar);
      if (!started.ok) { notify('workMissed', 'Too late — you missed your shift'); return; }
      stopInPlace();
      setPresent(false, 'At work');
    });
  };

  /** Work outranks free will and may interrupt anything except a fresh player order. */
  const tryAutoDepart = (): boolean => {
    const job = currentJob();
    if (!job || isAway() || agent.pendingActionId === 'leave_for_work' || deps.playerCommandActive()) return false;
    const tuning = rt.data.tuning.work;
    if (!decideAutoDepart({
      withinDepartureWindow: isScheduledWorkWindow(job, time(), rt.data.tuning.calendar)
        && isWithinDepartureWindow(time(), job.hours, departureWindow()),
      happiness: rt.happiness,
      energy: stats.needs.get('energy') ?? 0,
      happinessMin: tuning?.autoDepartHappinessMin ?? 40,
      energyMin: tuning?.autoDepartEnergyMin ?? 25,
    })) return false;
    if (!orderExitAction('leave_for_work')) return false;
    hud.hideActionMenu();
    notify('offToWork', 'Your Sim is leaving for work');
    return true;
  };

  // --- visiting a friend's place -----------------------------------------------------------------
  const beginVisit = (a: ActiveAction) => {
    const npc = npcById(pendingVisitNpcId);
    pendingVisitNpcId = null;
    if (!npc || !rt.data.social) return;
    throughDoor(() => {
      if (!visitAway.begin(npc.id, time(), rt.data.social!.visitTheirPlace.awayHours, doorPoint(a))) return;
      stopInPlace();
      setPresent(false, `Visiting ${npc.name}`);
    });
  };
  const finishVisit = (event: VisitReturnEvent) => {
    returning = true;
    let applied = false;
    const complete = () => {
      if (applied) return;
      applied = true;
      comeBack(event.returnPoint);
      const npc = npcById(event.npcId); // may have been deleted by a live data edit mid-visit
      if (npc && rt.data.social) {
        const compat = compatibility(Object.fromEntries(stats.personality), npc.personality, rt.data.social);
        const multiplier = compat.multiplier * happinessSocialFactor(rt.data.social, rt.happiness);
        const outcome = visitOutcome(npc.id, social.relationships, { ...compat, multiplier }, rt.data.social);
        social.relationships.set(npc.id, social.relationships.get(npc.id) + outcome.relationshipDelta);
        for (const [needId, delta] of Object.entries(outcome.needsRestored)) stats.addNeed(needId, delta);
        notify('visitReturned', `Back from visiting ${npc.name}`);
      }
      deps.refreshPhone();
    };
    if (!deps.requestTransit({ passThrough: complete, passComplete: () => true, onClosed: complete })) complete();
  };

  return {
    isAway, currentJob, time, tryAutoDepart, orderExitAction,
    departureWindow,
    orderVisit(npcId: string): void { pendingVisitNpcId = npcId; },
    orderTravel(mapId: string): void { pendingTravelMapId = mapId; },
    /** True when the completed action was a way out of the door. */
    handleCompleted(a: ActiveAction): boolean {
      if (a.action.id === 'leave_for_work') { beginShift(a); return true; }
      if (a.action.id === 'visit_their_place') { beginVisit(a); return true; }
      if (a.action.id === 'take_transit') {
        const mapId = pendingTravelMapId;
        pendingTravelMapId = null;
        if (mapId) throughDoor(() => deps.travelTo(mapId));
        return true;
      }
      return false;
    },
    /** Advance both away clocks; call after the game clock moved. */
    tick(): void {
      for (const event of work.tick(currentJob(), time(), departureWindow(), rt.data.tuning.calendar)) handleWorkEvent(event);
      const returned = visitAway.tick(time());
      if (returned) finishVisit(returned);
    },
    /** `loseJob` event effect: the boss found out. */
    loseJobNow(): void {
      const job = currentJob();
      if (!job) return;
      const name = loseJob(job, visa.currentDef()?.durationDays != null && shouldStartVisaGrace(job, visa.statusId, visa.currentDef()));
      notify('jobLost', `Job lost: ${name}`);
    },
    /** After loading a save the away banner has to match the restored trackers. */
    syncPresence(): void {
      if (work.isAtWork) setPresent(false, 'At work');
      else if (visitAway.isAway) setPresent(false, `Visiting ${npcById(visitAway.activeNpcId)?.name ?? 'a friend'}`);
      else setPresent(true);
    },
    hideForTravel(): void { stopInPlace(); setPresent(false, 'On the TTC'); },
    showAfterTravel(): void { setPresent(true); },
    reset(): void { returning = false; pendingVisitNpcId = null; pendingTravelMapId = null; },
  };
}
