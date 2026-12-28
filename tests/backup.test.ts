import { describe, expect, it } from 'vitest';
import {
  buildBackupSummary,
  createPortableBackup,
  parseBackupText,
  planImport,
  serializeBackup
} from '../src/main/backup';
import { AppError } from '../src/main/errors';
import type { EncryptedBackupFile, PlainBackupFile } from '@shared/backup';
import { FIXED_NOW, makeProfile, makeState } from './helpers';
import { defaultSettings } from '@shared/settings';

const PASSPHRASE = 'correct horse battery staple';
const SECRET = 'keyboard-cat-9876';

function expectAppError(action: () => unknown, code: string): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    return;
  }
  throw new Error(`Expected AppError with code ${code}`);
}

function vncState() {
  return makeState(
    [
      makeProfile({ id: 'mac-1', name: 'Studio Mac mini', host: 'mac-mini.local' }),
      makeProfile({
        id: 'pc-1',
        name: 'Office PC',
        os: 'windows',
        protocol: 'rdp',
        host: 'pc.example.test',
        port: 3389,
        username: 'AYESHA',
        vnc: { quality: 'auto', resolution: 'full', shared: true, viewOnly: false }
      })
    ],
    {
      theme: 'terracotta',
      clipboardSync: false,
      lastSyncAt: '2026-04-01T10:00:00.000Z'
    }
  );
}

function plainBackup() {
  const file = createPortableBackup({
    state: vncState(),
    savedPasswords: { 'mac-1': SECRET },
    includeSecrets: false,
    appVersion: '0.1.0',
    now: FIXED_NOW
  });
  if (file.encrypted) throw new Error('Expected a plaintext backup.');
  return file;
}

function encryptedBackup() {
  const file = createPortableBackup({
    state: vncState(),
    savedPasswords: { 'mac-1': SECRET },
    includeSecrets: true,
    passphrase: PASSPHRASE,
    appVersion: '0.1.0',
    now: FIXED_NOW
  });
  if (!file.encrypted) throw new Error('Expected an encrypted backup.');
  return file;
}

describe('portable backups', () => {
  it('exports profiles and preferences without secrets in plaintext', () => {
    const file = plainBackup();
    expect(file.encrypted).toBe(false);
    expect(file.includesSecrets).toBe(false);
    expect(file.payload.secrets).toBeUndefined();
    expect(file.payload.profiles).toHaveLength(2);

    const text = serializeBackup(file);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('"secrets"');
    expect(text).toContain('mac-mini.local');

    const parsed = parseBackupText(text);
    expect(parsed.encrypted).toBe(false);
    expect(parsed.includesSecrets).toBe(false);
    expect(parsed.payload.profiles.map((profile) => profile.id)).toEqual(['mac-1', 'pc-1']);
    expect(parsed.payload.secrets).toBeUndefined();
    expect(parsed.payload.settings.theme).toBe('terracotta');
  });

  it('requires a passphrase when saved passwords are requested', () => {
    expectAppError(
      () =>
        createPortableBackup({
          state: vncState(),
          savedPasswords: { 'mac-1': SECRET },
          includeSecrets: true,
          appVersion: '0.1.0'
        }),
      'INVALID_INPUT'
    );
    expectAppError(
      () =>
        createPortableBackup({
          state: vncState(),
          savedPasswords: { 'mac-1': SECRET },
          includeSecrets: true,
          passphrase: 'short',
          appVersion: '0.1.0'
        }),
      'INVALID_INPUT'
    );
  });

  it('encrypts secrets and profile data in an authenticated backup', () => {
    const file = encryptedBackup();
    expect(file.encrypted).toBe(true);
    expect(file.includesSecrets).toBe(true);
    expect(file.kdf).toMatchObject({ name: 'scrypt', n: 32768, r: 8, p: 1, keyLength: 32 });
    expect(file.cipher.name).toBe('aes-256-gcm');

    const text = serializeBackup(file);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('mac-mini.local');
    expect(text).not.toContain('Studio Mac mini');
    expect(text).not.toContain('"profiles"');

    expectAppError(() => parseBackupText(text), 'PASSPHRASE_REQUIRED');
    expectAppError(() => parseBackupText(text, 'definitely the wrong passphrase'), 'BACKUP_FAILED');

    const parsed = parseBackupText(text, PASSPHRASE);
    expect(parsed.encrypted).toBe(true);
    expect(parsed.includesSecrets).toBe(true);
    expect(parsed.payload.secrets).toEqual([{ id: 'mac-1', password: SECRET }]);
    expect(parsed.payload.profiles[0].host).toBe('mac-mini.local');
    expect(parsed.payload.settings.theme).toBe('terracotta');

    const summary = buildBackupSummary(parsed, 'vault.nxbox');
    expect(summary).toMatchObject({
      fileName: 'vault.nxbox',
      encrypted: true,
      includesSecrets: true,
      profileCount: 2,
      appVersion: '0.1.0',
      exportedAt: FIXED_NOW
    });
    expect(summary.profiles[0]).toMatchObject({ name: 'Studio Mac mini', protocol: 'vnc', hasSecret: true });
    expect(summary.profiles[1]).toMatchObject({ name: 'Office PC', protocol: 'rdp', hasSecret: false });
  });

  it('rejects tampered ciphertext and authenticated header values', () => {
    const file = encryptedBackup();

    const tamperedCiphertext: EncryptedBackupFile = structuredClone(file);
    tamperedCiphertext.cipher.ciphertext =
      (file.cipher.ciphertext[0] === 'A' ? 'B' : 'A') + file.cipher.ciphertext.slice(1);
    expectAppError(() => parseBackupText(serializeBackup(tamperedCiphertext), PASSPHRASE), 'BACKUP_FAILED');

    const tamperedHeader: EncryptedBackupFile = structuredClone(file);
    tamperedHeader.includesSecrets = false;
    expectAppError(() => parseBackupText(serializeBackup(tamperedHeader), PASSPHRASE), 'BACKUP_FAILED');

    const tamperedDate: EncryptedBackupFile = structuredClone(file);
    tamperedDate.exportedAt = '2030-01-01T00:00:00.000Z';
    expectAppError(() => parseBackupText(serializeBackup(tamperedDate), PASSPHRASE), 'BACKUP_FAILED');
  });

  it('can encrypt a backup that contains no passwords', () => {
    const file = createPortableBackup({
      state: vncState(),
      savedPasswords: {},
      includeSecrets: false,
      passphrase: PASSPHRASE,
      appVersion: '0.1.0'
    });
    expect(file.encrypted).toBe(true);
    expect(file.includesSecrets).toBe(false);
    expectAppError(() => parseBackupText(serializeBackup(file)), 'PASSPHRASE_REQUIRED');
    const parsed = parseBackupText(serializeBackup(file), PASSPHRASE);
    expect(parsed.includesSecrets).toBe(false);
    expect(parsed.payload.secrets).toBeUndefined();
  });

  it('refuses plaintext backups that claim to contain or actually contain passwords', () => {
    const plain = plainBackup() as PlainBackupFile;
    const claimed = structuredClone(plain);
    claimed.includesSecrets = true;
    expectAppError(() => parseBackupText(JSON.stringify(claimed)), 'IMPORT_FAILED');

    const withSecret = structuredClone(plain) as PlainBackupFile & { payload: { secrets?: unknown } };
    withSecret.payload.secrets = [{ id: 'mac-1', password: SECRET }];
    expectAppError(() => parseBackupText(JSON.stringify(withSecret)), 'IMPORT_FAILED');
  });

  it('rejects malformed files, duplicate IDs and invalid profiles', () => {
    expectAppError(() => parseBackupText('not json'), 'IMPORT_FAILED');
    expectAppError(() => parseBackupText(JSON.stringify({ format: 'something-else' })), 'IMPORT_FAILED');

    const plain = plainBackup() as PlainBackupFile;
    const duplicate = structuredClone(plain);
    duplicate.payload.profiles.push(structuredClone(duplicate.payload.profiles[0]));
    expectAppError(() => parseBackupText(JSON.stringify(duplicate)), 'IMPORT_FAILED');

    const invalid = structuredClone(plain);
    invalid.payload.profiles[0].host = '';
    expectAppError(() => parseBackupText(JSON.stringify(invalid)), 'IMPORT_FAILED');
  });
});

describe('import planning', () => {
  it('merges by profile ID while keeping local-only computers and sync metadata', () => {
    const local = makeState(
      [
        makeProfile({ id: 'mac-1', name: 'Old Mac name' }),
        makeProfile({ id: 'local-only', name: 'Local only', host: 'local.example.test' })
      ],
      { theme: 'olive-grove', lastSyncAt: '2026-04-01T10:00:00.000Z', clipboardSync: true }
    );
    const incoming = {
      profiles: [
        makeProfile({ id: 'mac-1', name: 'Imported Mac name' }),
        makeProfile({ id: 'cloud-only', name: 'From cloud', host: 'cloud.example.test' })
      ],
      settings: { ...defaultSettings(), theme: 'rose-quartz', clipboardSync: false }
    };

    const plan = planImport(local, incoming, 'merge');
    expect(plan.profiles.map((profile) => profile.id).sort()).toEqual(['cloud-only', 'local-only', 'mac-1']);
    expect(plan.profiles.find((profile) => profile.id === 'mac-1')?.name).toBe('Imported Mac name');
    expect(plan.added).toBe(1);
    expect(plan.replaced).toBe(1);
    expect(plan.settings.theme).toBe('rose-quartz');
    expect(plan.settings.clipboardSync).toBe(false);
    expect(plan.settings.lastSyncAt).toBe(local.settings.lastSyncAt);
  });

  it('replaces the local computer list in replace mode', () => {
    const local = makeState([makeProfile({ id: 'local-only', name: 'Local only' })]);
    const incoming = {
      profiles: [makeProfile({ id: 'imported', name: 'Imported' })],
      settings: { ...defaultSettings(), theme: 'sea-glass' }
    };
    const plan = planImport(local, incoming, 'replace');
    expect(plan.profiles.map((profile) => profile.id)).toEqual(['imported']);
    expect(plan.added).toBe(1);
    expect(plan.replaced).toBe(0);
    expect(plan.settings.theme).toBe('sea-glass');
  });
});
