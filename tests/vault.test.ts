import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SecretVault, type EncryptionBackend, type OAuthSession } from '../src/main/vault';
import { AppError } from '../src/main/errors';

/** A deterministic stand-in for DPAPI/Keychain used only in unit tests. */
class FakeEncryption implements EncryptionBackend {
  constructor(private readonly available = true) {}

  isAvailable(): boolean {
    return this.available;
  }

  encryptString(plainText: string): Buffer {
    return Buffer.from(Array.from(Buffer.from(plainText, 'utf8'), (byte) => byte ^ 0x5a));
  }

  decryptString(encrypted: Buffer): string {
    return Buffer.from(Array.from(encrypted, (byte) => byte ^ 0x5a)).toString('utf8');
  }
}

const SECRET = 'vault-password-123';
const SESSION: OAuthSession = {
  accessToken: 'access-token-value',
  refreshToken: 'refresh-token-value',
  expiresAt: Date.UTC(2026, 4, 1),
  name: 'Test Person',
  email: 'person@example.test'
};

describe('SecretVault', () => {
  let directory: string;
  let filePath: string;
  let cipher: FakeEncryption;

  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), 'nexaleap-vault-'));
    filePath = path.join(directory, 'vault.bin');
    cipher = new FakeEncryption();
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('encrypts passwords and OAuth sessions at rest and reloads them', () => {
    const vault = new SecretVault(filePath, cipher);
    expect(vault.isAvailable()).toBe(true);
    expect(vault.getPassword('mac-1')).toBeUndefined();

    vault.setPassword('mac-1', SECRET);
    vault.setOAuth('google', SESSION);

    const stored = readFileSync(filePath, 'utf8');
    expect(stored).not.toContain(SECRET);
    expect(stored).not.toContain('access-token-value');
    expect(stored).not.toContain('person@example.test');

    const reloaded = new SecretVault(filePath, cipher);
    expect(reloaded.getPassword('mac-1')).toBe(SECRET);
    expect(reloaded.savedPasswordIds()).toEqual(['mac-1']);
    expect(reloaded.getOAuth('google')).toEqual(SESSION);
    expect(reloaded.getOAuth('microsoft')).toBeUndefined();
  });

  it('removes individual passwords and OAuth sessions and can replace the password map', () => {
    const vault = new SecretVault(filePath, cipher);
    vault.setPassword('mac-1', SECRET);
    vault.setPassword('mac-2', 'other-password');
    vault.replacePasswords({ 'mac-3': 'third-password' });
    expect(vault.savedPasswordIds()).toEqual(['mac-3']);
    expect(vault.hasPassword('mac-1')).toBe(false);

    vault.setOAuth('google', SESSION);
    vault.setOAuth('microsoft', { ...SESSION, name: 'Other' });
    vault.deleteOAuth('google');
    expect(vault.getOAuth('google')).toBeUndefined();
    expect(vault.getOAuth('microsoft')?.name).toBe('Other');

    vault.clearOAuth();
    expect(vault.getOAuth('microsoft')).toBeUndefined();
    expect(vault.getOAuth('google')).toBeUndefined();
  });

  it('refuses to save secrets when secure storage is unavailable', () => {
    const vault = new SecretVault(filePath, new FakeEncryption(false));
    expect(vault.isAvailable()).toBe(false);
    let caught: unknown;
    try {
      vault.setPassword('mac-1', SECRET);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).code).toBe('SECURE_STORAGE_UNAVAILABLE');
    expect(vault.savedPasswordIds()).toEqual([]);
  });
});
