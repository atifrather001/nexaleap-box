import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { OAuthProvider } from '@shared/types';
import { AppError } from './errors';

export interface OAuthSession {
  accessToken: string;
  refreshToken: string;
  /** Unix epoch milliseconds. */
  expiresAt: number;
  name: string;
  email: string;
}

interface VaultData {
  version: 1;
  passwords: Record<string, string>;
  oauth: Partial<Record<OAuthProvider, OAuthSession>>;
}

export interface EncryptionBackend {
  isAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

interface StoredVaultFile {
  version: 1;
  data: string;
}

function emptyVault(): VaultData {
  return { version: 1, passwords: {}, oauth: {} };
}

/**
 * Per-user encrypted storage for VNC passwords and OAuth tokens. On Windows
 * the encryption backend is Electron safeStorage (DPAPI, tied to this user).
 * Secrets never enter profiles.json, backups (unless the user explicitly
 * requests an encrypted backup), IPC snapshots or cloud sync files.
 */
export class SecretVault {
  private data: VaultData = emptyVault();
  private encryptionAvailable: boolean;
  private loaded = false;

  constructor(
    private readonly filePath: string,
    private readonly encryption: EncryptionBackend
  ) {
    this.encryptionAvailable = encryption.isAvailable();
  }

  isAvailable(): boolean {
    return this.encryptionAvailable;
  }

  private load(): void {
    if (this.loaded) return;
    this.loaded = true;
    if (!existsSync(this.filePath)) {
      this.data = emptyVault();
      return;
    }
    if (!this.encryptionAvailable) {
      console.warn('[vault] Encrypted vault exists but secure storage is unavailable.');
      this.data = emptyVault();
      return;
    }
    try {
      const stored = JSON.parse(readFileSync(this.filePath, 'utf8')) as StoredVaultFile;
      const decrypted = this.encryption.decryptString(Buffer.from(stored.data, 'base64'));
      const parsed = JSON.parse(decrypted) as Partial<VaultData>;
      this.data = {
        version: 1,
        passwords: isRecord(parsed.passwords) ? { ...parsed.passwords } : {},
        oauth: isRecord(parsed.oauth) ? { ...parsed.oauth } : {}
      };
      // Defensive cleanup of malformed entries.
      for (const [id, password] of Object.entries(this.data.passwords)) {
        if (typeof password !== 'string') delete this.data.passwords[id];
      }
    } catch (error) {
      console.warn('[vault] Could not decrypt vault; saved secrets were not loaded.', error);
      try {
        const corruptPath = `${this.filePath}.corrupt-${Date.now()}`;
        writeFileSync(corruptPath, readFileSync(this.filePath));
      } catch {
        // Best effort only.
      }
      this.data = emptyVault();
    }
  }

  private requireEncryption(): void {
    if (!this.encryptionAvailable) {
      throw new AppError(
        'SECURE_STORAGE_UNAVAILABLE',
        'Secure storage is not available, so NexaLeap Box cannot save passwords or sign-in tokens on this computer.'
      );
    }
  }

  private save(): void {
    this.load();
    this.requireEncryption();
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    const plain = JSON.stringify(this.data);
    const encrypted = this.encryption.encryptString(plain);
    const outer: StoredVaultFile = { version: 1, data: encrypted.toString('base64') };
    const temporaryPath = `${this.filePath}.tmp`;
    writeFileSync(temporaryPath, JSON.stringify(outer), { encoding: 'utf8', mode: 0o600 });
    renameSync(temporaryPath, this.filePath);
  }

  savedPasswordIds(): string[] {
    this.load();
    return Object.keys(this.data.passwords);
  }

  hasPassword(profileId: string): boolean {
    this.load();
    return typeof this.data.passwords[profileId] === 'string' && this.data.passwords[profileId].length > 0;
  }

  getPassword(profileId: string): string | undefined {
    this.load();
    return this.data.passwords[profileId];
  }

  setPassword(profileId: string, password: string | null | undefined): void {
    this.load();
    if (!password) {
      if (profileId in this.data.passwords) {
        delete this.data.passwords[profileId];
        this.save();
      }
      return;
    }
    this.requireEncryption();
    this.data.passwords[profileId] = password;
    this.save();
  }

  replacePasswords(passwords: Record<string, string>): void {
    this.load();
    this.requireEncryption();
    this.data.passwords = { ...passwords };
    this.save();
  }

  getOAuth(provider: OAuthProvider): OAuthSession | undefined {
    this.load();
    const session = this.data.oauth[provider];
    return session ? { ...session } : undefined;
  }

  setOAuth(provider: OAuthProvider, session: OAuthSession): void {
    this.load();
    this.requireEncryption();
    this.data.oauth[provider] = { ...session };
    this.save();
  }

  deleteOAuth(provider: OAuthProvider): void {
    this.load();
    if (provider in this.data.oauth) {
      delete this.data.oauth[provider];
      this.save();
    }
  }

  clearOAuth(): void {
    this.load();
    if (Object.keys(this.data.oauth).length === 0) return;
    this.data.oauth = {};
    this.save();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
