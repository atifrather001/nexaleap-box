import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppStore } from '../src/main/store';
import { defaultSettings } from '@shared/settings';
import { makeProfile } from './helpers';

describe('AppStore', () => {
  let directory: string;
  let filePath: string;

  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), 'nexaleap-store-'));
    filePath = path.join(directory, 'config.json');
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('persists profile changes, preferences and last-connected times', () => {
    const store = new AppStore(filePath);
    expect(store.getState().profiles).toEqual([]);

    store.upsertProfile(makeProfile({ id: 'mac-1', name: 'My Mac' }));
    store.upsertProfile(makeProfile({ id: 'mac-1', name: 'Renamed Mac' }));
    store.updateSettings({ ...defaultSettings(), theme: 'sea-glass', clipboardSync: false });
    store.markConnected('mac-1', '2026-08-09T10:11:12.000Z');

    const reloaded = new AppStore(filePath);
    expect(reloaded.getState().profiles).toHaveLength(1);
    expect(reloaded.getState().profiles[0]).toMatchObject({
      id: 'mac-1',
      name: 'Renamed Mac',
      lastConnectedAt: '2026-08-09T10:11:12.000Z'
    });
    expect(reloaded.getState().settings.theme).toBe('sea-glass');
    expect(reloaded.getState().settings.clipboardSync).toBe(false);

    reloaded.deleteProfile('mac-1');
    expect(new AppStore(filePath).getState().profiles).toHaveLength(0);
  });

  it('replaces profiles and settings atomically for imports', () => {
    const store = new AppStore(filePath);
    store.replaceState([makeProfile({ id: 'imported', name: 'Imported Mac' })], {
      ...defaultSettings(),
      theme: 'rose-quartz'
    });
    const state = new AppStore(filePath).getState();
    expect(state.profiles.map((profile) => profile.id)).toEqual(['imported']);
    expect(state.settings.theme).toBe('rose-quartz');
  });

  it('normalizes invalid stored data and drops duplicate or bad profiles', () => {
    const valid = makeProfile({ id: 'valid', name: 'Valid Mac' });
    writeFileSync(
      filePath,
      JSON.stringify({
        schemaVersion: 99,
        profiles: [valid, valid, { ...valid, id: 'broken', host: '' }],
        settings: { theme: 'not-a-theme', clipboardSync: false }
      }),
      'utf8'
    );

    const store = new AppStore(filePath);
    expect(store.getState().profiles).toHaveLength(1);
    expect(store.getState().profiles[0].id).toBe('valid');
    expect(store.getState().settings.theme).toBe('midnight-sapphire');
    expect(store.getState().settings.clipboardSync).toBe(false);
    expect(store.getState().schemaVersion).toBe(1);
  });

  it('starts empty and preserves a copy when the state file is unreadable', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    writeFileSync(filePath, '{ this is not json', 'utf8');
    const store = new AppStore(filePath);
    expect(store.getState().profiles).toEqual([]);
    expect(readFileSync(filePath, 'utf8')).toBe('{ this is not json');
    expect(readdirSync(directory).some((name) => name.startsWith('config.json.corrupt-'))).toBe(true);
  });
});
