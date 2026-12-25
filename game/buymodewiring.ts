// buymodewiring.ts — connects Buy/Sell mode (buymode.ts, buydrag.ts) to the HUD, funds and nav.
//
// Extracted from main.ts. The placement rules live in BuyModeController; this file reacts to taps,
// drags and HUD buttons, moves the money, and re-bakes nav whenever a purchase, sale or move lands.

import * as THREE from 'three';
import type { Runtime } from './runtime';
import type { Hud } from './ui';
import type { SimAgent } from './sim';
import type { TapInput, TapResult } from './input';
import type { TouchCamera } from './camera';
import type { QuestRunner } from './quests';
import type { AudioManager } from './audio';
import { BuyModeController, blockedWayNews, catalogCategories, filterCatalog, isAffordable, iconFallbackColor, iconFallbackInitials, isSelectableForSell, isSellable, roomEffect } from './buymode';
import { BuyModeDrag } from './buydrag';
import { normalizeMeshUrl } from './world';

export interface BuyModeWiringDeps {
  hud: Hud;
  buyMode: BuyModeController;
  quests: QuestRunner;
  agent: SimAgent;
  sim: THREE.Group;
  audio: AudioManager;
  camera: TouchCamera;
  canvas: HTMLCanvasElement;
  tapInput(): TapInput;
  /** False while a terminal/away state forbids shopping. */
  canOpen(): boolean;
  isBlocked(): boolean;
  pause(): void;
  resume(): void;
  cancelCarry(): void;
  /** Placement changed: re-bake nav and refresh everything derived from placed objects. */
  onLayoutChanged(change: 'added' | 'moved' | 'removed'): void;
  notify(eventId: string, title: string, body?: string): void;
}

export type BuyModeWiring = ReturnType<typeof wireBuyMode>;

export function wireBuyMode(rt: Runtime, deps: BuyModeWiringDeps) {
  const { hud, buyMode, quests, agent, sim, audio } = deps;
  const currencyName = () => rt.data.tuning.economy.currencyName;
  const showSelection = () => {
    if (buyMode.selection?.kind !== 'selected') return;
    const { def } = buyMode.selection;
    hud.showSelectionChips(def.name, isSellable(def) ? `${currencyName()}${def.sellPrice.toLocaleString()}` : null, roomEffect(def));
  };

  /** Useful things nobody can walk up to, by instance. A sofa across a small basement cuts off the
   *  fridge, and somebody who is new to the game would only find out by starving. */
  const outOfReach = () => new Map(rt.world.children.flatMap((object): [string, string][] => {
    const def = object.visible ? rt.assetOf(object) : undefined;
    return def?.interactions.length && def.category !== 'transient' && !agent.canReach(object, def)
      ? [[object.userData.assetStateKey as string, def.name]] : [];
  }));
  let walledOff = new Map<string, string>();
  const layoutChanged = (change: 'added' | 'moved' | 'removed') => {
    deps.onLayoutChanged(change);
    const before = walledOff;
    walledOff = outOfReach();
    const news = blockedWayNews(before, walledOff);
    if (news) deps.notify('wayBlocked', news, 'Something is in the way. Landlords call it open concept.');
  };

  // --- Buy/Sell mode HUD wiring (§7.6) ---
  let buyActiveCategory = '';
  let buySearchQuery = '';
  /** set whenever a buy/sell/move actually lands, so closing buy mode knows whether the nav grid
   *  (and therefore any in-flight sim path) might have changed underneath it — see onBuyClose. */
  let buyModeChangedSomething = false;
  const buyIsUnlocked = (assetId: string) => quests.isAssetUnlocked(assetId);

  const refreshBuyCatalog = () => {
    const categories = catalogCategories(rt.data.assets, buyIsUnlocked);
    if (!categories.includes(buyActiveCategory)) buyActiveCategory = categories[0] ?? '';
    const items = filterCatalog(rt.data.assets.assets, buyIsUnlocked, { category: buyActiveCategory, search: buySearchQuery })
      .map((a) => ({
        id: a.id, name: a.name, price: a.buyPrice, affordable: isAffordable(a, quests.funds), effect: roomEffect(a),
        icon: a.icon ? normalizeMeshUrl(a.icon) : undefined,
        fallbackColor: iconFallbackColor(a.category), fallbackInitials: iconFallbackInitials(a.name),
      }));
    hud.renderCatalog(
      categories.map((id) => ({ id, label: id.charAt(0).toUpperCase() + id.slice(1) })),
      buyActiveCategory, items, currencyName(),
    );
  };

  hud.setFunds(quests.funds, currencyName());

  hud.onBuyOpen = () => {
    if (!deps.canOpen()) return;
    if (agent.current?.action.id === 'use_phone') agent.stopAction();
    buyMode.enter();
    deps.pause();
    hud.setBuyModeActive(true);
    audio.setMusicContext('buymode', rt.data.map); // ROADMAP_NEXT item 7: crossfade to the buy-mode track
    buyActiveCategory = '';
    buySearchQuery = '';
    buyModeChangedSomething = false;
    walledOff = outOfReach();
    hud.setBuySearchValue('');
    refreshBuyCatalog();
  };
  hud.onBuyClose = () => {
    buyMode.exit();
    deps.resume();
    hud.setBuyModeActive(false);
    audio.setMusicContext('map', rt.data.map); // ROADMAP_NEXT item 7: crossfade back to the map's music
    // Safety net: sim-time freeze means the agent never advances while shopping, but it may have
    // been mid-route when buy mode opened, and a rebake during shopping can invalidate that stale
    // path (moved/sold/bought furniture). Cancelling in place is simpler and safer than trying to
    // resume a path computed against a nav grid that may no longer match.
    if (buyModeChangedSomething && agent.isMoving) { deps.cancelCarry(); agent.goTo(sim.position.x, sim.position.z); }
  };
  hud.onBuyCategoryPick = (cat) => { buyActiveCategory = cat; refreshBuyCatalog(); };
  hud.onBuySearch = (q) => { buySearchQuery = q; refreshBuyCatalog(); };
  hud.onBuyItemPick = (assetId) => {
    const def = rt.asset(assetId);
    if (!def) return;
    buyMode.startPlacing(def);
    hud.hideSelectionChips();
    hud.showGhostControls();
  };
  hud.onGhostRotate = () => buyMode.rotateGhost();
  hud.onGhostSnapToggle = () => hud.setGhostSnap(buyMode.toggleEdgeSnap());
  // Shared by the Confirm button AND the drag-release paths below (2026-07-25 tap-and-slide) —
  // one confirm implementation, whichever gesture lands the furniture.
  const confirmGhost = () => {
    const result = buyMode.confirm(quests.funds);
    if (!result) return;
    if (result.kind === 'bought') {
      buyModeChangedSomething = true;
      quests.funds -= result.cost;
      hud.setFunds(quests.funds, currencyName());
      layoutChanged('added');
      refreshBuyCatalog();
      hud.hideGhostControls();
    } else if (result.kind === 'moved') {
      buyModeChangedSomething = true;
      layoutChanged('moved');
      hud.hideGhostControls();
      showSelection();
    } else {
      // Placement/funds flipped between the last ghost move and the confirm tap (e.g. another
      // purchase just landed on the same spot) — leave the ghost up so the player can adjust;
      // the card/ghost tint already gave affordability/validity feedback before this point.
      console.warn('buy mode confirm failed:', result.reason);
    }
  };
  hud.onGhostConfirm = confirmGhost;
  hud.onGhostCancel = () => {
    const wasMoving = buyMode.selection?.kind === 'moving';
    buyMode.cancel();
    hud.hideGhostControls();
    if (wasMoving) showSelection();
  };
  hud.onSelectionMove = () => {
    buyMode.beginMoveSelected();
    hud.hideSelectionChips();
    hud.showGhostControls();
  };
  hud.onSelectionRotate = () => {
    if (buyMode.rotateSelectedInPlace()) { buyModeChangedSomething = true; layoutChanged('moved'); }
    showSelection();
  };
  hud.onSelectionSell = () => {
    const refund = buyMode.sellSelected();
    if (refund !== null) {
      buyModeChangedSomething = true;
      quests.funds += refund;
      hud.setFunds(quests.funds, currencyName());
      layoutChanged('removed');
      refreshBuyCatalog();
    }
    hud.hideSelectionChips();
  };
  hud.onSelectionCancel = () => {
    buyMode.deselect();
    hud.hideSelectionChips();
  };

  // --- Buy-mode smartphone drag gestures (2026-07-25 "tap and slide" request) -----------------
  // Two drag sources feed the SAME follow/release pipeline: (a) catalog cards (ui.ts fires the
  // onBuyItemDrag* callbacks once a finger slides up off the bar) and (b) the canvas itself
  // (buydrag.ts's BuyModeDrag claims pointers that land on a placed object or the active ghost).
  // Release = place: valid drops confirm through the same confirmGhost as the ✓ button; invalid
  // drops leave the ghost up (red) with the manual controls so the player can nudge or cancel.

  /** routes the finger's screen point into the ghost — surfaces first, then ground, exactly
   *  like handleBuyModeTap's ghost branch */
  const dragGhostTo = (clientX: number, clientY: number) => {
    if (!buyMode.selection || buyMode.selection.kind === 'selected') return;
    const hit = deps.tapInput().resolveAt(clientX, clientY);
    if (hit.surface && hit.ground && buyMode.moveGhostToSurface(hit.surface, hit.ground.x, hit.ground.z)) return;
    if (hit.ground) buyMode.moveGhostTo(hit.ground.x, hit.ground.z);
  };

  const finishBuyDragRelease = (confirmIfValid: boolean) => {
    const sel = buyMode.selection;
    if (!sel || sel.kind === 'selected') return;
    if (confirmIfValid && sel.valid) { confirmGhost(); return; }
    // Invalid spot (or the browser cancelled the gesture): keep the ghost where the finger
    // left it, with the usual tap-adjust/Rotate/Confirm/Cancel controls.
    hud.showGhostControls();
  };

  let catalogDragMoved = false;
  hud.onBuyItemDragStart = (assetId) => {
    const def = rt.asset(assetId);
    if (!def) return;
    catalogDragMoved = false;
    buyMode.startPlacing(def);
    buyMode.setGhostDragActive(true); // hover+bounce from the first instant of the slide
    hud.hideSelectionChips();
    hud.hideGhostControls(); // controls only appear if the drop ends up needing manual help
  };
  hud.onBuyItemDrag = (clientX, clientY) => {
    if (buyMode.selection?.kind !== 'placing') return;
    catalogDragMoved = true;
    dragGhostTo(clientX, clientY);
  };
  hud.onBuyItemDragEnd = () => {
    buyMode.setGhostDragActive(false);
    // released without the ghost ever tracking the world (finger never left the bar area) —
    // treat as an aborted pick, not a purchase at the ghost's default center spawn
    if (!catalogDragMoved) { buyMode.cancel(); return; }
    finishBuyDragRelease(true);
  };
  hud.onBuyItemDragCancel = () => { buyMode.setGhostDragActive(false); buyMode.cancel(); hud.hideGhostControls(); };

  const buyDrag = new BuyModeDrag(deps.canvas, {
    isActive: () => buyMode.active && !deps.isBlocked(),
    resolve: (clientX, clientY) => {
      const hit = deps.tapInput().resolveAt(clientX, clientY);
      return { ground: hit.ground ? { x: hit.ground.x, z: hit.ground.z } : null, object: hit.object };
    },
    ghostFootprint: () => {
      const sel = buyMode.selection;
      if (!sel || sel.kind === 'selected') return null;
      return { pos: sel.pos, rotDeg: sel.rotDeg, footprint: sel.def.footprint };
    },
    canGrabObject: (obj) => {
      const inst = buyMode.instanceForObject(obj);
      if (!inst) return false;
      const def = rt.asset(inst.asset);
      return !!def && isSelectableForSell(def);
    },
    beginObjectMove: (obj) => {
      const inst = buyMode.instanceForObject(obj);
      if (!inst || !buyMode.select(inst)) return false;
      hud.hideSelectionChips();
      hud.hideGhostControls();
      buyMode.beginMoveSelected();
      return buyMode.selection?.kind === 'moving';
    },
    dragTo: dragGhostTo,
    setDragging: (active) => buyMode.setGhostDragActive(active),
    drop: () => finishBuyDragRelease(true),
    abort: () => finishBuyDragRelease(false),
  });
  // Camera: a pointer that grabs furniture (or any pointer while a furniture drag is live)
  // must never also pan/rotate the camera. Right-button stays camera rotate even in buy mode.
  deps.camera.acceptPointer = (e) => e.button !== 0 || (!buyDrag.engaged && !buyDrag.wouldClaim(e.clientX, e.clientY));

  // --- Buy/Sell mode tap handling (§7.6, revised 2026-07-25 for smartphone tap-and-slide): a
  // tap while `buyMode.active` never reaches the normal gameplay routing below (tap-to-go / open
  // an action menu). While a ghost is up it repositions the ghost (fallback to the live
  // drag-follow in buydrag.ts). Otherwise, ONE TAP on a placed object now pivots it 90° in
  // place (the designer's "just one tap allows you to pivot it" rule) — selection chips still
  // open alongside so Sell/Move/Close stay reachable; moving is primarily drag-and-release.
  const handleBuyModeTap = (hit: TapResult) => {
    if (buyMode.selection && buyMode.selection.kind !== 'selected') {
      if (hit.surface && hit.ground && buyMode.moveGhostToSurface(hit.surface, hit.ground.x, hit.ground.z)) return;
      if (hit.ground) buyMode.moveGhostTo(hit.ground.x, hit.ground.z);
      return;
    }
    if (hit.object) {
      const inst = buyMode.instanceForObject(hit.object);
      if (inst && buyMode.select(inst) && buyMode.selection?.kind === 'selected') {
        // Pivot in place; rotateSelectedInPlace safely no-ops when the turn would collide
        // (and for wall-mounted assets, whose rotation is dictated by their wall).
        if (buyMode.rotateSelectedInPlace()) { buyModeChangedSomething = true; layoutChanged('moved'); }
        showSelection();
        return;
      }
    }
    buyMode.deselect();
    hud.hideSelectionChips();
  };

  return { handleTap: handleBuyModeTap, refreshCatalog: refreshBuyCatalog };
}
