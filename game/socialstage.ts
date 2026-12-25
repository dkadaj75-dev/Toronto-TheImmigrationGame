// socialstage.ts — everyone else in the room: the home guest, community-lot crowds, and what the
// player does with them.
//
// Extracted from main.ts, which used to assume exactly one visitor. Each person is driven by their
// own NpcVisitorController (arrive, wander, leave through the door); this module decides who is
// present, routes a player interaction to the right person, and synchronises two-person actions.

import * as THREE from 'three';
import type { ActionDef, AssetDef } from './data';
import type { Runtime } from './runtime';
import type { ActiveAction, SimAgent } from './sim';
import type { SimStats } from './stats';
import type { AutonomyExtraCandidate } from './autonomy';
import type { SocialRuntime } from './socialruntime';
import { levelName, type InteractionDef, type SocialData } from './social';
import { NpcVisitorController, type NpcDef, type NpcVisitorControllerOptions } from './npc';
import { availableSocialInteractions, matchesSocialTarget, pairedAssetPositions, SocialInteractionSession, socialActionDef, socialAnimationFor, socialNpcActionDef, socialRoutingDecision, socialScoringTarget, socialTargetList } from './social-interactions';
import { mutualFacingDeg, usePoseFor } from './facing';
import { isActionAvailable } from './quests';
import { isWalkable, worldToCell } from './nav';
import { createCrowd } from './crowd';
import { chatRules } from './crowdlife';
import type { Bubbles } from './bubbles';

export interface SocialStageDeps {
  sim: THREE.Group;
  agent: SimAgent;
  stats: SimStats;
  social: SocialRuntime;
  visitorOptions: Omit<NpcVisitorControllerOptions, 'getArrivalSpot' | 'onCallFallback' | 'feedback'>;
  onGuestCallFallback: NonNullable<NpcVisitorControllerOptions['onCallFallback']>;
  notify(eventId: string, title: string, body?: string): void;
  bubbles: Bubbles;
  /** Completed-interaction hook: event firing, counters, contacts. */
  onCompleted(npc: NpcDef, interaction: InteractionDef): void;
}

export interface PresentPerson { npc: NpcDef; object: THREE.Group; controller: NpcVisitorController }
export type SocialStage = ReturnType<typeof createSocialStage>;

const DEFAULT_CONVERSATION_METERS = 0.8;
/** Closer than this (a hug, a kiss), and nobody does it across a counter. */
const ARMS_LENGTH_METERS = 0.7;

export function createSocialStage(rt: Runtime, deps: SocialStageDeps) {
  const { sim, agent, stats, social } = deps;
  const socialData = (): SocialData => rt.data.social!;
  const personality = () => Object.fromEntries(stats.personality);
  const npcs = () => rt.data.npcs?.npcs ?? [];

  /** The one invited guest at home. */
  const guest = new NpcVisitorController({
    ...deps.visitorOptions,
    onCallFallback: deps.onGuestCallFallback,
    feedback: (message) => deps.notify('callFallback', message),
  });
  let announcedGuestId: string | null = null;

  /** People at the current community lot; empty at home. */
  const crowd = createCrowd(rt, { sim, agent, visitorOptions: deps.visitorOptions, bubbles: deps.bubbles });
  agent.isSpotTaken = crowd.isTaken;

  const controllers = () => [guest, ...crowd.controllers()];
  const npcOf = (controller: NpcVisitorController): NpcDef | null =>
    npcs().find((npc) => npc.id === controller.state.npcId) ?? null;
  const present = (): PresentPerson[] => controllers().flatMap((controller) => {
    const npc = npcOf(controller);
    const object = controller.visitorObject;
    return npc && object && controller.state.phase === 'visiting' ? [{ npc, object, controller }] : [];
  });
  const personFor = (npcId: string) => present().find((person) => person.npc.id === npcId) ?? null;
  const people = () => controllers().flatMap((controller) => controller.visitorObject ?? []);

  /** Call after every map switch: fills a lot with people, empties the room at home. */
  const onMapChanged = () => {
    guest.clear();
    announcedGuestId = null;
    crowd.fill([]);
  };

  // --- player interactions -----------------------------------------------------------------------
  let partner: NpcVisitorController | null = null;
  let paired: { playerAction: ActionDef; npcAction: ActionDef; target: THREE.Object3D; targetDef: AssetDef; started: boolean } | null = null;

  const session = new SocialInteractionSession(social.relationships, socialData, {
    setNpcAutonomyPaused: (paused) => partner?.setAutonomyPaused(paused),
    stopNpcAction: () => { partner?.stopInteraction(); paired = null; },
    applyPlayerNeed: (needId, delta) => stats.addNeed(needId, delta),
    adjustNpcMeter: (delta) => partner?.adjustSocialMeter(delta),
    endVisit: (completed) => partner?.endVisit(completed),
  });

  /** What the player may do with this person right now (relationship level + authored gates). */
  const interactionsFor = (npc: NpcDef): InteractionDef[] => {
    if (!rt.data.social) return [];
    const ctx = rt.evalContext();
    return availableSocialInteractions(npc.id, social.relationships, socialData())
      .filter((interaction) => isActionAvailable(interaction.conditions, ctx))
      .filter((interaction) => interaction.special !== 'exchangeContact' || !social.contacts.has(npc.id))
      // Nobody can be thrown out of a place that is not yours.
      .filter((interaction) => interaction.special !== 'endVisit' || !rt.data.map.lot);
  };

  const order = (npc: NpcDef, interaction: InteractionDef): boolean => {
    const person = personFor(npc.id);
    if (!person) return false;
    let target: THREE.Object3D = person.object;
    const close = (interaction.distanceMeters ?? DEFAULT_CONVERSATION_METERS) < ARMS_LENGTH_METERS;
    person.object.userData.talkFrom = close ? undefined : crowd.talkSpot(npc.id) ?? undefined;
    let targetDef: AssetDef | undefined;
    const wanted = socialTargetList(interaction);
    if (wanted.length) {
      const chosen = rt.world.children.flatMap((object) => {
        const def = object.visible && object.parent ? rt.assetOf(object) : undefined;
        return def && matchesSocialTarget(interaction, def) ? [{ object, def }] : [];
      }).sort((a, b) => sim.position.distanceToSquared(a.object.position) - sim.position.distanceToSquared(b.object.position))[0];
      if (!chosen) {
        deps.notify('actionTargetUnavailable', `No ${wanted.join(' / ')} is available`);
        return false;
      }
      target = chosen.object;
      targetDef = chosen.def;
    }
    session.finish(false);
    partner = person.controller;
    const begun = session.begin(npc, interaction, personality());
    const pose = targetDef ? socialRoutingDecision(interaction, targetDef).pose ?? undefined : undefined;
    if (targetDef) {
      const npcAction = socialNpcActionDef(interaction);
      if (!person.controller.orderInteraction(npcAction, target, targetDef, pose)) {
        session.finish(false);
        return false;
      }
      paired = { playerAction: begun.action, npcAction, target, targetDef, started: false };
    }
    if (!agent.orderAction(begun.action, target, null, targetDef, false, pose)) {
      session.finish(false);
      return false;
    }
    return true;
  };

  /** Routing ends on the nearest free tile, which is nose-to-nose; step back to a polite distance. */
  const standApart = (other: THREE.Object3D, meters: number): void => {
    let dx = sim.position.x - other.position.x, dz = sim.position.z - other.position.z;
    const gap = Math.hypot(dx, dz);
    if (gap >= meters) return;
    if (gap < 0.01) { dx = Math.sin(other.rotation.y); dz = Math.cos(other.rotation.y); } else { dx /= gap; dz /= gap; }
    const free = (x: number, z: number) => isWalkable(rt.grid, worldToCell(rt.grid, x, z));
    const mine: [number, number] = [other.position.x + dx * meters, other.position.z + dz * meters];
    const theirs: [number, number] = [sim.position.x - dx * meters, sim.position.z - dz * meters];
    if (free(...mine)) { sim.position.x = mine[0]; sim.position.z = mine[1]; }
    else if (free(...theirs)) { other.position.x = theirs[0]; other.position.z = theirs[1]; }
  };

  /** While the player talks to somebody, both have something to say. */
  let bubbleClock = 0, playersTurn = false;
  const tickBubbles = (sdt: number): void => {
    const other = partner?.visitorObject;
    if (!session.active || !other || agent.current?.action !== session.active.action || paired) { bubbleClock = 0; return; }
    bubbleClock -= sdt;
    if (bubbleClock > 0) return;
    const { secondsPerTurn, bubbleSeconds, bubbleMeters, topics } = chatRules(socialData().chat);
    const pictures = session.active.interaction.topics?.length ? session.active.interaction.topics : topics;
    bubbleClock = secondsPerTurn;
    playersTurn = !playersTurn;
    if (pictures.length) deps.bubbles.show(playersTurn ? sim : other, pictures[Math.floor(Math.random() * pictures.length)], bubbleSeconds, bubbleMeters);
  };

  /** 'notSocial' = not ours; 'waiting' = both must reach the asset first; 'gone' = they left;
   *  'talking' = begins now, face to face. */
  const onArrival = (a: ActiveAction): 'notSocial' | 'waiting' | 'gone' | 'talking' => {
    const active = session.active;
    if (active?.action !== a.action) return 'notSocial';
    const other = partner?.visitorObject;
    if (!other) return 'gone';
    if (paired?.playerAction === a.action) return 'waiting';
    standApart(other, active.interaction.distanceMeters ?? socialData().conversationDistanceMeters ?? DEFAULT_CONVERSATION_METERS);
    const [playerDeg, otherDeg] = mutualFacingDeg([sim.position.x, sim.position.z], [other.position.x, other.position.z]);
    sim.rotation.y = THREE.MathUtils.degToRad(playerDeg);
    other.rotation.y = THREE.MathUtils.degToRad(otherDeg);
    partner?.playInteraction(socialAnimationFor(active.interaction, 'npc'));
    return 'talking';
  };

  /** Starts a two-person asset interaction once both have arrived; returns the action to time. */
  const tickRendezvous = (): ActiveAction | null => {
    if (!paired || paired.started || agent.current?.action !== paired.playerAction
      || !partner?.isInteractionReady(paired.npcAction)) return null;
    paired.started = true;
    if (paired.targetDef.category === 'beds') {
      const rotDeg = THREE.MathUtils.radToDeg(paired.target.rotation.y);
      const lie = usePoseFor('lie', { pos: [paired.target.position.x, paired.target.position.z], rotDeg }, paired.targetDef, rt.data.tuning);
      const spots = pairedAssetPositions(lie.pos, rotDeg, paired.targetDef.footprint);
      sim.position.x = spots.player[0]; sim.position.z = spots.player[1];
      const other = partner.visitorObject;
      if (other) { other.position.x = spots.npc[0]; other.position.z = spots.npc[1]; }
    }
    const active = session.active;
    if (!active) return null;
    rt.anim?.play(socialAnimationFor(active.interaction, 'player') || 'idle');
    partner.playInteraction(socialAnimationFor(active.interaction, 'npc'));
    return agent.current;
  };

  return {
    guest, crowd, session, present, people, interactionsFor, order, onArrival, tickRendezvous, onMapChanged,
    isSocialAction: (action: ActionDef) => session.active?.action === action,
    /** Movement agents of everyone else on the map (their actions open fridges too). */
    agents: () => controllers().flatMap((controller) => controller.visitorAgent ?? []),
    /** The person events apply to by default: whoever is being talked to, else the guest. */
    currentNpc: (): NpcDef | null => session.active?.npc ?? npcOf(guest),
    menuFor(npcId: string): { npc: NpcDef; asset: AssetDef; interactions: InteractionDef[]; actions: ActionDef[]; detail: string } | null {
      const person = personFor(npcId);
      if (!person) return null;
      const interactions = interactionsFor(person.npc);
      const { relationships } = social;
      const detail = relationships.hasMet(npcId) ? `${levelName(relationships.levelFor(npcId), socialData())} · ${Math.round(relationships.get(npcId))}` : 'You have not met';
      return { npc: person.npc, asset: socialScoringTarget(person.npc), interactions, actions: interactions.map(socialActionDef), detail };
    },
    finish(completed: boolean): void {
      const active = session.active;
      if (!active) return;
      session.finish(completed);
      if (completed) deps.onCompleted(active.npc, active.interaction);
      else agent.halt();
      partner = null;
    },
    autonomyCandidates(): AutonomyExtraCandidate[] {
      if (!rt.data.social || session.active) return [];
      return present().flatMap(({ npc, object }) => interactionsFor(npc)
        .filter((interaction) => interaction.autonomyEligible === true)
        .map((interaction) => ({
          object,
          action: socialActionDef(interaction),
          scoringAsset: socialScoringTarget(npc),
          order: () => order(npc, interaction),
        })));
    },
    update(sdt: number, clockScale: number): void {
      guest.update(sdt, clockScale);
      crowd.update(sdt, clockScale, [guest.state.npcId]);
      tickBubbles(sdt);
      const phase = guest.state.phase;
      if (phase === 'visiting' && announcedGuestId !== guest.state.npcId) {
        announcedGuestId = guest.state.npcId;
        deps.notify('visitorArrived', `${npcOf(guest)?.name ?? announcedGuestId} arrived`);
      } else if (phase === 'idle' && announcedGuestId) {
        const name = npcs().find((npc) => npc.id === announcedGuestId)?.name ?? announcedGuestId;
        announcedGuestId = null;
        deps.notify('visitorLeft', `${name} left`);
      }
    },
    /** True when the other person left mid-conversation and the player's action must be cancelled. */
    partnerLeft: () => !!session.active && partner?.state.phase !== 'visiting',
    retune(): void { for (const controller of controllers()) controller.retune(); },
  };
}
