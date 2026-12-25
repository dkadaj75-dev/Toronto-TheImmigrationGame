// ui.ts — HTML/CSS HUD (roadmap §4: UI lives in HTML, not in-canvas).
// Self-contained: builds its own DOM and injects its own styles, so index.html
// needs no changes. Portrait-first, collapsible panels for small screens.
// Bar colors/names come from stats.json; action names from interactions.json.

import type { ActionDef, AssetDef, HappinessData } from './data';
import { menuEntries, type ActionMenuConfig, type ActionMenuEntry } from './actionmenu';
import { publicUrl } from './urls';
import { PhoneView, type PhoneHost, type PhoneTab, type PhoneViewData } from './phoneview';
import { Overlays } from './overlays';
import { HUD_CSS } from './uistyles';
import type { SimStats } from './stats';
import { relativeAge, type ResolvedNotification } from './notifications';
import { happinessStateDisplay, happinessStateFor } from './happiness';
import { actionCost, canAffordActionCost } from './actioncost';

export type { PhoneTab } from './phoneview';

export interface QuestLogEntry {
  name: string; description: string;
  /** How to do it, in plain words. */
  hint?: string;
  main?: boolean;
  /** 0..1 toward completion; hidden at 0 and 1. */
  progress?: number;
}

export interface ScreenPoint { x: number; y: number }
export interface ScreenInsets { top: number; right: number; bottom: number; left: number }
export interface ContextMenuItemLayout extends ScreenPoint { width: number; height: number }
export interface ContextMenuLayout {
  mode: 'radial' | 'list';
  center: ScreenPoint;
  title: ContextMenuItemLayout;
  items: ContextMenuItemLayout[];
}
export interface ActionMenuOptions {
  funds?: number;
  currencyName?: string;
  /** Where the tap was; absent = centre of the screen. */
  screen?: ScreenPoint;
  disabledReason?: (action: ActionDef) => string | null;
  /** Second line under the name, e.g. "Friend · 34". */
  detail?: string;
  /** Splits long menus into rings ("Funny…"). */
  menu?: ActionMenuConfig;
}
export interface ContextMenuStyle {
  marginPx?: number;
  buttonWidthPx?: number;
  buttonHeightPx?: number;
  centerRadiusPx?: number;
  titleHeightPx?: number;
}

const MENU_EDGE_GAP = 8;
const MENU_BUTTON_HEIGHT = 48;

/** ITEM 4: needs are a 0-100 scale (NeedDef carries no per-need max, unlike SkillDef.max), so the
 *  in-bar readout denominator for every need is 100 (e.g. "54/100"). */
export const NEED_MAX = 100;

/** Evenly spaced radial angles, starting straight up and going clockwise. */
function radialAngles(itemCount: number): number[] {
  const angles: number[] = [];
  for (let i = 0; i < itemCount; i++) angles.push(-Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, itemCount));
  return angles;
}

/**
 * New.txt (2026-07-20): with adaptive button widths, a fixed radius let neighbouring bubbles
 * overlap. Two axis-aligned rects only clear each other when their centre delta exceeds the
 * combined half-size on AT LEAST ONE axis, and every delta here scales linearly with the radius —
 * so the smallest non-overlapping radius is solvable in closed form instead of guessed.
 *
 * For each adjacent pair (and for each button against the centre title bubble) the needed radius is
 * `min(widthNeed / |Δcos|, heightNeed / |Δsin|)` — the cheaper of "separate horizontally" or
 * "separate vertically" — and the answer is the largest such need across all pairs. Returns 0 when
 * a single item makes the question moot.
 */
export function minRadialRadius(itemCount: number, buttonWidth: number, buttonHeight: number, gap = MENU_EDGE_GAP): number {
  if (itemCount <= 1) return 0; // nothing to collide with
  const angles = radialAngles(itemCount);
  const need = { x: buttonWidth + gap, y: buttonHeight + gap };
  let required = 0;
  // EVERY pair, not just neighbours: with four items the two OPPOSITE bubbles sit at the same y,
  // so wide buttons collide across the ring even though their neighbours clear fine.
  for (let i = 0; i < itemCount; i++) {
    for (let j = i + 1; j < itemCount; j++) {
      const a = angles[i], b = angles[j];
      const ux = Math.abs(Math.cos(b) - Math.cos(a));
      const uy = Math.abs(Math.sin(b) - Math.sin(a));
      // Radius at which this pair clears on at least one axis (the cheaper option wins).
      const byX = ux > 1e-6 ? need.x / ux : Infinity;
      const byY = uy > 1e-6 ? need.y / uy : Infinity;
      const best = Math.min(byX, byY);
      if (Number.isFinite(best)) required = Math.max(required, best);
    }
  }
  return required;
}

/** Pure screen-space layout for B6-11's contextual action bubbles. */
export function layoutContextMenu(
  point: ScreenPoint,
  itemCount: number,
  viewport: { width: number; height: number },
  insets: Partial<ScreenInsets> = {},
  style: ContextMenuStyle = {},
): ContextMenuLayout {
  const safe: ScreenInsets = {
    top: Math.max(0, insets.top ?? 0), right: Math.max(0, insets.right ?? 0),
    bottom: Math.max(0, insets.bottom ?? 0), left: Math.max(0, insets.left ?? 0),
  };
  const minX = safe.left + MENU_EDGE_GAP;
  const maxX = Math.max(minX, viewport.width - safe.right - MENU_EDGE_GAP);
  const minY = safe.top + MENU_EDGE_GAP;
  const maxY = Math.max(minY, viewport.height - safe.bottom - MENU_EDGE_GAP);
  const usableWidth = Math.max(1, maxX - minX);
  const usableHeight = Math.max(1, maxY - minY);
  const margin = Math.max(0, Number.isFinite(style.marginPx) ? style.marginPx! : 0);
  const buttonHeight = Math.min(Math.max(1, style.buttonHeightPx ?? MENU_BUTTON_HEIGHT), Math.max(1, usableHeight - margin * 2));
  // New.txt (2026-07-20): decide the mode from whether the ring can actually hold these buttons
  // without them overlapping each other, not from the item count alone — an adaptive-width button
  // (long action name) can need more ring than the screen has, and stacking is better than overlap.
  const radialButtonWidth = Math.min(Math.max(1, style.buttonWidthPx ?? 116), Math.max(1, usableWidth - margin * 2));
  const maxRadius = Math.max(52, Math.min(usableWidth - radialButtonWidth - margin * 2, usableHeight - buttonHeight - margin * 2) / 2);
  const neededRadius = minRadialRadius(itemCount, radialButtonWidth + margin * 2, buttonHeight + margin * 2);
  const mode: 'radial' | 'list' = itemCount <= 5 && neededRadius <= maxRadius ? 'radial' : 'list';
  // The list fallback keeps its tidy 160px minimum but must still honour a wider adaptive button,
  // otherwise a long action name overflows again the moment the ring gives up.
  const buttonWidth = mode === 'radial'
    ? radialButtonWidth
    : Math.min(Math.max(160, radialButtonWidth), Math.max(1, usableWidth - margin * 2));
  const titleWidth = Math.min(120, usableWidth);
  const titleHeight = Math.min(style.titleHeightPx ?? 34, usableHeight);
  const desired: ScreenPoint[] = [];

  if (mode === 'radial') {
    const requestedRadius = Math.max(0, style.centerRadiusPx ?? 106);
    // Grow past the authored radius when the buttons demand it; never exceed what fits on screen.
    const radius = Math.min(Math.max(requestedRadius, neededRadius), maxRadius);
    for (let i = 0; i < itemCount; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, itemCount);
      desired.push({ x: point.x + Math.cos(angle) * radius, y: point.y + Math.sin(angle) * radius });
    }
  } else {
    const gap = itemCount <= 1 ? 0 : Math.min(54, Math.max(0, (usableHeight - buttonHeight) / (itemCount - 1)));
    const side = point.x < viewport.width / 2 ? 1 : -1;
    // Clear the central asset-title bubble before adding the slight outward arc.
    const baseX = point.x + side * (buttonWidth / 2 + titleWidth / 2 + 12);
    const startY = point.y - gap * (itemCount - 1) / 2;
    for (let i = 0; i < itemCount; i++) {
      const t = itemCount <= 1 ? 0 : i / (itemCount - 1);
      desired.push({ x: baseX + side * Math.sin(Math.PI * t) * 14, y: startY + i * gap });
    }
  }

  const halfW = buttonWidth / 2 + margin;
  const halfH = buttonHeight / 2 + margin;
  const boundsPoints = [...desired, point];
  let left = Math.min(...boundsPoints.map((p, i) => p.x - (i < desired.length ? halfW : titleWidth / 2)));
  let right = Math.max(...boundsPoints.map((p, i) => p.x + (i < desired.length ? halfW : titleWidth / 2)));
  let top = Math.min(...boundsPoints.map((p, i) => p.y - (i < desired.length ? halfH : titleHeight / 2)));
  let bottom = Math.max(...boundsPoints.map((p, i) => p.y + (i < desired.length ? halfH : titleHeight / 2)));
  const shiftAxis = (lo: number, hi: number, safeLo: number, safeHi: number) =>
    lo < safeLo ? safeLo - lo : hi > safeHi ? safeHi - hi : 0;
  const dx = shiftAxis(left, right, minX, maxX);
  const dy = shiftAxis(top, bottom, minY, maxY);
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  const center = {
    x: clamp(point.x + dx, minX + titleWidth / 2, maxX - titleWidth / 2),
    y: clamp(point.y + dy, minY + titleHeight / 2, maxY - titleHeight / 2),
  };
  const items = desired.map((p) => ({
    x: clamp(p.x + dx, minX + halfW, maxX - halfW),
    y: clamp(p.y + dy, minY + halfH, maxY - halfH),
    width: buttonWidth, height: buttonHeight,
  }));
  // On a phone the buttons left and right of it leave no room for the name: it moves out of the ring.
  const covered = (y: number) => items.some((item) => Math.abs(item.x - center.x) < halfW + titleWidth / 2 && Math.abs(item.y - y) < halfH + titleHeight / 2);
  const clear = halfH + titleHeight / 2 + 4;
  const titleY = [center.y, Math.min(...items.map((item) => item.y)) - clear, Math.max(...items.map((item) => item.y)) + clear]
    .find((y) => !covered(y) && y >= minY + titleHeight / 2 && y <= maxY - titleHeight / 2) ?? center.y;
  return { mode, center, title: { x: center.x, y: titleY, width: titleWidth, height: titleHeight }, items };
}

function readSafeAreaInsets(): ScreenInsets {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const result = { top: parseFloat(style.paddingTop) || 0, right: parseFloat(style.paddingRight) || 0, bottom: parseFloat(style.paddingBottom) || 0, left: parseFloat(style.paddingLeft) || 0 };
  probe.remove();
  return result;
}

export function formatRelativeAge(minutes: number): string {
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? '' : 's'} ago`;
}


/** How long news stays on the phone's screen. */
const PHONE_BANNER_MS = 4500;

export class Hud implements PhoneHost {
  /** Shared 2D context for measuring action-menu labels (adaptive button width). */
  static menuMeasureCtx: CanvasRenderingContext2D | null | undefined;
  private needsPanel: HTMLElement;
  private skillsPanel: HTMLElement;
  private menu: HTMLElement;
  private chip: HTMLElement;
  private chipLabel: HTMLElement;
  private workChip: HTMLElement;
  private questPanel: HTMLElement;
  private questBody: HTMLElement;
  /** Quests whose story is unfolded; survives the hourly rebuild of the log. */
  private openQuests = new Set<string>();
  private goalChip: HTMLButtonElement;
  private notificationStack: HTMLElement;
  private notificationModal: HTMLElement;
  /** Ids already shown in the stack — used to play the entrance animation only once per card. */
  private renderedNotificationIds = new Set<string>();
  private systemMenuOverlay: HTMLElement;
  private systemMenuPanel: HTMLElement;
  private fullscreenButton!: HTMLButtonElement;
  private feedbackRoot: HTMLElement;
  private feedbackItems: { el: HTMLElement; elapsed: number }[] = [];
  private fills = new Map<string, HTMLElement>();
  private barValues = new Map<string, HTMLElement>(); // ITEM 4: in-bar "value/max" text elements
  private emptySkills: HTMLElement | null = null;
  private happinessState: HTMLElement;
  private happinessIcon: HTMLImageElement;
  private happinessLabel: HTMLElement;

  // --- Visa chip + game over (§7.20 B3-6) ---
  private visaChip: HTMLElement;
  /** Confirm, dilemma, transit, repo notice, ending. */
  readonly overlays: Overlays;

  // --- Smartphone/jobs/visas (§7.20 V2) ---
  private phoneOverlay: HTMLElement;
  private phoneBanner: HTMLElement;
  private phoneOpenedAt = 0;
  private phoneButton: HTMLButtonElement;
  private phoneIcon: HTMLImageElement;
  private phoneBadge: HTMLElement;
  private phoneView: PhoneView;
  private phoneStatus: HTMLElement;
  private phoneContext: HTMLElement;

  // --- Buy/Sell mode (§7.6) ---
  private fundsChip: HTMLElement;
  private buyButton: HTMLElement;
  private wallCutButton: HTMLButtonElement;
  private buyBar: HTMLElement;
  private buyInnerEl: HTMLElement;
  private buyFundsEl: HTMLElement;
  private buySearchEl: HTMLInputElement;
  private buyTabsEl: HTMLElement;
  private buyCardsEl: HTMLElement;
  private ghostControls: HTMLElement;
  private selectionChips: HTMLElement;
  private selNameEl: HTMLElement;
  private selSellPriceEl: HTMLElement;

  /** fires when the player taps the Buy button (game HUD, not the tool) */
  onBuyOpen: (() => void) | null = null;
  /** fires when the player toggles the in-page Sims-style wall cut */
  onWallCutToggle: (() => void) | null = null;
  /** fires when the player exits buy mode (the bar's own Exit button) */
  onBuyClose: (() => void) | null = null;
  onBuyCategoryPick: ((category: string) => void) | null = null;
  onBuySearch: ((query: string) => void) | null = null;
  onBuyItemPick: ((assetId: string) => void) | null = null;
  /** Tap-and-slide from the catalog (2026-07-25): finger crossed the bar's top edge with a card
   *  under it — main.ts starts the placement ghost. Followed by onBuyItemDrag per move (client
   *  px, only while over the world), then exactly one of DragEnd (released over the world) or
   *  DragCancel (released back over the bar = classic drag-back-to-cancel, or browser cancel). */
  onBuyItemDragStart: ((assetId: string) => void) | null = null;
  onBuyItemDrag: ((clientX: number, clientY: number) => void) | null = null;
  onBuyItemDragEnd: (() => void) | null = null;
  onBuyItemDragCancel: (() => void) | null = null;
  onGhostRotate: (() => void) | null = null;
  onGhostSnapToggle: (() => void) | null = null;
  onGhostConfirm: (() => void) | null = null;
  onGhostCancel: (() => void) | null = null;
  onSelectionMove: (() => void) | null = null;
  onSelectionRotate: (() => void) | null = null;
  onSelectionSell: (() => void) | null = null;
  onSelectionCancel: (() => void) | null = null;

  onPhoneClose: (() => void) | null = null;
  onPhoneOpen: (() => void) | null = null;
  onPhoneTabPick: ((tab: PhoneTab) => void) | null = null;
  onPhoneSearchJobs: (() => void) | null = null;
  onPhoneJobApply: ((jobId: string) => void) | null = null;
  onPhoneVisaApply: ((statusId: string) => void) | null = null;
  onPhoneBillPay: ((key: string) => void) | null = null;
  onPhoneBillsPayAll: (() => void) | null = null;
  onPhoneContactInvite: ((npcId: string) => void) | null = null;
  onPhoneContactAction: ((npcId: string, channel: 'text' | 'call') => void) | null = null;
  onPhoneContactCancel: (() => void) | null = null;
  /** SOCIAL S6: "Visit" button — walk to their place, gated by ContactView.visitEnabled. */
  onPhoneContactVisit: ((npcId: string) => void) | null = null;
  /** ROADMAP_APT R3 hook seam: fired when the Kijiji "Rent" button is activated. R4 wires the
   *  real rent → move-in flow here (the button is enabled per RentalCardView.rentEnabled). */
  onPhoneRentRequested: ((mapId: string) => void) | null = null;
  /** ROADMAP_APT R4: fired by the pending-move card's Cancel control. Cancellation applies
   *  NOTHING beyond clearing the pending move (side_effect_rule — see game/rental.ts). */
  onPhoneMoveCancelRequested: ((mapId: string) => void) | null = null;
  onPhoneTravel: ((mapId: string | null) => void) | null = null;
  onPhoneSaveRequested: ((slotId: string, name: string) => void) | null = null;
  onPhoneLoadRequested: ((slotId: string) => void) | null = null;
  onPhoneDeleteSaveRequested: ((slotId: string) => void) | null = null;
  onPhoneRenameSaveRequested: ((slotId: string, name: string) => void) | null = null;
  onPhoneExportSaveRequested: ((slotId: string) => void) | null = null;
  onPhoneImportSaveRequested: ((slotId: string, jsonText: string) => void) | null = null;
  onNotificationDismiss: ((id: string) => void) | null = null;
  onNotificationAcknowledge: (() => void) | null = null;
  onNotificationAction: ((notification: ResolvedNotification) => void) | null = null;
  /** §7.77: HUD full-screen button (next to the system gear). main.ts owns the actual
   *  Fullscreen API calls and keeps the pressed/hidden state synced via setFullscreenState. */
  onFullscreenToggle: (() => void) | null = null;
  onSystemMenuOpen: (() => void) | null = null;
  onSystemMenuResume: (() => void) | null = null;
  onSystemMenuSave: (() => void) | null = null;
  onSystemMenuOptions: (() => void) | null = null;
  onSystemMenuQuit: (() => void) | null = null;

  onCancelAction: (() => void) | null = null;
  /** fires whenever the action menu closes (pick, cancel, or tap-away) */
  onMenuHidden: (() => void) | null = null;
  onActionSelected: (() => void) | null = null;

  /** Simulation speed multiplier: 0 (paused), 1, 2, or 3. */
  speed = 1;
  private lastRunningSpeed = 1;
  private workSpeedLocked = false;
  private interruptionPaused = false;
  private timeBar!: HTMLElement;
  private clockEl!: HTMLElement;

  constructor(private stats: SimStats) {
    const style = document.createElement('style');
    style.textContent = HUD_CSS;
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.id = 'hud';
    root.innerHTML = `
      <div class="hud-panel" id="needs-panel"><h3>Needs</h3><div class="happiness-state" hidden><img alt="" hidden /><span hidden></span></div><div class="bars"></div></div>
      <div class="hud-panel" id="skills-panel"><h3>Skills</h3><div class="bars"></div></div>
      <div class="hud-panel" id="quest-panel"><h3>Quests</h3><div class="bars" id="quest-body"></div></div>
      <button id="goal-chip" type="button" aria-expanded="false" hidden><strong></strong><span></span></button>
      <div id="time-bar">
        <button data-speed="0" title="Pause (space)">⏸</button>
        <span class="clock">--:--</span>
        <button data-speed="1" class="active" title="Normal (1)">1×</button>
        <button data-speed="2" title="Fast (2)">2×</button>
        <button data-speed="3" title="Ultra (3)">3×</button>
      </div>
      <div id="action-menu"></div>
      <div id="activity-chip"><span id="activity-label"></span><button>Stop</button></div>
      <div id="work-chip">At work</div>
      <div id="notification-stack" aria-live="polite"></div>
      <div id="notification-modal" aria-live="assertive"></div>
      <div id="floating-feedback"></div>
      <div id="visa-chip"></div>
      <div id="funds-chip"></div>
      <button id="buy-button">🛒 Buy</button>
      <button id="wall-cut-button" aria-pressed="false" title="Cut walls down">⌂ Cut</button>
      <button id="phone-button" aria-label="Open smartphone" title="Smartphone"><img alt="" /><span class="phone-badge" aria-label="0 unpaid bills"></span></button>
      <button id="fullscreen-button" aria-label="Toggle full screen" aria-pressed="false" title="Full screen" hidden>⛶</button>
      <button id="system-menu-button" aria-label="Open system menu" title="Menu">⚙</button>
      <div id="system-menu-overlay" role="dialog" aria-modal="true" aria-label="System menu">
        <div class="system-menu-panel"></div>
      </div>
      <div id="phone-overlay">
        <div class="phone-shell" role="dialog" aria-modal="true" aria-label="Phone">
          <div class="phone-banner" aria-hidden="true" hidden></div>
          <div class="phone-status-bar">
            <span class="phone-status">00:00</span>
            <button class="phone-close" aria-label="Close phone">×</button>
          </div>
          <div class="phone-header">
            <span class="phone-title">maplePhone</span>
            <span class="phone-context"></span>
          </div>
          <div id="phone-body"></div>
          <div class="phone-tabs">
            <button data-phone-tab="jobs" class="active">Jobs</button>
            <button data-phone-tab="visas">Visas</button>
            <button data-phone-tab="travel">Transit</button>
            <button data-phone-tab="contacts">Contacts</button>
            <button data-phone-tab="goals">Dream</button>
            <button data-phone-tab="bills">Bills</button>
            <button data-phone-tab="credit">Credit</button>
            <button data-phone-tab="rentals">Rentals</button>
            <button data-phone-tab="save">Save</button>
          </div>
          <div class="phone-home-indicator" aria-hidden="true"></div>
        </div>
      </div>
      <div id="buy-bar">
        <div class="buy-inner">
          <div class="buy-header">
            <span id="buy-funds"></span>
            <span class="grow"></span>
            <input id="buy-search" type="search" placeholder="Search…" />
            <button id="buy-exit">✕ Exit</button>
          </div>
          <div class="buy-tabs" id="buy-tabs"></div>
          <div class="buy-cards" id="buy-cards"></div>
        </div>
      </div>
      <div id="buy-ghost-controls">
        <button data-gc="snap" class="active" aria-pressed="true" title="Snap to walls and nearby furniture">⌗ Snap</button>
        <button data-gc="rotate">⟳ Rotate</button>
        <button data-gc="confirm" class="gc-confirm">✓ Confirm</button>
        <button data-gc="cancel" class="gc-cancel">✗ Cancel</button>
      </div>
      <div id="buy-selection-chips">
        <span class="sel-name" id="buy-sel-name"></span>
        <button data-sc="move">Move</button>
        <button data-sc="rotate">Rotate</button>
        <button data-sc="sell" class="sc-sell">Sell <span id="buy-sell-price"></span></button>
        <button data-sc="cancel" class="sc-cancel">Close</button>
      </div>`;
    document.body.appendChild(root);

    this.needsPanel = root.querySelector('#needs-panel')!;
    this.happinessState = root.querySelector('.happiness-state')!;
    this.happinessIcon = root.querySelector('.happiness-state img')!;
    this.happinessLabel = root.querySelector('.happiness-state span')!;
    this.skillsPanel = root.querySelector('#skills-panel')!;
    this.menu = root.querySelector('#action-menu')!;
    this.chip = root.querySelector('#activity-chip')!;
    this.chipLabel = root.querySelector('#activity-label')!;
    this.workChip = root.querySelector('#work-chip')!;
    this.questPanel = root.querySelector('#quest-panel')!;
    this.questBody = root.querySelector('#quest-body')!;
    this.goalChip = root.querySelector('#goal-chip')!;
    this.goalChip.addEventListener('click', () => this.goalChip.setAttribute('aria-expanded', String(this.goalChip.classList.toggle('open'))));
    this.notificationStack = root.querySelector('#notification-stack')!;
    this.notificationModal = root.querySelector('#notification-modal')!;
    this.systemMenuOverlay = root.querySelector('#system-menu-overlay')!;
    this.systemMenuPanel = root.querySelector('.system-menu-panel')!;
    this.feedbackRoot = root.querySelector('#floating-feedback')!;
    this.chip.querySelector('button')!.addEventListener('click', () => this.onCancelAction?.());
    root.querySelector('#system-menu-button')!.addEventListener('click', () => this.onSystemMenuOpen?.());
    this.fullscreenButton = root.querySelector('#fullscreen-button')!;
    this.fullscreenButton.addEventListener('click', () => this.onFullscreenToggle?.());

    // --- Visa status + full-screen cards ---
    this.visaChip = root.querySelector('#visa-chip')!;
    this.overlays = new Overlays(root);

    // --- Smartphone/jobs/visas wiring (§7.20 V2) ---
    this.phoneOverlay = root.querySelector('#phone-overlay')!;
    this.phoneBanner = root.querySelector('.phone-banner')!;
    this.phoneButton = root.querySelector('#phone-button')!;
    this.phoneIcon = this.phoneButton.querySelector('img')!;
    this.phoneBadge = this.phoneButton.querySelector('.phone-badge')!;
    this.phoneStatus = root.querySelector('.phone-status')!;
    this.phoneContext = root.querySelector('.phone-context')!;
    const phoneTabs = root.querySelectorAll<HTMLButtonElement>('[data-phone-tab]');
    this.phoneView = new PhoneView(this, root.querySelector('#phone-body')!, phoneTabs);
    this.phoneButton.addEventListener('click', () => this.onPhoneOpen?.());
    this.setPhoneIcon('/icons/Smartphone.png');
    root.querySelector('.phone-close')!.addEventListener('click', () => {
      this.closePhone();
    });
    phoneTabs.forEach((button) => button.addEventListener('click', () => {
      const tab = button.dataset.phoneTab as PhoneTab;
      this.onPhoneTabPick?.(tab);
    }));

    // --- Buy/Sell mode wiring (§7.6) ---
    this.fundsChip = root.querySelector('#funds-chip')!;
    this.buyButton = root.querySelector('#buy-button')!;
    this.wallCutButton = root.querySelector('#wall-cut-button')!;
    this.buyBar = root.querySelector('#buy-bar')!;
    this.buyInnerEl = root.querySelector('#buy-bar .buy-inner')!;
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => root.style.setProperty('--buy-bar-height', `${this.buyBar.offsetHeight}px`)).observe(this.buyBar);
    this.buyFundsEl = root.querySelector('#buy-funds')!;
    this.buySearchEl = root.querySelector('#buy-search')!;
    this.buyTabsEl = root.querySelector('#buy-tabs')!;
    this.buyCardsEl = root.querySelector('#buy-cards')!;
    this.ghostControls = root.querySelector('#buy-ghost-controls')!;
    this.selectionChips = root.querySelector('#buy-selection-chips')!;
    this.selNameEl = root.querySelector('#buy-sel-name')!;
    this.selSellPriceEl = root.querySelector('#buy-sell-price')!;

    this.buyButton.addEventListener('click', () => this.onBuyOpen?.());
    this.wallCutButton.addEventListener('click', () => this.onWallCutToggle?.());
    root.querySelector('#buy-exit')!.addEventListener('click', () => this.onBuyClose?.());
    this.buySearchEl.addEventListener('input', () => this.onBuySearch?.(this.buySearchEl.value));
    root.querySelector('[data-gc="rotate"]')!.addEventListener('click', () => this.onGhostRotate?.());
    root.querySelector('[data-gc="snap"]')!.addEventListener('click', () => this.onGhostSnapToggle?.());
    root.querySelector('[data-gc="confirm"]')!.addEventListener('click', () => this.onGhostConfirm?.());
    root.querySelector('[data-gc="cancel"]')!.addEventListener('click', () => this.onGhostCancel?.());
    root.querySelector('[data-sc="move"]')!.addEventListener('click', () => this.onSelectionMove?.());
    root.querySelector('[data-sc="rotate"]')!.addEventListener('click', () => this.onSelectionRotate?.());
    root.querySelector('[data-sc="sell"]')!.addEventListener('click', () => this.onSelectionSell?.());
    root.querySelector('[data-sc="cancel"]')!.addEventListener('click', () => this.onSelectionCancel?.());

    // --- time controls ---
    this.timeBar = root.querySelector('#time-bar')!;
    this.clockEl = this.timeBar.querySelector('.clock')!;
    this.timeBar.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => this.setSpeed(Number(b.dataset.speed))),
    );
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape' && (window.matchMedia?.('(pointer: fine)').matches ?? true)) {
        e.preventDefault();
        if (this.systemMenuOverlay.classList.contains('open')) this.onSystemMenuResume?.();
        else this.onSystemMenuOpen?.();
      } else if (e.code === 'Space') { e.preventDefault(); this.togglePause(); }
      else if (e.key === '1' || e.key === '2' || e.key === '3') this.setSpeed(Number(e.key));
    });

    for (const panel of [this.needsPanel, this.skillsPanel, this.questPanel]) {
      panel.querySelector('h3')!.addEventListener('click', () => panel.classList.toggle('collapsed'));
    }
    // Narrow portrait phones (~375-414px): both side panels start collapsed to save
    // horizontal space so the top-center time-bar (and quest toasts below it) don't collide
    // with them (PROJECT_CONTEXT.md §8 mobile-polish audit) — tap either header to expand.
    if (window.innerWidth < 500) {
      this.skillsPanel.classList.add('collapsed');
      this.needsPanel.classList.add('collapsed');
    }

    this.rebuildBars();
  }

  /** (Re)build bar rows from the stat definitions — called at start and on data hot-reload. */
  rebuildBars() {
    this.fills.clear();
    this.barValues.clear();
    const build = (panel: HTMLElement, rows: { id: string; name: string; color: string }[], prefix: string) => {
      const bars = panel.querySelector('.bars')!;
      bars.innerHTML = '';
      for (const row of rows) {
        const el = document.createElement('div');
        el.className = 'bar-row';
        // ITEM 4: a .bar-value span rides inside the track (over the fill) showing the live level.
        el.innerHTML = `<label>${row.name}</label><div class="bar-track"><div class="bar-fill" style="background:${row.color}"></div><span class="bar-value"></span></div>`;
        bars.appendChild(el);
        this.fills.set(`${prefix}:${row.id}`, el.querySelector('.bar-fill')!);
        this.barValues.set(`${prefix}:${row.id}`, el.querySelector('.bar-value')!);
      }
    };
    build(this.needsPanel, this.stats.needDefs, 'need');
    build(this.skillsPanel, this.stats.skillDefs, 'skill');
    this.emptySkills = textEl('quest-empty', 'You have learned nothing here yet.');
    this.skillsPanel.querySelector('.bars')!.append(this.emptySkills);
    this.refresh();
  }

  /** Update bar widths + in-bar value text from current values. Call once per HUD tick (not per frame). */
  refresh() {
    // Needs are a 0-100 scale (no per-need max in stats.json) → shown as "value/100".
    for (const def of this.stats.needDefs) {
      const fill = this.fills.get(`need:${def.id}`);
      if (!fill) continue;
      const v = this.stats.needs.get(def.id) ?? 0;
      fill.style.width = `${v}%`;
      fill.classList.toggle('low', v < 20);
      showBar(fill, def, v);
      const text = this.barValues.get(`need:${def.id}`);
      if (text) text.textContent = `${Math.round(v)}/${NEED_MAX}`;
    }
    // Skills use each stat's real max from stats.json (e.g. charisma 10, cooking 100) → "value/max".
    let learned = false;
    for (const def of this.stats.skillDefs) {
      const fill = this.fills.get(`skill:${def.id}`);
      if (!fill) continue;
      const max = def.max || 100;
      const v = this.stats.skills.get(def.id) ?? 0;
      fill.style.width = `${(v / max) * 100}%`;
      learned = showBar(fill, def, v) || learned;
      const text = this.barValues.get(`skill:${def.id}`);
      if (text) text.textContent = `${Math.round(v)}/${max}`;
    }
    if (this.emptySkills) this.emptySkills.hidden = learned;
  }

  setHappiness(value: number, data?: Pick<HappinessData, 'states' | 'stateDisplay'>) {
    const safe = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
    const state = happinessStateFor(safe, data?.states);
    const display = happinessStateDisplay(data?.stateDisplay);
    // Accordion headers flagged happinessHeader (theme.json) take over the display; the in-panel
    // row then stays hidden. Toggles are rebuilt by every applyTheme, so query fresh each time.
    const headerToggles = Array.from(document.querySelectorAll<HTMLElement>('.theme-accordion-toggle[data-happiness-header]'));
    for (const toggle of headerToggles) {
      const icon = toggle.querySelector<HTMLImageElement>('.theme-accordion-happiness-icon');
      const label = toggle.querySelector<HTMLElement>('.theme-accordion-happiness-label');
      const showIcon = state !== null && display.icon && !!state.icon;
      const showText = state !== null && display.text;
      if (icon) {
        icon.hidden = !showIcon;
        if (showIcon) icon.src = publicUrl(state!.icon!);
        else icon.removeAttribute('src');
        icon.alt = showIcon && !showText ? state!.label : '';
      }
      if (label) {
        label.hidden = !showText;
        label.textContent = showText ? state!.label : '';
      }
      // Static icon/text are the fallback while no state resolves.
      for (const fallback of Array.from(toggle.querySelectorAll<HTMLElement>('.theme-accordion-static'))) {
        fallback.hidden = state !== null && (showIcon || showText);
      }
      if (state) toggle.dataset.stateId = state.id;
      else delete toggle.dataset.stateId;
    }
    const headerActive = headerToggles.length > 0;
    this.happinessState.hidden = headerActive || state === null;
    if (!state || headerActive) {
      delete this.happinessState.dataset.stateId;
      this.happinessIcon.hidden = true;
      this.happinessLabel.hidden = true;
      this.happinessIcon.removeAttribute('src');
      this.happinessLabel.textContent = '';
      return;
    }
    this.happinessIcon.hidden = !display.icon || !state.icon;
    this.happinessIcon.alt = display.icon && !display.text ? state.label : '';
    if (display.icon && state.icon) this.happinessIcon.src = publicUrl(state.icon);
    else this.happinessIcon.removeAttribute('src');
    this.happinessLabel.hidden = !display.text;
    this.happinessLabel.textContent = display.text ? state.label : '';
    this.happinessState.dataset.stateId = state.id;
  }

  setSpeed(s: number) {
    if (this.workSpeedLocked || this.interruptionPaused) return;
    this.speed = s;
    if (s > 0) this.lastRunningSpeed = s;
    this.timeBar.classList.toggle('paused', s === 0);
    this.timeBar.querySelectorAll('button').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.speed) === s),
    );
  }

  togglePause() { this.setSpeed(this.speed === 0 ? this.lastRunningSpeed : 0); }

  setInterruptionPaused(paused: boolean): void {
    this.interruptionPaused = paused;
    this.timeBar.classList.toggle('interruption-paused', paused);
    this.timeBar.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
      button.disabled = paused;
      button.classList.toggle('active', Number(button.dataset.speed) === (paused ? 0 : this.speed));
    });
  }

  setWallCutMode(mode: 'full' | 'cut' | 'cutaway') {
    const active = mode !== 'full';
    this.wallCutButton.classList.toggle('active', active);
    this.wallCutButton.setAttribute('aria-pressed', String(active));
    this.wallCutButton.dataset.mode = mode;
    this.wallCutButton.textContent = mode === 'full' ? '⌂ Cut' : mode === 'cut' ? '⌂ Cut all' : '⌂ Cut front';
    this.wallCutButton.title = mode === 'full'
      ? 'Cut all walls down'
      : mode === 'cut' ? 'Cut only camera-side walls' : 'Show full walls';
  }

  setWallCutActive(active: boolean) {
    this.setWallCutMode(active ? 'cut' : 'full');
  }

  setClock(hours: number, minutes: number, weekday = '') {
    const text = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    this.clockEl.textContent = text;
    this.phoneStatus.textContent = weekday ? `${weekday} ${text}` : text;
  }

  /** Screen-space contextual menu around a tapped object or person. */
  showActionMenu(target: { name: string }, actions: ActionDef[], onPick: (a: ActionDef) => void, options: ActionMenuOptions = {}) {
    this.drawActionMenu(target.name, options.detail, menuEntries(actions, options.menu), onPick, options);
  }

  private drawActionMenu(name: string, detail: string | undefined, entries: ActionMenuEntry[], onPick: (a: ActionDef) => void, options: ActionMenuOptions, back?: () => void) {
    const { funds = Infinity, currencyName = '$', screen, disabledReason } = options;
    this.chip.classList.add('behind-menu');
    const heading = textEl('am-title', name);
    if (detail) heading.append(textEl('am-detail', detail));
    this.menu.replaceChildren(heading);
    for (const entry of entries) {
      const b = document.createElement('button');
      if ('group' in entry) {
        b.className = 'am-group';
        b.textContent = `${entry.group.name}…`;
        b.addEventListener('click', () => this.drawActionMenu(name, entry.group.name, entry.actions.map((action) => ({ action })), onPick, options,
          () => this.drawActionMenu(name, detail, entries, onPick, options)));
        this.menu.appendChild(b);
        continue;
      }
      const { action } = entry;
      const cost = actionCost(action.cost);
      b.textContent = cost > 0 ? `${action.name} (${currencyName}${cost})` : action.name;
      const reason = disabledReason?.(action) ?? null;
      // A free action is available in debt; only a positive price can be unaffordable.
      b.disabled = !canAffordActionCost(funds, cost) || !!reason;
      if (reason) {
        b.title = reason;
        b.setAttribute('aria-label', `${action.name}. ${reason}`);
        b.dataset.disabledReason = reason;
      }
      b.addEventListener('click', () => { this.onActionSelected?.(); this.hideActionMenu(); onPick(action); });
      this.menu.appendChild(b);
    }
    const cancel = document.createElement('button');
    cancel.className = 'am-cancel';
    cancel.textContent = back ? '‹ Back' : 'Cancel';
    cancel.addEventListener('click', back ?? (() => this.hideActionMenu()));
    this.menu.appendChild(cancel);
    const rootStyle = getComputedStyle(document.documentElement);
    const cssNumber = (name: string, fallback: number) => {
      const value = Number.parseFloat(rootStyle.getPropertyValue(name));
      return Number.isFinite(value) ? value : fallback;
    };
    // Bugstofix (2026-07-19): long action names must widen the buttons instead of overflowing.
    // The menu is display:none while closed, so measure labels with a canvas using the themed
    // font; the themed width stays the MINIMUM and the widest label (plus padding) can grow it,
    // capped so the radial layout still fits a phone screen.
    const themedWidth = cssNumber('--theme-action-menu-width', 116);
    const paddingX = cssNumber('--theme-action-menu-padding-x', 10);
    const fontPx = cssNumber('--theme-action-menu-font-size', 13);
    const fontFamily = rootStyle.getPropertyValue('--theme-action-menu-font-family').trim()
      || rootStyle.getPropertyValue('--theme-font-family').trim() || 'system-ui, sans-serif';
    const measure = Hud.menuMeasureCtx ??= document.createElement('canvas').getContext('2d');
    let neededWidth = themedWidth;
    if (measure) {
      measure.font = `${fontPx}px ${fontFamily}`;
      for (const button of Array.from(this.menu.querySelectorAll('button'))) {
        neededWidth = Math.max(neededWidth, Math.ceil(measure.measureText(button.textContent ?? '').width) + paddingX * 2 + 6);
      }
    }
    const widthCap = Math.max(themedWidth, Math.min(260, Math.floor(window.innerWidth * 0.44)));
    const buttonWidth = Math.min(neededWidth, widthCap);
    const layout = layoutContextMenu(
      screen ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 },
      entries.length + 1,
      { width: window.innerWidth, height: window.innerHeight },
      readSafeAreaInsets(),
      {
        marginPx: cssNumber('--theme-action-menu-margin', 0),
        buttonWidthPx: buttonWidth,
        buttonHeightPx: cssNumber('--theme-action-menu-height', 48),
        centerRadiusPx: cssNumber('--theme-action-menu-center-radius', 106),
        titleHeightPx: detail ? 46 : undefined,
      },
    );
    const title = this.menu.querySelector<HTMLElement>('.am-title')!;
    Object.assign(title.style, {
      left: `${layout.title.x}px`, top: `${layout.title.y}px`,
      width: `${layout.title.width}px`, height: `${layout.title.height}px`,
    });
    this.menu.querySelectorAll<HTMLButtonElement>('button').forEach((button, i) => {
      const item = layout.items[i];
      Object.assign(button.style, {
        left: `${item.x}px`, top: `${item.y}px`, width: `${item.width}px`, height: `${item.height}px`,
      });
    });
    this.menu.dataset.layout = layout.mode;
    this.menu.classList.add('open');
  }

  hideActionMenu() {
    if (this.menu.classList.contains('open')) {
      this.menu.classList.remove('open');
      this.chip.classList.remove('behind-menu');
      this.onMenuHidden?.();
    }
  }

  /** Chip shown while an action runs ("Watching TV · Stop"). An open menu stays open: she may well start
   *  something by herself while the player is still reading it. The chip waits behind it. */
  showActivity(label: string) {
    this.chipLabel.textContent = label;
    this.chip.classList.add('open');
  }

  hideActivity() { this.chip.classList.remove('open'); }

  /** V3 away-state banner + speed-control lock. The selected speed itself is never mutated.
   *  SOCIAL S6 reuses this exact banner/lock for "visiting their place" — same away-state mechanics
   *  as going to work, just a different label (`label` defaults to the original work-only text). */
  setAtWork(active: boolean, label = 'At work') {
    this.workSpeedLocked = active;
    this.workChip.textContent = label;
    this.workChip.classList.toggle('open', active);
    this.timeBar.classList.toggle('work-override', active);
    this.buyButton.classList.toggle('work-hidden', active);
    if (active) {
      this.hideActionMenu();
      this.hideActivity();
    }
  }

  /** Rebuild the quest log: main story first, then side quests, then the last few completed ones. */
  setQuestLog(active: readonly QuestLogEntry[], completed: { name: string }[], completedLimit: number) {
    const rows: HTMLElement[] = [];
    const section = (title: string, entries: readonly QuestLogEntry[]) => {
      if (!entries.length) return;
      rows.push(textEl('quest-section-title', title));
      for (const entry of entries) {
        rows.push(questRow(entry, this.openQuests.has(entry.name), () => {
          if (!this.openQuests.delete(entry.name)) this.openQuests.add(entry.name);
        }));
      }
    };
    section('The plan', active.filter((quest) => quest.main));
    section('Side hustles', active.filter((quest) => !quest.main));
    if (!active.length) rows.push(textEl('quest-empty', 'No active quests'));
    const recent = completed.slice(-completedLimit).reverse();
    if (recent.length) {
      rows.push(textEl('quest-section-title', 'Survived so far'));
      for (const quest of recent) rows.push(textEl('quest-item qname done', `✓ ${quest.name}`));
    }
    this.questBody.replaceChildren(...rows);
    const goal = active.find((quest) => quest.main) ?? active[0];
    this.goalChip.hidden = !goal;
    this.goalChip.querySelector('strong')!.textContent = goal?.name ?? '';
    this.goalChip.querySelector('span')!.textContent = goal ? goal.hint || goal.description : '';
  }

  renderNotifications(stack: readonly ResolvedNotification[], modal: ResolvedNotification | null, nowRealMs = Date.now()): void {
    this.notificationStack.replaceChildren();
    // Cards are rebuilt from scratch on every render (age refresh included), so the entrance
    // animation must only apply to ids never rendered before — otherwise passive cards replay
    // their fade-in each refresh and visibly flicker (Next.txt 2026-07-18).
    const renderedIds = new Set<string>();
    for (const notification of [...stack].reverse()) {
      const isNew = !this.renderedNotificationIds.has(notification.id);
      renderedIds.add(notification.id);
      const card = document.createElement('article');
      card.className = `notification-card${notification.tier === 'passive' ? ' passive' : ''}${isNew ? ' enter' : ''}`;
      card.dataset.notificationId = notification.id;
      if (notification.tier === 'passive' && Number.isFinite(notification.tierConfig.autoExpireSeconds)) {
        const lifetimeMs = Math.max(1, notification.tierConfig.autoExpireSeconds! * 1000);
        const remaining = Math.max(0, 1 - (nowRealMs - notification.createdAtRealMs) / lifetimeMs);
        card.style.opacity = String(0.2 + remaining * 0.62);
      }
      if (notification.icon) {
        const icon = document.createElement('img'); icon.className = 'notification-icon'; icon.src = publicUrl(notification.icon); icon.alt = '';
        card.appendChild(icon);
      } else {
        const spacer = document.createElement('span'); spacer.className = 'notification-icon'; card.appendChild(spacer);
      }
      const copy = document.createElement('div'); copy.className = 'notification-copy';
      const title = document.createElement('div'); title.className = 'notification-title'; title.textContent = notification.title; copy.appendChild(title);
      if (notification.body) { const body = document.createElement('div'); body.className = 'notification-body'; body.textContent = notification.body; copy.appendChild(body); }
      const age = document.createElement('div'); age.className = 'notification-age'; age.textContent = formatRelativeAge(relativeAge(notification, nowRealMs).minutes); copy.appendChild(age);
      card.appendChild(copy);
      if (notification.tier === 'card') {
        const dismiss = document.createElement('button'); dismiss.type = 'button'; dismiss.className = 'notification-dismiss'; dismiss.setAttribute('aria-label', 'Dismiss notification'); dismiss.textContent = '×';
        dismiss.addEventListener('click', () => this.onNotificationDismiss?.(notification.id)); card.appendChild(dismiss);
        if (notification.action) {
          const action = document.createElement('button'); action.type = 'button'; action.className = 'notification-action'; action.textContent = notification.action.label;
          action.addEventListener('click', () => this.onNotificationAction?.(notification)); card.appendChild(action);
        }
      }
      this.notificationStack.appendChild(card);
    }
    this.renderedNotificationIds = renderedIds;
    this.showPhoneBanner(this.isPhoneOpen()
      ? stack.filter(({ createdAtRealMs }) => createdAtRealMs >= this.phoneOpenedAt && nowRealMs - createdAtRealMs < PHONE_BANNER_MS).pop() : undefined);

    this.notificationModal.replaceChildren();
    this.notificationModal.classList.toggle('open', !!modal);
    if (!modal) return;
    const card = document.createElement('section'); card.className = 'notification-modal-card'; card.dataset.notificationId = modal.id;
    if (modal.icon) { const icon = document.createElement('img'); icon.className = 'notification-icon'; icon.src = publicUrl(modal.icon); icon.alt = ''; card.appendChild(icon); }
    const title = document.createElement('div'); title.className = 'notification-title'; title.textContent = modal.title; card.appendChild(title);
    if (modal.body) { const body = document.createElement('div'); body.className = 'notification-body'; body.textContent = modal.body; card.appendChild(body); }
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'notification-ok'; ok.textContent = 'OK'; ok.addEventListener('click', () => this.onNotificationAcknowledge?.());
    card.appendChild(ok); this.notificationModal.appendChild(card); ok.focus();
  }

  private showPhoneBanner(news: ResolvedNotification | undefined): void {
    this.phoneBanner.hidden = !news;
    if (!news || this.phoneBanner.dataset.notificationId === news.id) return;
    this.phoneBanner.dataset.notificationId = news.id;
    const icon = document.createElement('img'); icon.alt = ''; icon.src = publicUrl(news.icon || 'icons/Smartphone.png');
    const text = document.createElement('div'), title = document.createElement('strong');
    title.textContent = news.title;
    text.append(title, news.body ?? '');
    this.phoneBanner.replaceChildren(icon, text);
  }

  openQuestLog(): void { this.questPanel.classList.remove('collapsed'); }

  showSystemMenu(): void {
    this.systemMenuOverlay.classList.add('open');
    this.showSystemMenuEntries();
  }

  hideSystemMenu(): void { this.systemMenuOverlay.classList.remove('open'); }

  showSystemMenuEntries(): void {
    this.systemMenuPanel.replaceChildren();
    const heading = document.createElement('h2'); heading.textContent = 'Menu'; this.systemMenuPanel.appendChild(heading);
    const entries: [string, (() => void) | null][] = [
      ['Resume', this.onSystemMenuResume], ['Save', this.onSystemMenuSave], ['Options', this.onSystemMenuOptions], ['Quit to title', () => this.showQuitConfirm()],
    ];
    for (const [label, run] of entries) { const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.addEventListener('click', () => run?.()); this.systemMenuPanel.appendChild(button); }
  }

  showSystemOptions(render: (root: HTMLElement) => void): void { render(this.systemMenuPanel); }

  /** §7.77: mirror the browser's real fullscreen state onto the HUD button. Unsupported
   *  platforms (iPhone Safari has no element fullscreen) keep the button hidden entirely. */
  setFullscreenState(active: boolean, supported: boolean): void {
    this.fullscreenButton.hidden = !supported;
    this.fullscreenButton.setAttribute('aria-pressed', String(active));
    this.fullscreenButton.title = active ? 'Exit full screen' : 'Full screen';
  }

  private showQuitConfirm(): void {
    this.systemMenuPanel.replaceChildren();
    const wrap = document.createElement('div'); wrap.className = 'system-quit-confirm';
    const text = document.createElement('div'); text.textContent = 'Quit to the title screen? Unsaved progress will be lost.';
    const actions = document.createElement('div'); actions.className = 'system-quit-actions';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel'; cancel.addEventListener('click', () => this.showSystemMenuEntries());
    const quit = document.createElement('button'); quit.type = 'button'; quit.textContent = 'Quit'; quit.addEventListener('click', () => this.onSystemMenuQuit?.());
    actions.append(cancel, quit); wrap.append(text, actions); this.systemMenuPanel.appendChild(wrap); quit.focus();
  }

  isPhoneOpen(): boolean { return this.phoneOverlay.classList.contains('open'); }

  showFloatingFeedback(text: string, kind: 'skill' | 'money-up' | 'money-down'): void {
    const el = document.createElement('div');
    el.className = `floating-feedback-item ${kind}`;
    el.textContent = text;
    this.feedbackRoot.appendChild(el);
    this.feedbackItems.push({ el, elapsed: 0 });
  }

  /** Sim-time animation, anchored each frame to main.ts's projected point for crisp HTML text. */
  updateFloatingFeedback(dt: number, x: number, y: number, durationSeconds: number, risePixels: number): void {
    const duration = Math.max(0.01, durationSeconds);
    for (let i = this.feedbackItems.length - 1; i >= 0; i--) {
      const item = this.feedbackItems[i];
      item.elapsed += Math.max(0, dt);
      const t = Math.min(1, item.elapsed / duration);
      item.el.style.left = `${x}px`;
      item.el.style.top = `${y - risePixels * t - i * 20}px`;
      item.el.style.opacity = String(1 - t);
      if (t >= 1) { item.el.remove(); this.feedbackItems.splice(i, 1); }
    }
  }

  /** Persistent legal-status readout. Grace is terminal-warning red; an expiring status turns
   * amber for its final three days. `daysLeft === null` outside grace means permanent. */
  setVisaChip(statusName: string, daysLeft: number | null, inGrace: boolean, maintained = false) {
    const remaining = daysLeft === null ? null : Math.max(0, Math.ceil(daysLeft));
    const detail = maintained ? 'awaiting decision'
      : inGrace ? `grace${remaining === null ? '' : ` ${remaining}d`}`
      : remaining === null ? 'permanent' : `${remaining}d left`;
    this.visaChip.textContent = `🛂 ${statusName} · ${detail}`;
    this.visaChip.classList.toggle('warn', maintained || (!inGrace && remaining !== null && remaining <= 3));
    this.visaChip.classList.toggle('grace', inGrace && !maintained);
  }

  showConfirm(message: string, confirmLabel: string, onConfirm: () => void): void {
    this.overlays.confirm(message, confirmLabel, onConfirm);
  }

  // ================================================================ Smartphone/jobs/visas (§7.20 V2)

  openPhone() {
    this.hideActionMenu();
    if (!this.isPhoneOpen()) this.phoneOpenedAt = Date.now();
    this.phoneOverlay.classList.add('open');
    this.notificationStack.classList.add('behind-phone');
  }

  closePhone() {
    const wasOpen = this.phoneOverlay.classList.contains('open');
    this.phoneOverlay.classList.remove('open');
    this.notificationStack.classList.remove('behind-phone');
    if (wasOpen) this.onPhoneClose?.();
  }

  setPhoneIcon(path: string) { this.phoneIcon.src = publicUrl(path || '/icons/Smartphone.png'); }

  setPhoneBadge(count: number) {
    const safeCount = Math.max(0, Math.floor(count));
    this.phoneBadge.textContent = safeCount > 99 ? '99+' : String(safeCount);
    this.phoneBadge.setAttribute('aria-label', `${safeCount} unpaid bill${safeCount === 1 ? '' : 's'}`);
    this.phoneBadge.classList.toggle('show', safeCount > 0);
  }

  renderPhone(view: PhoneViewData): void {
    this.phoneContext.textContent = view.currentStatusName;
    this.phoneView.render(view);
  }

  // ================================================================ Buy/Sell mode (§7.6)

  /** Persistent funds readout: always kept current so it's correct the instant buy mode opens
   *  or the small outside-of-buy-mode chip is shown. `currencyName` comes from
   *  tuning.economy.currencyName (design pillar: no hardcoded "§"). */
  setFunds(amount: number, currencyName: string) {
    const text = `${currencyName}${Math.floor(amount).toLocaleString()}`;
    this.fundsChip.textContent = text;
    this.buyFundsEl.textContent = text;
  }

  /** Toggles the whole buy-mode chrome: hides the normal needs/skills panels + any open action
   *  menu/activity chip (§7.6: "normal needs/skills panels hide"), shows/hides the catalog bar and
   *  the persistent funds chip/Buy button (redundant once the bar's own funds readout is up). */
  setBuyModeActive(active: boolean) {
    this.needsPanel.classList.toggle('buy-mode-hidden', active);
    this.skillsPanel.classList.toggle('buy-mode-hidden', active);
    document.getElementById('hud')?.classList.toggle('buy-mode', active);
    this.goalChip.classList.toggle('buy-mode-hidden', active);
    this.fundsChip.classList.toggle('hidden', active);
    this.buyButton.classList.toggle('hidden', active);
    this.wallCutButton.classList.toggle('hidden', active);
    this.phoneButton.classList.toggle('hidden', active);
    this.buyBar.classList.toggle('open', active);
    if (active) {
      this.closePhone();
      this.hideActionMenu();
      this.hideActivity();
    } else {
      this.hideGhostControls();
      this.hideSelectionChips();
    }
  }

  /** One catalog card's view-model — pure data the caller (main.ts/BuyModeController) computes
   *  from game/buymode.ts's pure catalog helpers; ui.ts only renders it. */
  renderCatalog(
    categories: { id: string; label: string }[],
    activeCategory: string,
    items: { id: string; name: string; price: number; affordable: boolean; effect?: string; icon?: string; fallbackColor: string; fallbackInitials: string }[],
    currencyName: string,
  ) {
    this.buyTabsEl.innerHTML = '';
    for (const cat of categories) {
      const b = document.createElement('button');
      b.textContent = cat.label;
      b.className = cat.id === activeCategory ? 'active' : '';
      b.addEventListener('click', () => this.onBuyCategoryPick?.(cat.id));
      this.buyTabsEl.appendChild(b);
    }

    this.buyCardsEl.innerHTML = '';
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'buy-empty';
      empty.textContent = 'No items here.';
      this.buyCardsEl.appendChild(empty);
      return;
    }
    for (const item of items) {
      const card = document.createElement('button');
      card.className = 'buy-card';
      card.disabled = !item.affordable;
      card.dataset.assetId = item.id;
      if (item.icon) {
        card.innerHTML = `<img class="thumb" src="${item.icon}" loading="lazy" />`;
        const img = card.querySelector('img')!;
        img.addEventListener('error', () => { img.replaceWith(fallbackTile(item.fallbackColor, item.fallbackInitials)); }, { once: true });
      } else {
        card.appendChild(fallbackTile(item.fallbackColor, item.fallbackInitials));
      }
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = item.name;
      const price = document.createElement('span');
      price.className = 'price';
      price.textContent = `${currencyName}${item.price.toLocaleString()}`;
      const effect = document.createElement('span');
      effect.className = `effect${item.effect?.includes('−') ? ' bad' : ''}`;
      effect.textContent = item.effect ?? '';
      card.append(name, price, effect);
      // Tap-and-slide (2026-07-25): dragging a card up past the bar's top edge starts a live
      // placement drag; the ghost then follows the finger in main.ts. Horizontal drags are left
      // to the row's native pan-x scrolling (the browser fires pointercancel when it takes the
      // touch). Plain clicks keep the old tap-to-place flow (ghost + Confirm/Cancel buttons).
      let drag: { pointerId: number; started: boolean } | null = null;
      let suppressClick = false;
      const barTop = () => this.buyInnerEl.getBoundingClientRect().top;
      card.addEventListener('pointerdown', (e) => {
        if (!item.affordable || e.button !== 0 || drag) return;
        drag = { pointerId: e.pointerId, started: false };
        card.setPointerCapture(e.pointerId);
      });
      card.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.pointerId) return;
        const overWorld = e.clientY < barTop();
        if (!drag.started) {
          if (!overWorld) return;
          drag.started = true;
          suppressClick = true;
          this.onBuyItemDragStart?.(item.id);
        }
        if (overWorld) this.onBuyItemDrag?.(e.clientX, e.clientY);
      });
      const endDrag = (e: PointerEvent, cancelled: boolean) => {
        if (!drag || e.pointerId !== drag.pointerId) return;
        const started = drag.started;
        drag = null;
        if (!started) return;
        // releasing back over the bar = drag-back-to-cancel, never an accidental purchase
        if (cancelled || e.clientY >= barTop()) this.onBuyItemDragCancel?.();
        else this.onBuyItemDragEnd?.();
      };
      card.addEventListener('pointerup', (e) => endDrag(e, false));
      card.addEventListener('pointercancel', (e) => endDrag(e, true));
      card.addEventListener('click', () => {
        if (suppressClick) { suppressClick = false; return; }
        if (item.affordable) this.onBuyItemPick?.(item.id);
      });
      this.buyCardsEl.appendChild(card);
    }
  }

  setBuySearchValue(q: string) { this.buySearchEl.value = q; }

  showGhostControls() { this.ghostControls.classList.add('open'); }
  setGhostSnap(active: boolean) {
    const button = this.ghostControls.querySelector<HTMLButtonElement>('[data-gc="snap"]');
    if (!button) return;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  hideGhostControls() { this.ghostControls.classList.remove('open'); }

  /** `price` null = nobody buys this. */
  showSelectionChips(name: string, price: string | null, effect: string) {
    this.selNameEl.textContent = effect ? `${name} · ${effect}` : name;
    this.selSellPriceEl.textContent = price ?? '';
    const sell = this.selectionChips.querySelector<HTMLButtonElement>('[data-sc="sell"]')!;
    sell.disabled = price === null;
    sell.title = price === null ? 'Nobody is paying for this' : '';
    this.selectionChips.classList.add('open');
  }
  hideSelectionChips() { this.selectionChips.classList.remove('open'); }
}

function fallbackTile(color: string, initials: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'thumb-fallback';
  el.style.background = color;
  el.textContent = initials;
  return el;
}

function textEl(className: string, text: string): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  return el;
}

/** Bars at their resting value (`hideAt`) stay off the screen. Returns whether it is shown. */
function showBar(fill: HTMLElement, def: { hideAt?: number }, value: number): boolean {
  const shown = def.hideAt === undefined || Math.round(value) !== def.hideAt;
  const row = fill.closest<HTMLElement>('.bar-row');
  if (row) row.hidden = !shown;
  return shown;
}

/** Name and what to do; the story behind it opens on tap. */
function questRow(quest: QuestLogEntry, open: boolean, onToggle: () => void): HTMLElement {
  const item = textEl(`quest-item${open ? ' open' : ''}`, '');
  const name = document.createElement('button');
  name.type = 'button';
  name.className = 'qname';
  name.textContent = quest.name;
  name.setAttribute('aria-expanded', String(open));
  name.addEventListener('click', () => { name.setAttribute('aria-expanded', String(item.classList.toggle('open'))); onToggle(); });
  item.append(name);
  if (quest.hint) item.append(textEl('qhint', quest.hint));
  item.append(textEl('qdesc', quest.description));
  if (quest.progress !== undefined && quest.progress > 0 && quest.progress < 1) {
    const track = textEl('qprogress', '');
    const fill = document.createElement('span');
    fill.style.width = `${Math.round(quest.progress * 100)}%`;
    track.append(fill);
    item.append(track);
  }
  return item;
}
