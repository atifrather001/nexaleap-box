import type {
  ComputerProfile,
  ComputerProfileInput,
  OsKind,
  Protocol,
  RdpOptions,
  VncOptions,
  VncQuality,
  VncResolution
} from './types';

export const OS_KINDS: readonly OsKind[] = ['macos', 'windows', 'linux'];
export const PROTOCOLS: readonly Protocol[] = ['vnc', 'rdp'];
export const VNC_QUALITIES: readonly VncQuality[] = ['auto', 'best', 'balanced', 'fast'];

export const VNC_RESOLUTIONS: readonly VncResolution[] = ['full', 'high', 'medium', 'low'];

export const VNC_RESOLUTION_SCALES: Record<VncResolution, number> = { full: 1, high: 0.75, medium: 0.5, low: 0.35 };

export const OS_LABELS: Record<OsKind, string> = {
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux'
};

export const PROTOCOL_LABELS: Record<Protocol, string> = {
  vnc: 'VNC / Screen Sharing',
  rdp: 'RDP'
};

export const VNC_QUALITY_LABELS: Record<VncQuality, string> = {
  auto: 'Auto',
  best: 'Best picture',
  balanced: 'Balanced',
  fast: 'Fastest'
};

export const VNC_RESOLUTION_LABELS: Record<VncResolution, string> = {
  full: 'Same as the Mac',
  high: 'High (75%)',
  medium: 'Medium (50%)',
  low: 'Low (35%)'
};

export function defaultVncOptions(quality: VncQuality = 'auto'): VncOptions {
  return { quality, resolution: 'full', shared: true, viewOnly: false };
}

export function defaultRdpOptions(): RdpOptions {
  return { fullScreen: false, allMonitors: false, clipboard: true, audio: true };
}

export function defaultPort(protocol: Protocol): number {
  return protocol === 'rdp' ? 3389 : 5900;
}

export function emptyProfileInput(protocol: Protocol = 'vnc', quality: VncQuality = 'auto'): ComputerProfileInput {
  return {
    name: '',
    os: 'macos',
    protocol,
    host: '',
    port: defaultPort(protocol),
    username: '',
    domain: '',
    notes: '',
    vnc: defaultVncOptions(quality),
    rdp: defaultRdpOptions()
  };
}

export interface ProfileNormalizationSuccess {
  ok: true;
  input: ComputerProfileInput;
  errors: [];
}

export interface ProfileNormalizationFailure {
  ok: false;
  input: null;
  errors: string[];
}

export type ProfileNormalizationResult = ProfileNormalizationSuccess | ProfileNormalizationFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function cleanBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

/**
 * Validate and canonicalize untrusted profile input from the renderer or a backup.
 * The host is stored without brackets so Node's net module can connect to IPv6 literals.
 */
export function normalizeProfileInput(raw: unknown): ProfileNormalizationResult {
  const errors: string[] = [];
  if (!isRecord(raw)) {
    return { ok: false, input: null, errors: ['The computer profile is not a valid object.'] };
  }

  const protocol: Protocol = raw.protocol === 'rdp' ? 'rdp' : raw.protocol === 'vnc' ? 'vnc' : 'vnc';
  if (raw.protocol !== 'vnc' && raw.protocol !== 'rdp') {
    errors.push('Choose VNC / Screen Sharing or RDP.');
  }

  const name = cleanText(raw.name, 80);
  if (!name) errors.push('Give this computer a name.');

  const os: OsKind = OS_KINDS.includes(raw.os as OsKind) ? (raw.os as OsKind) : 'macos';
  if (!OS_KINDS.includes(raw.os as OsKind)) errors.push('Choose an operating system.');

  let host = cleanText(raw.host, 300).replace(/^\[(.*)\]$/, '$1');
  if (!host) {
    errors.push('Enter the Mac or PC hostname or IP address.');
  } else if (host.length > 253) {
    errors.push('The hostname or IP address is too long.');
  } else if (/[\s/\\?#@]/.test(host) || /[\u0000-\u001f\u007f]/.test(host)) {
    errors.push('The host should only be a hostname or IP address — enter the username and port separately.');
  } else if ((host.match(/:/g)?.length ?? 0) === 1) {
    errors.push('Enter the host and port separately, for example mac-mini.local and 5900.');
  }

  const rawPort = typeof raw.port === 'string' && raw.port.trim() !== '' ? Number(raw.port) : raw.port;
  const port = typeof rawPort === 'number' ? rawPort : Number.NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('The port must be a whole number between 1 and 65535.');
  }

  const username = cleanText(raw.username, 128);
  const domain = cleanText(raw.domain, 128);
  const notes = cleanText(raw.notes, 2000);

  const vncRaw = isRecord(raw.vnc) ? raw.vnc : {};
  const quality: VncQuality = VNC_QUALITIES.includes(vncRaw.quality as VncQuality)
    ? (vncRaw.quality as VncQuality)
    : 'auto';
  const resolution: VncResolution = VNC_RESOLUTIONS.includes(vncRaw.resolution as VncResolution)
    ? (vncRaw.resolution as VncResolution)
    : 'full';
  const vnc: VncOptions = {
    quality,
    resolution,
    shared: cleanBool(vncRaw.shared, true),
    viewOnly: cleanBool(vncRaw.viewOnly, false)
  };

  const rdpRaw = isRecord(raw.rdp) ? raw.rdp : {};
  const rdp: RdpOptions = {
    fullScreen: cleanBool(rdpRaw.fullScreen, false),
    allMonitors: cleanBool(rdpRaw.allMonitors, false),
    clipboard: cleanBool(rdpRaw.clipboard, true),
    audio: cleanBool(rdpRaw.audio, true)
  };

  let password: string | undefined;
  if (raw.password !== undefined && raw.password !== null) {
    if (typeof raw.password !== 'string') {
      errors.push('The saved password is not valid text.');
    } else if (raw.password.length > 512) {
      errors.push('The saved password is too long.');
    } else if (raw.password.length > 0) {
      password = raw.password;
    }
  }

  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : undefined;

  if (errors.length > 0) {
    return { ok: false, input: null, errors };
  }

  return {
    ok: true,
    errors: [],
    input: {
      ...(id ? { id } : {}),
      name,
      os,
      protocol,
      host,
      port: port as number,
      username,
      domain,
      notes,
      vnc,
      rdp,
      ...(password ? { password } : {}),
      ...(raw.removeSavedPassword === true ? { removeSavedPassword: true } : {})
    }
  };
}

/**
 * Validate an already-normalized profile input and return errors for the form.
 */
export function validateProfileDraft(draft: ComputerProfileInput): string[] {
  const result = normalizeProfileInput(draft);
  return result.ok ? [] : result.errors;
}

export interface BuildProfileOptions {
  id: string;
  existing?: ComputerProfile;
  now?: string;
}

export interface BuiltProfile {
  profile: ComputerProfile;
  password?: string;
  removeSavedPassword: boolean;
}

/**
 * Build a persisted profile record. `password` is deliberately kept out of the record
 * and returned separately so callers can store it in the encrypted vault.
 */
export function buildProfileRecord(raw: unknown, options: BuildProfileOptions): BuiltProfile {
  const result = normalizeProfileInput(raw);
  if (!result.ok || !result.input) {
    throw new Error(result.errors.join(' '));
  }
  const input = result.input;
  const now = options.now ?? new Date().toISOString();
  const existing = options.existing;
  const createdAt = existing?.createdAt ?? now;
  const lastConnectedAt = existing?.lastConnectedAt ?? null;

  return {
    profile: {
      id: existing?.id ?? options.id,
      name: input.name,
      os: input.os,
      protocol: input.protocol,
      host: input.host,
      port: input.port,
      username: input.username,
      domain: input.domain,
      notes: input.notes,
      vnc: input.vnc,
      rdp: input.rdp,
      createdAt,
      updatedAt: now,
      lastConnectedAt
    },
    password: input.password,
    removeSavedPassword: input.removeSavedPassword === true
  };
}

/**
 * Read a persisted profile (store or backup) with full structural validation.
 * Returns null if the record is not usable.
 */
export function normalizeStoredProfile(raw: unknown): ComputerProfile | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  const result = normalizeProfileInput(raw);
  if (!result.ok || !result.input) return null;
  const input = result.input;
  const createdAt = isIsoDate(raw.createdAt) ? raw.createdAt : new Date().toISOString();
  const updatedAt = isIsoDate(raw.updatedAt) ? raw.updatedAt : createdAt;
  const lastConnectedAt = isIsoDate(raw.lastConnectedAt) ? raw.lastConnectedAt : null;
  return {
    id: raw.id.trim().slice(0, 80),
    name: input.name,
    os: input.os,
    protocol: input.protocol,
    host: input.host,
    port: input.port,
    username: input.username,
    domain: input.domain,
    notes: input.notes,
    vnc: input.vnc,
    rdp: input.rdp,
    createdAt,
    updatedAt,
    lastConnectedAt
  };
}

export function profileSearchText(profile: ComputerProfile): string {
  return [profile.name, profile.host, profile.username, OS_LABELS[profile.os], PROTOCOL_LABELS[profile.protocol]]
    .join(' ')
    .toLowerCase();
}

export function profileLocation(profile: Pick<ComputerProfile, 'host' | 'port' | 'protocol'>): string {
  const defaultP = defaultPort(profile.protocol);
  return profile.port === defaultP ? profile.host : `${profile.host}:${profile.port}`;
}

export function sortProfiles(profiles: ComputerProfile[]): ComputerProfile[] {
  return [...profiles].sort((left, right) => {
    const leftStamp = left.lastConnectedAt ?? left.updatedAt;
    const rightStamp = right.lastConnectedAt ?? right.updatedAt;
    return Date.parse(rightStamp) - Date.parse(leftStamp) || left.name.localeCompare(right.name);
  });
}
