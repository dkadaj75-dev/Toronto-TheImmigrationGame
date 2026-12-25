// phonewiring.ts — everything the smartphone can do: jobs, visas, bills, rentals, contacts, travel.
//
// Extracted from main.ts. phone.ts/rental.ts/contacts.ts/travel.ts build the view data; this file
// feeds them live state, renders through the Hud, and re-validates every button press before acting
// (a card on screen may be stale by the time it is tapped).

import type { GameData, MapData } from './data';
import type { Runtime } from './runtime';
import type { Hud, PhoneTab } from './ui';
import type { SimAgent } from './sim';
import type { SimStats } from './stats';
import type { QuestRunner } from './quests';
import type { VisaMachine } from './visas';
import type { FinanceState } from './bills';
import type { SocialRuntime } from './socialruntime';
import type { SocialStage } from './socialstage';
import type { VisitAwayTracker } from './visit';
import type { SaveStore } from './savestore';
import type { ProgressTracker } from './progress';
import type { SaveConfig, JobDef } from './data';
import { WorkTracker, jobLevelNumber, jobLevelPay, jobLevelTitle } from './work';
import { PhoneJobSearch, applyForJob, applyForVisa, jobCreditRequirementMet, jobListingViews, jobSwitchPrompt, pendingDaysRemaining, rentalCardViews, requirementViews, requirementsMet, visaApplicationViews } from './phone';
import { listRentals, PendingMoveTracker, type RentalListing } from './rental';
import { contactViews, PhoneContactSession } from './contacts';
import { visitGate } from './visit';
import { isNpcAvailable } from './npc';
import { slotCardViews } from './saveslots';
import { lotViews, travelBlockedReason } from './travel';
import { loadAllMaps } from './data';
import { canAffordActionCost } from './actioncost';
import { LIFE_COUNTERS, type LifeStats } from './lifestats';

export const PHONE_TABS: readonly PhoneTab[] = ['jobs', 'visas', 'travel', 'contacts', 'goals', 'bills', 'credit', 'rentals', 'save'];

export interface PhoneWiringDeps {
  hud: Hud;
  agent: SimAgent;
  stats: SimStats;
  quests: QuestRunner;
  visa: VisaMachine;
  bills: FinanceState;
  work: WorkTracker;
  visitAway: VisitAwayTracker;
  social: SocialRuntime;
  stage: SocialStage;
  life: LifeStats;
  progress: ProgressTracker;
  pendingMove: PendingMoveTracker;
  saveStore: SaveStore;
  saveConfig: SaveConfig;
  currentJob(): JobDef | null;
  /** The home map even while the sim is out at a community lot. */
  homeMap(): MapData;
  isHome(): boolean;
  playerAway(): boolean;
  /** Terminal overlays, buy mode: the phone stays in the pocket. */
  isBlocked(): boolean;
  pause(): void;
  resume(): void;
  notify(eventId: string, title: string, body?: string): void;
  onFundsChanged(): void;
  onVisaChanged(): void;
  /** Walks the sim to the exit for a visit/trip; false = no route or no exit. */
  walkToExit(actionId: string): boolean;
  onVisitOrdered(npcId: string): void;
  onTravelOrdered(mapId: string): void;
}

export type PhoneWiring = ReturnType<typeof wirePhone>;

export function wirePhone(rt: Runtime, deps: PhoneWiringDeps) {
  const { hud, agent, stats, quests, visa, bills, work, social, stage, pendingMove, notify } = deps;
  const jobs = new PhoneJobSearch(rt.data.jobs, rt.data.tuning.phone?.jobListSize, Math.random, rt.data.tuning.phone?.reachableJobs);
  const searchJobs = () => {
    const ctx = rt.evalContext(), current = deps.currentJob()?.id;
    jobs.search(ctx.time, (job) => job.id !== current && requirementsMet(job.requirements, ctx) && jobCreditRequirementMet(job, bills.creditScore));
  };
  const contactSession = new PhoneContactSession(social.relationships, social.phone, () => rt.data.social!, {
    applyPlayerNeed: (needId, delta) => stats.addNeed(needId, delta),
  });
  let tab: PhoneTab = 'jobs';
  // Every map (homes for rent and community lots). Empty until the first load resolves.
  let maps: MapData[] = [];

  const hour = () => rt.gameSeconds / 3600;
  const nowMinutes = () => rt.hourNow() * 60;
  const currency = () => rt.data.tuning.economy.currencyName;
  const npcById = (id: string) => rt.data.npcs?.npcs.find((entry) => entry.id === id);

  const reloadMaps = () => {
    void loadAllMaps().then((loaded) => { maps = loaded; refresh(); }).catch(() => { /* keep the last list */ });
  };
  const rentals = (): RentalListing[] => listRentals({
    maps, evalContext: rt.evalContext(), finance: rt.data.finance, assets: rt.data.assets, homeMapId: deps.homeMap().id,
  });
  const travelContext = () => ({
    hour: hour(),
    funds: quests.funds,
    currencyName: currency(),
    currentMapId: rt.data.map.id,
    eval: rt.evalContext(),
    busyReason: deps.playerAway() ? 'Not available right now' : undefined,
  });

  const currentJobView = () => {
    const job = deps.currentJob();
    if (!job) return null;
    const levelIndex = work.getJobLevel(job.id);
    const nextLevel = job.levels?.[levelIndex + 1];
    return {
      job: { ...job, name: jobLevelTitle(job, levelIndex), payPerShift: jobLevelPay(job, levelIndex), levels: undefined },
      skips: work.skips,
      levelIndex,
      level: jobLevelNumber(job, levelIndex),
      nextPromotionRequirements: nextLevel ? requirementViews(nextLevel.requirements, rt.evalContext()) : undefined,
    };
  };

  const refresh = () => {
    hud.setPhoneBadge(bills.outstanding.length);
    if (!hud.isPhoneOpen()) return; // built fresh on open; nothing to repaint while pocketed
    const ctx = rt.evalContext();
    const pendingDays = pendingDaysRemaining(visa.pending, rt.gameDay);
    const move = pendingMove.pending;
    hud.renderPhone({
      tab,
      currentStatusName: visa.currentDef()?.name ?? visa.statusId,
      searchedJobs: jobs.lastRolledHour !== null,
      jobs: jobListingViews(jobs.current().filter((job) => job.id !== deps.currentJob()?.id), ctx, bills.creditScore),
      currentJob: currentJobView(),
      visas: visaApplicationViews(rt.data.visas, ctx),
      pending: visa.pending && pendingDays !== null ? { statusId: visa.pending.statusId, daysRemaining: pendingDays } : null,
      currencyName: currency(),
      bills: bills.outstanding,
      billsTotal: bills.total,
      creditScore: bills.creditScore,
      creditHistory: bills.creditHistory,
      rentalTabName: rt.data.tuning.phone?.rentalTabName ?? 'Kijiji',
      contactsTabName: rt.data.tuning.phone?.contactsTabName ?? 'Contacts',
      saveTabName: rt.data.tuning.phone?.saveTabName ?? 'Save',
      travelTabName: rt.data.tuning.phone?.travelTabName ?? 'Transit',
      goalsTabName: rt.data.tuning.phone?.goalsTabName ?? 'Dream',
      saveSlots: slotCardViews(deps.saveStore, {
        ...deps.saveConfig,
        mapNames: Object.fromEntries([rt.data.map, ...maps].map((map) => [map.id, map.name || map.id])),
      }),
      rentals: rentalCardViews(rentals(), {
        currencyName: currency(),
        pendingMove: move ? { mapId: move.mapId, remainingHours: pendingMove.remainingHours(rt.hourNow()) ?? 0 } : null,
      }),
      contacts: contactViews((rt.data.npcs?.npcs ?? []).filter((npc) => social.contacts.has(npc.id)), {
        relationships: social.relationships,
        phone: social.phone,
        data: rt.data.social!,
        nowMinutes: nowMinutes(),
        hourNow: hour(),
        canInvite: stage.guest.canInvite() && deps.isHome(),
        activeAction: contactSession.active
          ? { npcId: contactSession.active.npc.id, channel: contactSession.active.channel }
          : null,
        playerAway: deps.playerAway(),
      }),
      lots: lotViews(maps, travelContext()),
      homeTrip: deps.isHome() ? null : { name: deps.homeMap().name || 'Home', enabled: !deps.playerAway() },
      goals: { achievements: deps.progress.views(ctx), earned: deps.progress.earnedCount, total: deps.progress.total },
      rentDisabledTitle: 'Not rentable right now',
    });
  };

  const openAt = (next: PhoneTab) => {
    if (deps.isBlocked()) return;
    tab = next;
    if (tab === 'jobs' && jobs.lastRolledHour === null) searchJobs();
    if (tab === 'rentals' || tab === 'travel') reloadMaps();
    if (!hud.isPhoneOpen()) { deps.pause(); hud.openPhone(); }
    refresh();
  };

  // --- contacts ----------------------------------------------------------------------------------
  const startContact = (npcId: string, channel: 'text' | 'call'): boolean => {
    const npc = npcById(npcId);
    if (!npc || !rt.data.social) return false;
    const order = contactSession.begin(npc, channel, Object.fromEntries(stats.personality), hour(), nowMinutes());
    if (!order) return false;
    if (!agent.orderAction(order.action, agent.object)) {
      contactSession.finish(false, nowMinutes());
      return false;
    }
    refresh();
    return true;
  };
  hud.onPhoneContactInvite = (npcId) => {
    const npc = npcById(npcId);
    if (!npc || !deps.isHome() || !isNpcAvailable(hour(), npc.availableHours) || !stage.guest.canInvite()) return;
    if (stage.guest.invite(npcId)) notify('visitorInvited', `${npc.name} is on the way`);
    refresh();
  };
  hud.onPhoneContactAction = (npcId, channel) => { startContact(npcId, channel); };
  hud.onPhoneContactCancel = () => { if (contactSession.active) agent.stopAction(false); };
  // Ordering a visit/trip only sends the sim to the door. Going away happens when that short action
  // completes, so cancelling the walk costs nothing.
  hud.onPhoneContactVisit = (npcId) => {
    const npc = npcById(npcId);
    if (!npc || !rt.data.social) return;
    const gate = visitGate(npc, {
      hourNow: hour(), relationships: social.relationships, data: rt.data.social,
      visitorBusy: !stage.guest.canInvite(), playerAway: deps.playerAway(),
    });
    if (gate || !deps.walkToExit('visit_their_place')) return;
    deps.onVisitOrdered(npcId);
    notify('headingToVisit', `Heading over to ${npc.name}'s place`);
    refresh();
  };

  // --- travel ------------------------------------------------------------------------------------
  hud.onPhoneTravel = (mapId) => {
    const destination = mapId ?? deps.homeMap().id;
    if (mapId) {
      const map = maps.find((entry) => entry.id === mapId);
      const blocked = map ? travelBlockedReason(map, travelContext()) : 'Unknown destination';
      if (blocked) { notify('travelBlocked', blocked); return; }
    } else if (deps.isHome() || deps.playerAway()) return;
    if (!deps.walkToExit('take_transit')) { notify('travelBlocked', 'No way out of here'); return; }
    deps.onTravelOrdered(destination);
    hud.closePhone();
  };

  // --- renting -----------------------------------------------------------------------------------
  hud.onPhoneRentRequested = (mapId) => {
    if (pendingMove.pending) return;
    const listing = rentals().find((entry) => entry.mapId === mapId);
    if (!listing || !listing.available || listing.isCurrentHome) return;
    if (!pendingMove.start(mapId, listing.moveInHours, rt.hourNow())) return;
    notify('rentalAccepted', `Rented: ${listing.title || mapId} — moving in ${Math.max(0, Math.ceil(listing.moveInHours))}h`);
    refresh();
  };
  hud.onPhoneMoveCancelRequested = () => {
    if (!pendingMove.cancel()) return;
    notify('moveCancelled', 'Move cancelled');
    refresh();
  };

  // --- jobs + visas ------------------------------------------------------------------------------
  hud.onPhoneSearchJobs = () => { searchJobs(); refresh(); };
  const acceptJob = (jobId: string) => {
    const result = applyForJob(
      jobId, rt.data.jobs, rt.evalContext(), quests.vars,
      (statusId, day) => { visa.grantVisaIfBetter(statusId, day); },
      bills.creditScore,
    );
    if (result.ok) {
      work.syncJob(deps.currentJob(), { hour: hour(), day: rt.gameDay }, rt.data.tuning.calendar);
      notify('jobAccepted', `Job accepted: ${deps.currentJob()?.name ?? jobId}`);
    } else if (result.reason === 'requirements_unmet') notify('jobRequirementsUnmet', 'Job requirements are not met');
    deps.onVisaChanged();
    refresh();
  };
  hud.onPhoneJobApply = (jobId) => {
    const job = rt.data.jobs.jobs.find((entry) => entry.id === jobId);
    if (!job) return;
    const prompt = jobSwitchPrompt(deps.currentJob(), job);
    if (prompt) hud.showConfirm(prompt, 'Switch jobs', () => acceptJob(jobId));
    else acceptJob(jobId);
  };
  hud.onPhoneVisaApply = (statusId) => {
    const def = visa.def(statusId);
    const name = def?.name ?? statusId;
    const fee = def?.fee ?? 0;
    if (!canAffordActionCost(quests.funds, fee)) {
      notify('visaRequirementsUnmet', `The ${name} fee is ${currency()}${fee.toLocaleString()}`, 'Hope is free. Processing is not.');
      return;
    }
    const result = applyForVisa(statusId, rt.data.visas, rt.evalContext(), (id, day) => visa.apply(id, day));
    if (result.ok) {
      if (fee > 0) { quests.spend(fee); deps.onFundsChanged(); }
      notify('visaApplicationSubmitted', `Application submitted: ${name}`);
      visa.resolveInstantApplication(rt.gameDay);
    } else if (result.reason === 'requirements_unmet') notify('visaRequirementsUnmet', 'Visa requirements are not met');
    else if (result.reason === 'application_rejected') notify('visaApplicationRejected', 'Another visa application is already pending');
    deps.onVisaChanged();
    refresh();
  };

  // --- bills -------------------------------------------------------------------------------------
  const applyPayment = (result: ReturnType<FinanceState['pay']>) => {
    if (!result.ok) return;
    quests.funds = result.remainingFunds;
    deps.life.add(LIFE_COUNTERS.billsPaid, result.paid);
    deps.onFundsChanged();
    notify('billPaid', `Bills paid: ${currency()}${result.paid.toLocaleString()}`);
    refresh();
  };
  hud.onPhoneBillPay = (key) => applyPayment(bills.pay(key, quests.funds, rt.gameDay));
  hud.onPhoneBillsPayAll = () => applyPayment(bills.payAll(quests.funds, rt.gameDay));

  // --- shell -------------------------------------------------------------------------------------
  hud.onPhoneOpen = () => {
    if (tab === 'jobs' && jobs.lastRolledHour === null) searchJobs();
    openAt(tab);
  };
  hud.onPhoneClose = () => {
    if (contactSession.active || agent.current?.action.id === 'use_phone') agent.stopAction();
    deps.resume();
  };
  hud.onPhoneTabPick = (next) => {
    tab = next;
    if (tab === 'jobs' && jobs.lastRolledHour === null) searchJobs();
    if (tab === 'rentals' || tab === 'travel') reloadMaps();
    refresh();
  };
  reloadMaps(); // warm the listings so the first open is not empty

  return {
    contactSession, startContact, refresh, openAt,
    get maps(): readonly MapData[] { return maps; },
    /** Finishes a text/call when its action stops. False = the action was not a phone contact. */
    finishContact(completed: boolean): void {
      const active = contactSession.active;
      if (!active) return;
      const applied = contactSession.finish(completed, nowMinutes());
      if (applied) notify('socialContactCompleted', `${active.channel === 'text' ? 'Texted' : 'Called'} ${active.npc.name}`);
      refresh();
    },
    retune(data: GameData): void { jobs.retune(data.jobs, data.tuning.phone?.jobListSize, data.tuning.phone?.reachableJobs); },
  };
}
