// overlays.ts — full-screen cards on top of the HUD: confirm dialog, dilemma card, transit screen,
// repossession notice and the win/lose ending. DOM only; callers own pausing and consequences.

import { publicUrl } from './urls';

export interface DilemmaView {
  title: string;
  body: string;
  icon?: string;
  /** `note` is the unmet requirement on a disabled answer, or the odds on a risky one. */
  choices: { label: string; enabled: boolean; note?: string }[];
}
export interface EndingView {
  kind: 'win' | 'lose';
  title: string;
  text: string;
  image?: string;
  /** Lifetime counters worth bragging (or crying) about. */
  stats: { label: string; value: string }[];
  /** Winning may continue; losing may offer the last save. */
  onContinue?: () => void;
  onLoadLast?: () => void;
  onRestart: () => void;
}

const MARKUP = `
  <div id="transit-overlay" class="overlay" role="status" aria-live="polite">
    <div class="transit-card"><div class="transit-route"><span class="transit-train"></span></div>
      <h2 id="transit-title"></h2><p id="transit-text"></p></div>
  </div>
  <div id="dilemma-overlay" class="overlay" role="dialog" aria-modal="true" aria-labelledby="dilemma-title">
    <div class="dilemma-card"><div class="dilemma-icon" id="dilemma-icon"></div>
      <h2 id="dilemma-title"></h2><p id="dilemma-text"></p><div class="dilemma-choices"></div></div>
  </div>
  <div id="repo-overlay" class="overlay" role="dialog" aria-modal="true" aria-labelledby="repo-title">
    <h2 id="repo-title">Repossession notice</h2>
    <p>Two large men and a very polite clipboard took these against your debt:</p>
    <ul id="repo-list"></ul>
    <button id="repo-close">Continue, with more floor space</button>
  </div>
  <div id="ending-overlay" class="overlay" role="dialog" aria-modal="true" aria-labelledby="ending-title">
    <div class="ending-card"><img id="ending-image" alt="" hidden />
      <h2 id="ending-title"></h2><p id="ending-text"></p>
      <dl id="ending-stats"></dl><div class="ending-actions"></div></div>
  </div>
  <div id="confirm-overlay" class="overlay" role="alertdialog" aria-modal="true" aria-labelledby="confirm-text">
    <div class="confirm-card"><p id="confirm-text"></p><div class="confirm-actions"></div></div>
  </div>`;

export class Overlays {
  private layer = document.createElement('div');

  constructor(root: HTMLElement) {
    this.layer.id = 'overlay-layer';
    this.layer.innerHTML = MARKUP;
    root.appendChild(this.layer);
  }

  private el<T extends HTMLElement = HTMLElement>(selector: string): T { return this.layer.querySelector<T>(selector)!; }
  private show(id: string, open: boolean): void { this.el(`#${id}`).classList.toggle('open', open); }
  isOpen(id: 'transit' | 'dilemma' | 'repo' | 'ending' | 'confirm'): boolean {
    return this.el(`#${id}-overlay`).classList.contains('open');
  }

  confirm(message: string, confirmLabel: string, onConfirm: () => void): void {
    this.el('#confirm-text').textContent = message;
    const close = () => this.show('confirm-overlay', false);
    const actions = this.el('.confirm-actions');
    actions.replaceChildren(
      actionButton('Cancel', close, 'secondary'),
      actionButton(confirmLabel, () => { close(); onConfirm(); }),
    );
    this.show('confirm-overlay', true);
    (actions.firstElementChild as HTMLElement).focus();
  }

  dilemma(view: DilemmaView, onPick: (index: number) => void): void {
    const picture = document.createElement('img');
    picture.src = publicUrl(view.icon ?? 'icons/dice.svg');
    picture.alt = '';
    this.el('#dilemma-icon').replaceChildren(picture);
    this.el('#dilemma-title').textContent = view.title;
    this.el('#dilemma-text').textContent = view.body;
    const list = this.el('.dilemma-choices');
    list.replaceChildren(...view.choices.map((choice, index) => {
      const button = actionButton(choice.label, () => { this.show('dilemma-overlay', false); onPick(index); });
      button.disabled = !choice.enabled;
      if (choice.note) {
        const note = document.createElement('small');
        note.textContent = choice.note;
        button.appendChild(note);
      }
      return button;
    }));
    this.show('dilemma-overlay', true);
  }

  /** null hides it. */
  transit(view: { title: string; text: string } | null): void {
    if (view) {
      this.el('#transit-title').textContent = view.title;
      this.el('#transit-text').textContent = view.text;
    }
    this.show('transit-overlay', !!view);
  }

  repo(seized: { name: string; sellPrice: number }[], currencyName: string, onClose: () => void): void {
    this.el('#repo-list').replaceChildren(...(seized.length
      ? seized.map((asset) => listItem(`${asset.name} (${currencyName}${asset.sellPrice.toLocaleString()})`))
      : [listItem('Nothing. They left you a pamphlet.')]));
    this.el<HTMLButtonElement>('#repo-close').onclick = () => { this.show('repo-overlay', false); onClose(); };
    this.show('repo-overlay', true);
  }

  ending(view: EndingView): void {
    const overlay = this.el('#ending-overlay');
    overlay.classList.toggle('win', view.kind === 'win');
    overlay.classList.toggle('lose', view.kind === 'lose');
    const image = this.el<HTMLImageElement>('#ending-image');
    image.hidden = !view.image;
    if (view.image) image.src = publicUrl(view.image);
    this.el('#ending-title').textContent = view.title;
    this.el('#ending-text').textContent = view.text;
    this.el('#ending-stats').replaceChildren(...view.stats.flatMap((stat) => {
      const term = document.createElement('dt'); term.textContent = stat.label;
      const value = document.createElement('dd'); value.textContent = stat.value;
      return [term, value];
    }));
    const close = (run?: () => void) => () => { this.hideEnding(); run?.(); };
    const buttons: HTMLButtonElement[] = [];
    if (view.onContinue) buttons.push(actionButton('Keep living here', close(view.onContinue)));
    if (view.onLoadLast) buttons.push(actionButton('Load last save', close(view.onLoadLast)));
    buttons.push(actionButton(view.kind === 'win' ? 'Back to title' : 'Try again', view.onRestart, buttons.length ? 'secondary' : ''));
    this.el('.ending-actions').replaceChildren(...buttons);
    this.show('ending-overlay', true);
  }
  hideEnding(): void { this.show('ending-overlay', false); }
}

function actionButton(label: string, run: () => void, className = ''): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (className) button.className = className;
  button.addEventListener('click', run);
  return button;
}
function listItem(text: string): HTMLElement {
  const item = document.createElement('li');
  item.textContent = text;
  return item;
}
