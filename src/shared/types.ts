export const APP_NAME = 'NexaLeap Box';
export const APP_ID = 'ai.nexasecure.nexaleapbox';
export const REPOSITORY_URL = 'https://github.com/atifrather001/nexaleap-box';
export const RELEASES_URL = `${REPOSITORY_URL}/releases`;
export const ISSUES_URL = `${REPOSITORY_URL}/issues`;
export const SCHEMA_VERSION = 1 as const;

export type Protocol = 'vnc' | 'rdp';
export type OsKind = 'macos' | 'windows' | 'linux';
export type VncQuality = 'auto' | 'best' | 'balanced' | 'fast';
/** How much of a Mac's own resolution to receive. The Mac's screen itself is not changed. */
export type VncResolution = 'full' | 'high' | 'medium' | 'low';
export type OAuthProvider = 'google' | 'microsoft';

export interface VncOptions {
  quality: VncQuality;
  resolution: VncResolution;
  shared: boolean;
  viewOnly: boolean;
}

export interface RdpOptions {
  fullScreen: boolean;
  allMonitors: boolean;
  clipboard: boolean;
  audio: boolean;
}

export interface ComputerProfile {
  id: string;
  name: string;
  os: OsKind;
  protocol: Protocol;
  host: string;
  port: number;
  username: string;
  domain: string;
  notes: string;
  vnc: VncOptions;
  rdp: RdpOptions;
  createdAt: string;
  updatedAt: string;
  lastConnectedAt: string | null;
}

/** Form / IPC input. `password` is accepted here and moved into the encrypted vault by main. */
export interface ComputerProfileInput {
  id?: string;
  name: string;
  os: OsKind;
  protocol: Protocol;
  host: string;
  port: number;
  username: string;
  domain: string;
  notes: string;
  vnc: VncOptions;
  rdp: RdpOptions;
  password?: string;
  removeSavedPassword?: boolean;
}

/** How far one turn of the mouse wheel scrolls on a Mac. */
export type ScrollSpeed = 'slow' | 'normal' | 'fast';

/** How large a Mac's pointer is drawn. Small is the size the Mac sends. */
export type PointerSize = 'small' | 'medium' | 'large' | 'huge';

export interface AppSettings {
  theme: string;
  defaultProtocol: Protocol;
  defaultVncQuality: VncQuality;
  fitRemoteToWindow: boolean;
  clipboardSync: boolean;
  macScrollSpeed: ScrollSpeed;
  macPointerSize: PointerSize;
  confirmBeforeDelete: boolean;
  googleClientId: string;
  microsoftClientId: string;
  microsoftTenant: string;
  lastSyncAt: string | null;
}

export interface AppState {
  schemaVersion: typeof SCHEMA_VERSION;
  profiles: ComputerProfile[];
  settings: AppSettings;
}

export interface AccountInfo {
  provider: OAuthProvider;
  name: string;
  email: string;
  lastSyncAt: string | null;
}

export interface StateSnapshot {
  state: AppState;
  savedPasswordIds: string[];
  account: AccountInfo | null;
}

export interface OAuthProviderInfo {
  provider: OAuthProvider;
  clientId: string;
  configured: boolean;
}

export interface BootstrapData extends StateSnapshot {
  appName: string;
  version: string;
  repositoryUrl: string;
  releasesUrl: string;
  issuesUrl: string;
  secureStorageAvailable: boolean;
  runtime: {
    electron: string;
    chromium: string;
    node: string;
    noVnc: string;
    osLabel: string;
  };
  oauth: {
    google: OAuthProviderInfo;
    microsoft: OAuthProviderInfo & { tenant: string };
  };
}

export interface OAuthEvent {
  provider: OAuthProvider;
  kind: 'device-code' | 'browser-waiting' | 'status';
  userCode?: string;
  verificationUri?: string;
  message?: string;
  expiresInSeconds?: number;
}

export interface ImportSelection {
  token: string;
  fileName: string;
  encrypted: boolean;
}

export interface BackupSummary {
  fileName: string;
  encrypted: boolean;
  includesSecrets: boolean;
  exportedAt: string;
  appVersion: string;
  profileCount: number;
  profiles: Array<{
    name: string;
    protocol: Protocol;
    host: string;
    port: number;
    hasSecret: boolean;
  }>;
  theme: string;
}

export type ImportMode = 'merge' | 'replace';

export interface ImportResult {
  snapshot: StateSnapshot;
  profileCount: number;
  replaced: number;
  added: number;
  settingsApplied: boolean;
}

export interface ExportOptions {
  includeSecrets: boolean;
  usePassphrase: boolean;
  passphrase?: string;
}

export interface ExportSuccess {
  canceled: false;
  filePath: string;
  encrypted: boolean;
  includesSecrets: boolean;
}

export interface ExportCanceled {
  canceled: true;
}

export type ExportResult = ExportSuccess | ExportCanceled;

export interface VncStartRequest {
  profileId: string;
  username?: string;
  password?: string;
  rememberPassword?: boolean;
}

export interface VncSessionDescriptor {
  sessionId: string;
  wsUrl: string;
  host: string;
  port: number;
  username?: string;
  password?: string;
  hasSavedPassword: boolean;
}

export interface VncCredentialSaveRequest {
  profileId: string;
  username: string;
  password: string;
}

export interface RdpLaunchResult {
  launched: true;
  snapshot: StateSnapshot;
}

export interface CloudResult {
  snapshot: StateSnapshot;
  message: string;
  fileName?: string;
}

export interface UpdateCheckResult {
  /** `preparing` means a newer release exists but its installer is not uploaded yet. */
  status: 'current' | 'available' | 'preparing';
  latestVersion: string;
}

export type ApiErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'SECURE_STORAGE_UNAVAILABLE'
  | 'OAUTH_NOT_CONFIGURED'
  | 'OAUTH_DECLINED'
  | 'OAUTH_TIMEOUT'
  | 'OAUTH_CANCELED'
  | 'OAUTH_FAILED'
  | 'NOT_SIGNED_IN'
  | 'CLOUD_FAILED'
  | 'BACKUP_FAILED'
  | 'IMPORT_FAILED'
  | 'VNC_FAILED'
  | 'RDP_FAILED'
  | 'UPDATE_FAILED'
  | 'INVALID_URL'
  | 'INTERNAL_ERROR';

export interface ApiError {
  code: ApiErrorCode | string;
  message: string;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export interface ConnectionTestResult {
  reachable: boolean;
  latencyMs: number;
  message: string;
}

export type ImportedSettings = Partial<AppSettings>;

export type ThemeSwatch = readonly [background: string, panel: string, accent: string];
