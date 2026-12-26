import { safeStorage } from 'electron';
import type { EncryptionBackend } from './vault';

/**
 * Electron safeStorage backend. On Windows this is DPAPI-backed encryption
 * scoped to the signed-in Windows user; on macOS it is Keychain-backed.
 */
export const electronEncryption: EncryptionBackend = {
  isAvailable: () => safeStorage.isEncryptionAvailable(),
  encryptString: (plainText) => safeStorage.encryptString(plainText),
  decryptString: (encrypted) => safeStorage.decryptString(encrypted)
};
