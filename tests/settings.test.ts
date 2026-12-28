import { describe, expect, it } from 'vitest';
import { defaultSettings, mergeSettings, normalizeSettings, validateOAuthClientId } from '@shared/settings';
import { DEFAULT_THEME_ID } from '@shared/themes';

describe('settings', () => {
  it('defaults to the Midnight Sapphire workspace with local-only preferences', () => {
    const settings = defaultSettings();
    expect(settings.theme).toBe(DEFAULT_THEME_ID);
    expect(settings.defaultProtocol).toBe('vnc');
    expect(settings.lastSyncAt).toBeNull();
    expect(settings.googleClientId).toBe('');
  });

  it('drops invalid themes, protocols, qualities and OAuth IDs', () => {
    const normalized = normalizeSettings({
      theme: 'not-a-theme',
      defaultProtocol: 'telnet',
      defaultVncQuality: 'ultra',
      fitRemoteToWindow: 'yes',
      clipboardSync: false,
      macScrollSpeed: 'toString',
      macPointerSize: 7,
      googleClientId: 'short',
      microsoftClientId: '12345678-1234-1234-1234-1234567890ab',
      microsoftTenant: 'not a tenant',
      lastSyncAt: 'not-a-date'
    });
    expect(normalized.theme).toBe(DEFAULT_THEME_ID);
    expect(normalized.defaultProtocol).toBe('vnc');
    expect(normalized.defaultVncQuality).toBe('auto');
    expect(normalized.fitRemoteToWindow).toBe(true);
    expect(normalized.clipboardSync).toBe(false);
    expect(normalized.macScrollSpeed).toBe('normal');
    expect(normalized.macPointerSize).toBe('large');
    expect(normalized.googleClientId).toBe('');
    expect(normalized.microsoftClientId).toBe('12345678-1234-1234-1234-1234567890ab');
    expect(normalized.microsoftTenant).toBe('common');
    expect(normalized.lastSyncAt).toBeNull();
  });

  it('merges patches over the current settings while preserving the sync timestamp', () => {
    const current = normalizeSettings({ ...defaultSettings(), theme: 'terracotta', lastSyncAt: '2026-04-01T10:00:00.000Z' });
    const merged = mergeSettings(current, { clipboardSync: false, theme: 'sea-glass' });
    expect(merged.theme).toBe('sea-glass');
    expect(merged.clipboardSync).toBe(false);
    expect(merged.lastSyncAt).toBe('2026-04-01T10:00:00.000Z');
  });

  it('validates public OAuth client IDs and accepts blank fields', () => {
    expect(validateOAuthClientId('')).toBe(true);
    expect(validateOAuthClientId('abc12345.apps.googleusercontent.com')).toBe(true);
    expect(validateOAuthClientId('12345678-1234-1234-1234-1234567890ab')).toBe(true);
    expect(validateOAuthClientId('bad value with spaces')).toBe(false);
    expect(validateOAuthClientId('short')).toBe(false);
  });
});
