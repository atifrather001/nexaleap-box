import type {
  ApiResult,
  BackupSummary,
  BootstrapData,
  CloudResult,
  ComputerProfileInput,
  ConnectionTestResult,
  ExportOptions,
  ExportResult,
  ImportMode,
  ImportResult,
  ImportSelection,
  OAuthEvent,
  OAuthProvider,
  RdpLaunchResult,
  StateSnapshot,
  UpdateCheckResult,
  VncCredentialSaveRequest,
  VncSessionDescriptor,
  VncStartRequest
} from './types';

/**
 * The complete, deliberately narrow bridge exposed to the renderer.
 * No Node.js, filesystem, shell or network APIs are exposed directly.
 */
export interface NexaLeapApi {
  getBootstrap: () => Promise<ApiResult<BootstrapData>>;
  saveProfile: (input: ComputerProfileInput) => Promise<ApiResult<{ snapshot: StateSnapshot; profileId: string }>>;
  deleteProfile: (profileId: string) => Promise<ApiResult<StateSnapshot>>;
  markConnected: (profileId: string) => Promise<ApiResult<StateSnapshot>>;
  updateSettings: (patch: Partial<import('./types').AppSettings>) => Promise<ApiResult<StateSnapshot>>;
  testConnection: (payload: { host: string; port: number }) => Promise<ApiResult<ConnectionTestResult>>;
  startVnc: (request: VncStartRequest) => Promise<ApiResult<VncSessionDescriptor>>;
  stopVnc: (sessionId: string) => Promise<ApiResult<{ stopped: boolean }>>;
  rememberVncCredentials: (request: VncCredentialSaveRequest) => Promise<ApiResult<StateSnapshot>>;
  launchRdp: (profileId: string) => Promise<ApiResult<RdpLaunchResult>>;
  openExternal: (url: string) => Promise<ApiResult<{ opened: boolean }>>;
  copyText: (text: string) => Promise<ApiResult<{ copied: boolean }>>;
  readText: () => Promise<ApiResult<{ text: string }>>;
  exportBackup: (options: ExportOptions) => Promise<ApiResult<ExportResult>>;
  selectImportFile: () => Promise<ApiResult<ImportSelection | null>>;
  inspectImport: (token: string, passphrase?: string) => Promise<ApiResult<BackupSummary>>;
  applyImport: (token: string, mode: ImportMode) => Promise<ApiResult<ImportResult>>;
  signIn: (provider: OAuthProvider) => Promise<ApiResult<StateSnapshot>>;
  cancelSignIn: (provider: OAuthProvider) => Promise<ApiResult<{ canceled: boolean }>>;
  signOut: () => Promise<ApiResult<StateSnapshot>>;
  backupToCloud: () => Promise<ApiResult<CloudResult>>;
  restoreFromCloud: () => Promise<ApiResult<ImportResult>>;
  checkForUpdates: () => Promise<ApiResult<UpdateCheckResult>>;
  installUpdate: () => Promise<ApiResult<{ started: boolean }>>;
  cancelUpdate: () => Promise<ApiResult<{ canceled: boolean }>>;
  onUpdateProgress: (callback: (percent: number) => void) => () => void;
  onOAuthEvent: (callback: (event: OAuthEvent) => void) => () => void;
}
