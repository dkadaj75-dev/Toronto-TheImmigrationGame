// game.ts — composes one running game: builds the scene, connects the subsystems, runs the frame loop.
//
// Rules live elsewhere (pure modules) and so does most wiring (the *flow / *wiring modules). What
// stays here is what several of them share: the live bindings behind `rt`, hot reload, map
// switches, pausing, and the order in which things tick.

import * as THREE from 'three';
import { loadAll, setRuntimeHomeMap, watchData, type ActionDef, type AssetDef, type GameData, type SaveConfig, type UsePoseEntry } from './data';
import { createRuntime } from './runtime';
import { createBootScreen, showBootFailure } from './bootscreen';
import { TouchCamera } from './camera';
import { applyExteriorScene, applyWallCutView, buildWorld, loadRiggedCharacter, makeSimStandIn, setAssetObjectState } from './world';
import { applyDayNight, fitLights, makeLights, makeReflections, prepareRenderer } from './lighting';
import { DEFAULT_WALL_VIEW_MODE, nextWallViewMode, type WallViewMode } from './wallview';
import { buildDoors, ExteriorDoorTransit, type ExteriorDoorTransitRequest } from './doors';
import { AnimController } from './anim';
import { bakeNavGrid } from './nav';
import { TapInput } from './input';
import { HoverName, Outline } from './highlight';
import { ClickCue, SimAgent } from './sim';
import { requirementNames, requirementViews } from './phone';
import { OccupancyRegistry, pickClosestFreeLocation } from './occupancy';
import { seatLocationCandidates } from './facing';
import { computeEnvironmentScore, SimStats } from './stats';
import { Hud } from './ui';
import { Autonomy } from './autonomy';
import { DEFAULT_SIDE_QUESTS, QuestRunner, sideQuestSlots, type EvalContext } from './quests';
import { VisaMachine } from './visas';
import { FinanceState } from './bills';
import { WorkTracker, jobLevelNumber, weekdayName } from './work';
import { computeHappiness, happinessSkillFactor, isRefusedByMood } from './happiness';
import { EventFiringRegistry } from './events';
import { createEventEffects } from './eventeffects';
import { RandomEventScheduler } from './randomevents';
import { AccidentsController } from './accidents';
import { FULLSCREEN_CHANGE_EVENTS, fullscreenSupported, isFullscreen, setFullscreen } from './fullscreen';
import { GarbageController } from './garbage';
import { BuyModeController } from './buymode';
import { wireBuyMode } from './buymodewiring';
import { createMarkerInstance, type MarkerInstance } from './marker';
import type { AudioManager } from './audio';
import { formatMoneyChange, formatSkillUp, skillLevelUps } from './feedback';
import { AssetStateRegistry, LEGACY_ON, hasCustomStates, isStatefulAsset, planToReachAction } from './assetstate';
import { HydroMeter, resolveAssetPower, HYDRO_BILL_ID } from './hydro';
import { applyTheme } from './theme';
import { compatibility, happinessSocialFactor } from './social';
import { SocialRuntime } from './socialruntime';
import { createSocialStage } from './socialstage';
import { createBubbles } from './bubbles';
import { phoneAutonomyCandidates } from './contacts';
import { VisitAwayTracker } from './visit';
import { crossedNightWindowBoundary } from './ambience';
import { SaveRegistry } from './save';
import { SaveStore } from './savestore';
import { registerRuntimeSaveSystems } from './savewiring';
import { createSaveFlow } from './saveflow';
import { applyVolumes, DEFAULT_TITLE_CONFIG, type PreferencesStore } from './title';
import { OptionsPanel } from './title-screen';
import { NotificationCenter } from './notifications';
import { PauseStack, type PauseToken } from './interruptions';
import { PendingMoveTracker } from './rental';
import { LIFE_COUNTERS, LifeStats } from './lifestats';
import { GuideRunner, guideText, type GuideStep } from './guide';
import { GuideView } from './guideview';
import { conditionProgress, ENGINE_ENDINGS, findEnding, ProgressTracker } from './progress';
import { HomeStateKeeper } from './homestate';
import { isLotOpen, travelPhrase } from './travel';
import { actionGraphIssues } from './actionchain';
import { createItemFlow } from './itemflow';
import { createSurvivalFlow } from './survivalflow';
import { createSleepNoise, isSleepAction } from './sleepnoise';
import { createAwayFlow } from './awayflow';
import { createDebtFlow } from './debtflow';
import { animationFor, createActionFlow } from './actionflow';
import { createTapHandler } from './taps';
import { createSimOverlays } from './simoverlays';
import { MovingPartsController } from './movingparts';
import { betweenHands } from './actionprops';
import { PHONE_TABS, wirePhone } from './phonewiring';
import type { PhoneTab } from './phoneview';
import { publicUrl } from './urls';

const DAY_SECONDS = 86400;
const START_HOUR = 8;
const MAX_FRAME_SECONDS = 0.1;
const HUD_REFRESH_SECONDS = 0.25;

export interface GameShell {
  container: HTMLElement;
  audio: AudioManager;
  preferences: PreferencesStore;
  defaultSaveConfig: SaveConfig;
  /** `?dev` boots expose window.CondoDebug for playtest scripts. */
  debug?: boolean;
}

export async function startGame(shell: GameShell, initialLoadSlotId?: string): Promise<void> {
  const { audio, preferences } = shell;
  let data: GameData;
  try {
    data = await loadAll();
  } catch (err) {
    showBootFailure(`data failed to load — is server.js running? (${(err as Error).message})`);
    return;
  }
  if (!data.social) { showBootFailure('social.json failed to load'); return; }
  const saveConfig = data.save ?? shell.defaultSaveConfig;
  const saveStore = new SaveStore(window.localStorage);
  const bootScreen = createBootScreen(data.loading);
  const boot = { active: true, registering: true };
  const trackLoad = <T>(promise: Promise<T>): Promise<T> => (boot.registering ? bootScreen.loads.track(promise) : promise);
  const playerPreferences = () => preferences.read((data.title ?? DEFAULT_TITLE_CONFIG).options);

  // ---------------------------------------------------------------- live bindings
  let gameSeconds = START_HOUR * 3600;
  let gameDay = 1;
  let simClockSeconds = 0; // monotonic sim time; unlike gameSeconds it never wraps at midnight
  let happiness = 0;
  /** Seconds the clock still has to jump (a TTC ride); fed through the normal day rollover. */
  let clockSkipSeconds = 0;
  let mapSwitching = false;
  let ended = false;

  // ---------------------------------------------------------------- renderer + scene
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // mobile perf budget
  renderer.setSize(window.innerWidth, window.innerHeight);
  prepareRenderer(renderer, data.tuning.lighting);
  shell.container.appendChild(canvas);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2a3346);
  scene.environment = makeReflections(renderer);

  let world = buildWorld(data, trackLoad);
  let doors = buildDoors(data, trackLoad);
  world.add(doors.group);
  const lights = makeLights(data.tuning.lighting);
  fitLights(lights, data.map.bounds);
  scene.add(world, lights);
  applyExteriorScene(scene, world, data.map);

  const sim = makeSimStandIn();
  sim.position.set(data.map.spawn.pos[0], 0, data.map.spawn.pos[1]);
  sim.rotation.y = THREE.MathUtils.degToRad(data.map.spawn.facingDeg);
  scene.add(sim);

  const cam = new TouchCamera(window.innerWidth / window.innerHeight, data.tuning.camera, data.map);
  cam.attach(canvas);
  let wallViewMode: WallViewMode = DEFAULT_WALL_VIEW_MODE; // a view preference; not saved
  const applyWallView = () => applyWallCutView(
    world, wallViewMode, data.tuning.view?.wallCutHeight ?? 1,
    [cam.camera.position.x, cam.camera.position.z],
    [data.map.bounds.w / 2, data.map.bounds.h / 2],
  );
  applyWallView();

  // ---------------------------------------------------------------- state owners
  const assetsById = () => new Map(data.assets.assets.map((asset) => [asset.id, asset]));
  let grid = bakeNavGrid(data.map, data.assets);
  const agent = new SimAgent(sim, grid, data.tuning, assetsById());
  const cue = new ClickCue();
  scene.add(cue.object);
  let anim: AnimController | null = null;
  let marker: MarkerInstance | null = data.tuning.character ? createMarkerInstance(scene, sim, data.tuning.character, trackLoad) : null;

  const stats = new SimStats(data.stats, data.tuning.skills?.growthCurveExp ?? 1.5);
  const quests = new QuestRunner(data.quests, data.simstate, data.tuning.economy.startingFunds);
  const visa = new VisaMachine(data.visas, data.tuning.visa?.startStatus ?? 'visitor', gameDay);
  quests.vars.visaStatus = visa.statusId; // mirrored for conditions; see onStatusChanged below
  const bills = new FinanceState(data.bills, data.finance, data.tuning.bills?.intervalDays, 1, data.tuning.credit);
  const work = new WorkTracker();
  const visitAway = new VisitAwayTracker();
  const social = new SocialRuntime(data.social);
  const life = new LifeStats();
  const progress = new ProgressTracker(data.progress);
  const pendingMove = new PendingMoveTracker();
  const eventFiring = new EventFiringRegistry();
  const randomEvents = new RandomEventScheduler(() => data.events);
  const guide = new GuideRunner(() => data.guide);
  const assetStates = new AssetStateRegistry();
  const hydro = new HydroMeter();
  const occupancy = new OccupancyRegistry();        // seats and beds
  const surfaceOccupancy = new OccupancyRegistry(); // table and counter spots
  const exteriorTransit = new ExteriorDoorTransit();

  const homeMapId = () => keeper.home?.map.id ?? data.map.id;
  const isHome = () => !keeper.isAway;

  function evalContext(): EvalContext {
    const job = quests.vars.job ? data.jobs.jobs.find((entry) => entry.id === quests.vars.job) : undefined;
    return {
      needs: Object.fromEntries(stats.needs),
      skills: Object.fromEntries(stats.skills),
      personality: Object.fromEntries(stats.personality),
      funds: quests.funds,
      creditScore: bills.creditScore,
      time: { hour: Math.floor(gameSeconds / 3600), day: gameDay },
      happiness,
      job: job ? { level: jobLevelNumber(job, work.getJobLevel(job.id)) } : undefined,
      relationships: social.relationships.serialize().scores,
      counters: life.all,
      place: { id: data.map.id, isHome: isHome() },
      vars: quests.vars,
      quests: quests.quests,
      get names() { return requirementNames(data); },
    };
  }

  const rt = createRuntime({
    get data() { return data; },
    get world() { return world; },
    get grid() { return grid; },
    get doors() { return doors; },
    get anim() { return anim; },
    get marker() { return marker; },
    get happiness() { return happiness; },
    get gameDay() { return gameDay; },
    get gameSeconds() { return gameSeconds; },
    get simClockSeconds() { return simClockSeconds; },
    evalContext,
  });

  // ---------------------------------------------------------------- HUD, notifications, pausing
  const hud = new Hud(stats);
  const notifications = new NotificationCenter(data.notifications);
  const pauses = new PauseStack();
  const pauseTokens = new Map<string, PauseToken>();
  const syncPause = () => {
    hud.setInterruptionPaused(pauses.isPaused());
    const restore = pauses.isPaused() ? null : pauses.speedToRestore();
    if (restore !== null) hud.setSpeed(restore);
  };
  const pause = (reason: string) => {
    if (pauseTokens.has(reason)) return;
    pauses.rememberSpeed(hud.speed);
    pauseTokens.set(reason, pauses.push(reason));
    syncPause();
  };
  const resume = (reason: string) => {
    const token = pauseTokens.get(reason);
    if (!token) return;
    pauses.pop(token);
    pauseTokens.delete(reason);
    syncPause();
  };

  const playSfx = (key: string) => {
    const path = (data.tuning.audio as unknown as Record<string, unknown> | undefined)?.[key];
    if (typeof path === 'string' && path) audio.playFeedback(path);
  };
  const renderNotifications = () => hud.renderNotifications(notifications.stack, notifications.currentModal, Date.now());
  const notify = (eventId: string, title: string, body?: string) => {
    if (guide.isQuiet(eventId)) return;
    const item = notifications.post(eventId, { title, ...(body ? { body } : {}) }, Date.now());
    if (item.sound) playSfx(item.sound);
    if (item.tier === 'modal') pause('notification:modal');
    renderNotifications();
  };
  hud.onNotificationDismiss = (id) => { notifications.dismiss(id); renderNotifications(); };
  hud.onNotificationAcknowledge = () => {
    notifications.acknowledgeModal();
    if (!notifications.currentModal) resume('notification:modal');
    renderNotifications();
  };

  const currencyName = () => data.tuning.economy.currencyName;
  const showFunds = () => hud.setFunds(quests.funds, currencyName());
  const refreshVisaChip = () => {
    const def = visa.currentDef();
    const grace = visa.inGrace();
    hud.setVisaChip(def?.name ?? visa.statusId, grace ? visa.graceDaysLeft(gameDay) : visa.daysLeft(gameDay), grace, visa.isMaintained(gameDay));
  };
  const refreshHappiness = () => {
    happiness = computeHappiness(data.happiness, evalContext());
    hud.setHappiness(happiness, data.happiness);
  };
  const refreshQuestLog = () => {
    const ctx = evalContext();
    hud.setQuestLog(
      data.quests.quests.filter((quest) => quests.quests[quest.id] === 'active').map((quest) => ({
        name: quest.name, description: quest.description, hint: quest.hint && guideText(quest.hint), main: quest.main,
        progress: conditionProgress(quest.completion, ctx),
      })),
      data.quests.quests.filter((quest) => quests.quests[quest.id] === 'done'),
      data.tuning.quests.completedLogLimit,
    );
  };

  // ---------------------------------------------------------------- seats and doors
  /** undefined = nothing to arbitrate, null = every authored place is taken. */
  const seatClaimer = (occupantId: string) =>
    (action: ActionDef, seat: THREE.Object3D, from: [number, number]): UsePoseEntry | null | undefined => {
      const pose = action.animation.startsWith('lie') ? 'lie' : action.animation.startsWith('sit') ? 'sit' : null;
      const key = seat.userData?.assetStateKey as string | undefined;
      const def = rt.assetOf(seat);
      if (!pose || !key || !def) return undefined;
      const instance = { pos: [seat.position.x, seat.position.z] as [number, number], rotDeg: THREE.MathUtils.radToDeg(seat.rotation.y) };
      const candidates = seatLocationCandidates(def, pose, instance, def, data.tuning);
      if (!candidates.length) return undefined;
      const pick = () => pickClosestFreeLocation(candidates, from, occupancy.claimedIndices(key));
      let index = pick();
      if (index === null && occupantId === 'player') { stage.crowd.makeRoom(seat); index = pick(); } // "sorry!"
      if (index === null) return null;
      occupancy.claim(key, index, occupantId);
      return candidates.length < 2 ? undefined : candidates[index].entry;
    };
  const seatReleaser = (occupantId: string) => () => occupancy.releaseOccupant(occupantId);
  agent.onClaimSeat = seatClaimer('player');
  agent.onReleaseSeat = seatReleaser('player');

  const requestTransit = (request: ExteriorDoorTransitRequest) =>
    exteriorTransit.begin(doors.instances.find((door) => door.config.exterior), request);

  // ---------------------------------------------------------------- furniture, mess, nav
  const buyMode = new BuyModeController(() => data, () => world, {
    isOccupied: (hostKey, index) => !surfaceOccupancy.isFree(hostKey, index),
    claim: (hostKey, index, occupantId) => surfaceOccupancy.claim(hostKey, index, occupantId),
    releaseOccupant: (occupantId) => surfaceOccupancy.releaseOccupant(occupantId),
  });
  buyMode.reattach(world); // the coffee machine goes up onto its counter
  /** Nav uses the EFFECTIVE furniture (purchases in, sales out) in its current state: an open
   *  murphy bed blocks floor a closed one leaves free. */
  const rebakeNav = () => {
    grid = bakeNavGrid(
      { ...data.map, placedObjects: buyMode.effectivePlacedObjectsList(false) },
      data.assets,
      (placedIndex, assetId) => {
        const def = rt.asset(assetId);
        return def && hasCustomStates(def) ? assetStates.stateOf(`designer:${placedIndex}`, def) : undefined;
      },
    );
    agent.retune(data.tuning, grid, assetsById());
  };
  const accidents = new AccidentsController(() => data, () => world, () => grid, (object) => {
    const instance = buyMode.instanceForObject(object);
    if (instance) { buyMode.destroyInstance(instance); furnitureChanged(); }
  }, () => { if (!away.isAway()) survival.panic(); });
  const garbage = new GarbageController(() => data, () => world, scene);
  garbage.syncFillBars();

  /** Room score = furniture + live mess + darkness; recomputed on events, never per tick. */
  const applyEnvironment = () => {
    const needId = data.stats.needs.find((need) => need.computed)?.id;
    if (!needId) return;
    stats.setComputed(needId, computeEnvironmentScore(
      buyMode.effectivePlacedObjectsList().map((placed) => placed.asset),
      accidents.registry.all.map((instance) => instance.accidentId),
      (assetId) => rt.asset(assetId)?.environmentScore ?? 0,
      sleepNoise.environmentContribution(),
    ));
  };
  function furnitureChanged(navChanged = true): void {
    if (navChanged) rebakeNav();
    applyEnvironment();
    garbage.syncFillBars();
  }

  let hydroRate = 0;
  let stateLoops = new Set<string>();
  /** Lights, looping sounds and power draw follow each instance's on/off state. */
  const syncAssetStates = () => {
    const wanted = new Set<string>();
    const metered = new Set<string>(); // an asset may span several meshes
    let rate = 0;
    world.traverse((object) => {
      const key = object.userData.assetStateKey as string | undefined;
      const def = key ? rt.assetOf(object) : undefined;
      if (!key || !def) return;
      const state = assetStates.stateOf(key, def);
      setAssetObjectState(object, state);
      if (state !== LEGACY_ON) return;
      const power = metered.has(key) ? null : resolveAssetPower(def);
      if (power) { rate += power.ratePerHour; metered.add(key); }
      if (object.visible && isStatefulAsset(def) && def.sound) {
        audio.startLoop(`asset-state:${key}`, def.sound);
        wanted.add(`asset-state:${key}`);
      }
    });
    if (isHome()) hydroRate = rate; // out at a lot, the TV left on at home keeps its rate
    for (const key of stateLoops) if (!wanted.has(key)) audio.stopLoop(key);
    stateLoops = wanted;
  };
  const onAssetStatesChanged = (def: AssetDef | undefined) => {
    syncAssetStates();
    applyEnvironment();
    if ((def?.states ?? []).some((state) => state?.blocksNav !== undefined || state?.footprint !== undefined)) rebakeNav();
  };
  const parts = new MovingPartsController(rt.assetOf, (object, def) => {
    const key = object.userData.assetStateKey as string | undefined;
    return key ? assetStates.stateOf(key, def) : undefined;
  });

  // ---------------------------------------------------------------- the sim's body and hands
  const forceCooldown = (seconds: number) => autonomy.forceCooldown(seconds);
  const decisionGrace = () => forceCooldown(data.tuning.autonomy.decisionGraceSeconds ?? 5);
  const interruptSim = () => {
    exteriorTransit.cancel();
    agent.stopAction();
    items.cancelCarry();
  };
  const items = createItemFlow(rt, {
    sim, agent, stats, accidents, garbage, occupancy, surfaceOccupancy, funds: () => quests.funds, notify,
  });
  const sleepNoise = createSleepNoise(rt, { sim, agent, assetStates, forceCooldown, notify });
  const survival = createSurvivalFlow(rt, {
    sim, agent, stats, accidents, interrupt: interruptSim, forceCooldown,
    notify: (eventId, title, body) => notify(eventId, title, body),
    onStarved: () => endGame(ENGINE_ENDINGS.starved),
  });

  let characterSignature = '';
  const signatureOf = (config: { meshPath: string; animationPaths?: string[] }) => JSON.stringify([config.meshPath, config.animationPaths ?? []]);
  /** Swaps the capsule for the rig; `sim` itself stays the agent's object, so nothing else notices. */
  const loadCharacter = () => {
    const config = data.tuning.character;
    if (!config?.meshPath || signatureOf(config) === characterSignature) return;
    const signature = characterSignature = signatureOf(config);
    loadRiggedCharacter(config, trackLoad).then(({ model, clips }) => {
      if (!data.tuning.character || signatureOf(data.tuning.character) !== signature) return; // edited mid-flight
      disposeGroup(sim);
      sim.clear();
      sim.add(model);
      anim = new AnimController(model, clips, data.tuning.character);
      agent.hasRig = true;
      anim.play(agent.current ? animationFor(agent.current) : agent.isMoving ? 'walk' : 'idle');
      anim.setWalkSpeed(data.tuning.movement.walkSpeed);
    }).catch((err) => console.warn(`rigged character failed to load (${config.meshPath}) — keeping the capsule stand-in.`, err));
  };
  loadCharacter();
  boot.registering = false;
  bootScreen.loads.seal();

  agent.onSettle = (from, sittingDown) => anim?.settle(from, sittingDown);
  agent.onLocomotionChange = (moving) => {
    if (moving) { anim?.play('walk'); anim?.setWalkSpeed(data.tuning.movement.walkSpeed); return; }
    if (!agent.current) anim?.play('idle');
    applyEnvironment(); // night darkness is relative to where the sim stands
  };

  // ---------------------------------------------------------------- people
  const compatibilityWith = (personality: Record<string, number> | undefined) => data.social
    ? compatibility(Object.fromEntries(stats.personality), personality ?? {}, data.social).multiplier * happinessSocialFactor(data.social, happiness)
    : 1;
  const bubbles = createBubbles(scene);
  const stage = createSocialStage(rt, {
    sim, agent, stats, social, notify, bubbles,
    visitorOptions: {
      scene,
      getData: () => data,
      getWorld: () => world,
      getGrid: () => grid,
      getHour: () => gameSeconds / 3600,
      getEvalContext: evalContext,
      getCompatibilityMultiplier: (npc) => compatibilityWith(npc.personality),
      getRelationshipLevel: (npcId) => social.relationships.levelFor(npcId),
      exteriorDoorUsable: (object, def) => !accidents.isBlocked(object, def),
      requestExteriorTransit: requestTransit,
      wireSeatOccupancy: (npcAgent, npcId) => {
        npcAgent.onClaimSeat = seatClaimer(npcId);
        npcAgent.onReleaseSeat = seatReleaser(npcId);
      },
    },
    onGuestCallFallback: (npc, outcome) => {
      social.relationships.set(npc.id, social.relationships.get(npc.id) + outcome.relationshipDelta);
      for (const [needId, delta] of Object.entries(outcome.needGains)) stats.addNeed(needId, delta);
    },
    onCompleted: (npc, interaction) => {
      life.add(LIFE_COUNTERS.social(interaction.id));
      if (interaction.special === 'exchangeContact') quests.onGrantContact?.(npc.id);
      if (interaction.emitsEvent) events.fire(interaction.emitsEvent, { npcId: npc.id });
    },
  });

  // ---------------------------------------------------------------- events, quests, endings
  const events = createEventEffects(rt, {
    sim, stats, quests, accidents, assetStates, social, life, firing: eventFiring, notify,
    playSound: (path) => audio.playSfx(path),
    currentNpcId: () => stage.currentNpc()?.id,
    onFundsChanged: showFunds,
    onSkillsChanged: () => hud.refresh(),
    onAssetStatesChanged,
    onEnding: (endingId) => endGame(endingId),
    onLoseJob: () => away.loseJobNow(),
    showDilemma: (def, pick) => {
      const ctx = evalContext();
      pause('dilemma');
      hud.closePhone();
      hud.hideActionMenu();
      playSfx('notification');
      hud.overlays.dilemma({
        title: def.title ?? def.name ?? 'Life happens',
        body: def.body ?? '',
        icon: def.icon,
        choices: (def.choices ?? []).map((choice) => {
          const unmet = choice.conditions ? requirementViews(choice.conditions, ctx).filter((view) => !view.met) : [];
          const odds = choice.chancePercent !== undefined && choice.chancePercent < 100 ? `${choice.chancePercent}% chance` : undefined;
          return { label: choice.label, enabled: !unmet.length, note: unmet.map((view) => view.text).join(' · ') || odds };
        }),
      }, (index) => { resume('dilemma'); pick(index); refreshHappiness(); refreshQuestLog(); });
    },
  });

  quests.onQuestStarted = (quest) => { notify('questStarted', `New quest: ${quest.name}`, quest.description); refreshQuestLog(); };
  quests.onQuestCompleted = (quest) => {
    notify('questCompleted', `Quest completed: ${quest.name}`);
    for (const reward of quest.rewards ?? []) if (reward.type === 'event' && reward.event.trim()) events.fire(reward.event.trim());
    refreshQuestLog();
  };
  quests.onGrantVisa = (statusId) => { visa.grantVisaIfBetter(statusId, gameDay); };
  quests.onGrantContact = (npcId) => {
    const npc = data.npcs?.npcs.find((entry) => entry.id === npcId);
    if (npc && social.contacts.add(npc.id)) { notify('contactLearned', `New contact: ${npc.name}`); phone.refresh(); }
  };
  progress.onEarned = (def) => {
    notify('achievementEarned', `Achievement: ${def.name}`, def.description);
    phone.refresh();
  };
  visa.onStatusChanged = (def) => { quests.vars.visaStatus = def.id; refreshVisaChip(); };
  visa.onGameOver = (reason) => endGame(reason === 'grace_expired' ? ENGINE_ENDINGS.grace : ENGINE_ENDINGS.expired);

  function endGame(endingId: string): void {
    const ending = findEnding(data.progress, endingId)
      ?? { id: endingId, kind: 'lose' as const, title: 'Game over', text: 'You had to leave the country.' };
    exteriorTransit.cancel(true);
    ended = true;
    hud.closePhone();
    hud.hideActionMenu();
    const canContinue = ending.kind === 'win' && ending.allowContinue !== false;
    const lastSave = saveStore.readSlot(saveConfig, saveConfig.autosaveSlotId);
    hud.overlays.ending({
      kind: ending.kind, title: ending.title, text: ending.text,
      image: ending.image,
      stats: [
        { label: 'Days survived', value: String(gameDay) },
        { label: 'Shifts worked', value: String(life.get(LIFE_COUNTERS.shifts)) },
        { label: 'Money earned', value: `${currencyName()}${life.get(LIFE_COUNTERS.earned).toLocaleString()}` },
        { label: 'Friends made', value: String(life.get(LIFE_COUNTERS.friends)) },
        { label: 'Dreams achieved', value: `${progress.earnedCount} / ${progress.total}` },
      ],
      onContinue: canContinue ? () => { ended = false; } : undefined,
      onLoadLast: !canContinue && lastSave.ok ? () => { ended = false; void saves.load(saveConfig.autosaveSlotId); } : undefined,
      onRestart: () => location.reload(),
    });
    progress.markEnding(ending.id);
    if (canContinue) saves.autosaveOnEvent('ending');
  }

  // ---------------------------------------------------------------- the opening
  quests.pacing = () => {
    const side = { ...DEFAULT_SIDE_QUESTS, ...data.tuning.quests.side };
    return { hold: guide.phase !== 'over', slots: sideQuestSlots(gameDay, side), gapHours: side.gapHours, nowHour: rt.hourNow() };
  };
  const guideView = new GuideView({
    hud: document.getElementById('hud')!,
    guide, scene, camera: cam.camera,
    find: (assetIds) => [...world.children, ...doors.group.children].filter((object) => assetIds.includes(rt.assetOf(object)?.id ?? '')),
    near: () => sim.position,
    show: (point) => { if (!cam.sees(point)) cam.glideTo(point.x, point.z); },
    isBusy: () => pauses.isPaused() || away.isAway() || ended || boot.active || mapSwitching,
    onSkip: () => { guide.skip(); guideMoved(); },
  });
  /** After every step; when the last one is done, the ordinary quest log takes over. */
  function guideMoved(finished?: GuideStep): void {
    if (finished) { guideView.completed(finished); playSfx('questCompleted'); }
    guideView.syncHud();
    refreshQuestLog();
    if (guide.phase !== 'over') return;
    const goal = data.quests.quests.find((quest) => quest.main && quests.quests[quest.id] === 'active');
    if (goal) notify('questStarted', `Next: ${goal.name}`, goal.hint ? guideText(goal.hint) : goal.description);
  }

  // ---------------------------------------------------------------- free will
  /** [] = available now, steps = unlock first (open the murphy bed), null = unreachable. */
  const statePlan = (action: ActionDef, object: THREE.Object3D, asset: AssetDef): string[] | null => {
    const key = object.userData?.assetStateKey as string | undefined;
    if (!key || !hasCustomStates(asset)) return [];
    return planToReachAction(asset, assetStates.stateOf(key, asset), action.id, new Map(data.interactions.actions.map((entry) => [entry.id, entry])));
  };
  const autonomy: Autonomy = new Autonomy(() => data, () => world, agent, stats, accidents, evalContext, {
    holdBack: () => guide.yourMove,
    candidateAvailable: (action, object, asset) => !isRefusedByMood(action.happinessMod, happiness)
      && (action.cost ?? 0) <= Math.max(0, quests.funds)
      && items.requirementAvailable(action, object)
      && statePlan(action, object, asset) !== null,
    resolveOrderAction: (action, object, asset) => rt.action(statePlan(action, object, asset)?.[0]) ?? action,
    orderAction: (action, object, asset) => {
      const bedside: [number, number] = [object.position.x, object.position.z];
      if (isSleepAction(action) && sleepNoise.decisionAt(bedside).blocked) return sleepNoise.quieten(bedside);
      return items.order(action, object, asset);
    },
    extraCandidates: () => {
      if (!data.social || stage.session.active || phone.contactSession.active) return [];
      const socialCandidates = stage.autonomyCandidates();
      if (socialCandidates.length || !isHome()) return socialCandidates;
      return phoneAutonomyCandidates((data.npcs?.npcs ?? []).filter((npc) => social.contacts.has(npc.id)), {
        phone: social.phone,
        data: data.social,
        behavior: data.behavior,
        eval: evalContext(),
        nowMinutes: rt.hourNow() * 60,
        hourNow: gameSeconds / 3600,
        visitorBusy: stage.guest.state.phase !== 'idle',
        canInvite: stage.guest.canInvite(),
        actionBusy: false,
      }).map((candidate) => ({
        object: sim,
        action: candidate.action,
        scoringAsset: candidate.target,
        order: () => (candidate.kind === 'invite' ? stage.guest.invite(candidate.npcId) : phone.startContact(candidate.npcId, candidate.kind)),
      }));
    },
  });

  // ---------------------------------------------------------------- away, debt, phone, shopping
  const away = createAwayFlow(rt, {
    sim, agent, hud, stats, quests, visa, work, visitAway, social, life, notify, requestTransit, forceCooldown,
    findExit: items.findExteriorDoorObject,
    cancelCarry: items.cancelCarry,
    playerCommandActive: () => autonomy.playerCommandActive,
    onFundsChanged: showFunds,
    onVisaChanged: refreshVisaChip,
    refreshPhone: () => phone.refresh(),
    travelTo: (mapId) => { void travelTo(mapId); },
    goHomeIfOut: () => { if (keeper.isAway) void travelTo(homeMapId()); },
  });
  const debt = createDebtFlow(rt, {
    hud, quests, bills, buyMode,
    onFundsChanged: () => { showFunds(); phone.refresh(); },
    onFurnitureChanged: () => furnitureChanged(),
    onNoticeOpened: () => { exteriorTransit.cancel(true); pause('repo'); },
    onNoticeClosed: () => resume('repo'),
    onBankrupt: () => endGame(ENGINE_ENDINGS.debt),
  });
  const phone = wirePhone(rt, {
    hud, agent, stats, quests, visa, bills, work, visitAway, social, stage, life, progress, pendingMove, saveStore, saveConfig, notify,
    currentJob: away.currentJob,
    homeMap: () => keeper.home?.map ?? data.map,
    isHome,
    playerAway: away.isAway,
    isBlocked: () => buyMode.active || ended || debt.noticeOpen || mapSwitching,
    pause: () => pause('phone'),
    resume: () => resume('phone'),
    onFundsChanged: showFunds,
    onVisaChanged: refreshVisaChip,
    walkToExit: away.orderExitAction,
    onVisitOrdered: away.orderVisit,
    onTravelOrdered: away.orderTravel,
  });
  const shopping = wireBuyMode(rt, {
    hud, buyMode, quests, agent, sim, audio, canvas,
    camera: cam,
    tapInput: () => tapInput,
    canOpen: () => {
      exteriorTransit.cancel(true);
      if (!isHome()) { notify('travelBlocked', 'You can only redecorate your own place'); return false; }
      return !ended && !debt.noticeOpen && !mapSwitching && !away.isAway();
    },
    isBlocked: () => ended || debt.noticeOpen,
    pause: () => pause('buy-mode'),
    resume: () => resume('buy-mode'),
    cancelCarry: items.cancelCarry,
    notify,
    onLayoutChanged: (change) => {
      if (change === 'added') life.add(LIFE_COUNTERS.purchases);
      furnitureChanged();
      syncAssetStates();
    },
  });

  // ---------------------------------------------------------------- actions + taps
  const actions = createActionFlow(rt, {
    sim, agent, hud, stats, audio, quests, garbage, accidents, assetStates, buyMode, items, stage, sleepNoise, away, events, life, parts, notify,
    openPhone: () => phone.openAt('jobs'),
    finishPhoneContact: phone.finishContact,
    isPhoneContact: (action) => phone.contactSession.active?.action === action,
    onFundsChanged: showFunds,
    onAssetStatesChanged,
    onObjectsRemoved: furnitureChanged,
  });
  agent.onActionStart = actions.onStart;
  agent.onActionStop = actions.onStop;
  hud.onCancelAction = () => { autonomy.notePlayerCommand(); agent.stopAction(); };
  hud.onActionSelected = () => playSfx('actionSelect');

  const hoverLine = new Outline(0xffffff), selectLine = new Outline(0xffd166, 3), hoverName = new HoverName();
  const setHover = (pointedAt: THREE.Object3D | null, x = 0, y = 0) => {
    const object = pointedAt === selectLine.target ? null : pointedAt; // its menu is open and says the name
    hoverLine.show(object);
    const person = object && data.npcs?.npcs.find(({ id }) => id === object.userData.npcId);
    hoverName.show((person ?? (object && rt.assetOf(object)))?.name ?? null, x, y);
    canvas.style.cursor = object ? 'pointer' : 'default';
  };
  const setSelected = (object: THREE.Object3D | null) => {
    if (object) setHover(null);
    selectLine.show(object);
  };
  hud.onMenuHidden = () => setSelected(null);

  const tapInput: TapInput = new TapInput(canvas, cam.camera, () => world, createTapHandler(rt, {
    hud, agent, cue, quests, garbage, accidents, assetStates, items, stage, away, notify,
    isBlocked: () => ended || debt.noticeOpen || mapSwitching || away.isAway() || survival.active(),
    buyModeTap: (hit) => { if (buyMode.active) shopping.handleTap(hit); return buyMode.active; },
    select: setSelected,
    onPlayerOrder: () => { autonomy.notePlayerCommand(); items.cancelCarry(); },
    onSent: (toFloor) => { life.add(LIFE_COUNTERS.walks); if (toFloor) playSfx('moveOrder'); },
    openTravel: () => phone.openAt('travel'),
    goHome: () => hud.onPhoneTravel?.(null),
  }), stage.people, () => data.tuning.interaction?.pick);
  tapInput.onHover = setHover;

  // ---------------------------------------------------------------- system menu, view buttons
  const closeSystemMenu = () => { hud.hideSystemMenu(); resume('system-menu'); };
  hud.onSystemMenuOpen = () => {
    if (debt.noticeOpen || ended) return;
    pause('system-menu');
    hud.showSystemMenu();
  };
  hud.onSystemMenuResume = closeSystemMenu;
  hud.onSystemMenuSave = () => { closeSystemMenu(); phone.openAt('save'); };
  hud.onSystemMenuOptions = () => {
    const root = document.createElement('div');
    const panel = new OptionsPanel(root, (data.title ?? DEFAULT_TITLE_CONFIG).options, preferences, audio, () => hud.showSystemMenuEntries(), data.title?.thanks);
    hud.showSystemOptions((host) => { host.replaceChildren(root); panel.render(); });
  };
  hud.onSystemMenuQuit = () => location.reload();
  hud.onWallCutToggle = () => {
    wallViewMode = nextWallViewMode(wallViewMode);
    applyWallView();
    hud.setWallCutMode(wallViewMode);
  };
  hud.setWallCutMode(wallViewMode);
  const syncFullscreen = () => hud.setFullscreenState(isFullscreen(document), fullscreenSupported(document.documentElement));
  hud.onFullscreenToggle = () => {
    setFullscreen(!isFullscreen(document), document.documentElement, document);
    // Some embedders change fullscreen without firing the event; two late re-syncs keep us honest.
    for (const delayMs of [150, 800]) window.setTimeout(syncFullscreen, delayMs);
  };
  for (const eventName of FULLSCREEN_CHANGE_EVENTS) document.addEventListener(eventName, syncFullscreen);
  syncFullscreen();
  hud.onNotificationAction = ({ action }) => {
    if (action?.type === 'questLog') hud.openQuestLog();
    else if (action?.type === 'phoneTab' && PHONE_TABS.includes(action.tab as PhoneTab)) phone.openAt(action.tab as PhoneTab);
  };

  const handleResize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    cam.resize(window.innerWidth / window.innerHeight);
  };
  window.addEventListener('resize', handleResize);
  // Some phones report the old size during the rotation animation.
  window.addEventListener('orientationchange', () => setTimeout(handleResize, 200));

  // ---------------------------------------------------------------- hot reload + map switches
  let graphIssues = '';
  const reportActionGraphIssues = () => {
    const issues = actionGraphIssues(data.interactions.actions, data.assets.assets);
    if (JSON.stringify(issues) === graphIssues) return;
    graphIssues = JSON.stringify(issues);
    for (const issue of issues) console.warn(`[action graph:${issue.code}] ${issue.message}`);
  };
  reportActionGraphIssues();

  /** Settles once every model of the current map has arrived (or turned out to be missing). */
  let furnished: Promise<unknown> = Promise.resolve();
  /** Keeps a full-screen card up for `shortest` seconds, and until the place behind it is ready to be seen. */
  const untilReady = async (shortest: number): Promise<void> => {
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const start = performance.now(), longest = (data.tuning.travel?.loadSeconds ?? 8) * 1000;
    await Promise.race([furnished, wait(longest)]);
    while (!stage.crowd.loaded() && performance.now() - start < longest) await wait(100);
    await wait(Math.max(0, shortest * 1000 - (performance.now() - start)));
  };

  /** The one rebuild path: designer edits, moving house, loading a save and TTC trips all use it. */
  const applyFreshData = (fresh: GameData) => {
    const mapChanged = fresh.map.id !== data.map.id;
    data = fresh;
    reportActionGraphIssues();
    notifications.retune(data.notifications);
    applyTheme(data.theme);
    exteriorTransit.cancel(true);
    buyMode.prepareForWorldRebuild(); // a pending ghost belongs to the old scene
    scene.remove(world);
    disposeGroup(world);
    const loading: Promise<unknown>[] = [];
    const track = <T>(task: Promise<T>): Promise<T> => { loading.push(task); return task; };
    world = buildWorld(data, track);
    doors = buildDoors(data, track);
    furnished = Promise.allSettled(loading);
    world.add(doors.group);
    applyWallView();
    scene.add(world);
    applyExteriorScene(scene, world, data.map);
    fitLights(lights, data.map.bounds);
    prepareRenderer(renderer, data.tuning.lighting);
    // Runtime-only objects are unknown to the map file; put them back into the new world.
    accidents.reattach(world);
    buyMode.reattach(world);
    garbage.syncFillBars();
    syncAssetStates();
    cam.retune(data.tuning.camera, data.map);
    rebakeNav();
    audio.retune(data.tuning);
    applyVolumes(playerPreferences(), audio); // the player's volumes win over the designer's
    if (mapChanged) {
      agent.teleportTo(data.map.spawn.pos[0], data.map.spawn.pos[1], data.map.spawn.facingDeg);
      hud.hideActionMenu();
      audio.mapChanged();
      decisionGrace();
    }
    audio.setMusicContext(buyMode.active ? 'buymode' : 'map', data.map);
    // Definitions only from here on: runtime state (needs, quests, visa, bills…) is untouched.
    stats.retune(data.stats, data.tuning.skills?.growthCurveExp ?? 1.5);
    if (data.social) social.retune(data.social);
    stage.retune();
    quests.retune(data.quests, data.simstate);
    visa.retune(data.visas);
    progress.retune(data.progress);
    phone.retune(data);
    bills.retune(data.bills, data.finance, data.tuning.bills?.intervalDays, data.tuning.credit);
    if (data.tuning.character) {
      anim?.retune(data.tuning.character);
      anim?.setWalkSpeed(data.tuning.movement.walkSpeed);
      loadCharacter();
      marker ??= createMarkerInstance(scene, sim, data.tuning.character);
      marker.pivot.visible = !away.isAway();
    } else {
      marker?.dispose();
      marker = null;
    }
    refreshPresentation();
    if (buyMode.active) shopping.refreshCatalog();
  };
  function refreshPresentation(): void {
    hud.rebuildBars();
    hud.setPhoneIcon(data.tuning.phone?.icon ?? '/icons/Smartphone.png');
    applyEnvironment();
    refreshHappiness();
    showFunds();
    refreshVisaChip();
    refreshQuestLog();
    phone.refresh();
    guideView.syncHud(); // applyTheme rebuilds the accordions
  }
  watchData(applyFreshData);

  /** Systems keyed to one home's furniture; parked while the sim is out (homestate.ts). */
  const keeper = new HomeStateKeeper<ReturnType<BuyModeController['effectivePlacedObjectsList']>>({
    accidents: {
      saveable: accidents,
      reset: () => accidents.restore({ instances: [], seq: accidents.serialize().seq, destroyedBase: [], spreadRolled: [] }),
    },
    buyMode: { saveable: buyMode, reset: () => buyMode.restore({ additions: [], overrides: [], seq: 0 }) },
    garbage: { saveable: garbage, reset: () => garbage.emptyAll() },
    assetStates: { saveable: assetStates, reset: () => assetStates.restore({ on: {} }) },
    food: { saveable: items.food, reset: items.discardAllFood },
  });

  /** Cancels everything in flight without side effects; needed before any map disappears. */
  const dropInFlight = () => {
    exteriorTransit.cancel(true);
    agent.stopAction(false);
    stage.session.finish(false);
    phone.contactSession.finish(false, rt.hourNow() * 60);
    items.reset();
    survival.reset();
    sleepNoise.reset();
    away.reset();
    actions.reset();
  };
  /** False = the destination does not exist; nothing has changed. */
  const rebuildForMap = async (mapId: string, beforeRebuild: () => void): Promise<boolean> => {
    const previous = data.map.id;
    setRuntimeHomeMap(mapId);
    let fresh: GameData | null = null;
    try { fresh = await loadAll(); } catch {
      const known = phone.maps.find((map) => map.id === mapId);
      if (known) fresh = { ...data, map: known };
    }
    if (fresh?.map.id !== mapId) { setRuntimeHomeMap(previous); return false; }
    beforeRebuild();
    applyFreshData(fresh);
    return true;
  };
  /** After the map-bound systems were reset or restored underneath an already built world. */
  const afterMapState = () => {
    accidents.reattach(world);
    buyMode.reattach(world);
    syncAssetStates();
    furnitureChanged();
    stage.onMapChanged();
  };

  const travelTo = async (mapId: string): Promise<void> => {
    if (mapSwitching) return;
    const goingHome = mapId === homeMapId();
    const lot = (goingHome ? data.map : phone.maps.find((map) => map.id === mapId))?.lot;
    const destination = goingHome ? 'home' : phone.maps.find((map) => map.id === mapId)?.name ?? mapId;
    const travel = data.tuning.travel;
    mapSwitching = true;
    away.hideForTravel();
    hud.closePhone();
    hud.overlays.transit({ title: `Next stop: ${destination}`, text: travelPhrase(travel?.phrases, Math.random() * 1e6) });
    const shownAt = performance.now();
    try {
      const furniture = buyMode.effectivePlacedObjectsList();
      const switched = await rebuildForMap(mapId, () => { dropInFlight(); if (!goingHome) keeper.leaveHome(data.map, furniture); });
      if (!switched) { notify('travelBlocked', 'Service suspended. Shuttle buses are also suspended.'); return; }
      if (goingHome) keeper.returnHome();
      else {
        const fare = lot?.fare ?? 0; // paid outbound; the two-hour transfer covers the way back
        if (fare > 0) { quests.spend(fare); showFunds(); }
        life.visitLot(mapId);
      }
      clockSkipSeconds += (lot?.travelMinutes ?? 0) * 60;
      if (travel?.energyCost) stats.addNeed('energy', -travel.energyCost);
      afterMapState();
      refreshPresentation();
      await untilReady((travel?.overlaySeconds ?? 2) - (performance.now() - shownAt) / 1000);
    } finally {
      mapSwitching = false;
      away.showAfterTravel();
      hud.overlays.transit(null);
    }
    if (!goingHome) notify('arrivedAtLot', data.map.name || mapId, data.map.lot?.tagline);
  };

  /** Moving house keeps the person (needs, job, visa, money, bills) and leaves the furniture, the
   *  mess, the leftovers and this period's hydro usage behind at the old address. */
  const moveHouse = async (mapId: string): Promise<void> => {
    const travel = data.tuning.travel;
    mapSwitching = true;
    hud.closePhone();
    hud.overlays.transit({ title: travel?.movingTitle ?? 'Moving day', text: travelPhrase(travel?.movingPhrases, Math.random() * 1e6) });
    let moved = false;
    try {
      moved = await rebuildForMap(mapId, () => { dropInFlight(); keeper.leaveHome(data.map, []); keeper.discard(); hydro.reset(); });
      if (!moved) { console.warn(`move-in aborted: map "${mapId}" could not be loaded`); return; }
      quests.vars.homeMap = mapId;
      life.add(LIFE_COUNTERS.moves);
      afterMapState();
      phone.refresh();
      await untilReady(travel?.overlaySeconds ?? 2);
    } finally {
      mapSwitching = false;
      hud.overlays.transit(null);
    }
    notify('moveInCompleted', `Moved in: ${data.map.name || mapId}`);
    saves.autosaveOnEvent('moveIn');
  };

  // ---------------------------------------------------------------- saves
  const registry = new SaveRegistry();
  registerRuntimeSaveSystems(registry, {
    stats, quests, visa, work, hydro, social, visitAway, pendingMove, eventFiring, randomEvents, progress, guide,
    finance: bills,
    lifeStats: life,
    npcVisit: stage.guest,
    clock: { getSimClockSeconds: () => simClockSeconds, setSimClockSeconds: (value) => { simClockSeconds = value; } },
    accidents: keeper.saveable('accidents'),
    buyMode: keeper.saveable('buyMode'),
    garbage: keeper.saveable('garbage'),
    assetStates: keeper.saveable('assetStates'),
    food: keeper.saveable('food'),
    homeMap: { getMapId: homeMapId, setMapId: (mapId) => { quests.vars.homeMap = mapId; setRuntimeHomeMap(mapId); } },
  });
  const saves = createSaveFlow(rt, {
    hud, registry, notify, homeMapId,
    store: saveStore,
    config: saveConfig,
    isSwitchingMaps: () => mapSwitching,
    loadBlocked: () => buyMode.active || debt.noticeOpen,
    autosaveBlocked: () => ended || buyMode.active || survival.active(),
    setAbsoluteGameHour: (hour) => {
      const day = Math.floor(Math.max(0, hour) / 24);
      gameDay = day + 1;
      gameSeconds = (Math.max(0, hour) - day * 24) * 3600;
      clockSkipSeconds = 0;
    },
    setSwitching: (active) => { mapSwitching = active; },
    rebuildFor: (mapId) => rebuildForMap(mapId, () => { dropInFlight(); stage.onMapChanged(); keeper.discard(); }),
    afterRestore: () => {
      accidents.reattach(world);
      buyMode.reattach(world);
      syncAssetStates();
      furnitureChanged();
      agent.teleportTo(data.map.spawn.pos[0], data.map.spawn.pos[1], data.map.spawn.facingDeg);
      away.syncPresence();
      ended = false;
      debt.reset();
      observedFunds = quests.funds; // loading is not a pay day
      refreshPresentation();
    },
    refreshPhone: phone.refresh,
  });
  (window as unknown as { CondoSave: unknown }).CondoSave = { saveToSlot: saves.save, loadFromSlot: saves.load };

  // ---------------------------------------------------------------- simulation ticks
  let decayClock = 0, gainClock = 0;
  const friendScore = () => data.social?.relationship.levels.find((level) => level.id === 'friend')?.atLeast ?? 30;
  const updateLifeSnapshot = () => {
    life.set(LIFE_COUNTERS.contacts, social.contacts.all().length);
    life.set(LIFE_COUNTERS.friends, Object.values(social.relationships.serialize().scores).filter((score) => score >= friendScore()).length);
    life.set(LIFE_COUNTERS.bestSkill, Math.max(0, ...stats.skills.values()));
  };
  const needsTick = () => {
    stats.decayTick();
    refreshHappiness();
    survival.onNeedsDecayed(); // zero crossings preempt whatever free will would pick
    if (!away.tryAutoDepart()) autonomy.maybeAct();
    progressTick();
  };
  /** Quests, achievements and random events; also runs during a shift, when needs are frozen. */
  const progressTick = () => {
    updateLifeSnapshot();
    const ctx = evalContext();
    quests.tick(ctx.needs, ctx.skills, ctx.time, ctx);
    progress.tick(ctx);
    const step = guide.tick(ctx);
    if (step) guideMoved(step);
    if (guide.phase !== 'over' || hud.overlays.isOpen('dilemma')) return;
    const event = randomEvents.tick(rt.hourNow(), () => ({
      place: work.isAtWork ? 'work' : isHome() ? 'home' : 'lot',
      mapId: data.map.id,
      eval: ctx,
      canFire: (def) => eventFiring.canFire(def, simClockSeconds),
    }));
    if (event && !visitAway.isAway) events.fire(event.id);
  };
  const activityTick = () => {
    const active = agent.current;
    if (!active) return;
    const talking = stage.isSocialAction(active.action); // friendships pay out on completion instead
    const before = Object.fromEntries(stats.skills);
    if (!talking) {
      // Comfort comes from what the sim sits ON (the sofa), not what they look at (the TV).
      const comfort = rt.assetOf(active.seat ?? active.target)?.needMultipliers;
      stats.applyGains(active.action, comfort, happinessSkillFactor(active.action.happinessMod, happiness));
    }
    for (const up of skillLevelUps(before, Object.fromEntries(stats.skills))) {
      hud.showFloatingFeedback(formatSkillUp(data.stats.skills.find((def) => def.id === up.id)?.name ?? up.id, up.levels), 'skill');
      playSfx('skillUp');
    }
    const need = active.action.primaryNeed;
    if (!talking && need && (stats.needs.get(need) ?? 0) >= data.tuning.autonomy.stopAtThreshold) agent.stopAction(true);
  };
  const simulate = (sdt: number) => {
    const { needsDecayTickSeconds, activityGainTickSeconds } = data.tuning.simulation;
    for (decayClock += sdt; decayClock >= needsDecayTickSeconds; decayClock -= needsDecayTickSeconds) {
      if (away.isAway()) progressTick(); else needsTick();
    }
    if (away.isAway()) return; // off the map: no needs, no free will, and no catch-up burst later
    for (gainClock += sdt; gainClock >= activityGainTickSeconds; gainClock -= activityGainTickSeconds) activityTick();
    survival.tickBody(sdt);
  };

  const startDay = () => {
    gameSeconds -= DAY_SECONDS;
    gameDay++;
    visa.tick(gameDay);
    const arrival = bills.tick(gameDay, {
      map: keeper.home?.map ?? data.map,
      assets: data.assets,
      placedObjects: keeper.home?.placedObjects ?? buyMode.effectivePlacedObjectsList(),
    }, { [HYDRO_BILL_ID]: hydro.accruedCharge });
    if (arrival) hydro.reset(); // this period's usage is on the bill now
    if (arrival?.arrived.length) notify('billsArrived', `Bills arrived: ${currencyName()}${Math.ceil(arrival.total).toLocaleString()}`);
    bills.observeFunds(gameDay, quests.funds);
    if (isHome()) debt.collectIfDue(); // nobody can seize a sofa while its owner is at the bar
    refreshVisaChip();
    phone.refresh();
    saves.autosaveOnEvent('dayRollover');
  };
  const clockScale = () => DAY_SECONDS / data.tuning.time.secondsPerGameDay;
  let lastPhoneHour = -1;
  const advanceClock = (sdt: number) => {
    const hourBefore = gameSeconds / 3600;
    const delta = sdt * clockScale() + (sdt > 0 ? clockSkipSeconds : 0);
    if (sdt > 0) clockSkipSeconds = 0;
    gameSeconds += delta;
    hydro.accrue(delta / 3600, hydroRate);
    while (gameSeconds >= DAY_SECONDS) startDay();
    const { nightStartHour, nightEndHour } = data.tuning.time;
    const hour = gameSeconds / 3600;
    if (crossedNightWindowBoundary(hourBefore, hour, nightStartHour, nightEndHour)) applyEnvironment();
    hud.setClock(Math.floor(hour), Math.floor((hour % 1) * 60), weekdayName(away.time(), data.tuning.calendar));
    applyDayNight(lights, scene, hour, nightStartHour, nightEndHour, data.tuning.lighting);
    // Opening hours, countdowns and cooldowns on an open phone are hour-grained.
    if (Math.floor(rt.hourNow()) !== lastPhoneHour) { lastPhoneHour = Math.floor(rt.hourNow()); phone.refresh(); refreshQuestLog(); }
  };
  /** Trips that happen by themselves: move-in day, and closing time. */
  const checkRelocation = () => {
    if (mapSwitching || ended || away.isAway() || buyMode.active || debt.noticeOpen) return;
    if (isHome()) {
      const destination = pendingMove.isReady(rt.hourNow()) ? pendingMove.takeCompleted(rt.hourNow()) : null;
      if (destination) void moveHouse(destination);
    } else if (data.map.lot && !isLotOpen(data.map.lot, gameSeconds / 3600) && clockSkipSeconds === 0) {
      notify('lotClosed', `${data.map.name || 'This place'} is closing`, 'They turned the chairs over while you were still sitting.');
      void travelTo(homeMapId());
    }
  };

  let observedFunds = quests.funds;
  const showMoneyChange = () => {
    const delta = quests.funds - observedFunds;
    if (delta === 0) return;
    observedFunds = quests.funds;
    hud.showFloatingFeedback(formatMoneyChange(delta, currencyName()), delta > 0 ? 'money-up' : 'money-down');
    playSfx(delta > 0 ? 'moneyUp' : 'moneyDown');
  };

  /** Who is using what right now — drives fridge doors and the like. */
  const activeUses = (): Map<THREE.Object3D, string[]> => {
    const uses = new Map<THREE.Object3D, string[]>();
    for (const person of [agent, ...stage.agents()]) {
      if (person.current) uses.set(person.current.target, [...(uses.get(person.current.target) ?? []), person.current.action.id]);
    }
    return uses;
  };

  const handsOn = (object: THREE.Object3D): THREE.Vector3 | null => {
    const user = [agent, ...stage.agents()].find((person) => person.current?.target === object);
    return user ? betweenHands(user.object) : null;
  };

  // ---------------------------------------------------------------- frame loop
  const overlays = createSimOverlays(rt, { scene, sim, agent, stats, hud, canvas, container: shell.container, camera: cam.camera });
  let last = performance.now();
  let hudClock = 0, notificationClock = 0, occlusionClock = 0;
  const seenCameraPosition = new THREE.Vector3(Infinity, Infinity, Infinity);
  const seenCameraRotation = new THREE.Quaternion();

  const advanceWorld = (sdt: number) => {
    simClockSeconds += sdt;
    advanceClock(sdt);
    saves.tick();
    away.tick();
    checkRelocation();
    agent.update(sdt);
    sleepNoise.watch();
    stage.update(sdt, clockScale());
    if (stage.partnerLeft()) agent.stopAction(false);
    social.decay((sdt * clockScale()) / DAY_SECONDS);
    items.tickPerishing();
    actions.tick(sdt);
    survival.tickReactions(sdt);
    sleepNoise.tick(sdt);
    const at: [number, number] = [sim.position.x, sim.position.z];
    for (const door of doors.instances) door.update(sdt, at, agent.getPathPoints());
    exteriorTransit.update();
    parts.update(sdt, world.children, activeUses(), handsOn);
    accidents.tick(simClockSeconds);
    for (const root of [world, sim]) root.traverse((object) => { object.userData.spriteUpdate?.(sdt); });
    anim?.update(sdt);
    items.updateHands(sdt); // after the animated bone pose
    if (marker && data.tuning.character) marker.update(sdt, data.tuning.character);
    bubbles.update(sdt);
    if (!away.isAway()) autonomy.update(sdt);
    simulate(sdt);
  };

  const updateView = (dt: number) => {
    showMoneyChange();
    if ((hudClock += dt) >= HUD_REFRESH_SECONDS) { hudClock = 0; hud.refresh(); showFunds(); }
    if ((notificationClock += dt) >= 1) { notificationClock = 0; notifications.expireTick(Date.now()); renderNotifications(); }
    // Fill-bar occlusion only changes with the camera or a rare rebuild.
    const moved = !seenCameraPosition.equals(cam.camera.position) || !seenCameraRotation.equals(cam.camera.quaternion);
    if (moved || (occlusionClock += dt) >= HUD_REFRESH_SECONDS) {
      occlusionClock = 0;
      seenCameraPosition.copy(cam.camera.position);
      seenCameraRotation.copy(cam.camera.quaternion);
      garbage.updateFillBarOcclusion(cam.camera, world.children);
      if (moved && wallViewMode === 'cutaway') applyWallView();
    }
  };

  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, MAX_FRAME_SECONDS);
    last = now;
    pauses.rememberSpeed(hud.speed);
    // Overlays pause through PauseStack; shifts fast-forward without touching the chosen speed.
    const speed = pauses.isPaused() ? 0 : away.isAway() ? data.tuning.work?.autoSpeed ?? 5 : hud.speed;
    const sdt = boot.active || mapSwitching || ended ? 0 : dt * Math.max(0, speed || 0);
    audio.setPaused(sdt === 0);
    syncAssetStates();
    buyMode.tickGhostHover(dt);
    overlays.updateDrunk(dt, buyMode.active);
    advanceWorld(sdt);
    cue.update(dt);
    overlays.update(dt, sdt, actions.timing, actions.progress);
    cam.update(dt);
    updateView(dt);
    guideView.update(dt);
    renderer.render(scene, cam.camera);
  });

  // ---------------------------------------------------------------- ready
  audio.retune(data.tuning);
  applyVolumes(playerPreferences(), audio);
  audio.setMusicContext('loading', data.map, data.loading.music, bootScreen.onMusicStarted);
  applyTheme(data.theme);
  refreshPresentation();
  await bootScreen.loads.done; // a failed model settles too, with its stand-in
  if (initialLoadSlotId) await saves.load(initialLoadSlotId);
  boot.active = false;
  audio.setMusicContext('map', data.map);
  bootScreen.finish();
  if (shell.debug && !new URLSearchParams(location.search).has('guide')) guide.skip(); // ?dev&guide tests the opening
  guideView.syncHud();
  if (guide.phase === 'welcome' && data.guide) {
    pause('guide');
    const done = (go: () => void) => () => { go(); resume('guide'); guideMoved(); };
    guideView.welcome(data.guide, done(() => guide.begin()), done(() => guide.skip()));
  }
  decisionGrace();

  if (shell.debug) {
    (window as unknown as { CondoDebug: unknown }).CondoDebug = {
      rt, agent, stats, quests, visa, bills, work, social, life, progress, guide, events, items, stage, away, phone, hud, buyMode, accidents, garbage, assetStates, parts, survival, saves, scene, cam, tapInput,
      evalContext, travelTo, moveHouse, endGame,
      clock: () => ({ day: gameDay, hour: gameSeconds / 3600, sim: simClockSeconds }),
      busy: () => mapSwitching || ended || boot.active,
      paused: () => pauses.isPaused(),
      /** Fast-forwards the simulation in fixed steps, stopping early on anything that needs an answer. */
      advance(seconds: number, step = 0.1): number {
        let done = 0;
        while (done < seconds && !mapSwitching && !ended && !pauses.isPaused()) { advanceWorld(step); done += step; }
        return done;
      },
    };
  }
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object.userData.sharedResource) return; // GLB clones share buffers
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
  });
}
