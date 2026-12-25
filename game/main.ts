// main.ts — entry point: the title screen, then one game (game.ts).
// `?dev` (or #dev) skips the title for playtesting.

import { loadTitleBootstrap, setRuntimeHomeMap } from './data';
import { AudioManager } from './audio';
import { startGame, type GameShell } from './game';
import { downloadTextFile } from './saveflow';
import { SaveStore } from './savestore';
import { exportSlot, importIntoSlot, slotCardViews } from './saveslots';
import { homeMapIdFromEnvelope } from './savewiring';
import { applyTheme } from './theme';
import { applyVolumes, DEFAULT_TITLE_CONFIG, PreferencesStore } from './title';
import { TitleScreen } from './title-screen';

const skipTitle = new URLSearchParams(location.search).has('dev') || location.hash === '#dev';
const shell: GameShell = {
  debug: skipTitle,
  container: document.getElementById('app')!,
  audio: new AudioManager({}),
  preferences: new PreferencesStore(window.localStorage),
  defaultSaveConfig: {
    slots: 3, autosaveSlotId: 'autosave', autosaveIntervalHours: 12,
    autosaveOnEvents: ['moveIn', 'dayRollover', 'ending'], storageKeyPrefix: 'condo-life-save',
  },
};
const titleRoot = document.getElementById('title-screen')!;

async function showTitle(): Promise<void> {
  const { audio, preferences } = shell;
  let bootstrap: Awaited<ReturnType<typeof loadTitleBootstrap>> = {};
  try { bootstrap = await loadTitleBootstrap(); }
  catch (error) { console.warn('title config failed; using defaults', error); }
  const config = bootstrap.title ?? DEFAULT_TITLE_CONFIG;
  applyTheme(bootstrap.theme);
  applyVolumes(preferences.read(config.options), audio);
  const saveConfig = bootstrap.save ?? shell.defaultSaveConfig;
  const store = new SaveStore(window.localStorage);
  const views = () => slotCardViews(store, saveConfig);

  let leaving = false;
  const play = (slotId?: string) => {
    if (leaving) return;
    leaving = true;
    // Load the saved home straight away, so the progress bar tracks the right map's furniture.
    const saved = slotId ? store.readSlot(saveConfig, slotId) : null;
    if (saved?.ok) setRuntimeHomeMap(homeMapIdFromEnvelope(saved.envelope));
    screen.hide();
    audio.stopMusic();
    void startGame(shell, slotId);
  };
  const warnIfFailed = (result: { ok: boolean; reason?: string }) => { if (!result.ok) console.warn(result.reason); };
  const screen = new TitleScreen(titleRoot, config, views().some((slot) => slot.status === 'ok'), preferences, audio, {
    onNew: () => play(),
    onLoad: play,
    onDelete: (slotId) => warnIfFailed(store.deleteSlot(saveConfig, slotId)),
    onImport: (slotId, json) => warnIfFailed(importIntoSlot(store, saveConfig, slotId, json)),
    onExport: (slotId) => {
      const result = exportSlot(store, saveConfig, slotId);
      if (result.ok) downloadTextFile(result.filename, result.json); else console.warn(result.error);
    },
  }, { views });
  screen.show();
  audio.setMusicContext('title', { music: [] }, config.music ?? undefined);
  screen.answerEarlyClick();
}

if (skipTitle) { titleRoot.hidden = true; void startGame(shell); } else void showTitle();
