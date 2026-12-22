// bootscreen.ts — the loading overlay: rotating phrases + a progress bar over the initial assets.
// Markup lives in index.html (#boot) so something is visible before any script has run.

import type { GameData } from './data';
import { InitialLoadTracker, phraseAt } from './loading';
import { publicUrl } from './urls';

export interface BootScreen {
  loads: InitialLoadTracker;
  onMusicStarted(): void;
  finish(): void;
}

export function showBootFailure(message: string): void {
  document.getElementById('boot')!.textContent = message;
}

export function createBootScreen(loading: GameData['loading']): BootScreen {
  const byId = (id: string) => document.getElementById(id)!;
  const boot = byId('boot'), phrase = byId('loading-phrase'), track = byId('loading-track');
  const fill = byId('loading-fill'), count = byId('loading-count'), tap = byId('loading-tap');

  const phrases = loading.phrases.filter((entry) => typeof entry === 'string' && entry.trim());
  const started = performance.now();
  const showPhrase = () => {
    phrase.textContent = phraseAt(phrases, (performance.now() - started) / 1000, loading.phraseIntervalSeconds);
  };
  showPhrase();
  const timer = window.setInterval(showPhrase, 250);

  if (loading.background) boot.style.backgroundImage = `url("${publicUrl(loading.background).replace(/"/g, '%22')}")`;
  boot.style.setProperty('--loading-fill', loading.bar?.fillColor ?? '#9fd08c');
  boot.style.setProperty('--loading-track', loading.bar?.trackColor ?? '#313b50');
  boot.style.setProperty('--loading-height', `${Math.max(2, loading.bar?.height ?? 14)}px`);
  // Browsers only allow sound after a gesture, so invite one while there is nothing else to do.
  tap.hidden = !loading.music;
  tap.addEventListener('click', () => { tap.hidden = true; }, { once: true });

  const loads = new InitialLoadTracker();
  loads.subscribe((progress) => {
    const percent = Math.round(progress.ratio * 100);
    fill.style.width = `${percent}%`;
    track.setAttribute('aria-valuenow', String(percent));
    count.textContent = progress.started > 0
      ? `${progress.settled} / ${progress.started} arrivals cleared`
      : 'Preparing paperwork…';
  });
  return {
    loads,
    onMusicStarted: () => { tap.hidden = true; },
    finish: () => { window.clearInterval(timer); boot.classList.add('done'); },
  };
}
