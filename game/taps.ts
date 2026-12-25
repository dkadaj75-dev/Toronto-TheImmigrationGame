// taps.ts — what a tap on the world means: talk to a person, open an object's action menu, or walk.

import type * as THREE from 'three';
import type { ActionDef, AssetDef } from './data';
import type { Runtime } from './runtime';
import type { Hud } from './ui';
import type { TapResult } from './input';
import type { ClickCue, SimAgent } from './sim';
import type { QuestRunner } from './quests';
import type { GarbageController } from './garbage';
import type { AccidentsController } from './accidents';
import type { AssetStateRegistry } from './assetstate';
import type { ItemFlow } from './itemflow';
import type { SocialStage } from './socialstage';
import type { AwayFlow } from './awayflow';
import { resolveTapAssetId } from './accidents';
import { isActionAvailable } from './quests';
import { isActionAvailableInState } from './assetstate';
import { isRefusedByMood } from './happiness';
import { isLeaveForWorkAvailable } from './work';

export interface TapDeps {
  hud: Hud;
  agent: SimAgent;
  cue: ClickCue;
  quests: QuestRunner;
  garbage: GarbageController;
  accidents: AccidentsController;
  assetStates: AssetStateRegistry;
  items: ItemFlow;
  stage: SocialStage;
  away: AwayFlow;
  isBlocked(): boolean;
  /** Buy mode gets the tap instead. */
  buyModeTap(hit: TapResult): boolean;
  select(object: THREE.Object3D | null): void;
  onPlayerOrder(): void;
  /** Sent somewhere: to a spot on the floor, or to something there is to do. */
  onSent(toFloor: boolean): void;
  openTravel(): void;
  goHome(): void;
  notify(eventId: string, title: string, body?: string): void;
}

export function createTapHandler(rt: Runtime, deps: TapDeps) {
  const { hud, agent, cue, quests, garbage, accidents, assetStates, items, stage, notify } = deps;
  const currency = () => rt.data.tuning.economy.currencyName;

  const talkMenu = (hit: TapResult): boolean => {
    const npcId = hit.object?.userData.npcId as string | undefined;
    const menu = npcId ? stage.menuFor(npcId) : null;
    if (!menu?.actions.length) return false;
    deps.select(hit.object!);
    hud.showActionMenu(menu.asset, menu.actions, (action) => {
      const interaction = menu.interactions.find((entry) => entry.id === action.id);
      if (!interaction) return;
      deps.onPlayerOrder();
      if (stage.order(menu.npc, interaction)) cue.showAt(hit.object!.position.x, hit.object!.position.z);
    }, { funds: quests.funds, currencyName: currency(), screen: hit.screen, menu: rt.data.social?.menu, detail: menu.detail });
    return true;
  };

  /** A burning stove cannot be cooked on: the tap goes to the fire instead. */
  const resolveTarget = (object: THREE.Object3D): { asset: AssetDef; target: THREE.Object3D } | null => {
    const asset = rt.assetOf(object);
    if (!asset) return null;
    if (asset.category !== 'transient') {
      const blocking = accidents.blockingFor(object, asset);
      if (blocking && resolveTapAssetId(asset.id, blocking) === blocking.accidentId) {
        const accidentDef = rt.asset(blocking.accidentId);
        const accidentObject = accidents.groupFor(blocking.key);
        if (accidentDef && accidentObject) return { asset: accidentDef, target: accidentObject };
      }
    }
    return { asset, target: object };
  };

  /** Unavailable actions are hidden, not disabled — except unaffordable ones, which show their price. */
  const actionsFor = (asset: AssetDef, target: THREE.Object3D): ActionDef[] => {
    const ctx = rt.evalContext();
    const stateKey = target.userData.assetStateKey as string | undefined;
    return asset.interactions
      .flatMap((id) => rt.action(id) ?? [])
      .filter((action) => isActionAvailable(action.conditions, ctx))
      .filter((action) => !isRefusedByMood(action.happinessMod, rt.happiness))
      .filter((action) => !stateKey || isActionAvailableInState(asset, assetStates.stateOf(stateKey, asset), action.id))
      .filter((action) => action.id !== 'leave_for_work' || isLeaveForWorkAvailable(
        quests.vars.job, rt.data.jobs.jobs, deps.away.time(), deps.away.departureWindow(), rt.data.tuning.calendar,
      ));
  };

  const orderPicked = (action: ActionDef, asset: AssetDef, target: THREE.Object3D) => {
    if (action.id === 'go_out') { deps.openTravel(); return; }
    if (action.id === 'go_home') { deps.goHome(); return; }
    if (action.discardsFood && !garbage.hasNonFullCan()) {
      notify('garbageUnavailable', 'No empty garbage can available');
      return;
    }
    // Happiness can drop while the menu is open.
    if (isRefusedByMood(action.happinessMod, rt.happiness)) {
      notify('actionRefusedUnhappy', `Too unhappy for ${action.name}`, `Happiness is below ${action.happinessMod?.refuseBelow} — cheer up first`);
      return;
    }
    deps.onPlayerOrder();
    if (action.containerTransfer && !items.containerTransferAvailable(action, target)) {
      notify('garbageUnavailable', action.containerTransfer.mode === 'deposit'
        ? 'No bin here has room for that'
        : action.containerTransfer.mode === 'process' ? 'There is nowhere here to do that' : 'That container is empty or has no destination');
      return;
    }
    if (items.order(action, target, asset)) { cue.showAt(target.position.x, target.position.z); deps.onSent(false); }
    else notify('actionTargetUnavailable', `Can't reach the ${asset.name.toLowerCase()}`);
  };

  return (hit: TapResult): void => {
    if (deps.isBlocked() || deps.buyModeTap(hit)) return;
    if (hit.object) {
      if (talkMenu(hit)) return;
      const resolved = resolveTarget(hit.object);
      const actions = resolved ? actionsFor(resolved.asset, resolved.target) : [];
      if (resolved && actions.length) {
        deps.select(resolved.target);
        hud.showActionMenu(resolved.asset, actions, (action) => orderPicked(action, resolved.asset, resolved.target),
          { funds: quests.funds, currencyName: currency(), screen: hit.screen });
        return;
      }
    }
    hud.hideActionMenu();
    if (!hit.ground) return;
    deps.onPlayerOrder();
    if (agent.goTo(hit.ground.x, hit.ground.z)) {
      cue.showAt(hit.ground.x, hit.ground.z);
      deps.onSent(true);
    }
  };
}
