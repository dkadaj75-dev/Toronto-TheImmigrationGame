// saveflow.ts — writes and restores save slots, and the phone's Save tab buttons.
//
// Extracted from main.ts. savewiring.ts owns which systems are saved; this file owns the order of
// a restore: rebuild the right map first, then apply the envelope, then refresh the presentation.

import type { Runtime } from './runtime';
import type { Hud } from './ui';
import type { SaveConfig } from './data';
import { applyEnvelope, assembleEnvelope, type SaveRegistry } from './save';
import type { SaveStore } from './savestore';
import { exportSlot, importIntoSlot, renameSlot } from './saveslots';
import { homeMapIdFromEnvelope } from './savewiring';

export interface SaveFlowDeps {
  hud: Hud;
  registry: SaveRegistry;
  store: SaveStore;
  config: SaveConfig;
  notify(eventId: string, title: string, body?: string): void;
  homeMapId(): string;
  isSwitchingMaps(): boolean;
  /** Reason a manual load must wait (buy mode, repo notice, …), or null. */
  loadBlocked(): boolean;
  /** Reason autosaves must wait (game over, buy mode, …). */
  autosaveBlocked(): boolean;
  setAbsoluteGameHour(hour: number): void;
  /** Rebuilds the world on `mapId` after dropping all in-flight actions. False = map unavailable. */
  rebuildFor(mapId: string): Promise<boolean>;
  setSwitching(active: boolean): void;
  /** Re-attaches runtime objects and refreshes every HUD element after a successful restore. */
  afterRestore(): void;
  refreshPhone(): void;
}

export type SaveFlow = ReturnType<typeof createSaveFlow>;

export function downloadTextFile(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  URL.revokeObjectURL(url);
}

export function createSaveFlow(rt: Runtime, deps: SaveFlowDeps) {
  const { hud, registry, store, config, notify } = deps;
  let autosaveFailureShown = false;
  let lastAutosaveHour = rt.hourNow();

  const save = (slotId: string, name?: string, autosave = false): boolean => {
    if (deps.isSwitchingMaps()) {
      if (!autosave) notify('saveBlocked', 'Wait until you have arrived before saving');
      return false;
    }
    const envelope = assembleEnvelope(registry, {
      name, mapId: deps.homeMapId(), gameHour: rt.hourNow(), playSeconds: rt.simClockSeconds,
    });
    const result = store.writeSlot(config, slotId, envelope);
    if (!result.ok) {
      if (!autosave || !autosaveFailureShown) notify(autosave ? 'autosaveFailure' : 'saveFailed', result.reason);
      if (autosave) autosaveFailureShown = true;
      return false;
    }
    if (autosave) autosaveFailureShown = false;
    else notify('saveCompleted', `Saved to ${name || slotId}`);
    return true;
  };
  const autosave = () => {
    if (deps.isSwitchingMaps() || deps.autosaveBlocked()) return;
    lastAutosaveHour = rt.hourNow();
    save(config.autosaveSlotId, 'Autosave', true);
  };

  const load = async (slotId: string): Promise<boolean> => {
    if (deps.isSwitchingMaps() || deps.loadBlocked()) {
      notify('loadBlocked', 'Close the current overlay before loading');
      return false;
    }
    const read = store.readSlot(config, slotId);
    if (!read.ok) { notify('loadFailed', `Load failed: ${read.reason}`); return false; }
    const envelope = read.envelope;
    const mapId = homeMapIdFromEnvelope(envelope);
    deps.setSwitching(true);
    try {
      if (!await deps.rebuildFor(mapId)) {
        notify('loadFailed', `Load failed: map "${mapId}" is unavailable`);
        return false;
      }
      // The envelope clock is authoritative and is set before any restored system can tick.
      deps.setAbsoluteGameHour(envelope.gameHour);
      const applied = applyEnvelope(registry, envelope);
      if (!applied.ok) { notify('loadFailed', `Load failed: ${applied.reason}`); return false; }
      for (const warning of applied.warnings) console.warn(`save load: ${warning}`);
      deps.afterRestore();
      lastAutosaveHour = rt.hourNow();
      notify('loadCompleted', `Loaded ${envelope.name || slotId}`);
      return true;
    } catch (error) {
      console.warn('save load failed', error);
      notify('loadFailed', `Load failed: ${(error as Error).message}`);
      return false;
    } finally {
      deps.setSwitching(false);
    }
  };

  const report = (result: { ok: boolean; reason?: string }, done: string) => {
    notify(result.ok ? 'saveCompleted' : 'saveFailed', result.ok ? done : result.reason ?? 'Save failed');
    deps.refreshPhone();
  };
  hud.onPhoneSaveRequested = (slotId, name) => { if (save(slotId, name)) deps.refreshPhone(); };
  hud.onPhoneLoadRequested = (slotId) => { hud.closePhone(); void load(slotId); };
  hud.onPhoneDeleteSaveRequested = (slotId) => report(store.deleteSlot(config, slotId), 'Save deleted');
  hud.onPhoneRenameSaveRequested = (slotId, name) => report(renameSlot(store, config, slotId, name), 'Save renamed');
  hud.onPhoneImportSaveRequested = (slotId, jsonText) => report(importIntoSlot(store, config, slotId, jsonText), 'Save imported');
  hud.onPhoneExportSaveRequested = (slotId) => {
    const result = exportSlot(store, config, slotId);
    if (result.ok) downloadTextFile(result.filename, result.json);
    else notify('saveFailed', result.error);
  };

  return {
    save, load,
    autosaveOnEvent(event: string): void { if (config.autosaveOnEvents.includes(event)) autosave(); },
    /** Interval autosave; call every frame. */
    tick(): void {
      if (config.autosaveIntervalHours > 0 && rt.hourNow() - lastAutosaveHour >= config.autosaveIntervalHours) autosave();
    },
  };
}
