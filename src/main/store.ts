import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { AppState, AppSettings, ComputerProfile } from '@shared/types';
import { SCHEMA_VERSION } from '@shared/types';
import { normalizeStoredProfile } from '@shared/profiles';
import { normalizeSettings } from '@shared/settings';

interface PersistedStateFile {
  schemaVersion?: unknown;
  profiles?: unknown;
  settings?: unknown;
}

/**
 * Small, synchronous JSON store. State is tiny (profiles + preferences), and
 * synchronous atomic writes make IPC updates deterministic.
 */
export class AppStore {
  private state: AppState;

  constructor(private readonly filePath: string) {
    mkdirSync(path.dirname(filePath), { recursive: true });
    this.state = this.load();
  }

  private defaults(): AppState {
    return { schemaVersion: SCHEMA_VERSION, profiles: [], settings: normalizeSettings(undefined) };
  }

  private load(): AppState {
    if (!existsSync(this.filePath)) return this.defaults();
    try {
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as PersistedStateFile;
      const profiles: ComputerProfile[] = [];
      const seen = new Set<string>();
      if (Array.isArray(raw.profiles)) {
        for (const entry of raw.profiles) {
          const profile = normalizeStoredProfile(entry);
          if (profile && !seen.has(profile.id)) {
            profiles.push(profile);
            seen.add(profile.id);
          }
        }
      }
      return {
        schemaVersion: SCHEMA_VERSION,
        profiles,
        settings: normalizeSettings(raw.settings)
      };
    } catch (error) {
      console.warn('[store] Could not read state file; starting with empty state.', error);
      try {
        const corruptPath = `${this.filePath}.corrupt-${Date.now()}`;
        copyFileSync(this.filePath, corruptPath);
        console.warn(`[store] Saved a copy of the unreadable file at ${corruptPath}`);
      } catch {
        // Recovery is best-effort; the app must still start.
      }
      return this.defaults();
    }
  }

  private persist(): void {
    const temporaryPath = `${this.filePath}.tmp`;
    writeFileSync(temporaryPath, `${JSON.stringify(this.state, null, 2)}\n`, 'utf8');
    try {
      if (existsSync(this.filePath)) {
        // Keep one previous generation for accidental corruption recovery.
        copyFileSync(this.filePath, `${this.filePath}.previous`);
      }
    } catch {
      // A missing backup does not block saving the current state.
    }
    renameSync(temporaryPath, this.filePath);
  }

  getState(): AppState {
    return structuredClone(this.state);
  }

  persistCurrent(): void {
    this.persist();
  }

  replaceState(profiles: ComputerProfile[], settings: AppSettings): AppState {
    this.state = {
      schemaVersion: SCHEMA_VERSION,
      profiles: structuredClone(profiles),
      settings: normalizeSettings(settings)
    };
    this.persist();
    return this.getState();
  }

  upsertProfile(profile: ComputerProfile): AppState {
    const index = this.state.profiles.findIndex((entry) => entry.id === profile.id);
    if (index >= 0) this.state.profiles[index] = structuredClone(profile);
    else this.state.profiles.push(structuredClone(profile));
    this.persist();
    return this.getState();
  }

  deleteProfile(profileId: string): AppState {
    this.state.profiles = this.state.profiles.filter((entry) => entry.id !== profileId);
    this.persist();
    return this.getState();
  }

  updateSettings(patch: AppSettings): AppState {
    this.state.settings = normalizeSettings(patch);
    this.persist();
    return this.getState();
  }

  markConnected(profileId: string, when = new Date().toISOString()): AppState {
    const index = this.state.profiles.findIndex((entry) => entry.id === profileId);
    if (index < 0) return this.getState();
    this.state.profiles[index] = { ...this.state.profiles[index], lastConnectedAt: when };
    this.persist();
    return this.getState();
  }
}
