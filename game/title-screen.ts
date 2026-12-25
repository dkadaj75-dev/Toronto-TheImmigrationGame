// title-screen.ts — reusable DOM title/options surface; all decisions stay in title.ts.
import type { ThemeLayoutItem, TitleConfig, TitleOptionDef } from './data';
import { anchorCss } from './theme';
import { deleteDecision, loadDecision, type SlotCardView } from './saveslots';
import { applyVolumes, PreferencesStore, resolveMenu, resolveOptions, type TitlePreferences, type VolumeAudioTarget } from './title';
import { FULLSCREEN_CHANGE_EVENTS, fullscreenSupported, isFullscreen, setFullscreen } from './fullscreen';
import { publicUrl } from './urls';

export interface TitleScreenActions {
  onNew(): void;
  onLoad(slotId: string): void;
  onDelete?(slotId: string): void;
  onExport?(slotId: string): void;
  onImport?(slotId: string, jsonText: string): void;
}

export interface TitleSlotSource { views(): SlotCardView[]; }

export class OptionsPanel {
  private prefs: TitlePreferences;
  constructor(
    private readonly root: HTMLElement,
    private readonly definitions: readonly TitleOptionDef[],
    private readonly store: PreferencesStore,
    private readonly audio: VolumeAudioTarget,
    private readonly onBack: () => void,
    private readonly thanks: readonly string[] = [],
  ) {
    this.prefs = store.read(definitions);
    // §7.77: whichever way fullscreen actually changes (this panel, the HUD button, ESC/F11, the
    // system UI), any rendered fullscreen switch resyncs to the browser's real state. Bound once
    // per panel; querying by id each event keeps it correct across re-renders.
    for (const eventName of FULLSCREEN_CHANGE_EVENTS) {
      document.addEventListener(eventName, () => {
        for (const def of this.definitions) {
          if (def.type !== 'fullscreen') continue;
          const box = this.root.querySelector<HTMLInputElement>(`#title-option-${def.id}`);
          if (box) box.checked = isFullscreen(document);
        }
      });
    }
  }

  render(): void {
    this.root.replaceChildren();
    const heading = document.createElement('h2'); heading.textContent = 'Options';
    const fields = document.createElement('div'); fields.className = 'title-options-fields';
    for (const option of resolveOptions(this.definitions, this.prefs)) {
      const row = document.createElement('label'); row.className = 'title-option';
      const label = document.createElement('span'); label.textContent = option.label;
      const input = document.createElement('input'); input.id = `title-option-${option.id}`;
      if (option.type === 'slider') {
        input.type = 'range'; input.min = String(option.min ?? 0); input.max = String(option.max ?? 1);
        input.step = String(option.step ?? 0.05); input.value = String(option.value);
      } else if (option.type === 'fullscreen') {
        // Live browser state, not the stored preference — fullscreen cannot be restored without
        // a user gesture, so a persisted "true" would only ever desync the switch.
        input.type = 'checkbox'; input.checked = isFullscreen(document);
        row.hidden = !fullscreenSupported(document.documentElement);
      } else { input.type = 'checkbox'; input.checked = Boolean(option.value); }
      input.addEventListener('input', () => {
        if (option.type === 'fullscreen') {
          setFullscreen(input.checked, document.documentElement, document);
          return; // real outcome lands via FULLSCREEN_CHANGE_EVENTS; nothing to persist
        }
        this.prefs[option.id] = option.type === 'toggle' ? input.checked : input.valueAsNumber;
        this.prefs = this.store.write(this.definitions, this.prefs);
        applyVolumes(this.prefs, this.audio);
      });
      row.append(label, input); fields.appendChild(row);
    }
    const back = document.createElement('button'); back.type = 'button'; back.className = 'title-menu-button';
    back.textContent = 'Back'; back.addEventListener('click', this.onBack);
    this.root.append(heading, fields);
    if (this.thanks.length) {
      const box = document.createElement('details'); box.className = 'title-thanks';
      const summary = document.createElement('summary'); summary.textContent = 'Credits';
      box.append(summary, ...this.thanks.map((line) => {
        const paragraph = document.createElement('p'); paragraph.textContent = line; return paragraph;
      }));
      this.root.append(box);
    }
    this.root.append(back);
  }
}

export class TitleScreen {
  private readonly menu: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly optionsPanel: OptionsPanel;
  private hasSaves: boolean;

  constructor(
    private readonly root: HTMLElement,
    private readonly config: TitleConfig,
    hasSaves: boolean,
    store: PreferencesStore,
    audio: VolumeAudioTarget,
    private readonly actions: TitleScreenActions,
    private readonly slots?: TitleSlotSource,
  ) {
    this.menu = root.querySelector<HTMLElement>('#title-menu')!;
    this.panel = root.querySelector<HTMLElement>('#title-panel')!;
    this.hint = root.querySelector<HTMLElement>('#title-hint')!;
    this.optionsPanel = new OptionsPanel(this.panel, config.options, store, audio, () => this.showMenu(), config.thanks);
    // T3 keeps Load available when slots are empty so file import is still reachable.
    this.hasSaves = slots ? true : hasSaves;
    this.paintIdentity();
    this.renderMenu(this.hasSaves);
  }

  private paintIdentity(): void {
    const text = this.root.querySelector<HTMLElement>('#title-logo-text')!;
    const image = this.root.querySelector<HTMLImageElement>('#title-logo-image')!;
    // An explicitly empty/blank logoText means "no written title" (the background art carries the
    // logo); only a MISSING field falls back to the default wordmark.
    const logoText = (this.config.logoText ?? 'Condo Life').trim();
    text.textContent = logoText;
    text.hidden = !logoText;
    image.hidden = !this.config.logoImage;
    if (this.config.logoImage) image.src = publicUrl(this.config.logoImage);
    this.root.style.backgroundImage = this.config.background ? `url(${JSON.stringify(publicUrl(this.config.background))})` : '';
    // Same empty-means-hidden rule as logoText: "" removes the credits line entirely.
    const credits = this.root.querySelector<HTMLElement>('#title-credits')!;
    const creditsText = (this.config.credits ?? 'A life simulation').trim();
    credits.textContent = creditsText;
    credits.hidden = !creditsText;
    // Optional chrome removal + screen-anchored layout (Next.txt: no background card,
    // repositionable buttons/title). Absent fields keep the classic centered card.
    const card = this.root.querySelector<HTMLElement>('.title-card');
    card?.classList.toggle('no-card', this.config.hideCard === true);
    const applyLayout = (element: HTMLElement | null, layout: ThemeLayoutItem | undefined) => {
      if (!element) return;
      element.classList.toggle('title-anchored', !!layout);
      if (!layout) {
        for (const property of ['position', 'top', 'right', 'bottom', 'left', 'transform']) element.style.removeProperty(property);
        return;
      }
      for (const [property, value] of Object.entries(anchorCss(layout.anchor, layout.offsetX, layout.offsetY))) {
        element.style.setProperty(property, value);
      }
      element.style.display = layout.hidden ? 'none' : '';
    };
    applyLayout(this.root.querySelector<HTMLElement>('#title-menu'), this.config.menuLayout);
    applyLayout(this.root.querySelector<HTMLElement>('#title-identity') ?? text, this.config.titleLayout);
  }

  private renderMenu(hasSaves: boolean): void {
    this.menu.replaceChildren();
    for (const entry of resolveMenu(this.config, { hasSaves })) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'title-menu-button';
      button.dataset.menuId = entry.id; button.textContent = entry.label; button.disabled = !entry.enabled;
      if (entry.disabledReason) { button.title = entry.disabledReason; button.setAttribute('aria-describedby', 'title-hint'); }
      button.addEventListener('click', () => {
        if (entry.id === 'new') this.actions.onNew();
        else if (entry.id === 'load') this.slots ? this.showLoadSlots() : this.actions.onLoad('');
        else if (entry.id === 'options') this.showOptions();
      });
      button.addEventListener('focus', () => { this.hint.textContent = entry.disabledReason ?? ''; });
      this.menu.appendChild(button);
    }
  }

  /** Answers a click on the menu that index.html painted before any of this had loaded. Call it when
   *  the title is up and running: "New Game" leaves it straight away. */
  answerEarlyClick(): void {
    const id = this.menu.dataset.early;
    delete this.menu.dataset.early;
    if (id) [...this.menu.querySelectorAll('button')].find((button) => button.dataset.menuId === id)?.click();
  }

  showOptions(): void { this.menu.hidden = true; this.hint.textContent = ''; this.panel.hidden = false; this.optionsPanel.render(); }
  private showConfirm(message: string, confirmLabel: string, action: () => void): void {
    this.panel.querySelector('.save-confirm')?.remove();
    const dialog = document.createElement('div'); dialog.className = 'save-confirm title-save-confirm'; dialog.setAttribute('role', 'alertdialog');
    const text = document.createElement('div'); text.textContent = message;
    const row = document.createElement('div'); row.className = 'save-confirm-actions';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel'; cancel.className = 'title-menu-button';
    const confirm = document.createElement('button'); confirm.type = 'button'; confirm.textContent = confirmLabel; confirm.className = 'title-menu-button';
    cancel.addEventListener('click', () => dialog.remove()); confirm.addEventListener('click', () => { dialog.remove(); action(); });
    row.append(cancel, confirm); dialog.append(text, row); this.panel.appendChild(dialog); confirm.focus();
  }

  showLoadSlots(): void {
    if (!this.slots) return;
    this.menu.hidden = true; this.hint.textContent = ''; this.panel.hidden = false; this.panel.replaceChildren();
    const heading = document.createElement('h2'); heading.textContent = 'Load Game'; this.panel.appendChild(heading);
    const cards = this.slots.views();
    const list = document.createElement('div'); list.className = 'title-save-list';
    for (const view of cards) {
      const card = document.createElement('article'); card.className = 'title-save-card'; card.dataset.slotId = view.slotId;
      const top = document.createElement('div'); top.className = 'title-save-head';
      const name = document.createElement('strong'); name.textContent = view.name;
      const state = document.createElement('span'); state.textContent = view.kind === 'autosave' ? 'Autosave' : view.status;
      top.append(name, state);
      const meta = document.createElement('div'); meta.className = 'title-save-meta';
      meta.textContent = view.status === 'ok'
        ? `${view.savedAtLabel} · ${view.mapName} · ${view.funds === null ? '—' : `§${view.funds.toLocaleString()}`} · ${view.gameClockLabel}`
        : view.status === 'corrupt' ? `Corrupt save${view.error ? ` · ${view.error}` : ''}` : 'Empty slot';
      const actions = document.createElement('div'); actions.className = 'title-save-actions';
      const button = (label: string, enabled: boolean, run: () => void) => {
        const control = document.createElement('button'); control.type = 'button'; control.className = 'title-menu-button'; control.textContent = label; control.disabled = !enabled; control.addEventListener('click', run); actions.appendChild(control);
      };
      button('Load', loadDecision(view, false) === 'proceed', () => this.actions.onLoad(view.slotId));
      button('Delete', deleteDecision(view) !== 'blocked', () => this.showConfirm(`Delete “${view.name}”?`, 'Delete', () => { this.actions.onDelete?.(view.slotId); this.showLoadSlots(); }));
      button('Export', view.status === 'ok', () => this.actions.onExport?.(view.slotId));
      card.append(top, meta, actions); list.appendChild(card);
    }
    this.panel.appendChild(list);
    const manual = cards.filter((card) => card.kind === 'manual');
    if (manual.length > 0) {
      const importRow = document.createElement('div'); importRow.className = 'title-save-import';
      const select = document.createElement('select'); select.setAttribute('aria-label', 'Import target slot');
      for (const view of manual) { const option = document.createElement('option'); option.value = view.slotId; option.textContent = view.name; select.appendChild(option); }
      const label = document.createElement('label'); label.className = 'title-menu-button'; label.textContent = 'Import file';
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json,.json';
      input.addEventListener('change', () => {
        const file = input.files?.[0]; if (!file) return;
        void file.text().then((json) => {
          const target = manual.find((view) => view.slotId === select.value)!;
          const proceed = () => { this.actions.onImport?.(target.slotId, json); this.showLoadSlots(); };
          if (target.status === 'empty') proceed(); else this.showConfirm(`Replace “${target.name}” with the imported save?`, 'Import', proceed);
        });
      });
      label.appendChild(input); importRow.append(select, label); this.panel.appendChild(importRow);
    }
    const back = document.createElement('button'); back.type = 'button'; back.className = 'title-menu-button'; back.textContent = 'Back to menu'; back.addEventListener('click', () => this.showMenu()); this.panel.appendChild(back);
  }

  showMenu(): void {
    if (this.slots) {
      this.hasSaves = true;
      this.renderMenu(this.hasSaves);
    }
    this.panel.hidden = true; this.menu.hidden = false; this.menu.querySelector<HTMLButtonElement>('button')?.focus();
  }
  show(): void { this.root.hidden = false; this.showMenu(); }
  hide(): void { this.root.hidden = true; }
}
