import type { AppState, ComputerProfile } from '@shared/types';
import { defaultSettings } from '@shared/settings';

export const FIXED_NOW = '2026-01-02T03:04:05.000Z';

export function makeProfile(overrides: Partial<ComputerProfile> = {}): ComputerProfile {
  return {
    id: 'profile-1',
    name: 'Studio Mac mini',
    os: 'macos',
    protocol: 'vnc',
    host: 'mac-mini.local',
    port: 5900,
    username: 'studio',
    domain: '',
    notes: '',
    vnc: { quality: 'auto', resolution: 'full', shared: true, viewOnly: false },
    rdp: { fullScreen: false, allMonitors: false, clipboard: true, audio: true },
    createdAt: FIXED_NOW,
    updatedAt: FIXED_NOW,
    lastConnectedAt: null,
    ...overrides
  };
}

export function makeState(
  profiles: ComputerProfile[] = [makeProfile()],
  settings: Partial<AppState['settings']> = {}
): AppState {
  return {
    schemaVersion: 1,
    profiles,
    settings: { ...defaultSettings(), ...settings }
  };
}
