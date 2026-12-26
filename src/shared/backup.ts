import type { AppSettings, ComputerProfile } from './types';

export const BACKUP_FORMAT = 'nexaleap-box-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_EXTENSION = 'nxbox';
export const BACKUP_APP_FOLDER_PATH = 'nexaleap-box/backup.nxbox';
export const BACKUP_DRIVE_FILE_NAME = 'nexaleap-box-backup.nxbox';

export interface ProfileSecret {
  id: string;
  password: string;
}

export interface BackupPayload {
  profiles: ComputerProfile[];
  settings: AppSettings;
  /** Present only in encrypted backups exported with saved passwords. */
  secrets?: ProfileSecret[];
}

export interface ScryptParameters {
  name: 'scrypt';
  salt: string;
  n: number;
  r: number;
  p: number;
  keyLength: number;
}

export interface AesGcmParameters {
  name: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface BackupFileHeader {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  appVersion: string;
  includesSecrets: boolean;
}

export interface PlainBackupFile extends BackupFileHeader {
  encrypted: false;
  payload: BackupPayload;
}

export interface EncryptedBackupFile extends BackupFileHeader {
  encrypted: true;
  kdf: ScryptParameters;
  cipher: AesGcmParameters;
}

export type PortableBackupFile = PlainBackupFile | EncryptedBackupFile;

export function isPlainBackup(value: unknown): value is PlainBackupFile {
  return (
    isRecord(value) &&
    value.format === BACKUP_FORMAT &&
    value.version === BACKUP_VERSION &&
    value.encrypted === false &&
    isRecord(value.payload) &&
    Array.isArray(value.payload.profiles) &&
    isRecord(value.payload.settings)
  );
}

export function isEncryptedBackup(value: unknown): value is EncryptedBackupFile {
  return (
    isRecord(value) &&
    value.format === BACKUP_FORMAT &&
    value.version === BACKUP_VERSION &&
    value.encrypted === true &&
    isRecord(value.kdf) &&
    value.kdf.name === 'scrypt' &&
    isRecord(value.cipher) &&
    value.cipher.name === 'aes-256-gcm'
  );
}

export function isBackupEnvelope(value: unknown): value is PortableBackupFile {
  return isPlainBackup(value) || isEncryptedBackup(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
