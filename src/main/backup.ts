import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import type {
  AppState,
  BackupSummary,
  ComputerProfile,
  ImportMode
} from '@shared/types';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  isBackupEnvelope,
  isEncryptedBackup,
  isPlainBackup,
  type BackupPayload,
  type EncryptedBackupFile,
  type PlainBackupFile,
  type PortableBackupFile,
  type ProfileSecret
} from '@shared/backup';
import { normalizeStoredProfile } from '@shared/profiles';
import { normalizeSettings } from '@shared/settings';
import { AppError } from './errors';

export const MIN_PASSPHRASE_LENGTH = 8;
const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
const SCRYPT_DEFAULTS = { n: 32768, r: 8, p: 1, keyLength: 32 } as const;
const SCRYPT_MAXMEM = 256 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isBase64(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value) && value.length % 4 === 0;
}

function headerAad(header: Pick<PortableBackupFile, 'exportedAt' | 'appVersion' | 'includesSecrets'>): Buffer {
  return Buffer.from(
    [BACKUP_FORMAT, BACKUP_VERSION, header.exportedAt, header.appVersion, header.includesSecrets].join('|'),
    'utf8'
  );
}

function assertEnvelopeHeader(value: unknown): asserts value is PortableBackupFile {
  if (!isBackupEnvelope(value)) {
    throw new AppError('IMPORT_FAILED', 'This file is not a NexaLeap Box backup.');
  }
  if (!isIsoDate(value.exportedAt)) {
    throw new AppError('IMPORT_FAILED', 'The backup has an invalid export date.');
  }
  if (typeof value.appVersion !== 'string' || typeof value.includesSecrets !== 'boolean') {
    throw new AppError('IMPORT_FAILED', 'The backup header is incomplete.');
  }
}

function validateKdf(file: EncryptedBackupFile): void {
  const { kdf } = file;
  if (
    kdf.name !== 'scrypt' ||
    !isBase64(kdf.salt) ||
    Buffer.from(kdf.salt, 'base64').length < 16 ||
    Buffer.from(kdf.salt, 'base64').length > 64 ||
    !Number.isInteger(kdf.n) ||
    kdf.n < 16384 ||
    kdf.n > 1048576 ||
    (kdf.n & (kdf.n - 1)) !== 0 ||
    !Number.isInteger(kdf.r) ||
    kdf.r < 1 ||
    kdf.r > 16 ||
    !Number.isInteger(kdf.p) ||
    kdf.p < 1 ||
    kdf.p > 4 ||
    kdf.keyLength !== 32
  ) {
    throw new AppError('IMPORT_FAILED', 'The backup uses unsupported encryption settings.');
  }
}

function deriveKey(passphrase: string, salt: Buffer, params: { n: number; r: number; p: number; keyLength: number }): Buffer {
  return scryptSync(passphrase, salt, params.keyLength, {
    N: params.n,
    r: params.r,
    p: params.p,
    maxmem: SCRYPT_MAXMEM
  });
}

function decodePayload(raw: unknown, expectSecrets: boolean): BackupPayload {
  if (!isRecord(raw) || !Array.isArray(raw.profiles) || !isRecord(raw.settings)) {
    throw new AppError('IMPORT_FAILED', 'The backup does not contain a configuration.');
  }

  const profiles: ComputerProfile[] = [];
  const seen = new Set<string>();
  for (const entry of raw.profiles) {
    const profile = normalizeStoredProfile(entry);
    if (!profile) {
      throw new AppError('IMPORT_FAILED', 'The backup contains an invalid computer profile.');
    }
    if (seen.has(profile.id)) {
      throw new AppError('IMPORT_FAILED', 'The backup contains duplicate computer profile IDs.');
    }
    seen.add(profile.id);
    profiles.push(profile);
  }

  let secrets: ProfileSecret[] | undefined;
  if (raw.secrets !== undefined && raw.secrets !== null) {
    if (!Array.isArray(raw.secrets)) {
      throw new AppError('IMPORT_FAILED', 'The backup contains an invalid password section.');
    }
    secrets = [];
    for (const entry of raw.secrets) {
      if (!isRecord(entry) || typeof entry.id !== 'string' || typeof entry.password !== 'string' || !entry.password) {
        throw new AppError('IMPORT_FAILED', 'The backup contains an invalid saved password.');
      }
      if (!seen.has(entry.id)) {
        throw new AppError('IMPORT_FAILED', 'The backup contains a password for an unknown computer.');
      }
      secrets.push({ id: entry.id, password: entry.password });
    }
  }

  if (expectSecrets && (!secrets || secrets.length === 0)) {
    throw new AppError('IMPORT_FAILED', 'This backup claims to contain passwords but does not.');
  }
  if (!expectSecrets && secrets && secrets.length > 0) {
    throw new AppError('IMPORT_FAILED', 'A plaintext backup must not contain saved passwords.');
  }

  return {
    profiles,
    settings: normalizeSettings(raw.settings),
    ...(secrets && secrets.length > 0 ? { secrets } : {})
  };
}

function decryptEnvelope(file: EncryptedBackupFile, passphrase: string): BackupPayload {
  validateKdf(file);
  if (
    file.cipher.name !== 'aes-256-gcm' ||
    !isBase64(file.cipher.iv) ||
    Buffer.from(file.cipher.iv, 'base64').length !== 12 ||
    !isBase64(file.cipher.tag) ||
    Buffer.from(file.cipher.tag, 'base64').length !== 16 ||
    !isBase64(file.cipher.ciphertext) ||
    file.cipher.ciphertext.length > MAX_BACKUP_BYTES * 2
  ) {
    throw new AppError('IMPORT_FAILED', 'The encrypted backup is malformed.');
  }

  let plaintext: string;
  try {
    const key = deriveKey(passphrase, Buffer.from(file.kdf.salt, 'base64'), file.kdf);
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(file.cipher.iv, 'base64'));
    decipher.setAAD(headerAad(file));
    decipher.setAuthTag(Buffer.from(file.cipher.tag, 'base64'));
    plaintext = Buffer.concat([
      decipher.update(Buffer.from(file.cipher.ciphertext, 'base64')),
      decipher.final()
    ]).toString('utf8');
    key.fill(0);
  } catch {
    throw new AppError('BACKUP_FAILED', 'The passphrase is incorrect or the backup is damaged.');
  }

  let raw: unknown;
  try {
    raw = JSON.parse(plaintext);
  } catch {
    throw new AppError('IMPORT_FAILED', 'The decrypted backup is not valid JSON.');
  }
  return decodePayload(raw, file.includesSecrets);
}

export interface ParsedBackup {
  envelope: PortableBackupFile;
  payload: BackupPayload;
  encrypted: boolean;
  includesSecrets: boolean;
}

/**
 * Parse and validate backup text. Encrypted backups require their passphrase.
 * All profiles and settings are normalized through the same code path used by the store.
 */
export function parseBackupText(text: string, passphrase?: string): ParsedBackup {
  if (Buffer.byteLength(text, 'utf8') > MAX_BACKUP_BYTES) {
    throw new AppError('IMPORT_FAILED', 'This backup is too large to import.');
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AppError('IMPORT_FAILED', 'This file is not valid JSON.');
  }
  assertEnvelopeHeader(raw);

  if (isPlainBackup(raw)) {
    if (raw.includesSecrets) {
      throw new AppError('IMPORT_FAILED', 'A plaintext backup must not claim to contain saved passwords.');
    }
    const payload = decodePayload(raw.payload, false);
    return { envelope: raw, payload, encrypted: false, includesSecrets: false };
  }

  if (!passphrase) {
    throw new AppError('PASSPHRASE_REQUIRED', 'This backup is encrypted. Enter its passphrase to continue.');
  }
  const payload = decryptEnvelope(raw, passphrase);
  return {
    envelope: raw,
    payload,
    encrypted: true,
    includesSecrets: payload.secrets !== undefined && payload.secrets.length > 0
  };
}

/** Inspect only the outer layer, used before asking for a passphrase. */
export function inspectBackupEnvelopeText(text: string): { encrypted: boolean; includesSecrets: boolean; fileNameAppVersion: string } {
  if (Buffer.byteLength(text, 'utf8') > MAX_BACKUP_BYTES) {
    throw new AppError('IMPORT_FAILED', 'This backup is too large to import.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AppError('IMPORT_FAILED', 'This file is not valid JSON.');
  }
  assertEnvelopeHeader(raw);
  const envelope = raw as PortableBackupFile;
  return { encrypted: envelope.encrypted, includesSecrets: envelope.includesSecrets, fileNameAppVersion: envelope.appVersion };
}

export interface CreateBackupOptions {
  state: AppState;
  savedPasswords: Record<string, string>;
  includeSecrets: boolean;
  passphrase?: string;
  appVersion: string;
  now?: string;
}

/**
 * Build a portable backup. Secrets are included only when explicitly requested
 * and are always encrypted with a passphrase. There is no plaintext-secret mode.
 */
export function createPortableBackup(options: CreateBackupOptions): PortableBackupFile {
  const { state, includeSecrets, passphrase } = options;
  if (passphrase !== undefined && passphrase.length > 0 && passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new AppError('INVALID_INPUT', `Use at least ${MIN_PASSPHRASE_LENGTH} characters for the backup passphrase.`);
  }
  if (includeSecrets && !passphrase) {
    throw new AppError('INVALID_INPUT', 'A passphrase is required to include saved passwords in a backup.');
  }

  const exportedAt = options.now ?? new Date().toISOString();
  const profileIds = new Set(state.profiles.map((profile) => profile.id));
  const secrets: ProfileSecret[] = [];
  if (includeSecrets) {
    for (const [id, password] of Object.entries(options.savedPasswords)) {
      if (password && profileIds.has(id)) secrets.push({ id, password });
    }
  }

  const payload: BackupPayload = {
    profiles: state.profiles,
    settings: state.settings,
    ...(secrets.length > 0 ? { secrets } : {})
  };
  const includesSecrets = secrets.length > 0;
  const header = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    appVersion: options.appVersion,
    includesSecrets
  } as const;

  if (!passphrase) {
    const plain: PlainBackupFile = { ...header, encrypted: false, payload };
    return plain;
  }

  const salt = randomBytes(32);
  const key = deriveKey(passphrase, salt, SCRYPT_DEFAULTS);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(headerAad(header));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();
  key.fill(0);

  return {
    ...header,
    encrypted: true,
    kdf: {
      name: 'scrypt',
      salt: salt.toString('base64'),
      n: SCRYPT_DEFAULTS.n,
      r: SCRYPT_DEFAULTS.r,
      p: SCRYPT_DEFAULTS.p,
      keyLength: SCRYPT_DEFAULTS.keyLength
    },
    cipher: {
      name: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: ciphertext.toString('base64')
    }
  };
}

export function serializeBackup(file: PortableBackupFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

export function buildBackupSummary(backup: ParsedBackup, fileName: string): BackupSummary {
  const secretIds = new Set((backup.payload.secrets ?? []).map((secret) => secret.id));
  return {
    fileName,
    encrypted: backup.encrypted,
    includesSecrets: backup.includesSecrets,
    exportedAt: backup.envelope.exportedAt,
    appVersion: backup.envelope.appVersion,
    profileCount: backup.payload.profiles.length,
    profiles: backup.payload.profiles.map((profile) => ({
      name: profile.name,
      protocol: profile.protocol,
      host: profile.host,
      port: profile.port,
      hasSecret: secretIds.has(profile.id)
    })),
    theme: backup.payload.settings.theme
  };
}

export interface ImportPlan {
  profiles: ComputerProfile[];
  settings: AppState['settings'];
  added: number;
  replaced: number;
}

/**
 * Pure profile/settings merge. Secret merging is handled by the controller.
 */
export function planImport(
  local: AppState,
  imported: BackupPayload,
  mode: ImportMode
): ImportPlan {
  const currentById = new Map(local.profiles.map((profile) => [profile.id, profile]));
  const importedIds = new Set(imported.profiles.map((profile) => profile.id));
  let profiles: ComputerProfile[];
  let added = 0;
  let replaced = 0;

  if (mode === 'replace') {
    profiles = structuredClone(imported.profiles);
    added = imported.profiles.filter((profile) => !currentById.has(profile.id)).length;
    replaced = imported.profiles.length - added;
  } else {
    for (const profile of imported.profiles) {
      if (currentById.has(profile.id)) replaced += 1;
      else added += 1;
    }
    profiles = [
      ...local.profiles.filter((profile) => !importedIds.has(profile.id)),
      ...structuredClone(imported.profiles)
    ];
  }

  return {
    profiles,
    settings: { ...normalizeSettings(imported.settings), lastSyncAt: local.settings.lastSyncAt },
    added,
    replaced
  };
}

export { isEncryptedBackup, isPlainBackup };
