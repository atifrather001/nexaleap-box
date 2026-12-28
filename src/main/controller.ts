import { randomUUID } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserWindow, clipboard, dialog } from 'electron';
import type {
  AccountInfo,
  AppSettings,
  BackupSummary,
  BootstrapData,
  CloudResult,
  ComputerProfile,
  ComputerProfileInput,
  ConnectionTestResult,
  ExportOptions,
  ExportResult,
  ImportMode,
  ImportResult,
  ImportSelection,
  OAuthEvent,
  OAuthProvider,
  StateSnapshot,
  VncCredentialSaveRequest,
  VncSessionDescriptor,
  VncStartRequest
} from '@shared/types';
import {
  APP_NAME,
  ISSUES_URL,
  REPOSITORY_URL,
  RELEASES_URL
} from '@shared/types';
import {
  buildProfileRecord,
  normalizeProfileInput
} from '@shared/profiles';
import {
  MICROSOFT_TENANT_PATTERN,
  mergeSettings,
  validateOAuthClientId
} from '@shared/settings';
import { getTheme } from '@shared/themes';
import { BACKUP_EXTENSION } from '@shared/backup';
import { AppStore } from './store';
import { SecretVault } from './vault';
import { electronEncryption } from './electronCrypto';
import { OAuthService, type OAuthClientConfig } from './oauth';
import { CloudService } from './cloud';
import { UpdateService, type UpdateServiceOptions } from './updates';
import { VncProxyManager } from './vncProxy';
import { testTcpConnection } from './network';
import { launchWindowsRdp } from './rdp';
import {
  buildBackupSummary,
  createPortableBackup,
  inspectBackupEnvelopeText,
  parseBackupText,
  planImport,
  serializeBackup,
  type ParsedBackup
} from './backup';
import { AppError, asAppError, errorText } from './errors';

const PENDING_IMPORT_TTL_MS = 15 * 60 * 1000;
const MAX_IMPORT_FILE_BYTES = 32 * 1024 * 1024;
const MAX_CLIPBOARD_TEXT = 2_000_000;

export interface ControllerOptions {
  userDataDirectory: string;
  version: string;
  sendOAuthEvent: (event: OAuthEvent) => void;
  openExternal: (url: string) => Promise<void>;
  updates: Omit<UpdateServiceOptions, 'version'>;
}

interface PendingImport {
  token: string;
  fileName: string;
  text: string;
  createdAt: number;
  parsed: ParsedBackup | null;
}

function cleanEnvClientId(value: string | undefined): string {
  const candidate = (value ?? '').trim();
  return validateOAuthClientId(candidate) && candidate ? candidate : '';
}

function cleanEnvTenant(value: string | undefined): string {
  const candidate = (value ?? '').trim();
  return candidate && MICROSOFT_TENANT_PATTERN.test(candidate) ? candidate : '';
}

function passwordMap(currentProfiles: ComputerProfile[], vault: SecretVault): Record<string, string> {
  const map: Record<string, string> = {};
  for (const profile of currentProfiles) {
    const password = vault.getPassword(profile.id);
    if (password) map[profile.id] = password;
  }
  return map;
}

function samePasswordMap(left: Record<string, string>, right: Record<string, string>): boolean {
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every((key, index) => key === rightKeys[index] && left[key] === right[key])
  );
}

function defaultBackupName(): string {
  return `NexaLeap-Box-Backup-${new Date().toISOString().slice(0, 10)}.${BACKUP_EXTENSION}`;
}

function osLabel(): string {
  const architecture =
    process.arch === 'x64' ? 'AMD64' : process.arch === 'ia32' ? 'x86' : process.arch === 'arm64' ? 'ARM64' : process.arch;
  if (process.platform === 'win32') {
    const build = Number(os.release().split('.')[2] ?? 0);
    return `Windows ${build >= 22000 ? '11' : '10'} (${architecture})`;
  }
  if (process.platform === 'darwin') return `macOS (${architecture})`;
  if (process.platform === 'linux') return `Linux (${architecture})`;
  return `${process.platform} (${architecture})`;
}

export class AppController {
  readonly store: AppStore;
  readonly vault: SecretVault;
  readonly vncProxy = new VncProxyManager();
  readonly oauth: OAuthService;
  readonly cloud: CloudService;
  readonly updates: UpdateService;
  private readonly pendingImports = new Map<string, PendingImport>();
  private readonly envOAuth: OAuthClientConfig;

  constructor(private readonly options: ControllerOptions) {
    const userData = options.userDataDirectory;
    this.store = new AppStore(path.join(userData, 'config.json'));
    this.vault = new SecretVault(path.join(userData, 'vault.bin'), electronEncryption);
    this.envOAuth = {
      googleClientId: cleanEnvClientId(process.env.NEXALEAP_GOOGLE_CLIENT_ID),
      microsoftClientId: cleanEnvClientId(process.env.NEXALEAP_MICROSOFT_CLIENT_ID),
      microsoftTenant: cleanEnvTenant(process.env.NEXALEAP_MICROSOFT_TENANT)
    };
    this.oauth = new OAuthService({
      vault: this.vault,
      sendEvent: options.sendOAuthEvent,
      openExternal: options.openExternal,
      getConfig: () => this.effectiveOAuthConfig()
    });
    this.cloud = new CloudService(this.oauth);
    this.updates = new UpdateService({ ...options.updates, version: options.version });
  }

  dispose(): void {
    this.vncProxy.closeAll();
    this.oauth.cancelAll();
    this.updates.cancel();
  }

  private effectiveOAuthConfig(): OAuthClientConfig {
    const settings = this.store.getState().settings;
    const tenant =
      this.envOAuth.microsoftTenant && settings.microsoftTenant === 'common'
        ? this.envOAuth.microsoftTenant
        : settings.microsoftTenant;
    return {
      googleClientId: settings.googleClientId || this.envOAuth.googleClientId,
      microsoftClientId: settings.microsoftClientId || this.envOAuth.microsoftClientId,
      microsoftTenant: tenant || 'common'
    };
  }

  private accountFor(state: ReturnType<AppStore['getState']>): AccountInfo | null {
    for (const provider of ['google', 'microsoft'] as const) {
      const session = this.oauth.getSignedInSession(provider);
      if (session) {
        return {
          provider,
          name: session.name,
          email: session.email,
          lastSyncAt: state.settings.lastSyncAt
        };
      }
    }
    return null;
  }

  private snapshot(): StateSnapshot {
    const state = this.store.getState();
    return {
      state,
      savedPasswordIds: this.vault.savedPasswordIds(),
      account: this.accountFor(state)
    };
  }

  getBootstrap(): BootstrapData {
    const oauthConfig = this.effectiveOAuthConfig();
    return {
      ...this.snapshot(),
      appName: APP_NAME,
      version: this.options.version,
      repositoryUrl: REPOSITORY_URL,
      releasesUrl: RELEASES_URL,
      issuesUrl: ISSUES_URL,
      secureStorageAvailable: this.vault.isAvailable(),
      runtime: {
        electron: process.versions.electron ?? 'unknown',
        chromium: process.versions.chrome ?? 'unknown',
        node: process.versions.node ?? 'unknown',
        noVnc: '1.7.0',
        osLabel: osLabel()
      },
      oauth: {
        google: {
          provider: 'google',
          clientId: oauthConfig.googleClientId,
          configured: Boolean(oauthConfig.googleClientId)
        },
        microsoft: {
          provider: 'microsoft',
          clientId: oauthConfig.microsoftClientId,
          configured: Boolean(oauthConfig.microsoftClientId),
          tenant: oauthConfig.microsoftTenant
        }
      }
    };
  }

  saveProfile(raw: ComputerProfileInput): { snapshot: StateSnapshot; profileId: string } {
    const normalized = normalizeProfileInput(raw);
    if (!normalized.ok || !normalized.input) {
      throw new AppError('INVALID_INPUT', normalized.errors[0] ?? 'The computer profile is not valid.');
    }
    const input = normalized.input;
    const profileId = input.id || randomUUID();
    const existing = input.id ? this.store.getState().profiles.find((entry) => entry.id === input.id) : undefined;
    if (input.id && !existing) {
      throw new AppError('NOT_FOUND', 'That saved computer no longer exists.');
    }
    if (input.password && input.removeSavedPassword) {
      throw new AppError('INVALID_INPUT', 'Choose a new saved password or remove the old one — not both.');
    }
    if (input.protocol === 'rdp' && input.password) {
      throw new AppError('INVALID_INPUT', 'NexaLeap Box does not store RDP passwords. Windows Remote Desktop will ask securely.');
    }
    if (input.password && !this.vault.isAvailable()) {
      throw new AppError(
        'SECURE_STORAGE_UNAVAILABLE',
        'Secure storage is not available, so the password cannot be saved on this computer.'
      );
    }

    const built = buildProfileRecord(input, {
      id: profileId,
      existing,
      now: new Date().toISOString()
    });

    if (built.password) this.vault.setPassword(profileId, built.password);
    else if (built.removeSavedPassword) this.vault.setPassword(profileId, null);
    else if (built.profile.protocol === 'rdp' && existing && this.vault.hasPassword(profileId)) {
      this.vault.setPassword(profileId, null);
    }

    this.store.upsertProfile(built.profile);
    return { snapshot: this.snapshot(), profileId };
  }

  deleteProfile(profileId: string): StateSnapshot {
    if (typeof profileId !== 'string' || !profileId) throw new AppError('INVALID_INPUT', 'Missing computer profile.');
    const existing = this.store.getState().profiles.find((entry) => entry.id === profileId);
    if (!existing) throw new AppError('NOT_FOUND', 'That saved computer no longer exists.');
    this.vncProxy.stopForProfile(profileId);
    this.store.deleteProfile(profileId);
    this.vault.setPassword(profileId, null);
    return this.snapshot();
  }

  markConnected(profileId: string): StateSnapshot {
    if (typeof profileId !== 'string' || !profileId) throw new AppError('INVALID_INPUT', 'Missing computer profile.');
    if (!this.store.getState().profiles.some((entry) => entry.id === profileId)) {
      throw new AppError('NOT_FOUND', 'That saved computer no longer exists.');
    }
    this.store.markConnected(profileId);
    return this.snapshot();
  }

  updateSettings(patch: Partial<AppSettings>): StateSnapshot {
    if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
      throw new AppError('INVALID_INPUT', 'Settings update is not valid.');
    }
    if ('theme' in patch && (typeof patch.theme !== 'string' || getTheme(patch.theme).id !== patch.theme)) {
      throw new AppError('INVALID_INPUT', 'That colour theme does not exist.');
    }
    if ('googleClientId' in patch && (typeof patch.googleClientId !== 'string' || !validateOAuthClientId(patch.googleClientId))) {
      throw new AppError('INVALID_INPUT', 'That Google OAuth client ID does not look valid.');
    }
    if (
      'microsoftClientId' in patch &&
      (typeof patch.microsoftClientId !== 'string' || !validateOAuthClientId(patch.microsoftClientId))
    ) {
      throw new AppError('INVALID_INPUT', 'That Microsoft OAuth client ID does not look valid.');
    }
    if (
      'microsoftTenant' in patch &&
      (typeof patch.microsoftTenant !== 'string' || !MICROSOFT_TENANT_PATTERN.test(patch.microsoftTenant))
    ) {
      throw new AppError('INVALID_INPUT', 'Use a valid Microsoft tenant ID, domain, common, organizations or consumers.');
    }

    const current = this.store.getState().settings;
    // Sync metadata is owned by the cloud-sync engine, not by renderer settings patches.
    const merged = mergeSettings(current, { ...patch, lastSyncAt: current.lastSyncAt });
    this.store.updateSettings(merged);
    return this.snapshot();
  }

  async testConnection(payload: { host: string; port: number }): Promise<ConnectionTestResult> {
    return testTcpConnection(payload?.host, payload?.port);
  }

  private buildVncDescriptor(
    profile: ComputerProfile,
    username: string,
    password: string | undefined,
    sessionId: string,
    wsUrl: string
  ): VncSessionDescriptor {
    return {
      sessionId,
      wsUrl,
      host: profile.host,
      port: profile.port,
      ...(username ? { username } : {}),
      ...(password ? { password } : {}),
      hasSavedPassword: this.vault.hasPassword(profile.id)
    };
  }

  private async persistVncCredentials(profile: ComputerProfile, username: string, password: string): Promise<void> {
    if (!this.vault.isAvailable()) {
      throw new AppError(
        'SECURE_STORAGE_UNAVAILABLE',
        'Secure storage is not available, so credentials cannot be remembered on this computer.'
      );
    }
    this.vault.setPassword(profile.id, password);
    if (username !== profile.username) {
      this.store.upsertProfile({ ...profile, username, updatedAt: new Date().toISOString() });
    }
  }

  rememberVncCredentials(request: VncCredentialSaveRequest): StateSnapshot {
    if (typeof request !== 'object' || request === null) throw new AppError('INVALID_INPUT', 'Missing credentials.');
    if (typeof request.profileId !== 'string' || !request.profileId) throw new AppError('INVALID_INPUT', 'Missing computer profile.');
    const profile = this.store.getState().profiles.find((entry) => entry.id === request.profileId);
    if (!profile) throw new AppError('NOT_FOUND', 'That saved computer no longer exists.');
    if (profile.protocol !== 'vnc') throw new AppError('INVALID_INPUT', 'Credentials can only be saved for VNC profiles.');
    if (typeof request.username !== 'string' || request.username.length > 128) {
      throw new AppError('INVALID_INPUT', 'The username is too long.');
    }
    if (typeof request.password !== 'string' || !request.password || request.password.length > 512) {
      throw new AppError('INVALID_INPUT', 'Enter a password to remember.');
    }
    this.persistVncCredentials(profile, request.username.trim(), request.password);
    return this.snapshot();
  }

  async startVnc(request: VncStartRequest): Promise<VncSessionDescriptor> {
    if (typeof request !== 'object' || request === null || typeof request.profileId !== 'string') {
      throw new AppError('INVALID_INPUT', 'Missing computer profile.');
    }
    const profile = this.store.getState().profiles.find((entry) => entry.id === request.profileId);
    if (!profile) throw new AppError('NOT_FOUND', 'That saved computer no longer exists.');
    if (profile.protocol !== 'vnc') throw new AppError('VNC_FAILED', 'This profile is configured for RDP, not VNC.');

    let username = profile.username;
    if (request.username !== undefined) {
      if (typeof request.username !== 'string' || request.username.length > 128) {
        throw new AppError('INVALID_INPUT', 'The username is too long.');
      }
      username = request.username.trim();
    }

    let providedPassword: string | undefined;
    if (request.password !== undefined) {
      if (typeof request.password !== 'string' || request.password.length > 512) {
        throw new AppError('INVALID_INPUT', 'The password is too long.');
      }
      providedPassword = request.password || undefined;
    }

    if (providedPassword && request.rememberPassword) {
      await this.persistVncCredentials(profile, username, providedPassword);
    }

    const savedPassword = this.vault.getPassword(profile.id);
    const password = providedPassword ?? savedPassword;

    let bridge: { sessionId: string; wsUrl: string };
    try {
      bridge = await this.vncProxy.create(profile.id, profile.host, profile.port);
    } catch (error) {
      throw asAppError(error, 'VNC_FAILED', 'Could not start the local VNC connection bridge.');
    }
    return this.buildVncDescriptor(profile, username, password, bridge.sessionId, bridge.wsUrl);
  }

  stopVnc(sessionId: string): { stopped: boolean } {
    if (typeof sessionId !== 'string' || !sessionId) return { stopped: false };
    return { stopped: this.vncProxy.stop(sessionId) };
  }

  async launchRdp(profileId: string): Promise<{ launched: true; snapshot: StateSnapshot }> {
    if (typeof profileId !== 'string' || !profileId) throw new AppError('INVALID_INPUT', 'Missing computer profile.');
    const profile = this.store.getState().profiles.find((entry) => entry.id === profileId);
    if (!profile) throw new AppError('NOT_FOUND', 'That saved computer no longer exists.');
    if (profile.protocol !== 'rdp') throw new AppError('RDP_FAILED', 'This profile is configured for VNC, not RDP.');
    await launchWindowsRdp(profile);
    this.store.markConnected(profile.id);
    return { launched: true, snapshot: this.snapshot() };
  }

  async openExternal(url: string): Promise<{ opened: boolean }> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new AppError('INVALID_URL', 'That link is not valid.');
    }
    if (parsed.protocol !== 'https:') throw new AppError('INVALID_URL', 'Only secure https links can be opened.');
    await this.options.openExternal(parsed.toString());
    return { opened: true };
  }

  async copyText(text: string): Promise<{ copied: boolean }> {
    if (typeof text !== 'string' || text.length > MAX_CLIPBOARD_TEXT) {
      throw new AppError('INVALID_INPUT', 'That clipboard text is too large.');
    }
    await clipboard.writeText(text);
    return { copied: true };
  }

  async readText(): Promise<{ text: string }> {
    const text = await clipboard.readText();
    return { text: text.length > MAX_CLIPBOARD_TEXT ? text.slice(0, MAX_CLIPBOARD_TEXT) : text };
  }

  private prunePendingImports(): void {
    const cutoff = Date.now() - PENDING_IMPORT_TTL_MS;
    for (const [token, pending] of this.pendingImports) {
      if (pending.createdAt < cutoff) this.pendingImports.delete(token);
    }
  }

  async exportBackup(options: ExportOptions): Promise<ExportResult> {
    if (typeof options !== 'object' || options === null) throw new AppError('INVALID_INPUT', 'Missing backup options.');
    const includeSecrets = options.includeSecrets === true;
    const usePassphrase = options.usePassphrase === true;
    const passphrase = options.passphrase ?? '';
    if (includeSecrets && !usePassphrase) {
      throw new AppError('INVALID_INPUT', 'A passphrase is required to include saved passwords in a backup.');
    }
    if (usePassphrase && (typeof passphrase !== 'string' || passphrase.length < 8)) {
      throw new AppError('INVALID_INPUT', 'Use at least 8 characters for the backup passphrase.');
    }
    if (includeSecrets && this.vault.savedPasswordIds().length === 0) {
      throw new AppError('INVALID_INPUT', 'There are no saved passwords on this computer to include.');
    }

    const state = this.store.getState();
    const savedPasswords = includeSecrets ? passwordMap(state.profiles, this.vault) : {};
    const file = createPortableBackup({
      state,
      savedPasswords,
      includeSecrets,
      ...(usePassphrase ? { passphrase } : {}),
      appVersion: this.options.version
    });

    const defaultDirectory = (() => {
      try {
        return path.join(os.homedir(), 'Documents');
      } catch {
        return os.homedir();
      }
    })();
    const saveOptions = {
      title: 'Export NexaLeap Box configuration',
      defaultPath: path.join(defaultDirectory, defaultBackupName()),
      filters: [{ name: 'NexaLeap Box backup', extensions: [BACKUP_EXTENSION] }]
    };
    const focused = BrowserWindow.getFocusedWindow();
    const result = focused
      ? await dialog.showSaveDialog(focused, saveOptions)
      : await dialog.showSaveDialog(saveOptions);
    if (result.canceled || !result.filePath) return { canceled: true };
    const selectedPath = result.filePath;

    const filePath = selectedPath.toLowerCase().endsWith(`.${BACKUP_EXTENSION}`)
      ? selectedPath
      : `${selectedPath}.${BACKUP_EXTENSION}`;
    try {
      writeFileSync(filePath, serializeBackup(file), 'utf8');
    } catch (error) {
      throw new AppError('BACKUP_FAILED', `Could not write the backup: ${errorText(error)}`);
    }
    return {
      canceled: false,
      filePath,
      encrypted: file.encrypted,
      includesSecrets: file.includesSecrets
    };
  }

  async selectImportFile(): Promise<ImportSelection | null> {
    this.prunePendingImports();
    const openOptions = {
      title: 'Import a NexaLeap Box configuration',
      properties: ['openFile' as const],
      filters: [
        { name: 'NexaLeap Box backup', extensions: [BACKUP_EXTENSION, 'json'] },
        { name: 'All files', extensions: ['*'] }
      ]
    };
    const focused = BrowserWindow.getFocusedWindow();
    const result = focused
      ? await dialog.showOpenDialog(focused, openOptions)
      : await dialog.showOpenDialog(openOptions);
    if (result.canceled || result.filePaths.length === 0) return null;

    const filePath = result.filePaths[0];
    let size: number;
    try {
      size = statSync(filePath).size;
    } catch (error) {
      throw new AppError('IMPORT_FAILED', `Could not read that backup file: ${errorText(error)}`);
    }
    if (size > MAX_IMPORT_FILE_BYTES) throw new AppError('IMPORT_FAILED', 'That backup file is too large to import.');

    let text: string;
    try {
      text = readFileSync(filePath, 'utf8');
    } catch (error) {
      throw new AppError('IMPORT_FAILED', `Could not read that backup file: ${errorText(error)}`);
    }
    const envelope = inspectBackupEnvelopeText(text);
    const token = randomUUID();
    this.pendingImports.set(token, {
      token,
      fileName: path.basename(filePath),
      text,
      createdAt: Date.now(),
      parsed: null
    });
    return { token, fileName: path.basename(filePath), encrypted: envelope.encrypted };
  }

  inspectImport(token: string, passphrase?: string): BackupSummary {
    this.prunePendingImports();
    if (typeof token !== 'string' || !token) throw new AppError('IMPORT_FAILED', 'Choose a backup file first.');
    const pending = this.pendingImports.get(token);
    if (!pending) throw new AppError('IMPORT_FAILED', 'That import session expired. Choose the file again.');
    if (passphrase !== undefined && typeof passphrase !== 'string') {
      throw new AppError('INVALID_INPUT', 'The passphrase is not valid text.');
    }
    pending.parsed = null;
    const parsed = parseBackupText(pending.text, passphrase);
    pending.parsed = parsed;
    return buildBackupSummary(parsed, pending.fileName);
  }

  private applyImportedPasswords(mode: ImportMode, importedSecrets: ParsedBackup['payload']['secrets']): void {
    const currentState = this.store.getState();
    const currentPasswords = passwordMap(currentState.profiles, this.vault);
    const nextPasswords: Record<string, string> = mode === 'merge' ? { ...currentPasswords } : {};

    if (importedSecrets && importedSecrets.length > 0) {
      if (!this.vault.isAvailable()) {
        throw new AppError(
          'SECURE_STORAGE_UNAVAILABLE',
          'This backup contains saved passwords, but secure storage is not available on this computer. The import was not applied.'
        );
      }
      for (const secret of importedSecrets) nextPasswords[secret.id] = secret.password;
    }

    if (samePasswordMap(currentPasswords, nextPasswords)) return;
    if (!this.vault.isAvailable()) {
      // No password changes are being requested; skip vault persistence.
      return;
    }
    this.vault.replacePasswords(nextPasswords);
  }

  private applyParsedBackup(parsed: ParsedBackup, mode: ImportMode, syncStamp?: string): ImportResult {
    const current = this.store.getState();
    const plan = planImport(current, parsed.payload, mode);
    const secrets = parsed.payload.secrets;
    if (secrets && secrets.length > 0 && !this.vault.isAvailable()) {
      throw new AppError(
        'SECURE_STORAGE_UNAVAILABLE',
        'This backup contains saved passwords, but secure storage is not available on this computer. The import was not applied.'
      );
    }
    this.applyImportedPasswords(mode, secrets);
    const settings = syncStamp ? { ...plan.settings, lastSyncAt: syncStamp } : plan.settings;
    this.store.replaceState(plan.profiles, settings);
    return {
      snapshot: this.snapshot(),
      profileCount: plan.profiles.length,
      added: plan.added,
      replaced: plan.replaced,
      settingsApplied: true
    };
  }

  applyImport(token: string, mode: ImportMode): ImportResult {
    this.prunePendingImports();
    if (mode !== 'merge' && mode !== 'replace') throw new AppError('INVALID_INPUT', 'Choose merge or replace.');
    const pending = this.pendingImports.get(token);
    if (!pending) throw new AppError('IMPORT_FAILED', 'That import session expired. Choose the file again.');
    if (!pending.parsed) throw new AppError('IMPORT_FAILED', 'Inspect the backup before importing it.');
    const result = this.applyParsedBackup(pending.parsed, mode);
    this.pendingImports.delete(token);
    return result;
  }

  async signIn(provider: OAuthProvider): Promise<StateSnapshot> {
    if (provider !== 'google' && provider !== 'microsoft') throw new AppError('INVALID_INPUT', 'Choose Google or Microsoft sign-in.');
    const previous = this.accountFor(this.store.getState());
    await this.oauth.signIn(provider);
    const state = this.store.getState();
    if (previous?.provider !== provider) {
      this.store.updateSettings({ ...state.settings, lastSyncAt: null });
    }
    return this.snapshot();
  }

  cancelSignIn(provider: OAuthProvider): { canceled: boolean } {
    if (provider !== 'google' && provider !== 'microsoft') return { canceled: false };
    return { canceled: this.oauth.cancelSignIn(provider) };
  }

  signOut(): StateSnapshot {
    this.oauth.signOut();
    const state = this.store.getState();
    this.store.updateSettings({ ...state.settings, lastSyncAt: null });
    return this.snapshot();
  }

  private signedInProvider(): OAuthProvider {
    const account = this.accountFor(this.store.getState());
    if (!account) throw new AppError('NOT_SIGNED_IN', 'Sign in with Google or Microsoft to use cloud sync.');
    return account.provider;
  }

  async backupToCloud(): Promise<CloudResult> {
    const provider = this.signedInProvider();
    const state = this.store.getState();
    const result = await this.cloud.backup(provider, state, this.options.version);
    const lastSyncAt = new Date().toISOString();
    this.store.updateSettings({ ...state.settings, lastSyncAt });
    return {
      snapshot: this.snapshot(),
      fileName: result.fileName,
      message:
        provider === 'microsoft'
          ? 'Profiles and preferences backed up to your OneDrive app folder.'
          : 'Profiles and preferences backed up to your private Google Drive app folder.'
    };
  }

  async restoreFromCloud(): Promise<ImportResult> {
    const provider = this.signedInProvider();
    const parsed = await this.cloud.restore(provider);
    return this.applyParsedBackup(parsed, 'merge', new Date().toISOString());
  }
}
