// phoneview.ts — draws the smartphone's screens (jobs, visas, travel, contacts, goals, bills, credit,
// rentals, saves). Rendering only: every number and disabled-reason arrives precomputed in
// PhoneViewData, and every tap leaves through a PhoneHost callback (wired in phonewiring.ts).

import type { JobDef, VisaDef } from './data';
import { publicUrl } from './urls';
import type { RentalCardView, RequirementView } from './phone';
import type { ContactView } from './contacts';
import type { LotView } from './travel';
import type { AchievementView } from './progress';
import { deleteDecision, loadDecision, overwriteDecision, renameDecision, type SlotCardView } from './saveslots';
import { jobLevelNumber, jobLevelPay, jobLevelTitle } from './work';

/** 'rentals', 'contacts', 'travel', 'goals' and 'save' take their visible label from tuning.phone. */
export type PhoneTab = 'jobs' | 'visas' | 'travel' | 'contacts' | 'goals' | 'bills' | 'credit' | 'rentals' | 'save';

/** What a tap on a phone screen can ask for. Hud implements it; phonewiring.ts assigns the handlers. */
export interface PhoneHost {
  onPhoneSearchJobs: (() => void) | null;
  onPhoneJobApply: ((jobId: string) => void) | null;
  onPhoneVisaApply: ((statusId: string) => void) | null;
  onPhoneBillPay: ((key: string) => void) | null;
  onPhoneBillsPayAll: (() => void) | null;
  onPhoneContactInvite: ((npcId: string) => void) | null;
  onPhoneContactAction: ((npcId: string, channel: 'text' | 'call') => void) | null;
  onPhoneContactCancel: (() => void) | null;
  onPhoneContactVisit: ((npcId: string) => void) | null;
  /** null = go home. */
  onPhoneTravel: ((mapId: string | null) => void) | null;
  onPhoneRentRequested: ((mapId: string) => void) | null;
  onPhoneMoveCancelRequested: ((mapId: string) => void) | null;
  onPhoneSaveRequested: ((slotId: string, name: string) => void) | null;
  onPhoneLoadRequested: ((slotId: string) => void) | null;
  onPhoneDeleteSaveRequested: ((slotId: string) => void) | null;
  onPhoneRenameSaveRequested: ((slotId: string, name: string) => void) | null;
  onPhoneExportSaveRequested: ((slotId: string) => void) | null;
  onPhoneImportSaveRequested: ((slotId: string, jsonText: string) => void) | null;
}

export interface PhoneViewData {
  tab: PhoneTab;
  currentStatusName: string;
  searchedJobs: boolean;
  jobs: { job: JobDef; requirementsMet: boolean; requirements: RequirementView[] }[];
  currentJob: {
    job: JobDef; skips: number; levelIndex: number;
    /** Callers with the full ladder can pass the resolved designer-facing number. */
    level?: number;
    /** Promotion gate into the next row, already evaluated for player-facing display. */
    nextPromotionRequirements?: RequirementView[];
  } | null;
  visas: { visa: VisaDef; requirementsMet: boolean; requirements: RequirementView[] }[];
  pending: { statusId: string; daysRemaining: number } | null;
  currencyName: string;
  bills: { key: string; name: string; amount: number }[];
  billsTotal: number;
  creditScore: number;
  creditHistory: { day: number; delta: number; reason: string; score: number }[];
  /** ROADMAP_APT R3 (Kijiji): the tab's visible label (tuning.phone.rentalTabName). */
  rentalTabName: string;
  contactsTabName: string;
  saveTabName?: string;
  saveSlots?: SlotCardView[];
  /** ROADMAP_APT R3: pre-massaged rent-card view-models (game/phone.ts rentalCardViews). */
  rentals: RentalCardView[];
  contacts: ContactView[];
  /** Tooltip shown only on a DISABLED Rent button (gated/current/move-pending ads). */
  rentDisabledTitle?: string;
  travelTabName?: string;
  goalsTabName?: string;
  lots?: LotView[];
  /** Present only while out at a community lot. */
  homeTrip?: { name: string; enabled: boolean } | null;
  goals?: { achievements: AchievementView[]; earned: number; total: number };
}

export class PhoneView {
  private job: string | undefined;

  constructor(private host: PhoneHost, private body: HTMLElement, private tabs: NodeListOf<HTMLButtonElement>) {}

  render(args: PhoneViewData): void {
    const names: Partial<Record<PhoneTab, string>> = {
      rentals: args.rentalTabName,
      contacts: args.contactsTabName,
      save: args.saveTabName ?? 'Save',
      travel: args.travelTabName ?? 'Transit',
      goals: args.goalsTabName ?? 'Dream',
    };
    this.tabs.forEach((button) => {
      const id = button.dataset.phoneTab as PhoneTab;
      const name = names[id];
      if (name) button.textContent = name;
      button.classList.toggle('active', id === args.tab);
    });
    const job = args.currentJob?.job.id;
    if (job !== this.job) this.body.scrollTop = 0; // hired: the hours are on the first card
    this.job = job;
    this.body.innerHTML = '';
    switch (args.tab) {
      case 'jobs': return this.renderJobs(args);
      case 'visas': return this.renderVisas(args);
      case 'travel': return this.renderTravel(args);
      case 'contacts': return this.renderContacts(args);
      case 'goals': return this.renderGoals(args);
      case 'bills': return this.renderBills(args);
      case 'credit': return this.renderCredit(args);
      case 'rentals': return this.renderRentals(args);
      case 'save': return this.renderSaveSlots(args.saveSlots ?? [], args.currencyName);
    }
  }

  private renderJobs(args: PhoneViewData): void {
    if (args.currentJob) {
      const current = phoneCard(jobLevelTitle(args.currentJob.job, args.currentJob.levelIndex));
      const badge = document.createElement('span');
      badge.className = 'phone-pending';
      badge.textContent = 'Current job';
      current.head.appendChild(badge);
      const details = document.createElement('div');
      details.className = 'phone-meta';
      const level = args.currentJob.level ?? jobLevelNumber(args.currentJob.job, args.currentJob.levelIndex);
      details.textContent = `${formatHour(args.currentJob.job.hours.startHour)}–${formatHour(args.currentJob.job.hours.endHour)} · ${args.currencyName}${args.currentJob.job.payPerShift}/shift · Level ${level} · ${args.currentJob.skips} skip${args.currentJob.skips === 1 ? '' : 's'} so far`;
      current.el.appendChild(details);
      if (args.currentJob.nextPromotionRequirements?.length) {
        const heading = document.createElement('div'); heading.className = 'phone-meta'; heading.textContent = 'Next promotion requirements';
        current.el.appendChild(heading);
        appendRequirements(current.el, args.currentJob.nextPromotionRequirements);
      }
      this.body.appendChild(current.el);
    }
    const search = document.createElement('button');
    search.className = 'phone-search';
    search.textContent = 'Refresh jobs';
    search.addEventListener('click', () => this.host.onPhoneSearchJobs?.());
    this.body.appendChild(search);
    if (!args.searchedJobs) {
      this.body.appendChild(phoneEmpty('Refresh to see jobs available this hour. The lies about “competitive pay” refresh too.'));
    } else if (args.jobs.length === 0) {
      this.body.appendChild(phoneEmpty('Nobody is hiring. Try again in an hour.'));
    } else {
      // What they would actually take you for comes first; the rest is a to-do list.
      for (const listing of [...args.jobs].sort((a, b) => Number(b.requirementsMet) - Number(a.requirementsMet))) {
        const card = phoneCard(jobLevelTitle(listing.job, 0));
        const pay = document.createElement('span');
        pay.className = 'phone-card-pay';
        pay.textContent = `${args.currencyName}${jobLevelPay(listing.job, 0)}/shift`;
        card.head.appendChild(pay);
        const meta = document.createElement('div');
        meta.className = 'phone-meta';
        meta.textContent = `${formatHour(listing.job.hours.startHour)}–${formatHour(listing.job.hours.endHour)}`;
        card.el.appendChild(meta);
        appendRequirements(card.el, listing.requirements);
        const apply = document.createElement('button');
        apply.className = 'apply';
        apply.textContent = 'Apply';
        apply.disabled = !listing.requirementsMet;
        apply.addEventListener('click', () => this.host.onPhoneJobApply?.(listing.job.id));
        card.el.appendChild(apply);
        this.body.appendChild(card.el);
      }
    }
  }

  private renderVisas(args: PhoneViewData): void {
    if (args.visas.length === 0) {
      this.body.appendChild(phoneEmpty('No statuses accept applications.'));
      return;
    }
    // What can be sent today comes first; the rest is a to-do list.
    const visas = [...args.visas].sort((a, b) => Number(b.requirementsMet) - Number(a.requirementsMet));
    for (const listing of visas) {
      const card = phoneCard(listing.visa.name);
      if (args.pending?.statusId === listing.visa.id) {
        const pending = document.createElement('span');
        pending.className = 'phone-pending';
        pending.textContent = `Pending · ${args.pending.daysRemaining}d`;
        card.head.appendChild(pending);
      }
      const meta = document.createElement('div');
      meta.className = 'phone-meta';
      const duration = listing.visa.durationDays === null ? 'Permanent status' : `Lasts ${listing.visa.durationDays} days`;
      const wait = listing.visa.applicationDays ?? 0;
      meta.textContent = `${duration} · ${wait ? `Decision in ${wait} day${wait === 1 ? '' : 's'}` : 'Decision on the spot'}`;
      card.el.appendChild(meta);
      appendRequirements(card.el, listing.requirements);
      const apply = document.createElement('button');
      apply.className = 'apply';
      apply.textContent = args.pending?.statusId === listing.visa.id ? 'Pending' : 'Apply';
      apply.disabled = !listing.requirementsMet || args.pending !== null;
      apply.addEventListener('click', () => this.host.onPhoneVisaApply?.(listing.visa.id));
      card.el.appendChild(apply);
      this.body.appendChild(card.el);
    }
  }

  private renderTravel(args: PhoneViewData): void {
    if (args.homeTrip) {
      const card = phoneCard(args.homeTrip.name, 'icons/home.svg');
      card.el.appendChild(textRow('phone-meta', 'Your own four walls. Mostly walls.'));
      card.el.appendChild(this.button('apply', 'Go home', args.homeTrip.enabled, () => this.host.onPhoneTravel?.(null)));
      this.body.appendChild(card.el);
    }
    const lots = args.lots ?? [];
    if (!lots.length) { this.body.appendChild(phoneEmpty('No places to go yet.')); return; }
    for (const lot of lots) {
      const card = phoneCard(lot.name, lot.icon);
      card.head.appendChild(textRow('phone-card-pay', lot.fareLabel, 'span'));
      card.el.appendChild(textRow('phone-meta', lot.tagline));
      card.el.appendChild(textRow('phone-meta', `${lot.hoursLabel} · ${lot.travelMinutes} min away`));
      appendRequirements(card.el, lot.requirements.filter((requirement) => !requirement.met));
      card.el.appendChild(this.button('apply', lot.isHere ? 'You are here' : lot.blockedReason || 'Go', !lot.blockedReason,
        () => this.host.onPhoneTravel?.(lot.mapId)));
      this.body.appendChild(card.el);
    }
  }

  private renderGoals(args: PhoneViewData): void {
    const goals = args.goals;
    if (!goals || !goals.total) { this.body.appendChild(phoneEmpty('No dreams yet. Very Canadian of you.')); return; }
    this.body.appendChild(textRow('phone-goals-total', `${goals.earned} / ${goals.total} achieved`));
    const ordered = [...goals.achievements].sort((a, b) => Number(b.earned) - Number(a.earned) || b.progress - a.progress);
    for (const goal of ordered) {
      const card = phoneCard(goal.name, goal.icon ?? 'icons/trophy.svg');
      card.el.classList.toggle('earned', goal.earned);
      card.el.appendChild(textRow('phone-meta', goal.description));
      if (!goal.earned && goal.progress > 0) card.el.appendChild(progressBar(goal.progress));
      this.body.appendChild(card.el);
    }
  }

  private renderContacts(args: PhoneViewData): void {
    if (args.contacts.length === 0) {
      this.body.appendChild(phoneEmpty('Nobody yet. Take the Transit tab to Tim Hortons or High Park, talk to people, and exchange numbers.'));
      return;
    }
    for (const contact of args.contacts) {
      const card = phoneCard(contact.name);
      card.head.classList.add('phone-contact-head');
      const portrait = document.createElement('div');
      portrait.className = 'phone-contact-portrait';
      portrait.textContent = contact.name.trim().slice(0, 1).toUpperCase() || '?';
      if (contact.portrait) {
        const image = document.createElement('img');
        image.alt = `${contact.name} portrait`;
        image.src = publicUrl(contact.portrait);
        image.addEventListener('error', () => image.remove());
        portrait.appendChild(image);
      }
      card.head.insertBefore(portrait, card.head.firstChild);
      const title = card.head.querySelector('.phone-card-name')!;
      const identity = document.createElement('div');
      identity.className = 'phone-card-name';
      identity.textContent = contact.name;
      const level = document.createElement('div');
      level.className = 'phone-contact-level';
      level.textContent = `${contact.levelLabel} · ${Math.round(contact.score)}`;
      identity.appendChild(level);
      title.replaceWith(identity);
      if (contact.bio) {
        const bio = document.createElement('div');
        bio.className = 'phone-contact-bio';
        bio.textContent = contact.bio;
        card.el.appendChild(bio);
      }

      const bar = document.createElement('div');
      bar.className = 'phone-contact-score';
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuenow', String(contact.score));
      const fill = document.createElement('span');
      fill.style.width = `${Math.round(contact.scoreFraction * 100)}%`;
      bar.appendChild(fill);
      card.el.appendChild(bar);

      const actions = document.createElement('div');
      actions.className = 'phone-contact-actions';
      const invite = document.createElement('button');
      invite.textContent = 'Invite';
      invite.disabled = !contact.inviteEnabled;
      invite.title = contact.inviteDisabledReason ?? '';
      invite.addEventListener('click', () => this.host.onPhoneContactInvite?.(contact.npcId));
      actions.appendChild(invite);
      const visit = document.createElement('button');
      visit.textContent = 'Visit';
      visit.disabled = !contact.visitEnabled;
      visit.title = contact.visitDisabledReason ?? '';
      visit.addEventListener('click', () => this.host.onPhoneContactVisit?.(contact.npcId));
      actions.appendChild(visit);
      for (const channel of ['text', 'call'] as const) {
        const view = contact[channel];
        const button = document.createElement('button');
        button.textContent = view.active ? `Cancel ${channel}` : channel === 'text' ? 'Text' : 'Call';
        button.disabled = !view.enabled && !view.active;
        button.title = view.disabledReason ?? '';
        button.addEventListener('click', () => view.active
          ? this.host.onPhoneContactCancel?.()
          : this.host.onPhoneContactAction?.(contact.npcId, channel));
        actions.appendChild(button);
      }
      card.el.appendChild(actions);
      const reason = document.createElement('div');
      reason.className = 'phone-contact-reason';
      reason.textContent = contact.inviteDisabledReason
        ?? contact.text.disabledReason
        ?? contact.call.disabledReason
        ?? '';
      card.el.appendChild(reason);
      this.body.appendChild(card.el);
    }
  }

  private renderBills(args: PhoneViewData): void {
    if (args.bills.length === 0) {
      this.body.appendChild(phoneEmpty('No outstanding bills.'));
      return;
    }
    const summary = document.createElement('div');
    summary.className = 'phone-bills-summary';
    const total = document.createElement('span');
    total.textContent = `Total · ${args.currencyName}${Math.ceil(args.billsTotal).toLocaleString()}`;
    const payAll = document.createElement('button');
    payAll.textContent = 'Pay all';
    payAll.addEventListener('click', () => this.host.onPhoneBillsPayAll?.());
    summary.append(total, payAll);
    this.body.appendChild(summary);
    for (const bill of args.bills) {
      const card = phoneCard(bill.name);
      const amount = document.createElement('span');
      amount.className = 'phone-card-pay';
      amount.textContent = `${args.currencyName}${Math.ceil(bill.amount).toLocaleString()}`;
      card.head.appendChild(amount);
      const pay = document.createElement('button');
      pay.className = 'phone-bill-pay';
      pay.textContent = 'Pay';
      pay.addEventListener('click', () => this.host.onPhoneBillPay?.(bill.key));
      card.el.appendChild(pay);
      this.body.appendChild(card.el);
    }
  }

  private renderCredit(args: PhoneViewData): void {
    const score = document.createElement('div');
    score.className = 'phone-credit-score';
    score.textContent = String(args.creditScore);
    this.body.appendChild(score);
    const label = document.createElement('div');
    label.className = 'phone-meta';
    label.textContent = 'Current credit score';
    this.body.appendChild(label);
    if (args.creditHistory.length === 0) {
      this.body.appendChild(phoneEmpty('No credit changes yet.'));
    } else {
      const history = document.createElement('ul');
      history.className = 'phone-credit-trend';
      for (const change of args.creditHistory) {
        const item = document.createElement('li');
        const day = document.createElement('span'); day.textContent = `D${change.day}`;
        const reason = document.createElement('span'); reason.textContent = change.reason;
        const delta = document.createElement('strong');
        delta.className = change.delta >= 0 ? 'positive' : 'negative';
        delta.textContent = `${change.delta >= 0 ? '+' : ''}${change.delta}`;
        item.append(day, reason, delta); history.appendChild(item);
      }
      this.body.appendChild(history);
    }
  }

  private renderRentals(args: PhoneViewData): void {
    if (args.rentals.length === 0) {
      this.body.appendChild(phoneEmpty('No rentals listed yet.'));
      return;
    }
    for (const ad of args.rentals) {
      const card = phoneCard(ad.title || 'Untitled listing');
      if (ad.priceLabel !== null) {
        const price = document.createElement('span');
        price.className = 'phone-card-pay';
        price.textContent = ad.priceLabel;
        card.head.appendChild(price);
      }
      if (ad.image) {
        const img = document.createElement('img');
        img.className = 'phone-rental-img';
        img.alt = '';
        img.src = publicUrl(ad.image);
        card.el.appendChild(img);
      }
      // m² is shown on EVERY ad; the not-available chip / current flag sits beside it.
      const meta = document.createElement('div');
      meta.className = 'phone-meta phone-rental-meta';
      const area = document.createElement('span');
      area.className = 'phone-rental-area';
      area.textContent = ad.areaLabel;
      meta.appendChild(area);
      const chip = document.createElement('span');
      chip.className = 'phone-pending';
      chip.textContent = ad.isCurrentHome ? 'Current' : ad.statusLabel;
      meta.appendChild(chip);
      card.el.appendChild(meta);
      if (ad.text) {
        const text = document.createElement('div');
        text.className = 'phone-meta';
        text.textContent = ad.text;
        card.el.appendChild(text);
      }
      if (ad.pendingHere) {
        // R4: this ad is the destination of the pending move — the Rent button is replaced by
        // the sim-time countdown ("Moving in Xh...") and a Cancel control. Cancelling applies
        // nothing beyond clearing the pending move (side_effect_rule); completion — never this
        // card — is what switches maps.
        const row = document.createElement('div');
        row.className = 'phone-meta phone-rental-meta';
        const label = document.createElement('span');
        label.className = 'phone-pending phone-rental-countdown';
        label.textContent = ad.pendingLabel ?? '';
        row.appendChild(label);
        const cancel = document.createElement('button');
        cancel.className = 'apply phone-rental-cancel';
        cancel.textContent = 'Cancel move';
        cancel.addEventListener('click', () => this.host.onPhoneMoveCancelRequested?.(ad.mapId));
        row.appendChild(cancel);
        card.el.appendChild(row);
      } else {
        const rent = document.createElement('button');
        rent.className = 'apply';
        rent.textContent = 'Rent';
        // R4: enabled per the view-model's gating (available AND not current AND no pending
        // move) — the pure decision lives in game/phone.ts's rentalCardViews, never here.
        rent.disabled = !ad.rentEnabled;
        if (rent.disabled && args.rentDisabledTitle) rent.title = args.rentDisabledTitle;
        rent.addEventListener('click', () => this.host.onPhoneRentRequested?.(ad.mapId));
        card.el.appendChild(rent);
      }
      this.body.appendChild(card.el);
    }
  }

  private button(className: string, label: string, enabled: boolean, run: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.disabled = !enabled;
    button.addEventListener('click', run);
    return button;
  }

  private showSaveConfirm(message: string, confirmLabel: string, action: () => void): void {
    this.body.querySelector('.save-confirm')?.remove();
    const dialog = document.createElement('div');
    dialog.className = 'save-confirm'; dialog.setAttribute('role', 'alertdialog'); dialog.setAttribute('aria-label', message);
    const text = document.createElement('div'); text.textContent = message;
    const actions = document.createElement('div'); actions.className = 'save-confirm-actions';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
    const confirm = document.createElement('button'); confirm.type = 'button'; confirm.textContent = confirmLabel;
    cancel.addEventListener('click', () => dialog.remove());
    confirm.addEventListener('click', () => { dialog.remove(); action(); });
    actions.append(cancel, confirm); dialog.append(text, actions); this.body.appendChild(dialog); confirm.focus();
  }

  private renderSaveSlots(cards: SlotCardView[], currencyName: string): void {
    for (const view of cards) {
      const card = phoneCard(view.name); card.el.dataset.slotId = view.slotId;
      const oldName = card.head.querySelector('.phone-card-name')!;
      const name = document.createElement('button'); name.type = 'button'; name.className = 'phone-card-name save-slot-name';
      name.textContent = view.name; name.disabled = renameDecision(view) === 'blocked'; name.title = name.disabled ? '' : 'Rename save';
      name.addEventListener('click', () => {
        const renamed = window.prompt('Save name', view.name);
        if (renamed !== null && renamed.trim() && renamed.trim() !== view.name) this.host.onPhoneRenameSaveRequested?.(view.slotId, renamed.trim());
      });
      oldName.replaceWith(name);
      const state = document.createElement('span'); state.className = 'save-slot-state'; state.textContent = view.kind === 'autosave' ? 'Autosave' : view.status;
      card.head.appendChild(state);
      const meta = document.createElement('div'); meta.className = 'phone-meta save-slot-meta';
      for (const label of [view.savedAtLabel, `Map: ${view.mapName}`, `Funds: ${view.funds === null ? '—' : `${currencyName}${view.funds.toLocaleString()}`}`, `Played: ${view.gameClockLabel}`]) {
        const item = document.createElement('span'); item.textContent = label; meta.appendChild(item);
      }
      card.el.appendChild(meta);
      const actions = document.createElement('div'); actions.className = 'save-slot-actions';
      const addAction = (label: string, enabled: boolean, run: () => void) => {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.disabled = !enabled;
        button.addEventListener('click', run); actions.appendChild(button);
      };
      const overwrite = overwriteDecision(view);
      addAction('Save here', overwrite !== 'blocked', () => overwrite === 'confirm'
        ? this.showSaveConfirm(`Overwrite “${view.name}”?`, 'Overwrite', () => this.host.onPhoneSaveRequested?.(view.slotId, view.name))
        : this.host.onPhoneSaveRequested?.(view.slotId, view.name));
      addAction('Load', loadDecision(view, true) !== 'blocked', () => this.showSaveConfirm('Load this save and discard the current run?', 'Load', () => this.host.onPhoneLoadRequested?.(view.slotId)));
      addAction('Delete', deleteDecision(view) !== 'blocked', () => this.showSaveConfirm(`Delete “${view.name}”?`, 'Delete', () => this.host.onPhoneDeleteSaveRequested?.(view.slotId)));
      addAction('Export', view.status === 'ok', () => this.host.onPhoneExportSaveRequested?.(view.slotId));
      card.el.appendChild(actions); this.body.appendChild(card.el);
    }

    const manualCards = cards.filter((card) => card.kind === 'manual');
    if (manualCards.length === 0) return;
    const row = document.createElement('div'); row.className = 'save-import-row';
    const select = document.createElement('select'); select.setAttribute('aria-label', 'Import target slot');
    for (const card of manualCards) { const option = document.createElement('option'); option.value = card.slotId; option.textContent = card.name; select.appendChild(option); }
    const label = document.createElement('label'); label.textContent = 'Import file';
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json,.json';
    input.addEventListener('change', () => {
      const file = input.files?.[0]; if (!file) return;
      void file.text().then((json) => {
        const target = manualCards.find((card) => card.slotId === select.value)!;
        const proceed = () => this.host.onPhoneImportSaveRequested?.(target.slotId, json);
        if (target.status === 'empty') proceed();
        else this.showSaveConfirm(`Replace “${target.name}” with the imported save?`, 'Import', proceed);
      });
    });
    label.appendChild(input); row.append(select, label); this.body.appendChild(row);
  }
}

function phoneEmpty(text: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'phone-empty';
  el.textContent = text;
  return el;
}

function phoneCard(name: string, icon?: string): { el: HTMLElement; head: HTMLElement } {
  const el = document.createElement('div');
  el.className = 'phone-card';
  const head = document.createElement('div');
  head.className = 'phone-card-head';
  if (icon) {
    const image = document.createElement('img');
    image.className = 'phone-card-icon';
    image.src = publicUrl(icon);
    image.alt = '';
    head.appendChild(image);
  }
  const title = document.createElement('span');
  title.className = 'phone-card-name';
  title.textContent = name;
  head.appendChild(title);
  el.appendChild(head);
  return { el, head };
}

function appendRequirements(parent: HTMLElement, requirements: RequirementView[]) {
  for (const requirement of requirements) {
    const row = document.createElement('div');
    row.className = `phone-requirement${requirement.met ? ' met' : ''}`;
    row.textContent = `${requirement.met ? '✓' : '✕'} ${requirement.text}`;
    parent.appendChild(row);
  }
}

function formatHour(hour: number): string {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  const suffix = normalized >= 12 ? 'PM' : 'AM';
  const display = normalized % 12 || 12;
  return `${display} ${suffix}`;
}

function textRow(className: string, text: string, tag = 'div'): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

function progressBar(fraction: number): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'phone-contact-score';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
  const fill = document.createElement('span');
  fill.style.width = `${Math.round(fraction * 100)}%`;
  bar.appendChild(fill);
  return bar;
}
