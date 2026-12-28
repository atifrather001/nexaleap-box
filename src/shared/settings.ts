import { DEFAULT_THEME_ID, getTheme } from './themes';
import type { AppSettings, PointerSize, Protocol, ScrollSpeed, VncQuality } from './types';
import { VNC_QUALITIES } from './profiles';

export const OAUTH_CLIENT_ID_PATTERN = /^[A-Za-z0-9._~-]{8,256}$/;
export const MICROSOFT_TENANT_PATTERN = /^(common|organizations|consumers|[A-Za-z0-9][A-Za-z0-9.-]{1,252})$/i;

export const SCROLL_SPEED_LABELS: Record<ScrollSpeed, string> = { slow: 'Slow', normal: 'Normal', fast: 'Fast' };

export const POINTER_SIZE_LABELS: Record<PointerSize, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  huge: 'Extra large'
};

export function defaultSettings(): AppSettings {
  return {
    theme: DEFAULT_THEME_ID,
    defaultProtocol: 'vnc',
    defaultVncQuality: 'auto',
    fitRemoteToWindow: true,
    clipboardSync: true,
    macScrollSpeed: 'normal',
    macPointerSize: 'large',
    confirmBeforeDelete: true,
    googleClientId: '',
    microsoftClientId: '',
    microsoftTenant: 'common',
    lastSyncAt: null
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanId(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 256) : '';
}

function cleanTenant(value: unknown): string {
  const candidate = typeof value === 'string' ? value.trim() : '';
  if (!candidate) return 'common';
  return MICROSOFT_TENANT_PATTERN.test(candidate) ? candidate : 'common';
}

function cleanIsoDate(value: unknown): string | null {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
}

/** Merge persisted or imported settings over defaults, dropping unknown/invalid values. */
export function normalizeSettings(raw: unknown): AppSettings {
  const defaults = defaultSettings();
  if (!isRecord(raw)) return defaults;

  const theme = typeof raw.theme === 'string' && getTheme(raw.theme).id === raw.theme ? raw.theme : defaults.theme;
  const defaultProtocol: Protocol =
    raw.defaultProtocol === 'rdp' || raw.defaultProtocol === 'vnc' ? raw.defaultProtocol : defaults.defaultProtocol;
  const defaultVncQuality: VncQuality = VNC_QUALITIES.includes(raw.defaultVncQuality as VncQuality)
    ? (raw.defaultVncQuality as VncQuality)
    : defaults.defaultVncQuality;

  const googleClientId = cleanId(raw.googleClientId);
  const microsoftClientId = cleanId(raw.microsoftClientId);

  return {
    theme,
    defaultProtocol,
    defaultVncQuality,
    fitRemoteToWindow: typeof raw.fitRemoteToWindow === 'boolean' ? raw.fitRemoteToWindow : defaults.fitRemoteToWindow,
    clipboardSync: typeof raw.clipboardSync === 'boolean' ? raw.clipboardSync : defaults.clipboardSync,
    macScrollSpeed:
      typeof raw.macScrollSpeed === 'string' && Object.hasOwn(SCROLL_SPEED_LABELS, raw.macScrollSpeed)
        ? (raw.macScrollSpeed as ScrollSpeed)
        : defaults.macScrollSpeed,
    macPointerSize:
      typeof raw.macPointerSize === 'string' && Object.hasOwn(POINTER_SIZE_LABELS, raw.macPointerSize)
        ? (raw.macPointerSize as PointerSize)
        : defaults.macPointerSize,
    confirmBeforeDelete:
      typeof raw.confirmBeforeDelete === 'boolean' ? raw.confirmBeforeDelete : defaults.confirmBeforeDelete,
    googleClientId: OAUTH_CLIENT_ID_PATTERN.test(googleClientId) ? googleClientId : '',
    microsoftClientId: OAUTH_CLIENT_ID_PATTERN.test(microsoftClientId) ? microsoftClientId : '',
    microsoftTenant: cleanTenant(raw.microsoftTenant),
    lastSyncAt: cleanIsoDate(raw.lastSyncAt)
  };
}

/** Settings may be patched by the renderer; normalize the merged result. */
export function mergeSettings(current: AppSettings, patch: unknown): AppSettings {
  if (!isRecord(patch)) return normalizeSettings(current);
  return normalizeSettings({ ...current, ...patch });
}

export function validateOAuthClientId(value: string): boolean {
  return !value || OAUTH_CLIENT_ID_PATTERN.test(value);
}
